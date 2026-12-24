/**
 * 1차 정량 통과(REVIEW_PENDING) 전용 누적 이력 및 5·20·60거래일 성과 추적 모듈
 * - 관찰군(WATCH) 및 탈락(REJECTED/INELIGIBLE/INVALID_DATA) 종목의 이력·건수는 누적 저장 대상에서 제외
 * - 동일 종목 연속 통과 시 중복 등록 금지: 최초 발굴일(firstDetectedDate) 보존 + 연속 통과 거래일수(consecutiveDays) 증가
 * - 휴장일 또는 동일 거래일 재실행 시 신규 발굴 이력 미생성 (멱등성 보장)
 * - 5·20·60거래일 이후 수익률(발굴일 종가 기준 + 익일 시가 기준), MFE/MAE, 손절가·목표가 선후 도달 판정
 */

export function createEmptySignalHistory() {
  return {
    schemaVersion: 1,
    lastProcessedDate: null,
    lastUpdatedAt: null,
    tradingDates: [],
    activeStreaks: {}, // { [code]: signalId } — 현재 연속 통과 중인 종목만 추적
    signals: [],       // 1차 정량 통과(REVIEW_PENDING) 회차별 누적 레코드
  };
}

function normalizeCode(raw) {
  let s = String(raw || "").trim().toUpperCase();
  if (s.startsWith("KR:")) s = s.slice(3);
  if (s.endsWith(".KS") || s.endsWith(".KQ")) s = s.slice(0, -3);
  return s;
}

/**
 * 일별 1차 정량 통과 종목만 누적 반영
 * @param {object} history 기존 이력 객체
 * @param {object} params
 *   - asOfDate: 확정 거래일 (YYYY-MM-DD)
 *   - passedItems: REVIEW_PENDING 종목 배열만 전달 (내부에서도 재필터링)
 *   - failedTickers: 수집 실패 종목 Set (수집 실패는 연속 통과 종료로 간주하지 않음)
 *   - algorithmVersion: 예 "v6.0"
 *   - configVersion: 예 "v6_research"
 */
export function updatePassedSignalHistory(history, {
  asOfDate,
  passedItems = [],
  failedTickers = new Set(),
  algorithmVersion = "v6.0",
  configVersion = "v6_research",
}) {
  if (!asOfDate || !/^\d{4}-\d{2}-\d{2}$/.test(asOfDate)) {
    throw new Error("INVALID_AS_OF_DATE");
  }

  const base = history && Array.isArray(history.signals)
    ? JSON.parse(JSON.stringify(history))
    : createEmptySignalHistory();

  // 휴장일 또는 이미 처리된 거래일 재실행 시 신규 이력 생성 및 연속일수 증가 금지
  if (base.lastProcessedDate && asOfDate <= base.lastProcessedDate) {
    return {
      history: base,
      skipped: true,
      reason: "HOLIDAY_OR_ALREADY_PROCESSED",
      newCount: 0,
      continuedCount: 0,
    };
  }

  // 안전장치: REVIEW_PENDING 통과 종목만 엄격 필터링 (WATCH/REJECTED/INELIGIBLE 제외)
  const onlyPassed = passedItems.filter((it) => it && it.status === "REVIEW_PENDING");
  const passedCodeSet = new Set();
  const failedCodeSet = new Set([...failedTickers].map(normalizeCode));
  const signalById = new Map(base.signals.map((s) => [s.signalId, s]));

  let newCount = 0;
  let continuedCount = 0;

  for (const it of onlyPassed) {
    const code = normalizeCode(it.code || it.ticker);
    if (!code || passedCodeSet.has(code)) continue;
    passedCodeSet.add(code);

    const activeSignalId = base.activeStreaks[code];
    const existing = activeSignalId ? signalById.get(activeSignalId) : null;

    if (existing) {
      // 동일 종목 연속 통과: 중복 등록하지 않고 최초 발굴일 보존 + 연속 통과 거래일수만 증가
      existing.consecutiveDays = (existing.consecutiveDays || 1) + 1;
      existing.lastPassedDate = asOfDate;
      existing.latestPrice = it.price;
      continuedCount++;
    } else {
      // 신규 발굴 회차 생성 (최초 발굴 당시 5단계 판정 근거·가격·손절가·목표가·손익비·알고리즘 버전 불변 보존)
      const signalId = `${code}_${asOfDate}_${algorithmVersion}`;
      const madi = it.plans?.MADI || {};
      const record = {
        signalId,
        instrumentId: `KR:${code}`,
        code,
        ticker: it.ticker || `${code}.KS`,
        name: it.name || code,
        sector: it.sector || "기타",
        algorithmVersion,
        configVersion,
        firstDetectedDate: asOfDate,
        lastPassedDate: asOfDate,
        consecutiveDays: 1,
        initialSnapshot: {
          price: it.price ?? null,
          stop: madi.stop ?? it.waistZone?.referencePrice ?? null,
          target: madi.firstResistance ?? null,
          nTarget: madi.nTarget ?? null,
          rawRR: madi.rawRR ?? null,
          netRR: madi.netRR ?? null,
          pattern: it.pattern || null,
          phase: it.phase || null,
          reasonCodes: Array.isArray(it.reasonCodes) ? [...it.reasonCodes] : [],
          gates: it.gates ? JSON.parse(JSON.stringify(it.gates)) : null,
        },
        tracking: {
          evaluatedAsOf: asOfDate,
          tradingDaysElapsed: 0,
          nextOpenPrice: null,
          ret5d: null,
          ret20d: null,
          ret60d: null,
          ret5dNextOpen: null,
          ret20dNextOpen: null,
          ret60dNextOpen: null,
          mfePct: null,
          maePct: null,
          targetHitDate: null,
          stopHitDate: null,
          hitOrder: "OPEN",
        },
      };
      base.signals.push(record);
      signalById.set(signalId, record);
      base.activeStreaks[code] = signalId;
      newCount++;
    }
  }

  // 오늘 통과하지 않은 기존 연속 종목 정리 (단, 수집 실패 종목은 탈락으로 간주하지 않고 유지)
  for (const code of Object.keys(base.activeStreaks)) {
    if (!passedCodeSet.has(code) && !failedCodeSet.has(code)) {
      delete base.activeStreaks[code];
    }
  }

  if (!base.tradingDates.includes(asOfDate)) {
    base.tradingDates.push(asOfDate);
    base.tradingDates.sort();
  }
  base.lastProcessedDate = asOfDate;
  base.lastUpdatedAt = new Date().toISOString();

  return {
    history: base,
    skipped: false,
    reason: "UPDATED",
    newCount,
    continuedCount,
  };
}

