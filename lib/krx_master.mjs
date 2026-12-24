/**
 * 전종목 마스터(KOSPI · KOSDAQ · 국내 상장 ETF) 및 일별 시세 논리 분리 관리 · 검색 · 시세 해석 모듈
 * - 종목코드는 반드시 문자열로 유지하여 앞자리 '0' 및 영숫자 신규 ETF 코드(예: 0008Z0) 보존
 * - 향후 해외 상장 종목 확장을 위한 표준 식별자(KR:005930, US:VOO) 지원
 * - 시세 누락·지연·거래정지·상장폐지 상태를 명시적으로 구분 (0원 채우기 및 이전 종가의 당일 종가 위장 금지)
 */

export function normalizeCode(raw) {
  if (raw == null) return "";
  let s = String(raw).trim().toUpperCase();
  if (s.startsWith("KR:")) s = s.slice(3);
  if (s.endsWith(".KS") || s.endsWith(".KQ")) s = s.slice(0, -3);
  return s;
}

export function normalizeInstrumentId(raw, market = "KOSPI") {
  const s = String(raw || "").trim().toUpperCase();
  if (!s) return { id: "", code: "", market, yahooTicker: "" };
  // 향후 해외 거래소 확장용 (예: US:VOO, US:AAPL)
  if (/^[A-Z]{2}:[A-Z0-9._-]+$/.test(s) && !s.startsWith("KR:")) {
    const [prefix, sym] = s.split(":");
    return { id: s, code: sym, market: prefix, yahooTicker: sym };
  }
  const inferredMarket = s.endsWith(".KQ") ? "KOSDAQ" : market;
  const code = normalizeCode(s);
  const suffix = inferredMarket === "KOSDAQ" ? ".KQ" : ".KS";
  return {
    id: `KR:${code}`,
    code,
    market: inferredMarket,
    yahooTicker: `${code}${suffix}`,
  };
}

/**
 * 보통주 · 우선주 · ETF · ETN 구분
 */
export function classifyAssetType(code, name = "", rawEndType = "") {
  const end = String(rawEndType || "").toLowerCase();
  const nm = String(name || "").trim();
  const c = String(code || "").trim().toUpperCase();

  if (end === "etf") return "ETF";
  if (end === "etn") return "ETN";
  // 국내 ETF 주요 운용사 브랜드 접두사 보조 판별
  if (/^(KODEX|TIGER|KBSTAR|RISE|ACE|SOL|ARIRANG|PLUS|HANARO|KOSEF|KIWOOM|TIMEFOLIO|WOORI|WON|BNK|FOCUS|TREX|KOACT|1Q)\s/i.test(nm)) {
    return "ETF";
  }
  // 우선주 판별: KRX 종목코드 체계상 보통주는 끝자리 '0', 우선주는 끝자리 5/7/9/K/L/M (에코글로우·이오플로우·성우 등 '0' 종료 보통주 오분류 방지)
  if (/^[0-9A-Z]{5}[579KLM]$/.test(c) && /우/.test(nm)) {
    return "PREFERRED";
  }
  if (/([0-9]우[A-Z]?|우[A-Z]|우\(전환\))$/.test(nm) && !/0$/.test(c)) {
    return "PREFERRED";
  }
  return "STOCK";
}

/**
 * 마스터 갱신 시 신규 상장 · 종목명 변경 · 거래정지 · 상장폐지 이력 병합
 * (기존 보유종목이 상장폐지되어도 마스터에서 즉시 삭제하지 않고 status='DELISTED'로 보존)
 */
export function mergeMasterDiff(prevItems = [], newItems = []) {
  const prevMap = new Map(prevItems.map((it) => [String(it.code), it]));
  const newMap = new Map(newItems.map((it) => [String(it.code), it]));

  const merged = [];
  const diff = { newlyListed: 0, renamed: 0, halted: 0, delisted: 0 };

  for (const item of newItems) {
    const prev = prevMap.get(String(item.code));
    if (!prev) diff.newlyListed++;
    else if (prev.name !== item.name) diff.renamed++;
    if (item.status === "HALTED") diff.halted++;
    merged.push({
      ...item,
      prevName: prev && prev.name !== item.name ? prev.name : item.prevName || undefined,
    });
  }

  for (const [code, prev] of prevMap.entries()) {
    if (!newMap.has(code)) {
      if (prev.status !== "DELISTED") diff.delisted++;
      merged.push({
        ...prev,
        status: "DELISTED",
      });
    }
  }

  return { items: merged, diff };
}

