/**
 * 보유종목 포트폴리오 위험 분석 · AI 심층 진단 이력 비교 · 매매일지 복기 및 장기 역량 개선 분석 모듈
 * (v6 추가 요구사항 §3, §4, T27~T30)
 */

export const MIN_COMPETENCY_SAMPLE = 5;

/**
 * ④ 포트폴리오 위험 분석: 종목별 위험금액, 업종 집중도, 전체 보유자산 위험 수준
 */
export function analyzePortfolioRisk(holdings = [], priceMap = {}, totalEquity = null) {
  let totalCost = 0;
  let totalEval = 0;
  let totalRiskAmount = 0;
  const sectorMap = new Map();
  const perStock = [];

  for (const h of holdings) {
    const curPrice = priceMap[h.ticker]?.price ?? h.buyPrice;
    const cost = h.buyPrice * h.qty;
    const evalAmt = curPrice * h.qty;
    const stop = h.stopPrice ?? h.initialStop ?? null;
    // 현재가 기준 손절 시 예상 손실금액 (손절가가 현재가보다 높으면 0으로 보호됨)
    const riskAmt = stop != null ? Math.max(0, Math.round((curPrice - stop) * h.qty)) : null;
    const sector = h.sector || priceMap[h.ticker]?.sector || "미분류";

    totalCost += cost;
    totalEval += evalAmt;
    if (riskAmt != null) totalRiskAmount += riskAmt;
    sectorMap.set(sector, (sectorMap.get(sector) || 0) + evalAmt);

    perStock.push({
      id: h.id,
      ticker: h.ticker,
      name: h.name,
      sector,
      evalAmt: Math.round(evalAmt),
      stopPrice: stop,
      riskAmount: riskAmt,
      riskPctOfEval: riskAmt != null && evalAmt > 0 ? Number(((riskAmt / evalAmt) * 100).toFixed(2)) : null,
    });
  }

  const sectorConcentration = [...sectorMap.entries()]
    .map(([sector, amt]) => ({
      sector,
      amount: Math.round(amt),
      weightPct: totalEval > 0 ? Number(((amt / totalEval) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.weightPct - a.weightPct);

  const maxSectorWeight = sectorConcentration[0]?.weightPct ?? 0;
  const baseCapital = totalEquity && totalEquity > 0 ? totalEquity : totalEval;
  const portfolioRiskPct = baseCapital > 0 ? Number(((totalRiskAmount / baseCapital) * 100).toFixed(2)) : 0;

  let riskLevel = "LOW";
  if (portfolioRiskPct >= 8 || maxSectorWeight >= 50) riskLevel = "HIGH";
  else if (portfolioRiskPct >= 4 || maxSectorWeight >= 35) riskLevel = "MODERATE";

  return {
    totalCost: Math.round(totalCost),
    totalEval: Math.round(totalEval),
    totalRiskAmount: Math.round(totalRiskAmount),
    portfolioRiskPct,
    riskLevel,
    sectorConcentration,
    maxSectorWeight,
    perStock,
  };
}

/**
 * ⑤ AI 심층 진단 이력 저장 및 이전 vs 현재 판단 변경사항 비교 (승인 없이 손절가·목표가 자동 변경 금지)
 */
export function appendDiagnosisAndCompare(holding, newDiag) {
  if (!newDiag || !newDiag.analyzedAt || !newDiag.primaryStatus) {
    throw new Error("INVALID_DIAGNOSIS: analyzedAt과 primaryStatus가 필요합니다.");
  }
  const history = [...(holding.diagnosisHistory || [])];
  const prev = history.length > 0 ? history[history.length - 1] : null;

  const diff = prev
    ? {
        prevDate: prev.analyzedAt,
        curDate: newDiag.analyzedAt,
        statusChanged: prev.primaryStatus !== newDiag.primaryStatus,
        prevStatus: prev.primaryStatus,
        curStatus: newDiag.primaryStatus,
        scenarioChanged: prev.scenarioValidity !== newDiag.scenarioValidity,
        stopProposalChanged: (prev.proposedStop ?? null) !== (newDiag.proposedStop ?? null),
        changeReason: newDiag.changeReason || "신규 일봉·시장 데이터 반영",
      }
    : {
        prevDate: null,
        curDate: newDiag.analyzedAt,
        statusChanged: false,
        prevStatus: null,
        curStatus: newDiag.primaryStatus,
        changeReason: "최초 AI 심층 진단",
      };

  const entry = {
    ...newDiag,
    diffFromPrev: diff,
  };
  history.push(entry);

  // 보유내역의 손절가/목표가는 절대 자동 수정하지 않고 그대로 보존
  return {
    ...holding,
    diagnosisHistory: history,
  };
}

/**
 * 4.1~4.2 최초 매수 근거 불변 보존 + 변경 이력 추가
 */
export function recordThesisChange(holding, newThesisText, reason) {
  const initialThesis = holding.initialThesis ?? holding.memo ?? "";
  const history = [...(holding.thesisHistory || [])];
  history.push({
    changedAt: new Date().toISOString().slice(0, 10),
    previousText: history.length > 0 ? history[history.length - 1].newText : initialThesis,
    newText: newThesisText,
    reason: reason || "보유 중 시나리오 업데이트",
  });
  return {
    ...holding,
    initialThesis, // 최초 작성 근거는 절대 덮어쓰지 않음
    thesisHistory: history,
  };
}

/**
 * 4.3 매매 결과(수익/손실)와 의사결정 품질(과정) 분리 검증
 */
export function createJournalReviewRecord(trade, review) {
  const outcome = trade.pnl > 0 ? "PROFIT" : trade.pnl < 0 ? "LOSS" : "BREAKEVEN";
  const allowedQuality = new Set(["GOOD_PROCESS", "BAD_PROCESS", "MIXED", "UNREVIEWED"]);
  const decisionQuality = allowedQuality.has(review?.decisionQuality) ? review.decisionQuality : "UNREVIEWED";

  return {
    ...trade,
    outcome,
    decisionQuality,
    // 수익=좋은과정, 손실=나쁜과정으로 자동 연결하지 않음 (분리 평가)
    outcomeVsProcessMatrix: `${outcome}__${decisionQuality}`,
    review: {
      entryValidity: review?.entryValidity || "",
      actualDrivers: review?.actualDrivers || "",
      exitValidity: review?.exitValidity || "",
      planAdherence: review?.planAdherence || "UNKNOWN",
      violationTags: Array.isArray(review?.violationTags) ? review.violationTags : [],
      strengths: Array.isArray(review?.strengths) ? review.strengths : [],
      weaknesses: Array.isArray(review?.weaknesses) ? review.weaknesses : [],
      nextAction: review?.nextAction || "",
      hindsightGuardConfirmed: Boolean(review?.hindsightGuardConfirmed),
    },
  };
}

/**
 * 4.4 장기 투자 역량 개선 집계 및 월별 리포트 (표본 부족 시 판단 유보)
 */
export function analyzeLongTermCompetency(journalList = [], minSample = MIN_COMPETENCY_SAMPLE) {
  const totalTrades = journalList.length;
  const sampleSufficient = totalTrades >= minSample;

  const byStyle = Object.create(null);
  const byPattern = Object.create(null);
  const violationCounts = Object.create(null);
  const matrixCounts = {
    PROFIT__GOOD_PROCESS: 0,
    PROFIT__BAD_PROCESS: 0,
    LOSS__GOOD_PROCESS: 0,
    LOSS__BAD_PROCESS: 0,
    BREAKEVEN__GOOD_PROCESS: 0,
    BREAKEVEN__BAD_PROCESS: 0,
  };

  for (const j of journalList) {
    const st = j.style || "UNKNOWN";
    if (!byStyle[st]) byStyle[st] = { count: 0, wins: 0, totalPnlPct: 0 };
    byStyle[st].count++;
    if (j.pnl > 0) byStyle[st].wins++;
    byStyle[st].totalPnlPct += Number(j.pnlPct || 0);

    const pat = j.pattern || "UNSPECIFIED";
    if (!byPattern[pat]) byPattern[pat] = { count: 0, wins: 0, totalPnlPct: 0 };
    byPattern[pat].count++;
    if (j.pnl > 0) byPattern[pat].wins++;
    byPattern[pat].totalPnlPct += Number(j.pnlPct || 0);

    for (const tag of j.review?.violationTags || []) {
      violationCounts[tag] = (violationCounts[tag] || 0) + 1;
    }
    if (j.outcomeVsProcessMatrix && matrixCounts[j.outcomeVsProcessMatrix] !== undefined) {
      matrixCounts[j.outcomeVsProcessMatrix]++;
    }
  }

  const finalizeGroup = (grp) =>
    Object.fromEntries(
      Object.entries(grp).map(([k, v]) => [
        k,
        {
          count: v.count,
          winRatePct: v.count > 0 ? Number(((v.wins / v.count) * 100).toFixed(1)) : 0,
          avgPnlPct: v.count > 0 ? Number((v.totalPnlPct / v.count).toFixed(2)) : 0,
        },
      ])
    );

  return {
    totalTrades,
    minSampleRequired: minSample,
    sampleStatus: sampleSufficient ? "SUFFICIENT" : "INSUFFICIENT_HOLD_JUDGMENT",
    judgmentNote: sampleSufficient
      ? `총 ${totalTrades}건 청산 표본 기준 통계가 산출되었습니다.`
      : `청산 표본 부족(${totalTrades}/${minSample}건)으로 패턴 우위 및 투자 성향 단정을 유보합니다.`,
    byStyle: finalizeGroup(byStyle),
    byPattern: finalizeGroup(byPattern),
    violationCounts,
    matrixCounts,
  };
}