/**
 * 누적된 통과 종목의 5·20·60거래일 이후 주가 변화 및 손절가·목표가 도달 여부 추적
 * @param {object} history passed_signals 이력 객체
 * @param {object} barsByCode { [code]: Array<{ tradingDate, o, h, l, c }> } (날짜 오름차순)
 */
export function evaluatePassedSignals(history, barsByCode = {}) {
  if (!history || !Array.isArray(history.signals)) return history;
  const out = JSON.parse(JSON.stringify(history));

  for (const sig of out.signals) {
    // 60거래일 평가가 이미 확정된 과거 레코드는 2년 시세 창을 벗어나더라도 재계산으로 변질되지 않도록 불변 보존
    if (sig.tracking?.finalized === true) continue;
    const code = normalizeCode(sig.code || sig.ticker);
    const bars = barsByCode[code] || barsByCode[sig.ticker] || null;
    if (!Array.isArray(bars) || bars.length === 0) continue;

    // 발굴일 이후(strictly after firstDetectedDate) 거래일 봉 추출
    const afterBars = bars.filter((b) => (b.tradingDate || b.date) > sig.firstDetectedDate);
    if (afterBars.length === 0) continue;
    // 이미 더 많은 거래일을 평가한 기록이 있다면(2년 시세 창 유실 등) 축소 덮어쓰기 금지
    if (sig.tracking?.tradingDaysElapsed > afterBars.length) continue;

    const entryClose = sig.initialSnapshot?.price;
    const stop = sig.initialSnapshot?.stop;
    const target = sig.initialSnapshot?.target;
    const nextOpen = afterBars[0]?.o > 0 ? afterBars[0].o : null;

    const pct = (cur, base) =>
      cur != null && base != null && base > 0 ? Number((((cur / base) - 1) * 100).toFixed(2)) : null;

    const barAt = (n) => (afterBars.length >= n ? afterBars[n - 1] : null);
    const b5 = barAt(5);
    const b20 = barAt(20);
    const b60 = barAt(60);

    let maxHigh = -Infinity;
    let minLow = Infinity;
    let stopHitDate = null;
    let targetHitDate = null;
    let hitOrder = "OPEN";

    // 최대 60거래일 추적 창 내에서 MFE/MAE 및 손절·목표가 선후 판정
    const trackWindow = afterBars.slice(0, 60);
    for (const b of trackWindow) {
      const d = b.tradingDate || b.date;
      if (b.h > maxHigh) maxHigh = b.h;
      if (b.l < minLow) minLow = b.l;

      const hitStop = stop != null && b.l <= stop;
      const hitTarget = target != null && b.h >= target;

      if (hitStop && !stopHitDate) stopHitDate = d;
      if (hitTarget && !targetHitDate) targetHitDate = d;

      if (hitOrder === "OPEN") {
        if (hitStop && hitTarget) hitOrder = "AMBIGUOUS_INTRADAY";
        else if (hitStop) hitOrder = "STOP_FIRST";
        else if (hitTarget) hitOrder = "TARGET_FIRST";
      }
    }

    sig.tracking = {
      evaluatedAsOf: afterBars[afterBars.length - 1].tradingDate || afterBars[afterBars.length - 1].date,
      tradingDaysElapsed: afterBars.length,
      finalized: afterBars.length >= 60,
      nextOpenPrice: nextOpen ? Math.round(nextOpen) : null,
      ret5d: b5 ? pct(b5.c, entryClose) : null,
      ret20d: b20 ? pct(b20.c, entryClose) : null,
      ret60d: b60 ? pct(b60.c, entryClose) : null,
      ret5dNextOpen: b5 && nextOpen ? pct(b5.c, nextOpen) : null,
      ret20dNextOpen: b20 && nextOpen ? pct(b20.c, nextOpen) : null,
      ret60dNextOpen: b60 && nextOpen ? pct(b60.c, nextOpen) : null,
      mfePct: maxHigh > -Infinity ? pct(maxHigh, entryClose) : null,
      maePct: minLow < Infinity ? pct(minLow, entryClose) : null,
      targetHitDate,
      stopHitDate,
      hitOrder,
    };
  }

  return out;
}
