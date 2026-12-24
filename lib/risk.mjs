/**
 * 매매계획·1차 저항 기반 보수적 손익비·포지션 사이징 모듈 (v6 REQ-R01~R04, T13~T14)
 */

export function evaluateTradePlan(input) {
  const {
    entry,
    stop,
    firstResistance,
    nTarget = null,
    eTarget = null,
    minRR = 1.6,
    buyFeePct = 0,
    sellFeeAndTaxPct = 0,
    slippagePct = 0,
    riskBudget = null,
    availableCash = null,
    maxPositionAmount = null,
    requireConservativeMinRR = false,
  } = input || {};

  // 1) 가격 유효성: 0 < stop < entry < firstResistance
  const nums = [entry, stop, firstResistance];
  if (nums.some((x) => typeof x !== "number" || !Number.isFinite(x) || x <= 0)) {
    return {
      planValid: false,
      status: "INPUT_REQUIRED",
      reason: "진입가, 절대 손절가, 1차 전방 저항가는 모두 0보다 큰 유한 숫자여야 합니다.",
    };
  }
  if (!(stop < entry && entry < firstResistance)) {
    return {
      planValid: false,
      status: "INVALID_PLAN",
      reason: `가격 순서 오류: 0 < 손절(${stop}) < 진입(${entry}) < 1차저항(${firstResistance}) 조건을 충족해야 합니다.`,
    };
  }

  // 2) 무비용 기준 1차 저항 RR (T13/T14 검산 기준)
  const rawReward = firstResistance - entry;
  const rawRisk = entry - stop;
  const rawRR = Number((rawReward / rawRisk).toFixed(6));
  const stopPct = Number(((-rawRisk / entry) * 100).toFixed(2));
  const target1Pct = Number(((rawReward / entry) * 100).toFixed(2));

  // 3) 비용·슬리피지 반영 보수적 RR
  const expectedStopFill = stop * (1 - slippagePct);
  const buyCostPerShare = entry * buyFeePct;
  const sellProfitCostPerShare = firstResistance * sellFeeAndTaxPct;
  const sellLossCostPerShare = expectedStopFill * sellFeeAndTaxPct;

  const netReward = firstResistance - entry - (buyCostPerShare + sellProfitCostPerShare);
  const netRisk = entry - expectedStopFill + (buyCostPerShare + sellLossCostPerShare);
  const conservativeRR =
    netReward > 0 && netRisk > 0 ? Number((netReward / netRisk).toFixed(6)) : 0;

  // 4) 최대 허용 진입가 (무비용 기준: (T1 + r*S)/(1 + r))
  const maxEntryNoCost =
    minRR > 0 ? Number(((firstResistance + minRR * stop) / (1 + minRR)).toFixed(2)) : null;

  const meetsMinRR = minRR == null ? true : rawRR >= minRR && conservativeRR >= (requireConservativeMinRR ? minRR : 0.000001);

  // 5) 포지션 사이징 (사용자 계좌 정보 제공 시에만 계산; 현금 0과 null 엄격 구분)
  let sizing = {
    calculable: false,
    recommendedQty: null,
    expectedCost: null,
    expectedRiskAmount: null,
    gapStressLoss5Pct: null,
    note: "계좌 손실예산·가용현금 입력 시 자동 산출",
  };

  if (riskBudget != null && riskBudget > 0 && netRisk > 0) {
    const qtyByRisk = Math.floor(riskBudget / netRisk);
    const costPerShare = entry + buyCostPerShare;
    const qtyByCash = availableCash !== null && availableCash !== undefined ? Math.floor(Math.max(0, availableCash) / costPerShare) : qtyByRisk;
    const qtyByCap =
      maxPositionAmount !== null && maxPositionAmount !== undefined ? Math.floor(Math.max(0, maxPositionAmount) / costPerShare) : qtyByRisk;
    const qty = Math.max(0, Math.min(qtyByRisk, qtyByCash, qtyByCap));
    sizing = {
      calculable: true,
      recommendedQty: qty,
      expectedCost: Math.round(qty * costPerShare),
      expectedRiskAmount: Math.round(qty * netRisk),
      gapStressLoss5Pct: Math.round(qty * (entry - stop * 0.95 + buyCostPerShare + sellLossCostPerShare)),
      note: "갭 하락 시 예상 손실이 손실예산을 초과할 수 있음(실제 최대 손실 보장 아님)",
    };
  }

  return {
    planValid: meetsMinRR,
    status: meetsMinRR ? "PLAN_VALID" : "RR_BELOW_THRESHOLD",
    entry,
    stop,
    firstResistance,
    stopPct,
    target1Pct,
    rawRR,
    conservativeRR,
    maxEntryNoCost,
    meetsMinRR,
    // N자·E자 파동 목표는 1차 저항 RR과 분리된 보조 시나리오 (T14)
    secondaryTargets: {
      nTarget: nTarget && nTarget > entry ? nTarget : null,
      eTarget: eTarget && eTarget > entry ? eTarget : null,
      note: "초기 손익비는 1차 전방 저항 기준이며 N/E 파동 목표는 보조 시나리오입니다.",
    },
    sizing,
  };
}

/**
 * 익일 갭 진입 시 기존 계획의 유효성·손익비 재계산 (T13)
 */
export function reevaluateOnNextDayOpen(plan, nextOpenPrice, options = {}) {
  if (nextOpenPrice <= plan.stop) {
    return {
      status: "EXPIRED",
      planValid: false,
      reason: `익일 시가(${nextOpenPrice})가 절대 손절가(${plan.stop}) 이하로 계획 무효`,
      rawRR: 0,
    };
  }
  const reeval = evaluateTradePlan({
    entry: nextOpenPrice,
    stop: plan.stop,
    firstResistance: plan.firstResistance,
    minRR: options.minRR ?? plan.minRR ?? 1.6,
    buyFeePct: options.buyFeePct ?? 0,
    sellFeeAndTaxPct: options.sellFeeAndTaxPct ?? 0,
    slippagePct: options.slippagePct ?? 0,
  });
  return {
    ...reeval,
    status: reeval.planValid ? "VALID_AT_OPEN" : "REVIEW_REQUIRED",
  };
}
