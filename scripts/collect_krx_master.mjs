#!/usr/bin/env node
/**
 * 국내 전종목(KOSPI · KOSDAQ · 국내 상장 ETF) 마스터 및 일별 시세 일괄 수집 스크립트
 * - 종목별 수천 회 개별 호출 금지: 시장별 일괄 목록 엔드포인트만 병렬 배치 호출
 * - 종목 마스터(data/krx_master.json)와 일별 시세(data/krx_prices.json)를 논리적으로 분리 저장
 * - 추가 유료 API 및 외부 npm 패키지 없이 Node.js 내장 fetch/fs만 사용
 *
 * 실행: node weekly_financial_brief/scripts/collect_krx_master.mjs
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { classifyAssetType, mergeMasterDiff } from "../lib/krx_master.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DATA_DIR = path.join(ROOT, "data");
const MASTER_PATH = path.join(DATA_DIR, "krx_master.json");
const PRICES_PATH = path.join(DATA_DIR, "krx_prices.json");

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

function parseNum(val) {
  if (val == null) return null;
  const n = Number(String(val).replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : null;
}

async function fetchJsonWithRetry(url, encoding = "utf-8", retries = 2) {
  let lastErr = null;
  for (let i = 0; i <= retries; i++) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": UA, Accept: "application/json,text/plain,*/*" },
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (encoding === "euc-kr") {
        const buf = Buffer.from(await res.arrayBuffer());
        return JSON.parse(new TextDecoder("euc-kr").decode(buf));
      }
      return await res.json();
    } catch (err) {
      lastErr = err;
      if (i < retries) await new Promise((r) => setTimeout(r, 400 * (i + 1)));
    }
  }
  throw lastErr;
}

async function collectNaverMarketBulk(market) {
  const pageSize = 100;
  const firstUrl = `https://m.stock.naver.com/api/stocks/marketValue/${market}?page=1&pageSize=${pageSize}`;
  const first = await fetchJsonWithRetry(firstUrl);
  const totalCount = Number(first.totalCount || 0);
  const totalPages = Math.ceil(totalCount / pageSize);
  const allStocks = [...(first.stocks || [])];

  const pages = [];
  for (let p = 2; p <= totalPages; p++) pages.push(p);

  const CONCURRENCY = 6;
  let failedPages = 0;
  for (let i = 0; i < pages.length; i += CONCURRENCY) {
    const batch = pages.slice(i, i + CONCURRENCY);
    const results = await Promise.all(
      batch.map((p) =>
        fetchJsonWithRetry(`https://m.stock.naver.com/api/stocks/marketValue/${market}?page=${p}&pageSize=${pageSize}`)
          .then((j) => j.stocks || [])
          .catch((err) => {
            failedPages++;
            console.error(`[ERROR] ${market} page=${p} 수집 실패: ${err.message}`);
            return null;
          })
      )
    );
    for (const rows of results) {
      if (rows) allStocks.push(...rows);
    }
  }
  if (failedPages > 0 || (totalCount > 0 && allStocks.length < Math.floor(totalCount * 0.95))) {
    throw new Error(`INCOMPLETE_BULK_COLLECTION(${market}): collected=${allStocks.length}/${totalCount}, failedPages=${failedPages} — 기존 정상 마스터 보호를 위해 병합을 중단합니다.`);
  }
  return allStocks;
}

async function collectNaverEtfBulk() {
  const url = "https://finance.naver.com/api/sise/etfItemList.nhn?etfType=0&targetColumn=market_sum&sortOrder=desc";
  const json = await fetchJsonWithRetry(url, "euc-kr");
  return json?.result?.etfItemList || [];
}

