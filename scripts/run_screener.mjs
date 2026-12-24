#!/usr/bin/env node
/**
 * 투자 통합시스템 v6 — 1차 정량 스크리너 (Node.js)
 * - Yahoo Finance 2년치 일봉 OHLCV 수집 (240일선+기울기 241봉 확보)
 * - 품질 게이트(lib/market_data.mjs) -> 정량 피처/국면 분리(lib/features.mjs) -> 1차 저항 기준 보수적 RR(lib/risk.mjs)
 * - 1차 정량 결과(REVIEW_PENDING/WATCH/REJECTED/INVALID_DATA)와 AI 2차 정성 검토를 엄격히 분리
 * - 사용법: node scripts/run_screener.mjs [--profile v6_research|legacy_v5]
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fetchJsonSafe, normalizeAndValidateBars, QUALITY_STATUS } from "../lib/market_data.mjs";
import { runQuantitativeAnalysis, sma } from "../lib/features.mjs";
import { evaluateTradePlan } from "../lib/risk.mjs";
import { buildEvidencePacket } from "../lib/ai_review.mjs";
import { createEmptySignalHistory, updatePassedSignalHistory, evaluatePassedSignals } from "../lib/signal_history.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const UNIVERSE_PATH = path.join(ROOT, "config", "kospi_universe.json");
const PORTFOLIO_PATH = path.join(ROOT, "data", "portfolio.json");
const OUT_PUBLIC_PATH = path.join(ROOT, "data", "screener_public_latest.json");
const OUT_PRIVATE_PRICES_PATH = path.join(ROOT, "data", "private_price_map.json");
const PACKETS_PATH = path.join(ROOT, "data", "evidence_packets_latest.json");
const HISTORY_DIR = path.join(ROOT, "data", "history");
const PASSED_HISTORY_PATH = path.join(HISTORY_DIR, "passed_signals.json");

function getKstNowInfo() {
  const kst = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const dateStr = kst.toISOString().slice(0, 10);
  const hhmm = Number(kst.toISOString().slice(11, 13)) * 100 + Number(kst.toISOString().slice(14, 16));
  // 한국 정규장 진행 중(09:00~15:35)에는 당일 봉이 미확정 상태
  return { dateStr, isIntradayUnsettled: hhmm >= 900 && hhmm < 1535 };
}

function parseArgs() {
  const args = process.argv.slice(2);
  let profileName = "v6_research";
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--profile" && args[i + 1]) {
      profileName = args[i + 1];
      i++;
    }
  }
  return { profileName };
}

async function fetchYahoo2Y(ticker) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    ticker
  )}?range=2y&interval=1d`;
  const data = await fetchJsonSafe(url, { timeoutMs: 15000, maxRetries: 2 });
  const r = data?.chart?.result?.[0];
  if (!r) throw new Error("EMPTY_CHART_RESULT");

  const ts = r.timestamp || [];
  const q = r.indicators?.quote?.[0] || {};
  const adj = r.indicators?.adjclose?.[0]?.adjclose || [];
  const gmtoffset = r.meta?.gmtoffset ?? 32400;

  const { dateStr: todayKst, isIntradayUnsettled } = getKstNowInfo();
  const bars = [];
  for (let i = 0; i < ts.length; i++) {
    const o = q.open?.[i];
    const h = q.high?.[i];
    const l = q.low?.[i];
    const c = q.close?.[i];
    const v = q.volume?.[i];
    if (o == null || h == null || l == null || c == null || v == null) continue;
    const tradingDate = new Date((ts[i] + gmtoffset) * 1000).toISOString().slice(0, 10);
    // 장중 미확정 봉은 종가로 사용 금지 (P0-1)
    if (isIntradayUnsettled && tradingDate === todayKst) continue;
    bars.push({
      tradingDate,
      o,
      h,
      l,
      c,
      v,
      adjClose: adj[i] ?? null,
      source: "Yahoo Finance",
      session: "KRX_REGULAR",
    });
  }
  return bars;
}

function buildChartSeries(bars, maxBars = 120) {
  const closes = bars.map((b) => b.c);
  const start = Math.max(0, bars.length - maxBars);
  const out = [];
  for (let i = start; i < bars.length; i++) {
    out.push({
      d: bars[i].tradingDate.slice(2),
      o: Math.round(bars[i].o),
      h: Math.round(bars[i].h),
      l: Math.round(bars[i].l),
      c: Math.round(bars[i].c),
      v: Math.round(bars[i].v),
      m20: sma(closes, 20, i) ? Math.round(sma(closes, 20, i)) : null,
      m60: sma(closes, 60, i) ? Math.round(sma(closes, 60, i)) : null,
      m120: sma(closes, 120, i) ? Math.round(sma(closes, 120, i)) : null,
      m240: sma(closes, 240, i) ? Math.round(sma(closes, 240, i)) : null,
    });
  }
  return out;
}

async function main() {
  const { profileName } = parseArgs();
  const profilePath = path.join(ROOT, "config", "profiles", `${profileName}.json`);
  if (!fs.existsSync(profilePath)) {
    console.error(`[ERROR] 프로필을 찾을 수 없습니다: ${profilePath}`);
    process.exit(1);
  }
  const profile = JSON.parse(fs.readFileSync(profilePath, "utf8"));
  const universe = JSON.parse(fs.readFileSync(UNIVERSE_PATH, "utf8"));
  const portfolio = fs.existsSync(PORTFOLIO_PATH)
    ? JSON.parse(fs.readFileSync(PORTFOLIO_PATH, "utf8"))
    : { holdings: [] };

  const runId = `run_${new Date().toISOString().replace(/[:.]/g, "-")}`;
  const stockMap = new Map();
  for (const s of universe.stocks) {
    stockMap.set(s.ticker, {
      instrumentId: s.ticker.replace(".KS", "").replace(".KQ", ""),
      ticker: s.ticker,
      code: s.ticker.replace(".KS", "").replace(".KQ", ""),
      name: s.name,
      sector: s.sector || "기타",
      currency: "KRW",
      inUniverse: true,
    });
  }
  // 보유종목은 유니버스 밖이어도 개별 수집 (T01)
  for (const h of portfolio.holdings || []) {
    if (h.ticker && !stockMap.has(h.ticker)) {
      stockMap.set(h.ticker, {
        instrumentId: h.ticker.replace(".KS", "").replace(".KQ", ""),
        ticker: h.ticker,
        code: h.ticker.replace(".KS", "").replace(".KQ", ""),
        name: h.name || h.ticker,
        sector: h.sector || "보유",
        currency: "KRW",
        inUniverse: false,
      });
    }
  }

  const allStocks = [...stockMap.values()];
  console.log(`=== v6 1차 정량 스크리너 시작 (프로필: ${profileName}, 대상: ${allStocks.length}종목) ===`);

  const rawFetched = [];
  const failedItems = [];
  const evidencePackets = [];

  const batchSize = 8;
  for (let i = 0; i < allStocks.length; i += batchSize) {
    const batch = allStocks.slice(i, i + batchSize);
    const settled = await Promise.allSettled(
      batch.map(async (inst) => {
        const rawBars = await fetchYahoo2Y(inst.ticker);
        return { inst, rawBars };
      })
    );

    for (let j = 0; j < settled.length; j++) {
      const inst = batch[j];
      if (settled[j].status !== "fulfilled") {
        failedItems.push({ ticker: inst.ticker, name: inst.name, inUniverse: inst.inUniverse, error: settled[j].reason?.message || "FETCH_FAILED" });
        continue;
      }
      rawFetched.push(settled[j].value);
    }
  }

  // 전체 종목의 최빈 최신 확정 거래일(expectedLatestDate) 산출 (P0-1 STALE 검사 활성화)
  const dateFreq = new Map();
  for (const { rawBars } of rawFetched) {
    const d = rawBars[rawBars.length - 1]?.tradingDate;
    if (d) dateFreq.set(d, (dateFreq.get(d) || 0) + 1);
  }
  let expectedLatestDate = null;
  let maxFreq = 0;
  for (const [d, cnt] of dateFreq.entries()) {
    if (cnt > maxFreq) {
      maxFreq = cnt;
      expectedLatestDate = d;
    }
  }

  const validResults = [];
  const barsByCode = {};
  for (const { inst, rawBars } of rawFetched) {
    const norm = normalizeAndValidateBars(inst, rawBars, { expectedLatestDate });
    if (norm.qualityStatus !== QUALITY_STATUS.VALID && norm.qualityStatus !== QUALITY_STATUS.PARTIAL) {
      failedItems.push({
        ticker: inst.ticker,
        name: inst.name,
        inUniverse: inst.inUniverse,
        qualityStatus: norm.qualityStatus,
        error: norm.issues.map((x) => x.code).join(", "),
      });
      continue;
    }
    barsByCode[inst.code] = norm.bars;

    const quant = runQuantitativeAnalysis(inst, norm.bars, profile);
    const entry = quant.price;
    const madiStop = quant.waistZone?.referencePrice || null;
    const trendStop = quant.wave?.anchorLowPrice ? Math.round(quant.wave.anchorLowPrice) : null;

    // P0-2: 인위적 6% 생성 금지 — 현재가(entry) 위 실제 전방 저항 후보 중 가장 가까운 값(Math.min) 사용
    const recent60High = Math.max(...norm.bars.slice(-60).map((b) => b.h));
    const recent120High = Math.max(...norm.bars.slice(-120).map((b) => b.h));
    const resistanceCandidates = [quant.prev20High, quant.wave?.peakPrice, recent60High, recent120High]
      .filter((p) => typeof p === "number" && Number.isFinite(p) && p > entry)
      .map((p) => Math.round(p));
    const firstResistance = resistanceCandidates.length > 0 ? Math.min(...resistanceCandidates) : null;

    const waveAmp = quant.wave ? Math.max(quant.wave.peakPrice - quant.wave.anchorLowPrice, 0) : 0;
    const nTarget = waveAmp > 0 && madiStop ? Math.round(madiStop + waveAmp) : null;
    const eTarget = waveAmp > 0 && firstResistance ? Math.round(firstResistance + waveAmp) : null;

    const madiPlan =
      firstResistance != null && madiStop != null && madiStop < entry
        ? evaluateTradePlan({
            entry,
            stop: madiStop,
            firstResistance,
            nTarget,
            eTarget,
            minRR: profile.risk?.defaultMinRiskReward ?? 1.6,
            buyFeePct: profile.risk?.defaultBuyFeePct ?? 0.00015,
            sellFeeAndTaxPct: profile.risk?.defaultSellFeeAndTaxPct ?? 0.00215,
            slippagePct: profile.risk?.defaultSlippagePct ?? 0.003,
          })
        : { planValid: false, status: "INPUT_REQUIRED", firstResistance, stop: madiStop, reason: "확인 가능한 1차 전방 저항 또는 허리 후보 부족(신고가·미확인)" };

    const trendPlan =
      firstResistance != null && trendStop != null && trendStop < entry
        ? evaluateTradePlan({
            entry,
            stop: trendStop,
            firstResistance,
            nTarget,
            eTarget,
            minRR: profile.risk?.defaultMinRiskReward ?? 1.6,
            buyFeePct: profile.risk?.defaultBuyFeePct ?? 0.00015,
            sellFeeAndTaxPct: profile.risk?.defaultSellFeeAndTaxPct ?? 0.00215,
            slippagePct: profile.risk?.defaultSlippagePct ?? 0.003,
          })
        : { planValid: false, status: "INPUT_REQUIRED", firstResistance, stop: trendStop, reason: "확인 가능한 1차 전방 저항 또는 마디 시작점 부족" };

    const item = {
      ...inst,
      asOf: quant.asOf,
      qualityStatus: norm.qualityStatus,
      ma240Available: norm.ma240Available,
      price: quant.price,
      dayChangePct: quant.dayChangePct,
      avgTradingValueBillion: quant.avgTradingValueBillion,
      status: quant.status,
      aiReviewStatus: "UNREVIEWED_QUANT_ONLY",
      pattern: quant.pattern,
      phase: quant.phase,
      breakoutState: quant.breakoutState,
      reasonCodes: quant.reasonCodes,
      gates: {
        ...(quant.gates || {}),
        G5_riskReward: {
          status: madiPlan.planValid ? "PASS" : madiPlan.status || "FAIL",
          rawRR: madiPlan.rawRR ?? null,
          netRR: madiPlan.netRR ?? null,
          stop: madiPlan.stop ?? null,
          firstResistance: madiPlan.firstResistance ?? null,
        },
      },
      ma: quant.ma,
      candleCounting: quant.candleCounting,
      wave: quant.wave,
      waistZone: quant.waistZone,
      touchSummary: quant.touchSummary,
      trapSummary: quant.trapSummary,
      pullbackVolAssessment: quant.pullbackVolAssessment,
      plans: { MADI: madiPlan, TREND: trendPlan },
      chart: buildChartSeries(norm.bars, 180),
    };

    validResults.push(item);

    if (inst.inUniverse && quant.status === "REVIEW_PENDING") {
      evidencePackets.push(
        buildEvidencePacket({
          runId,
          dataVersion: quant.asOf,
          configVersion: profile.profileId,
          reviewType: "DISCOVERY",
          quantResult: quant,
          bars: norm.bars,
        })
      );
    }
  }

  // P0-4: 공개용(유니버스 허용목록 전용) vs 비공개 시세맵(보유종목 포함) 완전 분리!
  const publicValid = validResults.filter((r) => r.inUniverse);
  const publicFailed = failedItems.filter((f) => f.inUniverse);
  const reviewPending = publicValid.filter((r) => r.status === "REVIEW_PENDING");
  const watchList = publicValid.filter((r) => r.status === "WATCH").slice(0, 12);

  const privatePriceMap = {};
  for (const r of validResults) {
    privatePriceMap[r.ticker] = { price: r.price, date: r.asOf, dayChangePct: r.dayChangePct, name: r.name, qualityStatus: r.qualityStatus };
  }

  const publicOutput = {
    schemaVersion: 2,
    runId,
    algorithmVersion: "v6.0",
    configVersion: profile.profileId,
    configProvenance: profile.provenance,
    validationStatus: profile.validationStatus,
    generatedAt: new Date().toISOString(),
    asOfDate: expectedLatestDate || publicValid[0]?.asOf || new Date().toISOString().slice(0, 10),
    universeCount: universe.stocks.length,
    scannedCount: publicValid.length,
    failedCount: publicFailed.length,
    failedItems: publicFailed,
    reviewPendingCount: reviewPending.length,
    watchCount: watchList.length,
    candidates: reviewPending,
    watchCandidates: watchList,
  };

  if (publicValid.length === 0) {
    console.error("[ERROR] 정상 수집된 공개 유니버스 종목이 0건입니다. 기존 정상 데이터를 보호하기 위해 종료합니다.");
    process.exit(1);
  }

  // 1차 정량 통과 종목 전용 누적 이력 및 5·20·60거래일 성과 추적 갱신 (휴장일/재실행 시 중복 생성 방지)
  fs.mkdirSync(HISTORY_DIR, { recursive: true });
  let prevHistory = createEmptySignalHistory();
  if (fs.existsSync(PASSED_HISTORY_PATH)) {
    try {
      prevHistory = JSON.parse(fs.readFileSync(PASSED_HISTORY_PATH, "utf8"));
    } catch (parseErr) {
      console.error(`[ERROR] 기존 누적 이력(${PASSED_HISTORY_PATH}) 파싱 실패: ${parseErr.message} — 유실 방지를 위해 덮어쓰기를 중단합니다.`);
      process.exit(1);
    }
  }
  const failedSet = new Set(publicFailed.map((f) => f.ticker));
  const histUpdate = updatePassedSignalHistory(prevHistory, {
    asOfDate: publicOutput.asOfDate,
    passedItems: reviewPending,
    failedTickers: failedSet,
    algorithmVersion: publicOutput.algorithmVersion,
    configVersion: publicOutput.configVersion,
  });
  const evaluatedHistory = evaluatePassedSignals(histUpdate.history, barsByCode);
  const histTmp = PASSED_HISTORY_PATH + ".tmp";
  fs.writeFileSync(histTmp, JSON.stringify(evaluatedHistory, null, 2), "utf8");
  fs.renameSync(histTmp, PASSED_HISTORY_PATH);

  // 각 후보 종목에 최초 발굴일·연속 통과 거래일수 메타 연결
  const activeSigMap = new Map(
    Object.entries(evaluatedHistory.activeStreaks || {}).map(([code, sigId]) => [
      code,
      evaluatedHistory.signals.find((s) => s.signalId === sigId),
    ])
  );
  for (const c of publicOutput.candidates) {
    const rec = activeSigMap.get(c.code);
    if (rec) {
      c.firstDetectedDate = rec.firstDetectedDate;
      c.consecutiveDays = rec.consecutiveDays;
    }
  }

  fs.writeFileSync(OUT_PUBLIC_PATH, JSON.stringify(publicOutput, null, 2), "utf8");
  fs.writeFileSync(OUT_PRIVATE_PRICES_PATH, JSON.stringify({ asOfDate: publicOutput.asOfDate, priceMap: privatePriceMap }, null, 2), "utf8");
  fs.writeFileSync(PACKETS_PATH, JSON.stringify({ runId, generatedAt: publicOutput.generatedAt, packets: evidencePackets }, null, 2), "utf8");

  console.log(`=== v6 스크리닝 완료 (${publicOutput.asOfDate}) ===`);
  console.log(`공개 유니버스 정상: ${publicValid.length}/${universe.stocks.length} | 실패/차단: ${publicFailed.length} | 1차 정량 통과(AI 검토 대기): ${reviewPending.length} | 관찰(WATCH): ${watchList.length}`);
  console.log(`[HISTORY] 상태=${histUpdate.reason} | 신규=${histUpdate.newCount} | 연속=${histUpdate.continuedCount} | 누적 통과 회차=${evaluatedHistory.signals.length}건 (${PASSED_HISTORY_PATH})`);
  console.log(`공개 데이터: ${OUT_PUBLIC_PATH} | 비공개 시세맵: ${OUT_PRIVATE_PRICES_PATH} | 증거 패킷: ${evidencePackets.length}건`);
}

main().catch((err) => {
  console.error("[ERROR]", err);
  process.exit(1);
});