/**
 * 종목명 부분검색 · 코드 검색 · 공백/대소문자 무시 · 시장/상품 유형 필터
 */
export function searchInstruments(masterItems = [], query = "", options = {}) {
  const limit = Number(options.limit || 15);
  const marketFilter = options.marketFilter || "ALL";
  const rawQ = String(query || "").trim();
  if (!rawQ) return [];

  const qNorm = rawQ.toLowerCase().replace(/\s+/g, "");
  const qCode = normalizeCode(rawQ).toLowerCase();

  const scored = [];
  for (const it of masterItems) {
    if (marketFilter !== "ALL") {
      if (marketFilter === "ETF" && it.assetType !== "ETF") continue;
      if (marketFilter !== "ETF" && it.market !== marketFilter) continue;
    }
    const codeL = String(it.code || "").toLowerCase();
    const nameL = String(it.name || "").toLowerCase();
    const nameCompact = nameL.replace(/\s+/g, "");

    let score = 0;
    if (codeL === qCode) score = 1000;
    else if (codeL.startsWith(qCode) && qCode.length >= 2) score = 800;
    else if (nameCompact === qNorm) score = 950;
    else if (nameCompact.startsWith(qNorm)) score = 700;
    else if (nameCompact.includes(qNorm)) score = 500;
    else if (codeL.includes(qCode) && qCode.length >= 3) score = 400;
    else continue;

    // 거래정지/상장폐지 종목은 하단 정렬
    if (it.status === "DELISTED") score -= 250;
    else if (it.status === "HALTED") score -= 100;

    scored.push({ item: it, score });
  }

  scored.sort((a, b) => b.score - a.score || a.item.name.length - b.item.name.length || a.item.name.localeCompare(b.item.name, "ko"));
  return scored.slice(0, limit).map((x) => x.item);
}

/**
 * 보유종목 현재가·기준일·지연/누락·차트분석 가능 여부 해석
 * - 결측 시 0원 채우기 금지 (null 유지)
 * - 이전 기준일 종가를 당일 종가처럼 표시하지 않고 isStale=true 및 priceAsOfDate 명시
 */
export function resolveHoldingPrice(holding, marketPrices = {}, screenerPriceMap = {}, expectedAsOfDate = null, screenerTickers = new Set()) {
  const code = normalizeCode(holding.code || holding.ticker);
  const mp = marketPrices?.[code] || null;
  const sp = screenerPriceMap?.[holding.ticker] || screenerPriceMap?.[`${code}.KS`] || screenerPriceMap?.[`${code}.KQ`] || null;

  const hasScreenerChart = screenerTickers.has(holding.ticker) || screenerTickers.has(`${code}.KS`) || screenerTickers.has(`${code}.KQ`);
  const aiChartCapability = hasScreenerChart ? "SCREENER_FULL" : "PRICE_ONLY_MANUAL_AI";

  let price = null;
  let changePct = null;
  let priceAsOfDate = null;
  let priceSource = "MISSING";
  let status = holding.instrumentStatus || "ACTIVE";

  if (mp && mp.c != null && Number.isFinite(Number(mp.c)) && Number(mp.c) > 0) {
    price = Number(mp.c);
    changePct = mp.r != null && Number.isFinite(Number(mp.r)) ? Number(mp.r) : null;
    priceAsOfDate = mp.d || null;
    priceSource = "MARKET_BULK";
    if (status === "ACTIVE" && mp.s) status = mp.s;
  } else if (sp && sp.price != null && Number.isFinite(Number(sp.price)) && Number(sp.price) > 0) {
    price = Number(sp.price);
    changePct = sp.changePct != null && Number.isFinite(Number(sp.changePct)) ? Number(sp.changePct) : null;
    priceAsOfDate = sp.asOfDate || null;
    priceSource = "SCREENER_MAP";
  } else if (holding.manualPrice != null && Number.isFinite(Number(holding.manualPrice)) && Number(holding.manualPrice) > 0) {
    price = Number(holding.manualPrice);
    priceAsOfDate = holding.manualPriceDate || null;
    priceSource = "MANUAL_OVERRIDE";
  }

  const isMissing = price == null;
  const isStale = Boolean(!isMissing && expectedAsOfDate && priceAsOfDate && priceAsOfDate < expectedAsOfDate);
  const isHalted = status === "HALTED";
  const isDelisted = status === "DELISTED";

  return {
    code,
    price,
    changePct,
    priceAsOfDate,
    priceSource,
    status,
    isMissing,
    isStale,
    isHalted,
    isDelisted,
    aiChartCapability,
  };
}
