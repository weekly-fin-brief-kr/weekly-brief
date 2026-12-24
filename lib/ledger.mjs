/**
 * 거래원장(Append-only)·포지션 파생·동적 손절 이력·보유 우선순위·동기화 충돌·마이그레이션 모듈
 * (v6 REQ-H01~H06, T15~T18, T20, T24)
 */

import fs from "node:fs";
import path from "node:path";

/**
 * Append-only 거래원장에서 현재 포지션·실현손익·승률 파생 계산 (T18)
 */
export function derivePortfolioFromLedger(transactions, priceMap = {}) {
  const seenIds = new Set();
  const deduped = [];
  let duplicateIgnored = 0;

  for (const tx of transactions || []) {
    if (!tx || !tx.tradeId) throw new Error("INVALID_TX: tradeId가 누락되었습니다.");
    if (seenIds.has(tx.tradeId)) {
      duplicateIgnored++;
      continue;
    }
    seenIds.add(tx.tradeId);
    deduped.push(tx);
  }

  // 시간순 정렬
  const sorted = [...deduped].sort((a, b) => String(a.executedAt).localeCompare(String(b.executedAt)));

  const positionsByPlan = new Map();
  const closedPositions = [];

  for (const tx of sorted) {
    const key = `${tx.instrumentId}::${tx.planId || "DEFAULT"}`;
    let pos = positionsByPlan.get(key);
    if (!pos) {
      pos = {
        instrumentId: tx.instrumentId,
        name: tx.name || tx.instrumentId,
        planId: tx.planId || "DEFAULT",
        style: tx.style || "MADI",
        qty: 0,
        avgCost: 0,
        totalBuyFees: 0,
        realizedPnl: 0,
        firstBuyAt: null,
        lastExecutedAt: null,
        status: "OPEN",
      };
      positionsByPlan.set(key, pos);
    }

    const fees = Number(tx.fees || 0) + Number(tx.tax || 0);
    if (tx.side === "BUY") {
      if (tx.qty <= 0 || tx.price <= 0) throw new Error(`INVALID_BUY_TX: ${tx.tradeId}`);
      const prevCost = pos.qty * pos.avgCost;
      const newCost = prevCost + tx.qty * tx.price + fees;
      pos.qty += tx.qty;
      pos.avgCost = newCost / pos.qty;
      pos.totalBuyFees += fees;
      if (!pos.firstBuyAt) pos.firstBuyAt = tx.executedAt;
      pos.lastExecutedAt = tx.executedAt;
    } else if (tx.side === "SELL") {
      if (tx.qty <= 0 || tx.price <= 0) throw new Error(`INVALID_SELL_TX: ${tx.tradeId}`);
      if (tx.qty > pos.qty) {
        throw new Error(`OVERSOLD_ERROR: ${tx.instrumentId}(${pos.planId}) 보유수량(${pos.qty}) 초과 매도(${tx.qty})`);
      }
      const proceeds = tx.qty * tx.price - fees;
      const costBasis = tx.qty * pos.avgCost;
      pos.realizedPnl += proceeds - costBasis;
      pos.qty -= tx.qty;
      pos.lastExecutedAt = tx.executedAt;

      if (pos.qty === 0) {
        pos.status = "CLOSED";
        closedPositions.push({
          ...pos,
          realizedPnl: Math.round(pos.realizedPnl),
          closedAt: tx.executedAt,
        });
        positionsByPlan.delete(key);
      }
    }
  }

  const openPositions = [...positionsByPlan.values()].map((p) => {
    const curPrice = priceMap[p.instrumentId]?.price ?? null;
    const unrealizedPnl = curPrice != null ? Math.round((curPrice - p.avgCost) * p.qty) : null;
    const unrealizedPct =
      curPrice != null && p.avgCost > 0 ? Number((((curPrice / p.avgCost) - 1) * 100).toFixed(2)) : null;
    return {
      ...p,
      avgCost: Number(p.avgCost.toFixed(2)),
      realizedPnl: Math.round(p.realizedPnl),
      currentPrice: curPrice,
      unrealizedPnl,
      unrealizedPct,
    };
  });

  const winCount = closedPositions.filter((c) => c.realizedPnl > 0).length;
  const winRatePct =
    closedPositions.length > 0 ? Number(((winCount / closedPositions.length) * 100).toFixed(1)) : null;

  return {
    openPositions,
    closedPositions,
    stats: {
      closedCount: closedPositions.length,
      winCount,
      winRatePct,
      winRateDenominator: "CLOSED_POSITIONS_BY_PLAN_ID",
      duplicateIgnored,
    },
  };
}

