/**
 * 시세 데이터 정규화·기업행위(분할/배당)·품질 게이트 모듈 (v6 REQ-D01~D05, T01~T05)
 */

export const QUALITY_STATUS = {
  VALID: "VALID",
  STALE: "STALE",
  PARTIAL: "PARTIAL",
  INVALID: "INVALID",
  UNAVAILABLE: "UNAVAILABLE",
};

/**
 * 안전한 HTTP JSON 조회 (timeout, 제한 재시도, 429/HTML 응답 차단 — T04)
 */
export async function fetchJsonSafe(url, options = {}) {
  const timeoutMs = options.timeoutMs ?? 12000;
  const maxRetries = options.maxRetries ?? 2;
  const fetchFn = options.fetchFn || globalThis.fetch;
  const headers = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
    Accept: "application/json",
    ...(options.headers || {}),
  };

  let lastError = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetchFn(url, {
        headers,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status === 429) {
        lastError = new Error("RATE_LIMITED_429");
        if (attempt < maxRetries) {
          await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
          continue;
        }
        throw lastError;
      }
      if (!res.ok) {
        throw new Error(`HTTP_${res.status}`);
      }
      const text = await res.text();
      const trimmed = text.trim();
      if (trimmed.startsWith("<") || /^<!doctype/i.test(trimmed)) {
        throw new Error("INVALID_HTML_RESPONSE");
      }
      return JSON.parse(trimmed);
    } catch (err) {
      lastError = err;
      if (
        err.message === "INVALID_HTML_RESPONSE" ||
        attempt >= maxRetries
      ) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 200 * (attempt + 1)));
    }
  }
  throw lastError;
}

/**
 * 일봉 Bar 배열 정규화 및 품질·기업행위(분할/배당) 검증 (T03, T04, T05)
 */
