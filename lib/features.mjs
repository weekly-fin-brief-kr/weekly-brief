/**
 * 1차 정량 피처·파동/허리 후보·국면별 패턴 게이트 모듈 (v6 REQ-S01~S04, T05~T12)
 * - Look-ahead 차단: 반드시 asOfIndex까지의 봉만 사용
 * - 확인 돌파(C > R)와 저항 접근(C <= R) 분리
 * - 독립 터치 사건 카운트, 동일 저항 실패 돌파(트랩) 2회 박스장 감지
 * - 국면 분리: 돌파 당일은 거래량 증가, 눌림 구간은 거래량 감소 평가
 */

export function sma(values, period, endIdx) {
  if (endIdx < period - 1) return null;
  let sum = 0;
  for (let i = endIdx - period + 1; i <= endIdx; i++) {
    if (!Number.isFinite(values[i])) return null;
    sum += values[i];
  }
  return sum / period;
}

export function median(arr) {
  const valid = arr.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (valid.length === 0) return null;
  const mid = Math.floor(valid.length / 2);
  return valid.length % 2 === 1 ? valid[mid] : (valid[mid - 1] + valid[mid]) / 2;
}

/**
 * 캔들 카운팅 검산: MA_N(t) - MA_N(t-1) = (C_t - C_{t-N}) / N (T06)
 * - 당일(t일) 이평선 변화 방향이며 내일(t+1) 상승 확정 예측이 아님
 */
export function computeCandleCounting(closes, period, t) {
  if (t < period) {
    return {
      period,
      available: false,
      todayDelta: null,
      isRisingToday: null,
      note: `${period}일 캔들 카운팅 데이터 부족`,
    };
  }
  const maToday = sma(closes, period, t);
  const maPrev = sma(closes, period, t - 1);
  const exactDelta = (closes[t] - closes[t - period]) / period;
  return {
    period,
    available: true,
    maToday: Number(maToday.toFixed(4)),
    maPrev: Number(maPrev.toFixed(4)),
    todayDelta: Number(exactDelta.toFixed(4)),
    isRisingToday: closes[t] > closes[t - period],
    // 내일(t+1) 조건부 판별: expectedClose > C_{t+1-period}
    minCloseForTomorrowRise: closes[t - period + 1],
    note: "당일(t) 이평선 변화 방향이며 익일(t+1) 상승 확정 예측이 아님",
  };
}

/**
 * CLV = (C - L) / (H - L), H === L이면 null (T05)
 */
export function computeClv(bar) {
  if (!bar || !Number.isFinite(bar.h) || !Number.isFinite(bar.l) || !Number.isFinite(bar.c)) {
    return null;
  }
  if (bar.h === bar.l) return null;
  return Number(((bar.c - bar.l) / (bar.h - bar.l)).toFixed(4));
}

/**
 * 상대 거래량 (해당일 제외 직전 n일 평균·중앙값 기준, 분모 0이면 null — T05)
 */
export function computeRelativeVolume(vols, idx, lookback = 20) {
  if (idx < lookback) return { vsAvg: null, vsMedian: null, avgVol: null, medianVol: null };
  const slice = vols.slice(idx - lookback, idx);
  const avgVol = slice.reduce((a, b) => a + b, 0) / slice.length;
  const medVol = median(slice);
  return {
    avgVol: avgVol > 0 ? avgVol : null,
    medianVol: medVol > 0 ? medVol : null,
    vsAvg: avgVol > 0 ? Number((vols[idx] / avgVol).toFixed(3)) : null,
    vsMedian: medVol > 0 ? Number((vols[idx] / medVol).toFixed(3)) : null,
  };
}

/**
 * zoneId 기준 독립 지지 터치 사건 카운트 (T10)
 * - 연속 접촉(예: 3일 연속 터치)은 1회 사건으로 집계
 * - 충분한 반등(zoneHigh * (1 + reboundSep)) 이후 다시 내려와 접촉할 때만 +1
 */