/**
 * 동적 손절선 변경 검증 (최초 손절가 immutable, 하향 금지, 승인 전 미적용, 과거 봉 소급 금지 — T17)
 */
export function applyStopRevision(plan, revision, action = "PROPOSE") {
  if (!plan || !plan.initialAbsoluteStop) {
    throw new Error("MISSING_INITIAL_STOP: 최초 절대 기준가가 없습니다.");
  }
  const currentActive = plan.activeStop ?? plan.initialAbsoluteStop;
  if (revision.newStyle && revision.newStyle !== plan.style) {
    throw new Error("STYLE_CHANGE_FORBIDDEN: 진입 후 매매 스타일 중도 변경은 금지됩니다.");
  }
  if (revision.proposedStop < currentActive) {
    throw new Error(`STOP_LOWER_FORBIDDEN: 손절선 하향(${currentActive} -> ${revision.proposedStop})은 금지됩니다.`);
  }

  const nextPlan = {
    ...plan,
    revisions: [...(plan.revisions || [])],
  };

  if (action === "PROPOSE") {
    // 승인 전까지 activeStop 유지!
    nextPlan.pendingStopProposal = {
      proposedStop: revision.proposedStop,
      reason: revision.reason || "",
      waveId: revision.waveId || null,
      proposedAt: revision.timestamp || new Date().toISOString(),
      status: "PENDING_USER_APPROVAL",
    };
    return nextPlan;
  }

  if (action === "APPROVE") {
    const effectiveFromDate = revision.effectiveFromDate || new Date().toISOString().slice(0, 10);
    nextPlan.activeStop = revision.proposedStop;
    nextPlan.activeStopEffectiveFrom = effectiveFromDate;
    nextPlan.pendingStopProposal = null;
    nextPlan.revisions.push({
      prevStop: currentActive,
      newStop: revision.proposedStop,
      reason: revision.reason || "",
      waveId: revision.waveId || null,
      approvedAt: revision.timestamp || new Date().toISOString(),
      effectiveFromDate,
    });
    return nextPlan;
  }

  throw new Error(`UNKNOWN_REVISION_ACTION: ${action}`);
}

/**
 * 특정 거래일(barDate)에 적용되어야 할 유효 손절선 조회 (과거 봉 소급 발동 금지 — T17)
 */
export function getEffectiveStopForDate(plan, barDate) {
  let effective = plan.initialAbsoluteStop;
  for (const rev of plan.revisions || []) {
    if (rev.effectiveFromDate && barDate >= rev.effectiveFromDate) {
      effective = rev.newStop;
    }
  }
  return effective;
}

/**
 * 보유종목 사후 대응 0~6순위 우선순위 판정 (T15, T16, T17)
 * - 절대 손절 이탈 시 AI 반등 탈출/목표 연장 제안이 절대 덮어쓰지 못함
 * - 동일 봉 손절·목표 동시 도달 시 AMBIGUOUS_INTRADAY 보조경고 + 원장 자동 변경 금지
 */