async function main() {
  const t0 = Date.now();
  fs.mkdirSync(DATA_DIR, { recursive: true });

  console.log("[INFO] 전종목 일괄 수집 시작 (KOSPI · KOSDAQ · 국내 ETF)...");
  const [kospiRows, kosdaqRows, etfRows] = await Promise.all([
    collectNaverMarketBulk("KOSPI"),
    collectNaverMarketBulk("KOSDAQ"),
    collectNaverEtfBulk(),
  ]);

  const itemMap = new Map();
  const prices = {};
  const dateCounts = new Map();

  const registerRow = (codeRaw, nameRaw, market, endType, closeVal, chgVal, tradedAt, isHalted) => {
    const code = String(codeRaw || "").trim().toUpperCase();
    const name = String(nameRaw || "").trim();
    if (!code || !name) return;
    // ETN 제외 (요구사항: 코스피·코스닥·국내 상장 ETF)
    const assetType = classifyAssetType(code, name, endType);
    if (assetType === "ETN") return;

    const suffix = market === "KOSDAQ" ? ".KQ" : ".KS";
    const status = isHalted ? "HALTED" : "ACTIVE";
    const asOfDate = tradedAt ? String(tradedAt).slice(0, 10) : null;
    if (asOfDate && /^\d{4}-\d{2}-\d{2}$/.test(asOfDate)) {
      dateCounts.set(asOfDate, (dateCounts.get(asOfDate) || 0) + 1);
    }

    itemMap.set(code, {
      id: `KR:${code}`,
      code,
      yahooTicker: `${code}${suffix}`,
      name,
      market,
      assetType,
      status,
    });

    if (closeVal != null && closeVal > 0) {
      prices[code] = {
        c: closeVal,
        r: chgVal != null ? chgVal : null,
        d: asOfDate,
        s: status,
      };
    }
  };

  for (const s of kospiRows) {
    const isHalted = (s.tradeStopType?.name && s.tradeStopType.name !== "TRADING") || s.tradableStatus === "untradable";
    registerRow(
      s.itemCode,
      s.stockName,
      "KOSPI",
      s.stockEndType,
      parseNum(s.closePriceRaw ?? s.closePrice),
      parseNum(s.fluctuationsRatio),
      s.localTradedAt,
      isHalted
    );
  }

  for (const s of kosdaqRows) {
    const isHalted = (s.tradeStopType?.name && s.tradeStopType.name !== "TRADING") || s.tradableStatus === "untradable";
    registerRow(
      s.itemCode,
      s.stockName,
      "KOSDAQ",
      s.stockEndType,
      parseNum(s.closePriceRaw ?? s.closePrice),
      parseNum(s.fluctuationsRatio),
      s.localTradedAt,
      isHalted
    );
  }

  // 최빈 거래일(기준일) 산출
  const modalDate = [...dateCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || new Date().toISOString().slice(0, 10);

  // 국내 상장 ETF 일괄 반영 (KOSPI 목록과 중복되는 ETF는 assetType='ETF'로 정확히 정규화)
  for (const e of etfRows) {
    const code = String(e.itemcode || "").trim().toUpperCase();
    const name = String(e.itemname || "").trim();
    if (!code || !name) continue;
    const existing = itemMap.get(code);
    const closeVal = parseNum(e.nowVal);
    const chgVal = parseNum(e.changeRate);
    itemMap.set(code, {
      id: `KR:${code}`,
      code,
      yahooTicker: `${code}.KS`,
      name,
      market: "KOSPI",
      assetType: "ETF",
      status: existing?.status || "ACTIVE",
    });
    if (!prices[code] && closeVal != null && closeVal > 0) {
      // 개별 거래일이 확인되지 않은 ETF는 d:null로 기록해 최빈일을 실제 거래일로 위장하지 않음
      prices[code] = { c: closeVal, r: chgVal, d: null, s: existing?.status || "ACTIVE" };
    }
  }

  // 기존 마스터와 병합 (신규 상장·종목명 변경·거래정지·상장폐지 보존)
  let prevMasterItems = [];
  if (fs.existsSync(MASTER_PATH)) {
    try {
      prevMasterItems = JSON.parse(fs.readFileSync(MASTER_PATH, "utf8")).items || [];
    } catch {}
  }

  const newItems = [...itemMap.values()].sort((a, b) => a.code.localeCompare(b.code));
  const { items: mergedItems, diff } = mergeMasterDiff(prevMasterItems, newItems);

  const counts = {
    total: mergedItems.length,
    kospiStock: mergedItems.filter((x) => x.market === "KOSPI" && x.assetType === "STOCK" && x.status !== "DELISTED").length,
    kospiPreferred: mergedItems.filter((x) => x.market === "KOSPI" && x.assetType === "PREFERRED" && x.status !== "DELISTED").length,
    kosdaqStock: mergedItems.filter((x) => x.market === "KOSDAQ" && x.assetType !== "ETF" && x.status !== "DELISTED").length,
    etf: mergedItems.filter((x) => x.assetType === "ETF" && x.status !== "DELISTED").length,
    halted: mergedItems.filter((x) => x.status === "HALTED").length,
    delisted: mergedItems.filter((x) => x.status === "DELISTED").length,
    priced: Object.keys(prices).length,
  };

  const collectedAt = new Date().toISOString();
  const batchId = `krx_${modalDate}_${Date.now()}`;
  const masterPayload = {
    meta: {
      schemaVersion: 1,
      batchId,
      asOfDate: modalDate,
      collectedAt,
      source: "Naver Finance Bulk Market API (KOSPI/KOSDAQ/ETF)",
      counts,
      diff,
    },
    items: mergedItems,
  };

  const pricesPayload = {
    meta: {
      schemaVersion: 1,
      batchId,
      asOfDate: modalDate,
      collectedAt,
      source: "Naver Finance Bulk Market API",
      isDelayed: true,
      priceNote: `${modalDate} 기준 일괄 수집 종가 (실시간 체결가 아님)`,
      pricedCount: counts.priced,
    },
    prices,
  };

  // 임시 파일 작성 후 원자적 교체 (중간 장애 시 두 파일 불일치 방지)
  const masterTmp = MASTER_PATH + ".tmp";
  const pricesTmp = PRICES_PATH + ".tmp";
  fs.writeFileSync(masterTmp, JSON.stringify(masterPayload), "utf8");
  fs.writeFileSync(pricesTmp, JSON.stringify(pricesPayload), "utf8");
  fs.renameSync(masterTmp, MASTER_PATH);
  fs.renameSync(pricesTmp, PRICES_PATH);

  const elapsedMs = Date.now() - t0;
  const masterKb = (fs.statSync(MASTER_PATH).size / 1024).toFixed(1);
  const pricesKb = (fs.statSync(PRICES_PATH).size / 1024).toFixed(1);

  console.log(`[OK] 전종목 마스터 저장 완료: ${MASTER_PATH} (${masterKb} KB)`);
  console.log(`[OK] 일별 시세 저장 완료: ${PRICES_PATH} (${pricesKb} KB)`);
  console.log(`[STATS] 기준일=${modalDate} | 총 ${counts.total}종목 (KOSPI 보통주 ${counts.kospiStock}, 우선주 ${counts.kospiPreferred}, KOSDAQ ${counts.kosdaqStock}, ETF ${counts.etf}, 거래정지 ${counts.halted}, 상장폐지보존 ${counts.delisted}) | 시세 ${counts.priced}건 | 소요시간 ${elapsedMs}ms`);
}

main().catch((err) => {
  console.error("[ERROR] 전종목 마스터 수집 실패:", err);
  process.exit(1);
});
