#!/usr/bin/env node
/**
 * 일별 주요 경제지표 및 뉴스 헤드라인 수집 스크립트
 * - 무료/공개 엔드포인트(Yahoo Finance, FRED CSV, Naver Finance, Google News RSS) 우선 사용
 * - .env에 ECOS_API_KEY / RONE_API_KEY가 있으면 한국은행·부동산원 공식 API 추가 연동
 * - 최근 1개월 데이터를 조회해 data/daily/YYYY-MM-DD.json에 병합(기존 수동 수정값 보존 옵션 지원)
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DAILY_DIR = path.join(ROOT, "data", "daily");
const NEWS_DIR = path.join(ROOT, "data", "news");
const CONFIG_PATH = path.join(ROOT, "config", "indicators.json");
const MACRO_PATH = path.join(ROOT, "data", "macro_latest.json");

fs.mkdirSync(DAILY_DIR, { recursive: true });
fs.mkdirSync(NEWS_DIR, { recursive: true });

// .env 간단 로더
function loadEnv() {
  const envPath = path.join(ROOT, ".env");
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnv();

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function formatDateKST(date = new Date()) {
  const kst = new Date(date.getTime() + 9 * 60 * 60 * 1000);
  return kst.toISOString().slice(0, 10);
}

function unixToDateStr(tsSec, tzOffsetSec = 0) {
  const d = new Date((tsSec + tzOffsetSec) * 1000);
  return d.toISOString().slice(0, 10);
}

async function fetchJson(url, headers = {}) {
  const res = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json", ...headers },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

async function fetchText(url, headers = {}) {
  const res = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, ...headers },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.text();
}

// 1. Yahoo Finance 일별 종가 수집 (1개월)
async function collectYahooSeries(symbol, metricKey, dailyMap) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    symbol
  )}?range=1mo&interval=1d`;
  const data = await fetchJson(url);
  const result = data?.chart?.result?.[0];
  if (!result) throw new Error(`No chart result for ${symbol}`);

  const timestamps = result.timestamp || [];
  const closes = result.indicators?.quote?.[0]?.close || [];
  const gmtoffset = result.meta?.gmtoffset ?? 0;

  let count = 0;
  for (let i = 0; i < timestamps.length; i++) {
    const val = closes[i];
    if (val == null || Number.isNaN(val)) continue;
    const dateStr = unixToDateStr(timestamps[i], gmtoffset);
    if (!dailyMap[dateStr]) dailyMap[dateStr] = {};
    dailyMap[dateStr][metricKey] = Number(val);
    count++;
  }
  return count;
}

// 2. FRED 공개 CSV 수집 (API 키 불필요 - 미국 국채 3Y/5Y/10Y/20Y/30Y)
async function collectFredCsv(seriesId, metricKey, dailyMap, lookbackDays = 40) {
  const startDate = new Date(Date.now() - lookbackDays * 86400 * 1000)
    .toISOString()
    .slice(0, 10);
  const url = `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${seriesId}&cosd=${startDate}`;
  const csv = await fetchText(url);
  const lines = csv.trim().split(/\r?\n/).slice(1);
  let count = 0;
  for (const line of lines) {
    const [dateStr, rawVal] = line.split(",");
    if (!dateStr || !rawVal || rawVal === ".") continue;
    const num = Number(rawVal);
    if (Number.isNaN(num)) continue;
    if (!dailyMap[dateStr]) dailyMap[dateStr] = {};
    dailyMap[dateStr][metricKey] = num;
    count++;
  }
  return count;
}

// 3. 네이버 금융 국고채 일별 금리 수집
async function collectNaverBond(code, metricKey, dailyMap) {
  const url = `https://api.stock.naver.com/marketindex/bond/${code}/prices?page=1&pageSize=30`;
  const data = await fetchJson(url, { Referer: "https://m.stock.naver.com/" });
  const rows = Array.isArray(data) ? data : data?.result || data?.prices || [];
  let count = 0;
  for (const row of rows) {
    const rawDate = row.localTradedAt || row.tradedAt || row.date;
    const rawVal = row.closePrice ?? row.price ?? row.value;
    if (!rawDate || rawVal == null) continue;
    const dateStr = String(rawDate).slice(0, 10).replace(/\./g, "-");
    const num = Number(String(rawVal).replace(/,/g, ""));
    if (Number.isNaN(num)) continue;
    if (!dailyMap[dateStr]) dailyMap[dateStr] = {};
    dailyMap[dateStr][metricKey] = num;
    count++;
  }
  return count;
}

// 4. 네이버 금융 일별 투자자 수급 (외국인/기관, 억원)
async function collectNaverFlows(indexCode, prefix, dailyMap) {
  const url = `https://m.stock.naver.com/api/index/${indexCode}/trend`;
  const data = await fetchJson(url, { Referer: "https://m.stock.naver.com/" });
  const rows = Array.isArray(data)
    ? data
    : data?.bizdate
    ? [data]
    : data?.result || data?.datas || [];
  let count = 0;
  for (const row of rows) {
    const rawDate = row.bizdate || row.localTradedAt || row.date;
    if (!rawDate) continue;
    const clean = String(rawDate).replace(/[^0-9]/g, "");
    if (clean.length < 8) continue;
    const dateStr = `${clean.slice(0, 4)}-${clean.slice(4, 6)}-${clean.slice(6, 8)}`;

    const parseFlow = (v) => {
      if (v == null) return null;
      const n = Number(String(v).replace(/,/g, "").replace(/\+/g, ""));
      return Number.isNaN(n) ? null : n;
    };

    const foreign = parseFlow(row.foreignValue ?? row.foreignerPureBuyQuant ?? row.frgnPureBuy);
    const inst = parseFlow(row.institutionalValue ?? row.organPureBuyQuant ?? row.orgnPureBuy);
    if (foreign == null && inst == null) continue;

    if (!dailyMap[dateStr]) dailyMap[dateStr] = {};
    if (foreign != null) dailyMap[dateStr][`${prefix}_foreign`] = foreign;
    if (inst != null) dailyMap[dateStr][`${prefix}_inst`] = inst;
    count++;
  }
  return count;
}

// 4-2. DefiLlama 스테이블코인 일별 시가총액 ($B, 최근 40일)
async function collectDefiLlamaStablecoin(coinId, metricKey, dailyMap) {
  const url = `https://stablecoins.llama.fi/stablecoin/${coinId}`;
  const data = await fetchJson(url);
  const tokens = data?.tokens || [];
  const cutoffSec = Math.floor(Date.now() / 1000) - 45 * 86400;
  let count = 0;
  for (const row of tokens) {
    if (!row.date || row.date < cutoffSec) continue;
    const rawUsd = row.circulating?.peggedUSD;
    if (rawUsd == null || Number.isNaN(Number(rawUsd))) continue;
    const dateStr = unixToDateStr(row.date, 0);
    if (!dailyMap[dateStr]) dailyMap[dateStr] = {};
    // 10억 달러($B) 단위로 저장
    dailyMap[dateStr][metricKey] = Number((Number(rawUsd) / 1e9).toFixed(2));
    count++;
  }
  return count;
}

// 4-3. 업비트 일별 종가 수집 (KRW-USDT 최근 35일)
async function collectUpbitDaily(market, metricKey, dailyMap) {
  const url = `https://api.upbit.com/v1/candles/days?market=${encodeURIComponent(
    market
  )}&count=35`;
  const rows = await fetchJson(url);
  if (!Array.isArray(rows)) throw new Error("Unexpected Upbit response");
  let count = 0;
  for (const row of rows) {
    const rawDate = row.candle_date_time_kst;
    const val = row.trade_price;
    if (!rawDate || val == null) continue;
    const dateStr = String(rawDate).slice(0, 10);
    if (!dailyMap[dateStr]) dailyMap[dateStr] = {};
    dailyMap[dateStr][metricKey] = Number(val);
    count++;
  }
  return count;
}

// 5. FRED 미국 거시지표 (기준금리 상단, CPI YoY)
async function collectUsMacro(macro) {
  try {
    const rateCsv = await fetchText(
      "https://fred.stlouisfed.org/graph/fredgraph.csv?id=DFEDTARU"
    );
    const rateRows = rateCsv
      .trim()
      .split(/\r?\n/)
      .slice(1)
      .map((l) => l.split(","))
      .filter(([, v]) => v && v !== ".");
    if (rateRows.length > 0) {
      const [latestDate, latestVal] = rateRows[rateRows.length - 1];
      const latestNum = Number(latestVal);
      // 직전 변경 시점 찾기
      let prevNum = latestNum;
      let effectiveDate = latestDate;
      for (let i = rateRows.length - 2; i >= 0; i--) {
        const val = Number(rateRows[i][1]);
        if (val !== latestNum) {
          prevNum = val;
          effectiveDate = rateRows[i + 1][0];
          break;
        }
      }
      macro.us_base_rate = {
        value: latestNum,
        change_bp: Math.round((latestNum - prevNum) * 100),
        effective_date: effectiveDate,
        source: "FRED (DFEDTARU)",
      };
    }
  } catch (e) {
    console.warn(`[WARN] US base rate fetch failed: ${e.message}`);
  }

  try {
    const start = new Date(Date.now() - 450 * 86400 * 1000).toISOString().slice(0, 10);
    const cpiCsv = await fetchText(
      `https://fred.stlouisfed.org/graph/fredgraph.csv?id=CPIAUCSL&cosd=${start}`
    );
    const cpiRows = cpiCsv
      .trim()
      .split(/\r?\n/)
      .slice(1)
      .map((l) => l.split(","))
      .filter(([, v]) => v && v !== ".");
    if (cpiRows.length >= 13) {
      const [latestDate, latestVal] = cpiRows[cpiRows.length - 1];
      const [, prevYearVal] = cpiRows[cpiRows.length - 13];
      const yoy = ((Number(latestVal) / Number(prevYearVal) - 1) * 100);
      macro.us_cpi_yoy = {
        value: Number(yoy.toFixed(1)),
        period: latestDate.slice(2, 7),
        source: "FRED (CPIAUCSL YoY)",
      };
    }
  } catch (e) {
    console.warn(`[WARN] US CPI fetch failed: ${e.message}`);
  }
}

// 6. Google News RSS 수집 (코멘트 작성용 팩트 원천)
async function collectGoogleNews(queries) {
  const results = {};
  for (const { category, query } of queries) {
    try {
      const url = `https://news.google.com/rss/search?q=${encodeURIComponent(
        query + " when:7d"
      )}&hl=ko&gl=KR&ceid=KR:ko`;
      const xml = await fetchText(url);
      const items = [];
      const itemRegex = /<item>([\s\S]*?)<\/item>/g;
      let match;
      while ((match = itemRegex.exec(xml)) !== null && items.length < 8) {
        const block = match[1];
        const getTag = (tag) => {
          const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`));
          return m ? m[1].replace(/<!\[CDATA\[|\]\]>/g, "").trim() : "";
        };
        const title = getTag("title")
          .replace(/&amp;/g, "&")
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'");
        const link = getTag("link");
        const pubDate = getTag("pubDate");
        const source = getTag("source");
        if (title) {
          items.push({ title, source, pubDate, link });
        }
      }
      results[category] = items;
      console.log(`[OK] News (${category}): ${items.length}건`);
    } catch (e) {
      console.warn(`[WARN] News (${category}) failed: ${e.message}`);
      results[category] = [];
    }
  }
  return results;
}

async function main() {
  const config = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
  const todayStr = formatDateKST();
  console.log(`=== 일별 경제지표 수집 시작 (${todayStr} KST) ===`);

  const dailyMap = {};

  // 1) Yahoo Finance (주식/환율/원자재/BTC)
  const yahooTargets = [
    ["^KS11", "kospi"],
    ["^KQ11", "kosdaq"],
    ["^GSPC", "sp500"],
    ["^IXIC", "nasdaq"],
    ["KRW=X", "usdkrw"],
    ["CL=F", "wti"],
    ["GC=F", "gold"],
    ["BTC-USD", "btc_usd"],
  ];

  for (const [symbol, key] of yahooTargets) {
    try {
      const cnt = await collectYahooSeries(symbol, key, dailyMap);
      console.log(`[OK] Yahoo ${symbol} -> ${key}: ${cnt}일`);
    } catch (e) {
      console.warn(`[WARN] Yahoo ${symbol} failed: ${e.message}`);
    }
  }

  // 2) FRED 미국 국채 (3Y/5Y/10Y/20Y/30Y)
  const fredBonds = [
    ["DGS3", "us_3y"],
    ["DGS5", "us_5y"],
    ["DGS10", "us_10y"],
    ["DGS20", "us_20y"],
    ["DGS30", "us_30y"],
  ];
  for (const [seriesId, key] of fredBonds) {
    try {
      const cnt = await collectFredCsv(seriesId, key, dailyMap);
      console.log(`[OK] FRED ${seriesId} -> ${key}: ${cnt}일`);
    } catch (e) {
      console.warn(`[WARN] FRED ${seriesId} failed: ${e.message}`);
    }
  }

  // 3) 네이버 금융 한국 국고채 (3Y/5Y/10Y/20Y/30Y - Reuters 코드)
  const naverBonds = [
    ["KR3YT=RR", "kr_3y"],
    ["KR5YT=RR", "kr_5y"],
    ["KR10YT=RR", "kr_10y"],
    ["KR20YT=RR", "kr_20y"],
    ["KR30YT=RR", "kr_30y"],
  ];
  for (const [code, key] of naverBonds) {
    try {
      const cnt = await collectNaverBond(code, key, dailyMap);
      console.log(`[OK] Naver Bond ${code} -> ${key}: ${cnt}일`);
    } catch (e) {
      console.warn(`[WARN] Naver Bond ${code} failed: ${e.message}`);
    }
  }

  // 4) 네이버 금융 국내 증시 수급 (외국인/기관)
  for (const [idxCode, prefix] of [
    ["KOSPI", "kospi"],
    ["KOSDAQ", "kosdaq"],
  ]) {
    try {
      const cnt = await collectNaverFlows(idxCode, prefix, dailyMap);
      console.log(`[OK] Naver Flows ${idxCode}: ${cnt}일`);
    } catch (e) {
      console.warn(`[WARN] Naver Flows ${idxCode} failed: ${e.message}`);
    }
  }

  // 4-2) DefiLlama 스테이블코인 시총 ($B: 1=USDT, 2=USDC)
  for (const [coinId, key] of [
    [1, "usdt_mcap"],
    [2, "usdc_mcap"],
  ]) {
    try {
      const cnt = await collectDefiLlamaStablecoin(coinId, key, dailyMap);
      console.log(`[OK] DefiLlama stablecoin/${coinId} -> ${key}: ${cnt}일`);
    } catch (e) {
      console.warn(`[WARN] DefiLlama stablecoin/${coinId} failed: ${e.message}`);
    }
  }

  // 4-3) 업비트 원화 테더 (KRW-USDT)
  try {
    const cnt = await collectUpbitDaily("KRW-USDT", "usdt_krw", dailyMap);
    console.log(`[OK] Upbit KRW-USDT -> usdt_krw: ${cnt}일`);
  } catch (e) {
    console.warn(`[WARN] Upbit KRW-USDT failed: ${e.message}`);
  }

  // 일별 파일 저장 (기존 파일과 병합, manual 필드는 보존)
  const dates = Object.keys(dailyMap).sort();
  for (const dateStr of dates) {
    const filePath = path.join(DAILY_DIR, `${dateStr}.json`);
    let existing = { date: dateStr, metrics: {}, manual: {}, updatedAt: "" };
    if (fs.existsSync(filePath)) {
      try {
        existing = JSON.parse(fs.readFileSync(filePath, "utf8"));
      } catch {}
    }
    const merged = {
      date: dateStr,
      updatedAt: new Date().toISOString(),
      metrics: { ...existing.metrics, ...dailyMap[dateStr] },
      manual: existing.manual || {},
    };
    fs.writeFileSync(filePath, JSON.stringify(merged, null, 2), "utf8");
  }
  console.log(`[SAVE] 일별 데이터 ${dates.length}개 파일 저장 완료 (${DAILY_DIR})`);

  // 5) 거시경제 최신값 업데이트
  let macro = { ...config.macroDefaults };
  if (fs.existsSync(MACRO_PATH)) {
    try {
      macro = { ...macro, ...JSON.parse(fs.readFileSync(MACRO_PATH, "utf8")) };
    } catch {}
  }
  await collectUsMacro(macro);
  macro.updatedAt = new Date().toISOString();
  fs.writeFileSync(MACRO_PATH, JSON.stringify(macro, null, 2), "utf8");
  console.log(`[SAVE] 거시경제 최신값 저장 완료 (${MACRO_PATH})`);

  // 6) 뉴스 헤드라인 수집
  const news = await collectGoogleNews(config.newsQueries || []);
  const newsPath = path.join(NEWS_DIR, `${todayStr}.json`);
  fs.writeFileSync(
    newsPath,
    JSON.stringify({ collectedAt: new Date().toISOString(), date: todayStr, categories: news }, null, 2),
    "utf8"
  );
  console.log(`[SAVE] 뉴스 헤드라인 저장 완료 (${newsPath})`);
}

main().catch((err) => {
  console.error("[ERROR]", err);
  process.exit(1);
});