export function normalizeAndValidateBars(instrument, rawBars, options = {}) {
  const issues = [];
  if (!Array.isArray(rawBars) || rawBars.length === 0) {
    return {
      instrument,
      qualityStatus: QUALITY_STATUS.UNAVAILABLE,
      bars: [],
      issues: [{ code: "NO_BARS", message: "수신된 일봉 데이터가 없습니다." }],
      ma240Available: false,
      corporateActionEvents: [],
    };
  }

  // 1) 날짜 정렬 및 중복 탐지
  const byDate = new Map();
  let dupCount = 0;
  for (const b of rawBars) {
    const date = b.tradingDate || b.date;
    if (!date || typeof date !== "string") {
      issues.push({ code: "MISSING_DATE", message: "거래일 누락 봉 발견" });
      continue;
    }
    if (byDate.has(date)) dupCount++;
    byDate.set(date, {
      instrumentId: instrument.instrumentId || instrument.code || instrument.ticker,
      tradingDate: date,
      interval: "1d",
      o: Number(b.o ?? b.open),
      h: Number(b.h ?? b.high),
      l: Number(b.l ?? b.low),
      c: Number(b.c ?? b.close),
      v: Number(b.v ?? b.volume),
      adjClose: b.adjClose != null ? Number(b.adjClose) : null,
      currency: b.currency || instrument.currency || "KRW",
      source: b.source || "Yahoo Finance",
      fetchedAt: b.fetchedAt || new Date().toISOString(),
      session: b.session || "KRX_REGULAR",
      priceBasis: b.priceBasis || "RAW_OR_PROVIDER_OHLC",
      adjustmentFactor: b.adjustmentFactor ?? 1,
      corporateActionFlag: Boolean(b.corporateActionFlag),
    });
  }
  if (dupCount > 0) {
    issues.push({ code: "DUPLICATE_DATES", message: `중복 거래일 ${dupCount}건 정리됨` });
  }

  const sorted = [...byDate.values()].sort((a, b) => a.tradingDate.localeCompare(b.tradingDate));

  // 2) OHLCV 수치 무결성 검사 (음수, NaN, H<L, O/C 범위 이탈)
  for (const bar of sorted) {
    const nums = [bar.o, bar.h, bar.l, bar.c, bar.v];
    if (nums.some((x) => !Number.isFinite(x))) {
      return {
        instrument,
        qualityStatus: QUALITY_STATUS.INVALID,
        bars: [],
        issues: [...issues, { code: "NON_FINITE_OHLCV", date: bar.tradingDate, message: "NaN 또는 무한대 값 포함" }],
        ma240Available: false,
        corporateActionEvents: [],
      };
    }
    if (bar.o <= 0 || bar.h <= 0 || bar.l <= 0 || bar.c <= 0 || bar.v < 0) {
      return {
        instrument,
        qualityStatus: QUALITY_STATUS.INVALID,
        bars: [],
        issues: [...issues, { code: "NEGATIVE_OR_ZERO_PRICE", date: bar.tradingDate, message: "0 이하 가격 또는 음수 거래량 발견" }],
        ma240Available: false,
        corporateActionEvents: [],
      };
    }
    if (bar.h < bar.l || bar.o > bar.h || bar.o < bar.l || bar.c > bar.h || bar.c < bar.l) {
      return {
        instrument,
        qualityStatus: QUALITY_STATUS.INVALID,
        bars: [],
        issues: [...issues, { code: "BROKEN_OHLC_RELATION", date: bar.tradingDate, message: "OHLC 대소 관계 오류(H<L 또는 O/C 범위 이탈)" }],
        ma240Available: false,
        corporateActionEvents: [],
      };
    }
  }

  // 3) 기업행위(액면분할·병합·조정종가 혼용) 점검 (T03)
  const corporateActionEvents = [];
  let unadjustedSplitDetected = false;
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const cur = sorted[i];
    const rawRatio = cur.c / prev.c;
    // 한국 코스피 상하한가(±30%)를 크게 벗어나는 급변(예: 1:2 분할 -50%, 2:1 병합 +100%) 점검
    if (rawRatio <= 0.62 || rawRatio >= 1.6) {
      if (cur.adjClose != null && prev.adjClose != null && prev.adjClose > 0) {
        const adjRatio = cur.adjClose / prev.adjClose;
        if (adjRatio > 0.7 && adjRatio < 1.3) {
          // 공급자 OHLC는 미조정이고 adjClose만 조정된 혼용 상태 -> 조정 불일치 경고/차단
          corporateActionEvents.push({
            date: cur.tradingDate,
            type: "UNADJUSTED_SPLIT_OR_ACTION",
            rawRatio: Number(rawRatio.toFixed(4)),
            adjRatio: Number(adjRatio.toFixed(4)),
          });
          unadjustedSplitDetected = true;
        }
      } else {
        corporateActionEvents.push({
          date: cur.tradingDate,
          type: "SUSPECTED_CORPORATE_ACTION",
          rawRatio: Number(rawRatio.toFixed(4)),
        });
        unadjustedSplitDetected = true;
      }
    }
  }

  if (unadjustedSplitDetected) {
    return {
      instrument,
      qualityStatus: QUALITY_STATUS.INVALID,
      bars: sorted,
      issues: [
        ...issues,
        {
          code: "CORPORATE_ACTION_MISMATCH",
          message: "미조정 액면분할/기업행위 또는 일반·수정종가 혼용이 감지되어 신호 산출을 차단했습니다.",
        },
      ],
      ma240Available: sorted.length >= 241,
      corporateActionEvents,
    };
  }

  // 4) 기준일 신선도(STALE) 검사
  let qualityStatus = QUALITY_STATUS.VALID;
  const lastDate = sorted[sorted.length - 1].tradingDate;
  if (options.expectedLatestDate && lastDate < options.expectedLatestDate) {
    qualityStatus = QUALITY_STATUS.STALE;
    issues.push({
      code: "STALE_DATA",
      message: `최신 기대 거래일(${options.expectedLatestDate})보다 이전 데이터(${lastDate})입니다.`,
    });
  }

  const ma240Available = sorted.length >= 241;
  if (!ma240Available) {
    issues.push({
      code: "PARTIAL_HISTORY_MA240",
      message: `240일선+기울기 산출에 필요한 241봉 미만(${sorted.length}봉)으로 240일선은 null 처리됩니다.`,
    });
  }

  return {
    instrument,
    qualityStatus,
    bars: sorted,
    latestDate: lastDate,
    ma240Available,
    corporateActionEvents,
    issues,
  };
}

/**
 * 휴장/미국 미확정/월간 지표(FRED CPI 등) 주간 정합 처리 (T02)
 */
export function resolveWeeklyObservation(observations, targetDates, options = {}) {
  const result = {};
  for (const d of targetDates) {
    if (observations[d] != null && Number.isFinite(Number(observations[d]))) {
      result[d] = { value: Number(observations[d]), status: "CONFIRMED", observationDate: d };
    } else if (options.isFutureOrUnsettled?.(d)) {
      result[d] = { value: null, status: "PENDING", observationDate: null };
    } else {
      result[d] = { value: null, status: "HOLIDAY_OR_MISSING", observationDate: null };
    }
  }
  return result;
}