export function evaluateHoldingPriority({ plan, latestBar, dataQuality = "VALID", aiProposal = null }) {
  const warnings = [];

  // 0순위: 데이터 오류 또는 필수 계획 불충분
  if (dataQuality !== "VALID" || !latestBar) {
    return {
      primaryStatus: "DATA_ISSUE",
      warnings: ["시세 데이터 오류/지연으로 신규 판정을 중단했습니다. 기존 유효 주문·위험 한도를 직접 확인하세요."],
      effectiveStop: plan?.activeStop ?? plan?.initialAbsoluteStop ?? null,
      ledgerAutoModified: false,
    };
  }
  if (!plan || !plan.initialAbsoluteStop || !plan.style || !plan.buyPrice) {
    return {
      primaryStatus: "INPUT_REQUIRED",
      warnings: ["필수 보유 등록 정보(매수가·스타일·최초 절대 손절가)가 누락되었습니다."],
      effectiveStop: null,
      ledgerAutoModified: false,
    };
  }

  const barDate = latestBar.tradingDate || latestBar.date;
  // 과거 봉에 승인된 손절선을 소급하지 않고, 해당 봉 기준 유효 손절선 사용 (T17)
  const effectiveStop = getEffectiveStopForDate(plan, barDate);
  const triggerMode = plan.triggerMode || "CLOSE";
  const target1 = plan.firstResistance || plan.targetPrice || null;

  const closeBreachedStop = latestBar.c <= effectiveStop;
  const lowTouchedStop = latestBar.l <= effectiveStop;
  const highTouchedTarget = target1 != null && latestBar.h >= target1;
  const closeReachedTarget = target1 != null && latestBar.c >= target1;

  // 동일 일봉 내 손절·목표 동시 도달 -> 장중 순서 UNKNOWN (T15)
  if (lowTouchedStop && highTouchedTarget) {
    warnings.push({
      code: "AMBIGUOUS_INTRADAY",
      message: "동일 일봉에서 손절가와 목표가가 모두 도달했습니다. 일봉만으로 장중 체결 순서는 UNKNOWN이며 거래원장을 자동 수정하지 않습니다.",
    });
  } else if (lowTouchedStop && !closeBreachedStop) {
    warnings.push({
      code: "INTRADAY_LOW_TOUCHED_STOP",
      message: `장중 저가(${latestBar.l})가 절대 손절가(${effectiveStop})를 터치했으나 종가(${latestBar.c})는 회복했습니다.`,
    });
  }

  // 1순위: 유효한 현행 절대 손절선 이탈 (AI 제안보다 절대 우선 — T16)
  const stopTriggered = triggerMode === "INTRADAY_LOW" ? lowTouchedStop : closeBreachedStop;
  if (stopTriggered) {
    if (aiProposal?.action === "BOUNCE_EXIT" || aiProposal?.action === "EXTEND_TARGET") {
      warnings.push({
        code: "AI_PROPOSAL_OVERRIDDEN_BY_STOP",
        message: "AI의 반등 탈출/목표 연장 제안은 절대 손절 이탈(1순위)을 덮어쓸 수 없어 무시되었습니다.",
      });
    }
    return {
      primaryStatus: "STOP_REVIEW_URGENT",
      warnings,
      effectiveStop,
      ledgerAutoModified: false,
    };
  }

  // 2순위: 시나리오 훼손 / 위험 한도 초과
  if (aiProposal?.scenarioBroken || plan.riskLimitExceeded) {
    return {
      primaryStatus: "SCENARIO_BROKEN",
      warnings,
      effectiveStop,
      ledgerAutoModified: false,
    };
  }

  // 3순위: 장기 횡보 상단 탈출 검토
  if (aiProposal?.action === "BOX_TOP_EXIT_REVIEW") {
    return {
      primaryStatus: "EXIT_REVIEW",
      warnings,
      effectiveStop,
      ledgerAutoModified: false,
    };
  }

  // 4순위: 목표가 도달 / 익절 검토
  if (closeReachedTarget || highTouchedTarget) {
    return {
      primaryStatus: "TARGET_REVIEW",
      warnings,
      effectiveStop,
      ledgerAutoModified: false,
    };
  }

  // 5순위: 손절 상향 제안 (승인 전 activeStop 유지)
  if (plan.pendingStopProposal && plan.pendingStopProposal.proposedStop > effectiveStop && plan.pendingStopProposal.proposedStop < latestBar.c) {
    return {
      primaryStatus: "STOP_RAISE_PROPOSED",
      warnings,
      effectiveStop,
      proposedStop: plan.pendingStopProposal.proposedStop,
      ledgerAutoModified: false,
    };
  }

  // 6순위: 홀딩 검토
  return {
    primaryStatus: "HOLD_REVIEW",
    warnings,
    effectiveStop,
    ledgerAutoModified: false,
  };
}

/**
 * 동기화 revision 충돌 감지 및 중복 거래 방지 (T20)
 */