export function countIndependentZoneTouches(bars, startIdx, endIdx, zonePrice, tolerancePct = 0.015, reboundSepPct = 0.03) {
  const upperTouch = zonePrice * (1 + tolerancePct);
  const reboundLine = zonePrice * (1 + reboundSepPct);
  let count = 0;
  let state = "AWAY"; // AWAY | TOUCHING | WAITING_REBOUND
  const events = [];

  for (let i = startIdx; i <= endIdx; i++) {
    const b = bars[i];
    const touched = b.l <= upperTouch;
    if (touched) {
      if (state === "AWAY") {
        count++;
        state = "TOUCHING";
        events.push({ startDate: b.tradingDate || b.date, low: b.l, closeBelow: b.c < zonePrice });
      }
    } else if (state === "TOUCHING") {
      if (b.h >= reboundLine || b.c >= reboundLine) {
        state = "AWAY";
      } else {
        state = "WAITING_REBOUND";
      }
    } else if (state === "WAITING_REBOUND") {
      if (b.h >= reboundLine || b.c >= reboundLine) {
        state = "AWAY";
      }
    }
  }
  return { count, events };
}

/**
 * 동일 저항선 실패 돌파(트랩) 독립 사건 카운트 (T11, S1 §3.3)
 * - 장중 고가가 저항선을 넘었으나(H > R) 종가가 저항선 이하(C <= R)로 되밀린 사건
 */
export function countFailedBreakoutTraps(bars, startIdx, endIdx, resistancePrice) {
  let count = 0;
  let inTrap = false;
  const dates = [];
  for (let i = startIdx; i <= endIdx; i++) {
    const b = bars[i];
    const isTrapBar = b.h > resistancePrice && b.c <= resistancePrice;
    if (isTrapBar) {
      if (!inTrap) {
        count++;
        inTrap = true;
        dates.push(b.tradingDate || b.date);
      }
    } else if (b.c < resistancePrice * 0.985) {
      inTrap = false;
    }
  }
  return { count, dates, isBoxTrapRisk: count >= 2 };
}

/**
 * 1차 정량 분석 및 상태 판별 (Look-ahead 차단: asOfIdx까지만 슬라이스)
 */
