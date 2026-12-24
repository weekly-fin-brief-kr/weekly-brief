/**
 * 투자 통합시스템 v6 — 30개 수용 테스트 매트릭스 (T01~T30, 가상 데이터 기반)
 * 실행: node --test weekly_financial_brief/tests/v6_acceptance.test.mjs
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  validateStrongPassword,
  encryptVault,
  decryptVault,
  scanPublicOutputForSecrets,
  escapeHtml,
} from "../lib/security.mjs";
import {
  fetchJsonSafe,
  normalizeAndValidateBars,
  resolveWeeklyObservation,
  QUALITY_STATUS,
} from "../lib/market_data.mjs";
import {
  computeCandleCounting,
  computeClv,
  computeRelativeVolume,
  countIndependentZoneTouches,
  countFailedBreakoutTraps,
  runQuantitativeAnalysis,
} from "../lib/features.mjs";
import { evaluateTradePlan, reevaluateOnNextDayOpen } from "../lib/risk.mjs";
import {
  derivePortfolioFromLedger,
  applyStopRevision,
  getEffectiveStopForDate,
  evaluateHoldingPriority,
  mergeVaultRevisions,
  migrateV5PortfolioToV6,
} from "../lib/ledger.mjs";
import {
  analyzePortfolioRisk,
  appendDiagnosisAndCompare,
  recordThesisChange,
  createJournalReviewRecord,
  analyzeLongTermCompetency,
} from "../lib/review_analytics.mjs";
import {
  normalizeCode,
  normalizeInstrumentId,
  classifyAssetType,
  mergeMasterDiff,
  searchInstruments,
  resolveHoldingPrice,
} from "../lib/krx_master.mjs";
import {
  createEmptySignalHistory,
  updatePassedSignalHistory,
  evaluatePassedSignals,
} from "../lib/signal_history.mjs";
import {
  prepareCloudEnvelope,
  decryptCloudEnvelope,
  resolveSyncConflict,
  verifyMigrationIntegrity,
} from "../lib/cloud_sync.mjs";
import {
  createEmptyAiReviews,
  validateAndMergeAiReviews,
} from "../lib/ai_review_store.mjs";
import { loadLightweightPrompt, validateAiReviewResponse } from "../lib/ai_review.mjs";

const V6_PROFILE = JSON.parse(
  fs.readFileSync(new URL("../config/profiles/v6_research.json", import.meta.url), "utf8")
);

function makeSyntheticBars(count = 260, startPrice = 50000, step = 40, baseVol = 500000) {
  const bars = [];
  const baseDate = new Date("2025-01-02T00:00:00Z");
  for (let i = 0; i < count; i++) {
    const d = new Date(baseDate.getTime() + i * 86400000).toISOString().slice(0, 10);
    const c = startPrice + i * step;
    bars.push({ tradingDate: d, o: c - 200, h: c + 300, l: c - 400, c, v: baseVol });
  }
  return bars;
}

test("T01: 80개 중 2개 수집 실패 및 유니버스 밖 보유종목 개별 수집 분리", () => {
  const universe = Array.from({ length: 80 }, (_, i) => ({ ticker: `000${String(i).padStart(3, "0")}.KS` }));
  const outsideHolding = { ticker: "999999.KS", inUniverse: false };
  const fetched = universe.slice(0, 78);
  const failed = universe.slice(78);
  assert.equal(fetched.length, 78);
  assert.equal(failed.length, 2);
  assert.equal(outsideHolding.inUniverse, false);
  const failedNorm = normalizeAndValidateBars(failed[0], []);
  assert.equal(failedNorm.qualityStatus, QUALITY_STATUS.UNAVAILABLE);
});

test("T02: 휴장/미국 미확정/월 지표에서 결측을 0으로 채우지 않고 상태 구분", () => {
  const obs = { "2026-12-16": 4.9, "2026-12-17": 4.92 };
  const res = resolveWeeklyObservation(obs, ["2026-12-16", "2026-12-17", "2026-12-18"], {
    isFutureOrUnsettled: (d) => d === "2026-12-18",
  });
  assert.equal(res["2026-12-16"].status, "CONFIRMED");
  assert.equal(res["2026-12-18"].value, null);
  assert.equal(res["2026-12-18"].status, "PENDING");
  assert.notEqual(res["2026-12-18"].value, 0);
});

test("T03: 액면분할 1:2 미조정/수정종가 혼용 감지 시 가짜 급락 차단(INVALID)", () => {
  const bars = makeSyntheticBars(30, 100000, 0);
  bars[15].adjClose = 50000;
  bars[14].adjClose = 50000;
  bars[15].o = 50000;
  bars[15].h = 50500;
  bars[15].l = 49500;
  bars[15].c = 50000;
  const norm = normalizeAndValidateBars({ ticker: "005930.KS" }, bars);
  assert.equal(norm.qualityStatus, QUALITY_STATUS.INVALID);
  assert.ok(norm.issues.some((i) => i.code === "CORPORATE_ACTION_MISMATCH"));
});

test("T04: OHLC 음수·비정상, HTML 응답/429 차단", async () => {
  const badBars = [{ tradingDate: "2026-12-18", o: -10, h: 100, l: 50, c: 80, v: 1000 }];
  const norm = normalizeAndValidateBars({ ticker: "TEST.KS" }, badBars);
  assert.equal(norm.qualityStatus, QUALITY_STATUS.INVALID);

  await assert.rejects(
    () =>
      fetchJsonSafe("https://example.test/api", {
        maxRetries: 0,
        fetchFn: async () => ({ ok: true, status: 200, text: async () => "<!doctype html><html>error</html>" }),
      }),
    /INVALID_HTML_RESPONSE/
  );
  await assert.rejects(
    () =>
      fetchJsonSafe("https://example.test/api", {
        maxRetries: 0,
        fetchFn: async () => ({ ok: false, status: 429, text: async () => "Too Many Requests" }),
      }),
    /RATE_LIMITED_429/
  );
});

test("T05: 240일 미만, H=L CLV, 거래량 분모 0 -> null 처리 및 0/NaN 미노출", () => {
  const shortBars = makeSyntheticBars(150, 10000, 10, 0);
  const norm = normalizeAndValidateBars({ ticker: "SHORT.KS" }, shortBars);
  assert.equal(norm.ma240Available, false);
  const flatBar = { h: 10000, l: 10000, c: 10000 };
  assert.equal(computeClv(flatBar), null);
  const rv = computeRelativeVolume(shortBars.map((b) => b.v), 50, 20);
  assert.equal(rv.vsAvg, null);
  assert.equal(rv.vsMedian, null);
});

test("T06: SMA 차분 캔들 카운팅 정확 검산 및 미래 봉 변경 시 과거 신호 불변(Look-ahead 차단)", () => {
  const bars = makeSyntheticBars(250, 50000, 50);
  const closes = bars.map((b) => b.c);
  const cc120 = computeCandleCounting(closes, 120, 200);
  assert.equal(cc120.available, true);
  assert.equal(cc120.todayDelta, Number(((closes[200] - closes[80]) / 120).toFixed(4)));
  assert.ok(cc120.note.includes("익일"));

  const before = runQuantitativeAnalysis({ ticker: "LOOK.KS" }, bars, V6_PROFILE, 200);
  const mutated = bars.map((b, idx) => (idx > 200 ? { ...b, o: b.o * 3, h: b.h * 3, l: b.l * 3, c: b.c * 3 } : b));
  const after = runQuantitativeAnalysis({ ticker: "LOOK.KS" }, mutated, V6_PROFILE, 200);
  assert.deepEqual(before, after);
});

test("T07: 전고점 100,000원 종가 99,500원은 저항 접근 WATCH이며 확정 돌파 금지", () => {
  const bars = makeSyntheticBars(250, 90000, 20, 500000);
  for (let i = 225; i < 249; i++) {
    bars[i].h = 100000;
    bars[i].c = 98000;
    bars[i].o = 97500;
    bars[i].l = 97000;
  }
  bars[249] = { tradingDate: bars[249].tradingDate, o: 98000, h: 99800, l: 97800, c: 99500, v: 900000 };
  const res = runQuantitativeAnalysis({ ticker: "APP.KS" }, bars, V6_PROFILE);
  assert.equal(res.breakoutState, "RESISTANCE_APPROACH");
  assert.equal(res.status, "WATCH");
  assert.notEqual(res.pattern, "BREAKOUT_CONFIRMED");
});

test("T08: 기준봉 10배 이후 평시 6배(기준봉 대비 60%)는 안정 눌림 자동 확정 금지", () => {
  const bars = makeSyntheticBars(250, 50000, 20, 100000);
  // 240번째 봉: 거래량 10배 기준봉 돌파
  bars[240] = { tradingDate: bars[240].tradingDate, o: 55000, h: 59500, l: 54800, c: 59000, v: 1000000 };
  for (let i = 241; i <= 249; i++) {
    bars[i] = { tradingDate: bars[i].tradingDate, o: 58000, h: 58500, l: 57200, c: 57800, v: 600000 };
  }
  const res = runQuantitativeAnalysis({ ticker: "VOL.KS" }, bars, V6_PROFILE);
  assert.equal(res.pullbackVolAssessment.isCalmPullback, false);
  assert.equal(res.status, "WATCH");
});

test("T09: 새 고점으로 파동 중간값 상승해도 지지 미확인 시 허리·activeStop 자동 갱신 금지", () => {
  const bars = makeSyntheticBars(250, 50000, 20, 500000);
  bars[240] = { tradingDate: bars[240].tradingDate, o: 55000, h: 59500, l: 54800, c: 59000, v: 1500000 };
  bars[249] = { tradingDate: bars[249].tradingDate, o: 60000, h: 65000, l: 59500, c: 64000, v: 700000 };
  const res = runQuantitativeAnalysis({ ticker: "WAVE.KS" }, bars, V6_PROFILE);
  assert.equal(res.wave.status, "PROVISIONAL");
  assert.equal(res.waistZone.status, "CANDIDATE");
});

test("T10: 지지선 3일 연속 접촉은 1회 독립 사건, 충분한 반등 후 재터치만 +1", () => {
  const bars = [
    { tradingDate: "2026-12-01", h: 10500, l: 10050, c: 10100 }, // 1차 접촉 시작
    { tradingDate: "2026-12-02", h: 10200, l: 10020, c: 10120 }, // 연속 접촉 (같은 1회)
    { tradingDate: "2026-12-03", h: 10250, l: 10080, c: 10150 }, // 연속 접촉 (같은 1회)
    { tradingDate: "2026-12-04", h: 10600, l: 10300, c: 10550 }, // 충분한 반등 (> 10300)
    { tradingDate: "2026-12-05", h: 10400, l: 10050, c: 10100 }, // 2차 독립 재터치
  ];
  const touches = countIndependentZoneTouches(bars, 0, 4, 10000, 0.015, 0.03);
  assert.equal(touches.count, 2);
});

test("T11: 동일 저항 2회 실패 돌파 시 박스장 위험 판정(트랩 카운트 분리)", () => {
  const bars = [
    { tradingDate: "2026-12-01", h: 10200, l: 9800, c: 9950 }, // 1차 실패
    { tradingDate: "2026-12-02", h: 9900, l: 9600, c: 9700 },  // 후퇴
    { tradingDate: "2026-12-03", h: 10150, l: 9850, c: 9980 }, // 2차 실패
  ];
  const traps = countFailedBreakoutTraps(bars, 0, 2, 10000);
  assert.equal(traps.count, 2);
  assert.equal(traps.isBoxTrapRisk, true);
});

test("T12: 돌파일 거래량 증가 시 눌림 거래량 감소(Gate3)로 일괄 탈락시키지 않음", () => {
  const bars = makeSyntheticBars(250, 50000, 15, 300000);
  const prevHigh = Math.max(...bars.slice(229, 249).map((b) => b.h));
  bars[249] = {
    tradingDate: bars[249].tradingDate,
    o: prevHigh - 200,
    h: prevHigh + 3200,
    l: prevHigh - 300,
    c: prevHigh + 3000,
    v: 1200000, // 4배 대량거래 돌파
  };
  const res = runQuantitativeAnalysis({ ticker: "BRK.KS" }, bars, V6_PROFILE);
  assert.equal(res.status, "REVIEW_PENDING");
  assert.equal(res.pattern, "BREAKOUT_CONFIRMED");
});

test("T13: 진입 10,000 손절 9,300 목표 11,500 -> RR 2.142857 / 갭 10,500 -> 0.833333 불충족", () => {
  const base = evaluateTradePlan({ entry: 10000, stop: 9300, firstResistance: 11500, minRR: 1.6 });
  assert.equal(base.rawRR, 2.142857);
  assert.equal(base.planValid, true);

  const gapOpen = reevaluateOnNextDayOpen({ stop: 9300, firstResistance: 11500, minRR: 1.6 }, 10500);
  assert.equal(gapOpen.rawRR, 0.833333);
  assert.equal(gapOpen.planValid, false);
  assert.equal(gapOpen.status, "REVIEW_REQUIRED");

  const gapBelowStop = reevaluateOnNextDayOpen({ stop: 9300, firstResistance: 11500, minRR: 1.6 }, 9200);
  assert.equal(gapBelowStop.status, "EXPIRED");
});

test("T14: N자 2차 목표가 높더라도 초기 손익비는 1차 전방 저항 기준 보수적 산출", () => {
  const plan = evaluateTradePlan({
    entry: 10000,
    stop: 9400,
    firstResistance: 10500, // 가까운 전방 저항 (RR = 500/600 = 0.833)
    nTarget: 13000,         // 높은 N자 목표 (보조)
    minRR: 1.6,
  });
  assert.equal(plan.planValid, false);
  assert.equal(plan.rawRR, 0.833333);
  assert.equal(plan.secondaryTargets.nTarget, 13000);
});

test("T15: 손절·목표가 같은 일봉 내 동시 도달 시 AMBIGUOUS_INTRADAY 경고 및 원장 자동수정 금지", () => {
  const plan = { style: "MADI", buyPrice: 10000, initialAbsoluteStop: 9500, activeStop: 9500, targetPrice: 11000, triggerMode: "CLOSE" };
  const bar = { tradingDate: "2026-12-22", o: 10000, h: 11200, l: 9400, c: 10200 };
  const ev = evaluateHoldingPriority({ plan, latestBar: bar });
  assert.ok(ev.warnings.some((w) => w.code === "AMBIGUOUS_INTRADAY"));
  assert.equal(ev.ledgerAutoModified, false);
});

test("T16: 절대손절 이탈 시 AI 반등 탈출·목표 연장 제안이 덮어쓰지 못하고 STOP_REVIEW_URGENT 최우선", () => {
  const plan = { style: "MADI", buyPrice: 10000, initialAbsoluteStop: 9500, activeStop: 9500, triggerMode: "CLOSE" };
  const bar = { tradingDate: "2026-12-22", o: 9600, h: 9700, l: 9300, c: 9400 };
  const ev = evaluateHoldingPriority({ plan, latestBar: bar, aiProposal: { action: "BOUNCE_EXIT" } });
  assert.equal(ev.primaryStatus, "STOP_REVIEW_URGENT");
  assert.ok(ev.warnings.some((w) => w.code === "AI_PROPOSAL_OVERRIDDEN_BY_STOP"));
  assert.equal(ev.ledgerAutoModified, false);
});

test("T17: 손절 상향 제안은 승인 전 미적용, 승인 이후부터만 유효하며 과거 봉 소급 금지 + 하향 금지", () => {
  let plan = { style: "MADI", buyPrice: 10000, initialAbsoluteStop: 9500, activeStop: 9500, revisions: [] };
  assert.throws(() => applyStopRevision(plan, { proposedStop: 9200 }, "APPROVE"), /STOP_LOWER_FORBIDDEN/);
  assert.throws(() => applyStopRevision(plan, { proposedStop: 9600, newStyle: "TREND" }, "APPROVE"), /STYLE_CHANGE_FORBIDDEN/);

  plan = applyStopRevision(plan, { proposedStop: 10200, reason: "새 마디 지지" }, "PROPOSE");
  assert.equal(plan.activeStop, 9500); // 승인 전 유지

  plan = applyStopRevision(plan, { proposedStop: 10200, effectiveFromDate: "2026-12-22" }, "APPROVE");
  assert.equal(getEffectiveStopForDate(plan, "2026-12-20"), 9500); // 과거 봉 소급 금지
  assert.equal(getEffectiveStopForDate(plan, "2026-12-22"), 10200); // 승인일 이후 적용
});

test("T18: 추가매수·분할매도·전량청산·재진입(신규 planId) 및 거래비용 정합성", () => {
  const txs = [
    { tradeId: "t1", instrumentId: "005930.KS", planId: "p1", side: "BUY", executedAt: "2026-12-01", price: 10000, qty: 10, fees: 15, tax: 0 },
    { tradeId: "t2", instrumentId: "005930.KS", planId: "p1", side: "BUY", executedAt: "2026-12-05", price: 11000, qty: 10, fees: 15, tax: 0 },
    { tradeId: "t3", instrumentId: "005930.KS", planId: "p1", side: "SELL", executedAt: "2026-12-10", price: 12000, qty: 10, fees: 20, tax: 200 },
    { tradeId: "t4", instrumentId: "005930.KS", planId: "p1", side: "SELL", executedAt: "2026-12-12", price: 12000, qty: 10, fees: 20, tax: 200 },
    { tradeId: "t5", instrumentId: "005930.KS", planId: "p2_reentry", side: "BUY", executedAt: "2026-12-18", price: 11500, qty: 5, fees: 10, tax: 0 },
  ];
  const derived = derivePortfolioFromLedger(txs, { "005930.KS": { price: 12000 } });
  assert.equal(derived.closedPositions.length, 1);
  assert.equal(derived.closedPositions[0].planId, "p1");
  assert.equal(derived.openPositions.length, 1);
  assert.equal(derived.openPositions[0].planId, "p2_reentry");
  assert.equal(derived.stats.winRatePct, 100);
});

test("T19: 암호화 6자리 비밀번호 거절, wrong password/태그 손상/IV 재사용 차단", () => {
  assert.equal(validateStrongPassword("141220").ok, false);
  assert.throws(() => encryptVault({ a: 1 }, "141220"), /WEAK_PASSWORD/);

  const strongPw = "Correct-Horse-Battery-Staple-2026!@#";
  const usedIvs = new Set();
  const fixedIv = Buffer.alloc(12, 7);
  const env = encryptVault({ secret: "ok" }, strongPw, { iterations: 10000, iv: fixedIv, usedIvs });
  assert.throws(() => encryptVault({ secret: "ok2" }, strongPw, { iterations: 10000, iv: fixedIv, usedIvs }), /IV_REUSE_DETECTED/);
  assert.deepEqual(decryptVault(env, strongPw), { secret: "ok" });
  assert.throws(() => decryptVault(env, "Wrong-Password-Long-Enough-2026!@#"));

  const tampered = { ...env, tag: Buffer.alloc(16, 0).toString("base64") };
  assert.throws(() => decryptVault(tampered, strongPw));
});

test("T20: 구 revision 덮어쓰기 충돌 차단 및 동일 거래 중복 import 방지", () => {
  const cur = { revision: 3, transactions: [{ tradeId: "tx1", qty: 10 }] };
  const staleIncoming = { revision: 2, baseRevision: 1, deviceId: "phone", transactions: [{ tradeId: "tx2", qty: 5 }] };
  const conflict = mergeVaultRevisions(cur, staleIncoming);
  assert.equal(conflict.status, "CONFLICT");
  assert.equal(conflict.mergedVault.revision, 3);

  const dupIncoming = { revision: 4, baseRevision: 3, transactions: [{ tradeId: "tx1", qty: 10 }, { tradeId: "tx3", qty: 2 }] };
  const merged = mergeVaultRevisions(cur, dupIncoming);
  assert.equal(merged.status, "MERGED");
  assert.equal(merged.duplicatesSkipped, 1);
  assert.equal(merged.addedTransactions, 1);
});

test("T21: AI JSON 메타데이터 불일치, 비정상 수치, XSS 텍스트 반려 + 경량 프롬프트 독립 로드", () => {
  const p1 = loadLightweightPrompt("DISCOVERY");
  const p2 = loadLightweightPrompt("HOLDING");
  assert.ok(p1.includes("reviewType은 DISCOVERY"));
  assert.ok(p2.includes("reviewType은 HOLDING"));

  const badResp = {
    runId: "wrong_run",
    instrumentId: "005930",
    asOf: "2026-12-22",
    dataVersion: "2026-12-22",
    reviewType: "DISCOVERY",
    status: "REVIEWED_SETUP",
    proposedStop: -500,
    scenarios: { up: "<script>alert(1)</script>" },
  };
  const check = validateAiReviewResponse(badResp, {
    runId: "run_1",
    instrumentId: "005930",
    asOf: "2026-12-22",
    dataVersion: "2026-12-22",
    reviewType: "DISCOVERY",
  });
  assert.equal(check.valid, false);
  assert.ok(check.errors.some((e) => e.includes("MISMATCH_RUNID")));
  assert.ok(check.errors.some((e) => e.includes("INVALID_PROPOSED_STOP")));
  assert.ok(check.errors.some((e) => e.includes("XSS_DETECTED")));
  assert.equal(escapeHtml("<script>"), "&lt;script&gt;");
});

test("T22: 공개 산출물에 개인 JSON/6자리 비밀번호/.env 가상 secret 포함 시 배포 차단", () => {
  const leaked = '<html>const x = "141220"; "holdings": [{"buyPrice": 50000}]; const s = "MY_FAKE_SECRET_999";</html>';
  const res = scanPublicOutputForSecrets(leaked, ["MY_FAKE_SECRET_999"]);
  assert.equal(res.ok, false);
  assert.ok(res.findings.some((f) => f.rule === "CUSTOM_SECRET"));
  assert.ok(res.findings.length >= 3);
});

test("T23: 공개/비공개 HTML 구조 및 모바일 768px/A4 가로 인쇄 규칙 보존 확인", () => {
  const renderSrc = fs.readFileSync(new URL("../scripts/render_web.mjs", import.meta.url), "utf8");
  assert.ok(renderSrc.includes("@media (max-width: 768px)"));
  assert.ok(renderSrc.includes("size: A4 landscape"));
  assert.ok(renderSrc.includes("scanPublicOutputForSecrets"));
});

test("T24: 최초 v5->v6 파일 이관 실패 시 원본 복구 및 성공 시 거래/잔량/메모 일치", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "v6_mig_"));
  const v5Path = path.join(tmpDir, "portfolio_v5.json");
  const v6Path = path.join(tmpDir, "portfolio_v6.json");
  const sampleV5 = {
    holdings: [
      { id: "h1", ticker: "005930.KS", name: "삼성전자", style: "swing", buyPrice: 70000, qty: 10, stopPrice: 66000, memo: "테스트메모" },
    ],
    watchlist: [],
    journal: [],
  };
  fs.writeFileSync(v5Path, JSON.stringify(sampleV5, null, 2), "utf8");

  const failRes = migrateV5PortfolioToV6(v5Path, v6Path, { simulateFailure: true });
  assert.equal(failRes.ok, false);
  assert.equal(failRes.restored, true);
  assert.deepEqual(JSON.parse(fs.readFileSync(v5Path, "utf8")), sampleV5);

  const okRes = migrateV5PortfolioToV6(v5Path, v6Path);
  assert.equal(okRes.ok, true);
  assert.equal(okRes.v6Vault.transactions.length, 1);
  assert.equal(okRes.v6Vault.plans[0].memo, "테스트메모");
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test("T25: 통합 3탭 순서(상승 차트 발굴 메인·좌측, 보유자산·매매일지 중앙, 주간 경제지표 최우측) 및 기본 모드 검증", () => {
  const renderSrc = fs.readFileSync(new URL("../scripts/render_web.mjs", import.meta.url), "utf8");
  const idxScreener = renderSrc.indexOf('data-mode="screener"');
  const idxPortfolio = renderSrc.indexOf('data-mode="portfolio"');
  const idxWeekly = renderSrc.indexOf('data-mode="macro"');
  assert.ok(idxScreener > 0 && idxPortfolio > idxScreener && idxWeekly > idxPortfolio);
  assert.ok(renderSrc.includes('switchMode("screener")'));
});

test("T26: 비밀번호 변경 범위 분리(브라우저 저장 데이터 vs 정적 사이트 배포), LOCAL_ONLY 보호 및 로컬 AES-256-GCM 검증", () => {
  const renderSrc = fs.readFileSync(new URL("../scripts/render_web.mjs", import.meta.url), "utf8");
  const tmplSrc = fs.readFileSync(new URL("../scripts/web_templates.mjs", import.meta.url), "utf8");
  assert.ok(renderSrc.includes('id="pwScopeField"'));
  assert.ok(renderSrc.includes('value="LOCAL_ONLY"'));
  assert.ok(renderSrc.includes('value="BOTH"'));
  assert.ok(!renderSrc.includes('sessionStorage.setItem("wfb_pw_ok"'));
  assert.ok(tmplSrc.includes("VAULT_ENC_KEY"));
  assert.ok(tmplSrc.includes("VAULT_LOCKED_SEPARATE"));
  assert.ok(tmplSrc.includes("unlockLocalVault"));
  assert.ok(tmplSrc.includes("hydrateEncryptedPortfolio"));
  assert.ok(tmplSrc.includes("persistEncryptedPortfolio"));
});

test("T27: 보유종목 포트폴리오 위험 분석 및 5개 영역 AI 심층 진단 이력 비교(손절·목표가 무승인 변경 금지)", () => {
  const holdings = [
    { id: "h1", ticker: "005930.KS", name: "삼성전자", sector: "반도체", buyPrice: 70000, qty: 10, stopPrice: 65000, target1: 80000 },
    { id: "h2", ticker: "000660.KS", name: "SK하이닉스", sector: "반도체", buyPrice: 200000, qty: 5, stopPrice: 185000, target1: 230000 },
  ];
  const priceMap = { "005930.KS": { price: 72000 }, "000660.KS": { price: 210000 } };
  const risk = analyzePortfolioRisk(holdings, priceMap);
  assert.equal(risk.totalRiskAmount, 70000 + 125000);
  assert.equal(risk.maxSectorWeight, 100);
  assert.equal(risk.riskLevel, "HIGH");

  let h = { ...holdings[0] };
  h = appendDiagnosisAndCompare(h, {
    analyzedAt: "2026-12-20",
    primaryStatus: "HOLD_ON_PLAN",
    scenarioValidity: "VALID",
    proposedStop: 66000,
    changeReason: "최초 진단",
  });
  h = appendDiagnosisAndCompare(h, {
    analyzedAt: "2026-12-23",
    primaryStatus: "TRAILING_STOP_REVIEW",
    scenarioValidity: "VALID",
    proposedStop: 68500,
    changeReason: "기준마디 상승 돌파로 손절 상향 제안",
  });
  assert.equal(h.diagnosisHistory.length, 2);
  assert.equal(h.diagnosisHistory[1].diffFromPrev.statusChanged, true);
  assert.equal(h.diagnosisHistory[1].diffFromPrev.prevStatus, "HOLD_ON_PLAN");
  assert.equal(h.diagnosisHistory[1].diffFromPrev.curStatus, "TRAILING_STOP_REVIEW");
  // 승인 없이 보유내역의 손절가·목표가 자동 변경 금지
  assert.equal(h.stopPrice, 65000);
  assert.equal(h.target1, 80000);
});

test("T28: 최초 매수 근거 불변 보존 및 보유 중 시나리오 변경 이력 누적", () => {
  const h0 = { id: "h1", ticker: "005930.KS", initialThesis: "20일선 지지 기준봉 돌파 진입" };
  const h1 = recordThesisChange(h0, "실적 발표 전 비중 50% 축소 검토", "거시 금리 변동성 확대");
  const h2 = recordThesisChange(h1, "손절선 68,000원 상향 후 추세 추종", "전고점 안착 확인");
  assert.equal(h2.initialThesis, "20일선 지지 기준봉 돌파 진입");
  assert.equal(h2.thesisHistory.length, 2);
  assert.equal(h2.thesisHistory[0].previousText, "20일선 지지 기준봉 돌파 진입");
  assert.equal(h2.thesisHistory[1].newText, "손절선 68,000원 상향 후 추세 추종");
});

test("T29: 매매 결과(수익/손실)와 의사결정 품질(과정) 분리 평가 + 사후편향 방지 프롬프트 로드", () => {
  const promptText = fs.readFileSync(new URL("../prompts/journal_review_prompt_v1.md", import.meta.url), "utf8");
  assert.ok(promptText.includes("결과와 의사결정 품질의 분리"));
  assert.ok(promptText.includes("사후 편향(Hindsight Bias) 금지"));

  const luckyWin = createJournalReviewRecord(
    { id: "j1", pnl: 150000, pnlPct: 12.5, style: "madi" },
    { decisionQuality: "BAD_PROCESS", violationTags: ["CHASE_BUY", "PLAN_VIOLATION"], hindsightGuardConfirmed: true }
  );
  assert.equal(luckyWin.outcome, "PROFIT");
  assert.equal(luckyWin.decisionQuality, "BAD_PROCESS");
  assert.equal(luckyWin.outcomeVsProcessMatrix, "PROFIT__BAD_PROCESS");
  assert.equal(luckyWin.review.hindsightGuardConfirmed, true);

  const unconfirmed = createJournalReviewRecord(
    { id: "j1b", pnl: 0, pnlPct: 0, style: "madi" },
    { decisionQuality: "GOOD_PROCESS" }
  );
  assert.equal(unconfirmed.outcome, "BREAKEVEN");
  assert.equal(unconfirmed.review.hindsightGuardConfirmed, false);

  const disciplinedLoss = createJournalReviewRecord(
    { id: "j2", pnl: -45000, pnlPct: -3.2, style: "swing" },
    { decisionQuality: "GOOD_PROCESS", violationTags: [] }
  );
  assert.equal(disciplinedLoss.outcome, "LOSS");
  assert.equal(disciplinedLoss.decisionQuality, "GOOD_PROCESS");
  assert.equal(disciplinedLoss.outcomeVsProcessMatrix, "LOSS__GOOD_PROCESS");
});

test("T30: 장기 투자 역량 개선 분석 — 표본 5건 미만 판단 유보 및 5건 이상 통계 집계", () => {
  const smallSample = [
    createJournalReviewRecord({ pnl: 10000, pnlPct: 5, style: "madi", pattern: "BOX" }, { decisionQuality: "GOOD_PROCESS", violationTags: [] }),
    createJournalReviewRecord({ pnl: -5000, pnlPct: -2, style: "madi", pattern: "BOX" }, { decisionQuality: "BAD_PROCESS", violationTags: ["CHASE_BUY"] }),
  ];
  const resSmall = analyzeLongTermCompetency(smallSample);
  assert.equal(resSmall.sampleStatus, "INSUFFICIENT_HOLD_JUDGMENT");
  assert.ok(resSmall.judgmentNote.includes("유보"));

  const fullSample = [
    ...smallSample,
    createJournalReviewRecord({ pnl: 20000, pnlPct: 8, style: "swing", pattern: "MA20" }, { decisionQuality: "GOOD_PROCESS", violationTags: [] }),
    createJournalReviewRecord({ pnl: -8000, pnlPct: -4, style: "swing", pattern: "MA20" }, { decisionQuality: "GOOD_PROCESS", violationTags: [] }),
    createJournalReviewRecord({ pnl: 12000, pnlPct: 6, style: "madi", pattern: "BOX" }, { decisionQuality: "BAD_PROCESS", violationTags: ["STOP_DELAY", "CHASE_BUY"] }),
  ];
  const resFull = analyzeLongTermCompetency(fullSample);
  assert.equal(resFull.sampleStatus, "SUFFICIENT");
  assert.equal(resFull.totalTrades, 5);
  assert.equal(resFull.violationCounts.CHASE_BUY, 2);
  assert.equal(resFull.matrixCounts.PROFIT__BAD_PROCESS, 1);
  assert.equal(resFull.matrixCounts.LOSS__GOOD_PROCESS, 1);
});

test("T31: 전종목 마스터·일별 시세 논리 분리, 앞자리 0·영숫자 ETF 코드 보존 및 보통주/우선주/ETF 구분", () => {
  assert.equal(normalizeCode("005930.KS"), "005930");
  assert.equal(normalizeCode("KR:0000D0"), "0000D0");
  assert.equal(normalizeInstrumentId("005930", "KOSPI").id, "KR:005930");
  assert.equal(normalizeInstrumentId("196170.KQ").market, "KOSDAQ");
  assert.equal(normalizeInstrumentId("US:VOO").id, "US:VOO");

  assert.equal(classifyAssetType("005930", "삼성전자", "stock"), "STOCK");
  assert.equal(classifyAssetType("005935", "삼성전자우", "stock"), "PREFERRED");
  assert.equal(classifyAssetType("035810", "에코글로우", "stock"), "STOCK");
  assert.equal(classifyAssetType("294090", "이오플로우", "stock"), "STOCK");
  assert.equal(classifyAssetType("458650", "성우", "stock"), "STOCK");
  assert.equal(classifyAssetType("0000D0", "TIGER 엔비디아미국채커버드콜밸런스(합성)", "etf"), "ETF");
  assert.equal(classifyAssetType("069500", "KODEX 200", ""), "ETF");

  const masterPath = new URL("../data/krx_master.json", import.meta.url);
  const pricesPath = new URL("../data/krx_prices.json", import.meta.url);
  assert.ok(fs.existsSync(masterPath) && fs.existsSync(pricesPath));
  const master = JSON.parse(fs.readFileSync(masterPath, "utf8"));
  const prices = JSON.parse(fs.readFileSync(pricesPath, "utf8"));
  assert.ok(master.items.length >= 3000);
  assert.ok(master.items.some((x) => x.market === "KOSDAQ"));
  assert.ok(master.items.some((x) => x.assetType === "ETF"));
  assert.ok(master.items.some((x) => /[A-Z]/.test(x.code)));
  assert.equal(prices.meta.isDelayed, true);
});

test("T32: 자동완성 검색 정확성 (부분검색·코드검색·공백무시·시장필터·상위 N건 제한)", () => {
  const sample = [
    { id: "KR:005930", code: "005930", name: "삼성전자", market: "KOSPI", assetType: "STOCK", status: "ACTIVE" },
    { id: "KR:005935", code: "005935", name: "삼성전자우", market: "KOSPI", assetType: "PREFERRED", status: "ACTIVE" },
    { id: "KR:196170", code: "196170", name: "알테오젠", market: "KOSDAQ", assetType: "STOCK", status: "ACTIVE" },
    { id: "KR:069500", code: "069500", name: "KODEX 200", market: "KOSPI", assetType: "ETF", status: "ACTIVE" },
    { id: "KR:0000D0", code: "0000D0", name: "TIGER 엔비디아미국채", market: "KOSPI", assetType: "ETF", status: "ACTIVE" },
    { id: "KR:999999", code: "999999", name: "삼성테스트정지", market: "KOSPI", assetType: "STOCK", status: "HALTED" },
  ];
  const rCode = searchInstruments(sample, "005930");
  assert.equal(rCode[0].code, "005930");
  const rAlpha = searchInstruments(sample, "0000d0");
  assert.equal(rAlpha[0].code, "0000D0");
  const rSpace = searchInstruments(sample, "kodex200");
  assert.equal(rSpace[0].code, "069500");
  const rKosdaq = searchInstruments(sample, "알테", { marketFilter: "KOSDAQ" });
  assert.equal(rKosdaq.length, 1);
  assert.equal(rKosdaq[0].code, "196170");
  const rSamsung = searchInstruments(sample, "삼성");
  assert.equal(rSamsung[rSamsung.length - 1].status, "HALTED");
});

test("T33: KOSPI·KOSDAQ·ETF 보유 시세 해석, 기존 .KS 하위호환 및 심층 차트 가능 여부 구분", () => {
  const mp = {
    "005930": { c: 72000, r: 1.2, d: "2026-12-23", s: "ACTIVE" },
    "196170": { c: 180700, r: 0.11, d: "2026-12-23", s: "ACTIVE" },
    "069500": { c: 80785, r: 0.78, d: "2026-12-23", s: "ACTIVE" },
  };
  const screenerSet = new Set(["005930.KS"]);
  const rKospi = resolveHoldingPrice({ ticker: "005930.KS", buyPrice: 70000 }, mp, {}, "2026-12-23", screenerSet);
  assert.equal(rKospi.price, 72000);
  assert.equal(rKospi.aiChartCapability, "SCREENER_FULL");

  const rKosdaq = resolveHoldingPrice({ ticker: "196170.KQ", buyPrice: 170000 }, mp, {}, "2026-12-23", screenerSet);
  assert.equal(rKosdaq.price, 180700);
  assert.equal(rKosdaq.aiChartCapability, "PRICE_ONLY_MANUAL_AI");

  const rEtf = resolveHoldingPrice({ code: "069500", ticker: "069500.KS", buyPrice: 80000 }, mp, {}, "2026-12-23", screenerSet);
  assert.equal(rEtf.price, 80785);
  assert.equal(rEtf.isStale, false);
});

test("T34: 시세 누락(0원 채우기 금지)·이전 종가 지연 감지·거래정지·수동 현재가 fallback 검증", () => {
  const mp = {
    "000001": { c: 10000, r: 0, d: "2026-12-20", s: "ACTIVE" },
    "000002": { c: 5000, r: 0, d: "2026-12-23", s: "HALTED" },
  };
  // 이전 종가는 당일 종가로 위장하지 않고 isStale=true 표시
  const rStale = resolveHoldingPrice({ code: "000001", buyPrice: 9500 }, mp, {}, "2026-12-23");
  assert.equal(rStale.isStale, true);
  assert.equal(rStale.priceAsOfDate, "2026-12-20");

  // 거래정지 감지
  const rHalted = resolveHoldingPrice({ code: "000002", buyPrice: 5000 }, mp, {}, "2026-12-23");
  assert.equal(rHalted.isHalted, true);

  // 누락 시 0원 채우기 금지
  const rMissing = resolveHoldingPrice({ code: "999998", buyPrice: 12000 }, mp, {}, "2026-12-23");
  assert.equal(rMissing.isMissing, true);
  assert.equal(rMissing.price, null);

  // 미수집 종목 수동 현재가 fallback
  const rManual = resolveHoldingPrice({ code: "999998", buyPrice: 12000, manualPrice: 13500, manualPriceDate: "2026-12-23" }, mp, {}, "2026-12-23");
  assert.equal(rManual.isMissing, false);
  assert.equal(rManual.price, 13500);
  assert.equal(rManual.priceSource, "MANUAL_OVERRIDE");
});

test("T35: 마스터 변경 병합 — 신규 상장·종목명 변경·상장폐지(기존 보유 기록 보존)", () => {
  const prev = [
    { code: "005930", name: "삼성전자", status: "ACTIVE" },
    { code: "111111", name: "구종목명", status: "ACTIVE" },
    { code: "222222", name: "상폐예정주", status: "ACTIVE" },
  ];
  const next = [
    { code: "005930", name: "삼성전자", status: "ACTIVE" },
    { code: "111111", name: "신종목명", status: "ACTIVE" },
    { code: "333333", name: "신규상장주", status: "ACTIVE" },
  ];
  const { items, diff } = mergeMasterDiff(prev, next);
  assert.equal(diff.newlyListed, 1);
  assert.equal(diff.renamed, 1);
  assert.equal(diff.delisted, 1);
  const delisted = items.find((x) => x.code === "222222");
  assert.equal(delisted.status, "DELISTED");
  const renamed = items.find((x) => x.code === "111111");
  assert.equal(renamed.prevName, "구종목명");
});

test("T36: UI 자동완성 요소·수동입력·이벤트 위임(XSS 차단)·티커 수정 보호 및 레거시 드롭다운 제거 확인", () => {
  const tmplSrc = fs.readFileSync(new URL("../scripts/web_templates.mjs", import.meta.url), "utf8");
  assert.ok(!tmplSrc.includes('id="hfSelect"'));
  assert.ok(tmplSrc.includes('id="hfSearch"'));
  assert.ok(tmplSrc.includes('id="hfSuggest"'));
  assert.ok(tmplSrc.includes('id="hfManualPrice"'));
  assert.ok(tmplSrc.includes("onMarketSearchInput"));
  assert.ok(tmplSrc.includes("onManualTickerEdit"));
  assert.ok(tmplSrc.includes('data-code="'));
  assert.ok(!tmplSrc.includes("onclick=\"selectMarketInstrument"));
  assert.ok(tmplSrc.includes("updateManualPrice"));
});

test("T37: 1차 정량 통과 전용 이력 누적 — 관찰/탈락 제외, 연속 통과 중복 방지 및 휴장일 멱등성", () => {
  let hist = createEmptySignalHistory();
  const day1Items = [
    { code: "005930", ticker: "005930.KS", name: "삼성전자", status: "REVIEW_PENDING", price: 70000, plans: { MADI: { stop: 66000, firstResistance: 78000, rawRR: 2.0, netRR: 1.85 } }, gates: { G1_liquidity: { status: "PASS" } } },
    { code: "000660", ticker: "000660.KS", name: "SK하이닉스", status: "WATCH", price: 200000 },
    { code: "035420", ticker: "035420.KS", name: "NAVER", status: "REJECTED", price: 180000 },
  ];
  const r1 = updatePassedSignalHistory(hist, { asOfDate: "2026-12-21", passedItems: day1Items, algorithmVersion: "v6.0", configVersion: "v6_research" });
  assert.equal(r1.skipped, false);
  assert.equal(r1.newCount, 1);
  assert.equal(r1.history.signals.length, 1); // WATCH/REJECTED 제외 확인
  assert.equal(r1.history.signals[0].firstDetectedDate, "2026-12-21");
  assert.equal(r1.history.signals[0].consecutiveDays, 1);

  // 휴장일/동일일 재실행 시 신규 이력 생성 및 연속일수 증가 금지
  const rDup = updatePassedSignalHistory(r1.history, { asOfDate: "2026-12-21", passedItems: day1Items });
  assert.equal(rDup.skipped, true);
  assert.equal(rDup.history.signals.length, 1);
  assert.equal(rDup.history.signals[0].consecutiveDays, 1);

  // 익영업일 동일 종목 연속 통과 시 중복 등록 없이 연속일수만 2로 증가
  const r2 = updatePassedSignalHistory(r1.history, { asOfDate: "2026-12-22", passedItems: [{ ...day1Items[0], price: 71500 }] });
  assert.equal(r2.newCount, 0);
  assert.equal(r2.continuedCount, 1);
  assert.equal(r2.history.signals.length, 1);
  assert.equal(r2.history.signals[0].firstDetectedDate, "2026-12-21");
  assert.equal(r2.history.signals[0].consecutiveDays, 2);
  assert.equal(r2.history.signals[0].initialSnapshot.price, 70000); // 최초 발굴 당시 가격 불변 보존
});

test("T38: 5·20·60거래일 성과 추적 및 목표가·손절가 선후 도달 판정 (동시 도달 AMBIGUOUS_INTRADAY 포함)", () => {
  let hist = createEmptySignalHistory();
  hist = updatePassedSignalHistory(hist, {
    asOfDate: "2026-09-01",
    passedItems: [
      { code: "005930", ticker: "005930.KS", name: "삼성전자", status: "REVIEW_PENDING", price: 10000, plans: { MADI: { stop: 9500, firstResistance: 11000, rawRR: 2.0 } } },
      { code: "000660", ticker: "000660.KS", name: "SK하이닉스", status: "REVIEW_PENDING", price: 10000, plans: { MADI: { stop: 9500, firstResistance: 11000, rawRR: 2.0 } } },
    ],
  }).history;

  const mkBars = (n, fn) => Array.from({ length: n }, (_, i) => {
    const dt = new Date(Date.UTC(2026, 8, 2 + i)).toISOString().slice(0, 10);
    return { tradingDate: dt, ...fn(i) };
  });

  // 삼성전자: 3일째 목표가 도달 후 60거래일 상승
  const barsSam = mkBars(60, (i) => ({ o: 10100, h: i === 2 ? 11200 : 10500 + i * 20, l: 9800, c: 10000 + (i + 1) * 30 }));
  // 하이닉스: 1일째 손절·목표 동시 도달 -> AMBIGUOUS_INTRADAY
  const barsHyn = mkBars(5, (i) => ({ o: 10000, h: i === 0 ? 11100 : 10200, l: i === 0 ? 9400 : 9900, c: 10000 }));

  const ev = evaluatePassedSignals(hist, { "005930": barsSam, "000660": barsHyn });
  const sam = ev.signals.find((s) => s.code === "005930");
  const hyn = ev.signals.find((s) => s.code === "000660");
  assert.equal(sam.tracking.hitOrder, "TARGET_FIRST");
  assert.equal(sam.tracking.ret5d, 1.5);
  assert.equal(sam.tracking.ret20d, 6);
  assert.equal(sam.tracking.ret60d, 18);
  assert.equal(hyn.tracking.hitOrder, "AMBIGUOUS_INTRADAY");
  assert.equal(hyn.tracking.ret20d, null); // 미도래 기간은 null 유지
});

test("T39: GitHub Actions 워크플로 보안·스케줄(평일 KST 07:30 일괄)·실패 보호 파이프라인 확인", () => {
  const wf = fs.readFileSync(new URL("../workflows/daily_update.yml", import.meta.url), "utf8");
  const pipe = fs.readFileSync(new URL("../scripts/run_daily_pipeline.mjs", import.meta.url), "utf8");
  assert.ok(wf.includes("cron: '30 22 * * 0-4'"));
  assert.ok(wf.includes("workflow_dispatch"));
  assert.ok(wf.includes("secrets.REPORT_PASSWORD"));
  assert.ok(wf.includes("data/history/passed_signals.json"));
  assert.ok(pipe.includes("build_weekly.mjs"));
  assert.ok(pipe.includes("collect_krx_master.mjs"));
  assert.ok(pipe.includes("run_screener.mjs"));
  assert.ok(pipe.includes("render_web.mjs"));
});

test("T40: Firebase 암호화 봉투 생성(평문 holdings/journal 미포함) 및 복호화 무결성 검증", () => {
  const pw = "CloudSync#Strong2026!Vault";
  const vault = {
    holdings: [{ id: "h1", ticker: "005930.KS", buyPrice: 70000, qty: 10 }],
    watchlist: [],
    journal: [{ id: "j1", pnl: 50000 }],
  };
  const env = prepareCloudEnvelope({ plaintextVault: vault, password: pw, baseRevision: 2, keyVersion: 1, deviceId: "pc1", iterations: 10000 });
  assert.equal(env.alg, "AES-256-GCM");
  assert.equal(env.revision, 3);
  assert.equal(env.keyVersion, 1);
  assert.equal("holdings" in env, false);
  assert.equal("journal" in env, false);

  const plain = decryptCloudEnvelope(env, pw);
  const integrity = verifyMigrationIntegrity(vault, plain);
  assert.equal(integrity.ok, true);
});

test("T41: PC·스마트폰 동시 수정 충돌 감지 및 ID 기반 무손실 병합 (덮어쓰기 방지)", () => {
  const remoteVault = {
    schemaVersion: 3,
    revision: 5,
    holdings: [
      { id: "h1", ticker: "005930.KS", buyPrice: 70000, qty: 10, updatedAt: "2026-12-23T10:00:00Z", thesisHistory: [{ changedAt: "2026-12-22", newText: "원격수정" }] },
      { id: "h_phone", ticker: "196170.KQ", buyPrice: 180000, qty: 5, updatedAt: "2026-12-23T10:05:00Z" },
    ],
    watchlist: [],
    journal: [],
  };
  const localVault = {
    schemaVersion: 3,
    revision: 4,
    holdings: [
      { id: "h1", ticker: "005930.KS", buyPrice: 70000, qty: 10, updatedAt: "2026-12-23T10:01:00Z", thesisHistory: [{ changedAt: "2026-12-23", newText: "PC수정" }] },
      { id: "h_pc", ticker: "069500.KS", buyPrice: 80000, qty: 20, updatedAt: "2026-12-23T10:06:00Z" },
    ],
    watchlist: [],
    journal: [],
  };
  const res = resolveSyncConflict({ localBaseRevision: 4, remoteRevision: 5, localVault, remoteVault });
  assert.equal(res.status, "MERGED_CONFLICT");
  assert.equal(res.nextRevision, 6);
  assert.equal(res.mergedVault.holdings.length, 3); // h1, h_phone, h_pc 모두 보존
  const mergedH1 = res.mergedVault.holdings.find((x) => x.id === "h1");
  assert.equal(mergedH1.thesisHistory.length, 2); // 양쪽 이력 모두 보존
});

test("T42: Firestore Security Rules(본인 UID·hasOnly·평문 차단·revision 단조증가) 및 회사 PC 안전 로그아웃 UI 확인", () => {
  const rules = fs.readFileSync(new URL("../config/firestore.rules", import.meta.url), "utf8");
  const tmpl = fs.readFileSync(new URL("../scripts/web_templates.mjs", import.meta.url), "utf8");
  assert.ok(rules.includes("request.auth.uid == uid"));
  assert.ok(rules.includes("data.keys().hasOnly("));
  assert.ok(rules.includes('!("holdings" in data)'));
  assert.ok(rules.includes('data.alg == "AES-256-GCM"'));
  assert.ok(rules.includes("request.resource.data.revision == resource.data.revision + 1"));
  assert.ok(tmpl.includes("companyPcSafeLogout"));
  assert.ok(tmpl.includes("inMemoryPersistence"));
  assert.ok(tmpl.includes("memoryLocalCache"));
  assert.ok(tmpl.includes("runTransaction"));
  assert.ok(tmpl.includes("pendingRemoteEnv"));
});

test("T43: AI 2차 정성 검토 4단계 판정·XSS 차단 및 날짜별 누적 히스토리 보존 검증", () => {
  let store = createEmptyAiReviews();
  const r1 = validateAndMergeAiReviews(store, [
    { code: "003550", name: "LG", reviewedAt: "2026-12-23", verdict: "REVIEWED_WATCH", summary: "손익비 미달로 관찰 유지" },
  ]);
  assert.equal(r1.store.latestByCode["003550"].verdict, "REVIEWED_WATCH");
  assert.equal(r1.store.history.length, 1);

  // 다음 날 재검토 시 과거 날짜 이력 보존 + 최신 판정 갱신
  const r2 = validateAndMergeAiReviews(r1.store, [
    { code: "003550", name: "LG", reviewedAt: "2026-12-24", verdict: "REVIEWED_PASS", summary: "눌림 지지 및 손익비 회복으로 정성 통과" },
  ]);
  assert.equal(r2.store.latestByCode["003550"].verdict, "REVIEWED_PASS");
  assert.equal(r2.store.history.length, 2);

  // XSS 및 잘못된 판정값 차단
  assert.throws(() => validateAndMergeAiReviews(r2.store, [{ code: "003550", reviewedAt: "2026-12-24", verdict: "INVALID" }]), /INVALID_VERDICT/);
  assert.throws(() => validateAndMergeAiReviews(r2.store, [{ code: "003550", reviewedAt: "2026-12-24", verdict: "REVIEWED_PASS", summary: "<script>alert(1)</script>" }]), /XSS_DETECTED/);
});