export function mergeVaultRevisions(currentVault, incomingVault) {
  const curRev = currentVault.revision ?? 0;
  const incBase = incomingVault.baseRevision ?? incomingVault.revision ?? 0;

  if (incBase < curRev) {
    return {
      status: "CONFLICT",
      reason: `구버전(baseRevision=${incBase})으로 최신본(revision=${curRev}) 덮어쓰기가 차단되었습니다.`,
      conflictCopy: {
        savedAt: new Date().toISOString(),
        incomingDeviceId: incomingVault.deviceId || "unknown",
        incomingRevision: incomingVault.revision,
        data: incomingVault,
      },
      mergedVault: currentVault,
    };
  }

  // 거래원장 중복 ID 제거 병합
  const txMap = new Map();
  for (const tx of currentVault.transactions || []) txMap.set(tx.tradeId, tx);
  let added = 0;
  let duplicatesSkipped = 0;
  for (const tx of incomingVault.transactions || []) {
    if (txMap.has(tx.tradeId)) duplicatesSkipped++;
    else {
      txMap.set(tx.tradeId, tx);
      added++;
    }
  }

  return {
    status: "MERGED",
    addedTransactions: added,
    duplicatesSkipped,
    mergedVault: {
      ...currentVault,
      ...incomingVault,
      revision: Math.max(curRev, incomingVault.revision ?? curRev) + 1,
      updatedAt: new Date().toISOString(),
      transactions: [...txMap.values()],
    },
  };
}

/**
 * 원자적 JSON 파일 쓰기 (temp -> rename) (REQ-SEC05, T24)
 */
export function writeAtomicJson(filePath, dataObj) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmpPath, JSON.stringify(dataObj, null, 2), "utf8");
  fs.renameSync(tmpPath, filePath);
}

/**
 * v5 포트폴리오 -> v6 거래원장 무손실 마이그레이션 및 실패 시 자동 복원 (T24)
 */
export function migrateV5PortfolioToV6(v5FilePath, v6FilePath, options = {}) {
  const backupPath = `${v5FilePath}.bak.${Date.now()}`;
  const rawOriginal = fs.readFileSync(v5FilePath, "utf8");
  fs.writeFileSync(backupPath, rawOriginal, "utf8");

  try {
    if (options.simulateFailure) {
      throw new Error("SIMULATED_MIGRATION_FAILURE");
    }
    const v5 = JSON.parse(rawOriginal);
    const transactions = [];
    const plans = [];

    for (const h of v5.holdings || []) {
      const planId = `mig_${h.id || h.ticker}`;
      transactions.push({
        tradeId: `tx_mig_buy_${h.id || h.ticker}`,
        instrumentId: h.ticker,
        name: h.name,
        planId,
        style: h.style === "short" ? "LEGACY_SHORT_ISOLATED" : h.style === "trend" ? "TREND" : "MADI",
        side: "BUY",
        executedAt: h.buyDate || "UNKNOWN",
        price: Number(h.buyPrice),
        qty: Number(h.qty),
        fees: 0,
        tax: 0,
        currency: "KRW",
        source: "V5_MIGRATION_SNAPSHOT",
      });
      plans.push({
        planId,
        instrumentId: h.ticker,
        name: h.name,
        style: h.style === "short" ? "LEGACY_SHORT_ISOLATED" : h.style === "trend" ? "TREND" : "MADI",
        buyPrice: Number(h.buyPrice),
        initialAbsoluteStop: h.stopPrice || null,
        activeStop: h.stopPrice || null,
        targetPrice: h.targetPrice || null,
        memo: h.memo || "",
        revisions: [],
      });
    }

    const v6Vault = {
      schemaVersion: 2,
      revision: 1,
      updatedAt: new Date().toISOString(),
      migratedFrom: "v5",
      transactions,
      plans,
      watchlist: v5.watchlist || [],
      legacyJournal: v5.journal || [],
      aiInsights: v5.aiInsights || {},
    };

    writeAtomicJson(v6FilePath, v6Vault);
    return { ok: true, backupPath, v6FilePath, v6Vault };
  } catch (err) {
    // 실패 시 원본 복원 확인
    fs.writeFileSync(v5FilePath, rawOriginal, "utf8");
    return { ok: false, restored: true, backupPath, error: err.message };
  }
}