export function runQuantitativeAnalysis(instrument, allBars, profile, asOfIdx = allBars.length - 1) {
  // Look-ahead 원천 차단 (T06)
  const bars = allBars.slice(0, asOfIdx + 1);
  const n = bars.length;
  const lastIdx = n - 1;
  const last = bars[lastIdx];
  const prev = n >= 2 ? bars[lastIdx - 1] : null;
  const closes = bars.map((b) => b.c);
  const vols = bars.map((b) => b.v);

  // 이동평균 (5, 10, 20, 60, 120, 240 — 부족 시 null, 0 금지)
  const ma = {
    ma5: sma(closes, 5, lastIdx),
    ma10: sma(closes, 10, lastIdx),
    ma20: sma(closes, 20, lastIdx),
    ma60: sma(closes, 60, lastIdx),
    ma120: sma(closes, 120, lastIdx),
    ma240: sma(closes, 240, lastIdx),
  };

  const cc60 = computeCandleCounting(closes, 60, lastIdx);
  const cc120 = computeCandleCounting(closes, 120, lastIdx);
  const cc240 = computeCandleCounting(closes, 240, lastIdx);

  const clvToday = computeClv(last);
  const relVolToday = computeRelativeVolume(vols, lastIdx, 20);

  // 최근 20일 평균 거래대금 (종가×거래량 근사)
  let avgTradingValueKrw = null;
  if (n >= 20) {
    let sum = 0;
    for (let i = lastIdx - 19; i <= lastIdx; i++) sum += bars[i].c * bars[i].v;
    avgTradingValueKrw = sum / 20;
  }

  // 이격도
  const disp20 = ma.ma20 ? Number((((last.c / ma.ma20) - 1) * 100).toFixed(2)) : null;
  const disp120 = ma.ma120 ? Number((((last.c / ma.ma120) - 1) * 100).toFixed(2)) : null;

  // 이평 배열
  let maAlignment = "혼조·수렴";
  if (ma.ma5 && ma.ma20 && ma.ma60 && ma.ma120) {
    if (ma.ma5 > ma.ma20 && ma.ma20 > ma.ma60 && ma.ma60 > ma.ma120) maAlignment = "정배열";
    else if (ma.ma5 < ma.ma20 && ma.ma20 < ma.ma60 && ma.ma60 < ma.ma120) maAlignment = "역배열";
    else if (ma.ma20 > ma.ma60 && ma.ma60 > ma.ma120) maAlignment = "중장기 정배열";
  }

  // 전고점(직전 20일 고점, 당일 제외 — T07)
  let prev20High = null;
  if (lastIdx >= 20) {
    prev20High = Math.max(...bars.slice(lastIdx - 20, lastIdx).map((b) => b.h));
  }
  const breakoutState =
    prev20High == null
      ? "UNKNOWN"
      : last.c > prev20High
      ? "CONFIRMED_BREAKOUT"
      : last.c >= prev20High * (profile.baseBar?.approachThresholdRatio ?? 0.995)
      ? "RESISTANCE_APPROACH"
      : "BELOW_RESISTANCE";

  // 기준봉 후보 탐색 (최근 lookbackDays 내, 확실한 종가 돌파 C > prev20High 기준)
  const lookback = profile.baseBar?.lookbackDays ?? 60;
  const startScan = Math.max(21, lastIdx - lookback);
  let bestBaseIdx = -1;
  let bestScore = -1;

  for (let i = startScan; i <= lastIdx; i++) {
    const rv = computeRelativeVolume(vols, i, 20);
    if (rv.vsAvg == null) continue;
    const chgPct = ((bars[i].c / bars[i - 1].c) - 1) * 100;
    const bodyPct = ((bars[i].c - bars[i].o) / bars[i].o) * 100;
    const clv = computeClv(bars[i]);
    const p20h = Math.max(...bars.slice(i - 20, i).map((b) => b.h));

    if (
      rv.vsAvg >= (profile.baseBar?.minVolumeRatio ?? 2.0) &&
      chgPct >= (profile.baseBar?.minCloseChangePct ?? 3.8) &&
      bodyPct >= (profile.baseBar?.minBodyPct ?? 3.0) &&
      (clv == null || clv >= (profile.baseBar?.minClv ?? 0.55)) &&
      bars[i].c > p20h
    ) {
      const sc = rv.vsAvg + bodyPct * 0.5 + (i - startScan) * 0.05;
      if (sc > bestScore) {
        bestScore = sc;
        bestBaseIdx = i;
      }
    }
  }

  // 파동(Wave) 및 허리 후보(PriceZone: PROVISIONAL) 산출 — 자동 확정/손절 상향 금지 (T09)
  let wave = null;
  let waistZone = null;
  let touchSummary = { count: 0, events: [] };
  let trapSummary = { count: 0, dates: [], isBoxTrapRisk: false };
  let pullbackVolAssessment = { vsBase: null, vsNormal: null, isCalmPullback: false };

  if (bestBaseIdx !== -1) {
    const anchorSlice = bars.slice(Math.max(0, bestBaseIdx - 5), bestBaseIdx + 1);
    const anchorLowBar = anchorSlice.reduce((m, b) => (b.l < m.l ? b : m), anchorSlice[0]);
    const postSlice = bars.slice(bestBaseIdx, lastIdx + 1);
    const peakBar = postSlice.reduce((m, b) => (b.h > m.h ? b : m), postSlice[0]);

    wave = {
      waveId: `${instrument.instrumentId || instrument.code}_${bars[bestBaseIdx].tradingDate || bars[bestBaseIdx].date}`,
      anchorLowDate: anchorLowBar.tradingDate || anchorLowBar.date,
      anchorLowPrice: anchorLowBar.l,
      basisBarDate: bars[bestBaseIdx].tradingDate || bars[bestBaseIdx].date,
      basisBarClose: bars[bestBaseIdx].c,
      basisBarOpen: bars[bestBaseIdx].o,
      peakDate: peakBar.tradingDate || peakBar.date,
      peakPrice: peakBar.h,
      observedAsOf: last.tradingDate || last.date,
      // 실제 지지·반등 확인 전까지는 PROVISIONAL (T09)
      status: "PROVISIONAL",
    };

    const waistRef = Math.round(
      Math.max(bars[bestBaseIdx].o, anchorLowBar.l + (peakBar.h - anchorLowBar.l) * (profile.support?.waistCandidateRatio ?? 0.45))
    );
    waistZone = {
      zoneId: `${wave.waveId}_WAIST_CAND`,
      waveId: wave.waveId,
      referencePrice: waistRef,
      priceLow: Math.round(waistRef * 0.985),
      priceHigh: Math.round(waistRef * 1.015),
      sourceTypes: ["BASIS_BAR_OPEN", "WAVE_RETRACEMENT_CANDIDATE"],
      status: "CANDIDATE",
      note: "1차 정량 후보이며 AI/사용자 지지 반등 확인 전 절대 손절선으로 확정 불가",
    };

    touchSummary = countIndependentZoneTouches(
      bars,
      Math.min(lastIdx, bestBaseIdx + 2),
      lastIdx,
      waistRef,
      profile.support?.touchZoneTolerancePct ?? 0.015,
      profile.support?.reboundSeparationPct ?? 0.03
    );

    const preBaseResistance = Math.max(
      ...bars.slice(Math.max(0, bestBaseIdx - 20), bestBaseIdx).map((b) => b.h)
    );
    trapSummary = countFailedBreakoutTraps(bars, Math.max(0, bestBaseIdx - 10), lastIdx, preBaseResistance);

    // 눌림 거래량 평가: 기준봉 대비 + 평시(기준봉 이전 20일 평균) 대비 동시 검증 (T08)
    const normalAvgVol = sma(vols, 20, Math.max(19, bestBaseIdx - 1));
    const recentSlice = bars.slice(Math.max(bestBaseIdx + 1, lastIdx - 4), lastIdx + 1);
    const recentAvgVol =
      recentSlice.length > 0 ? recentSlice.reduce((a, b) => a + b.v, 0) / recentSlice.length : null;
    const vsBase = recentAvgVol != null && bars[bestBaseIdx].v > 0 ? Number((recentAvgVol / bars[bestBaseIdx].v).toFixed(3)) : null;
    const vsNormal = recentAvgVol != null && normalAvgVol > 0 ? Number((recentAvgVol / normalAvgVol).toFixed(3)) : null;

    pullbackVolAssessment = {
      vsBase,
      vsNormal,
      // 기준봉 대비 감소 AND 평시 거래량 대비 과열(예: 1.5배 초과)이 아닐 때만 안정 눌림 후보 (T08)
      isCalmPullback:
        vsBase != null &&
        vsNormal != null &&
        vsBase <= (profile.support?.maxPullbackVolVsBase ?? 0.65) &&
        vsNormal <= (profile.support?.maxPullbackVolVsNormal ?? 1.5),
    };
  }

  // 국면(Phase) 분리 및 후보 상태 결정 (T07, T08, T11, T12)
  const isLiquid = avgTradingValueKrw != null && avgTradingValueKrw >= (profile.liquidity?.minAvgTradingValueKrw ?? 1e10);
  const trendOk = maAlignment !== "역배열" && (cc60.isRisingToday || cc120.isRisingToday);
  const dispOk =
    (disp20 == null || disp20 <= (profile.trend?.maxDisparityMa20Pct ?? 15)) &&
    (disp120 == null || disp120 <= (profile.trend?.maxDisparityMa120Pct ?? 35));

  let status = "WATCH";
  let pattern = "OBSERVE";
  let phase = "NEUTRAL";
  const reasonCodes = [];

  if (!isLiquid) {
    status = "INELIGIBLE";
    reasonCodes.push("LOW_LIQUIDITY");
  } else if (!trendOk || !dispOk) {
    status = "REJECTED";
    if (!trendOk) reasonCodes.push("TREND_OR_REVERSE_ALIGNMENT");
    if (!dispOk) reasonCodes.push("EXCESS_DISPARITY");
  } else if (trapSummary.isBoxTrapRisk) {
    status = "WATCH";
    pattern = "BOX_TRAP_RISK";
    phase = "BOX_RANGE_CAUTION";
    reasonCodes.push("FAILED_BREAKOUT_2X_BOX_RISK");
  } else if (breakoutState === "RESISTANCE_APPROACH" && bestBaseIdx !== lastIdx) {
    // 전고점 99.5% 접근은 확정 돌파가 아니라 WATCH (T07)
    status = "WATCH";
    pattern = "BREAKOUT_APPROACH";
    phase = "RESISTANCE_APPROACH";
    reasonCodes.push("APPROACH_NOT_CONFIRMED_BREAKOUT");
  } else if (bestBaseIdx === lastIdx && breakoutState === "CONFIRMED_BREAKOUT") {
    // 돌파 확인 당일: 거래량 증가 국면 — 눌림 거래량 감소(Gate3)로 탈락시키지 않음! (T12)
    status = "REVIEW_PENDING";
    pattern = "BREAKOUT_CONFIRMED";
    phase = "BREAKOUT_EXPANSION";
    reasonCodes.push("CONFIRMED_CLOSE_BREAKOUT_WITH_VOLUME");
  } else if (bestBaseIdx !== -1 && waistZone) {
    const aboveWaist = last.c >= waistZone.priceLow;
    if (aboveWaist && pullbackVolAssessment.isCalmPullback && touchSummary.count <= (profile.support?.maxIndependentTouchesWarn ?? 2)) {
      status = "REVIEW_PENDING";
      pattern = last.c > last.o && prev && last.c > prev.c ? "PULLBACK_CONFIRMED" : "PULLBACK_CANDIDATE";
      phase = "PULLBACK_CALM";
      reasonCodes.push("CALM_PULLBACK_ABOVE_WAIST_CANDIDATE");
    } else {
      status = "WATCH";
      pattern = "WAVE_OBSERVE";
      phase = aboveWaist ? "PULLBACK_HIGH_VOL_OR_MULTI_TOUCH" : "BELOW_WAIST_CANDIDATE";
      if (!pullbackVolAssessment.isCalmPullback) reasonCodes.push("PULLBACK_VOLUME_NOT_CALM");
      if (!aboveWaist) reasonCodes.push("BELOW_WAIST_CANDIDATE");
      if (touchSummary.count > 2) reasonCodes.push("REPEATED_ZONE_TOUCH_CAUTION");
    }
  } else {
    status = "WATCH";
    reasonCodes.push("NO_RECENT_BASIS_BAR");
  }

  // 240일선 미확보 시 장기 추세 미확인 안내
  if (ma.ma240 == null) reasonCodes.push("MA240_UNAVAILABLE");

  // 5단계 정량 게이트 판정 근거 구조화 (기존 알고리즘 로직 변경 없이 판정 결과만 기록)
  const gates = {
    G1_liquidity: {
      status: isLiquid ? "PASS" : "FAIL",
      avgTradingValueBillion: avgTradingValueKrw ? Math.round(avgTradingValueKrw / 1e8) : null,
    },
    G2_trendDisparity: {
      status: trendOk && dispOk ? "PASS" : "FAIL",
      maAlignment,
      cc60Rising: cc60.isRisingToday,
      cc120Rising: cc120.isRisingToday,
      disp20,
      disp120,
    },
    G3_baseBarBreakout: {
      status: bestBaseIdx !== -1 && !trapSummary.isBoxTrapRisk ? "PASS" : "FAIL",
      breakoutState,
      basisBarDate: wave?.basisBarDate || null,
      isBoxTrapRisk: trapSummary.isBoxTrapRisk,
    },
    G4_waistVolumeTouch: {
      status:
        bestBaseIdx === lastIdx && breakoutState === "CONFIRMED_BREAKOUT"
          ? "PASS"
          : waistZone && last.c >= waistZone.priceLow && pullbackVolAssessment.isCalmPullback && touchSummary.count <= (profile.support?.maxIndependentTouchesWarn ?? 2)
          ? "PASS"
          : "FAIL",
      waistRef: waistZone?.referencePrice || null,
      isCalmPullback: pullbackVolAssessment.isCalmPullback,
      touchCount: touchSummary.count,
    },
  };

  return {
    instrumentId: instrument.instrumentId || instrument.code || instrument.ticker,
    asOf: last.tradingDate || last.date,
    price: Math.round(last.c),
    dayChangePct: prev ? Number((((last.c / prev.c) - 1) * 100).toFixed(2)) : null,
    avgTradingValueBillion: avgTradingValueKrw ? Math.round(avgTradingValueKrw / 1e8) : null,
    status,
    pattern,
    phase,
    breakoutState,
    reasonCodes,
    gates,
    ma: {
      ma5: ma.ma5 ? Math.round(ma.ma5) : null,
      ma10: ma.ma10 ? Math.round(ma.ma10) : null,
      ma20: ma.ma20 ? Math.round(ma.ma20) : null,
      ma60: ma.ma60 ? Math.round(ma.ma60) : null,
      ma120: ma.ma120 ? Math.round(ma.ma120) : null,
      ma240: ma.ma240 ? Math.round(ma.ma240) : null,
      alignment: maAlignment,
      disp20,
      disp120,
    },
    candleCounting: { cc60, cc120, cc240 },
    clvToday,
    relVolToday,
    prev20High: prev20High ? Math.round(prev20High) : null,
    wave,
    waistZone,
    touchSummary,
    trapSummary,
    pullbackVolAssessment,
  };
}
