#!/usr/bin/env node
/**
 * 주간 경제지표 JSON -> PC/모바일 반응형 홈페이지(단일 Self-contained HTML) 생성 스크립트
 * - data/weekly/*.json 전체를 읽어 주차별 전환(아카이브) 지원
 * - 모바일(360~430px): 2열 KPI 요약 카드 + 첫 열 고정(Sticky) 가로 스크롤 표 + 섹션 퀵탭 + 다크모드
 * - PC(1024px+): 대시보드형 6열 KPI 카드 + 풀와이드 시계열 표 + 2단 거시/부동산 그리드
 * - 각 섹션 코멘트 아래 수집된 뉴스 원문 링크 아코디언 포함
 *
 * 사용법:
 *   node scripts/render_web.mjs
 * 출력:
 *   output/web/{weekId}_Weekly_Financial_Brief_v{N}.html (기존 파일 덮어쓰지 않고 자동 버전업)
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { getExtraStyles, getExtraClientScript } from "./web_templates.mjs";
import { scanPublicOutputForSecrets } from "../lib/security.mjs";
import { buildPrivatePortfolioHtml } from "./render_private_portfolio.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const WEEKLY_DIR = path.join(ROOT, "data", "weekly");
const SCREENER_PUBLIC_PATH = path.join(ROOT, "data", "screener_public_latest.json");
const PRIVATE_PRICES_PATH = path.join(ROOT, "data", "private_price_map.json");
const KRX_MASTER_PATH = path.join(ROOT, "data", "krx_master.json");
const KRX_PRICES_PATH = path.join(ROOT, "data", "krx_prices.json");
const SIGNAL_HISTORY_PATH = path.join(ROOT, "data", "history", "passed_signals.json");
const AI_REVIEWS_PATH = path.join(ROOT, "data", "ai_reviews.json");
const FIREBASE_CONFIG_PATH = path.join(ROOT, "config", "firebase_web_config.json");
const WEB_DIR = path.join(ROOT, "output", "web");
const PUBLIC_DIR = path.join(ROOT, "output", "public");
const PRIVATE_DIR = path.join(ROOT, "output", "private");
const DEPLOY_DIR = path.join(ROOT, "weekly-brief");

fs.mkdirSync(WEB_DIR, { recursive: true });
fs.mkdirSync(PUBLIC_DIR, { recursive: true });
fs.mkdirSync(PRIVATE_DIR, { recursive: true });

function loadEnv() {
  const envPath = path.join(ROOT, ".env");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const eq = t.indexOf("=");
    if (eq === -1) continue;
    const k = t.slice(0, eq).trim();
    const v = t.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (!process.env[k]) process.env[k] = v;
  }
}
loadEnv();

function isStrongSitePassword(pw) {
  if (!pw || typeof pw !== "string") return false;
  if (/^\d{1,12}$/.test(pw.trim())) return false;
  if (pw.length < 12) return false;
  const kinds = [/[A-Za-z]/.test(pw), /[0-9]/.test(pw), /[^A-Za-z0-9]/.test(pw)].filter(Boolean).length;
  return kinds >= 2;
}

function encryptSitePayload(obj, password) {
  const iterations = 250000;
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const meta = { envelopeVersion: 1, schemaVersion: 2, kdf: "PBKDF2-HMAC-SHA256", iterations, alg: "AES-256-GCM" };
  const aad = Buffer.from(JSON.stringify(meta), "utf8");
  const key = crypto.pbkdf2Sync(password, salt, iterations, 32, "sha256");
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(aad);
  const enc = Buffer.concat([cipher.update(Buffer.from(JSON.stringify(obj), "utf8")), cipher.final()]);
  const tag = cipher.getAuthTag();
  return { ...meta, salt: salt.toString("base64"), iv: iv.toString("base64"), tag: tag.toString("base64"), ciphertext: enc.toString("base64") };
}

function loadAllWeeklyReports() {
  if (!fs.existsSync(WEEKLY_DIR)) return [];
  const files = fs
    .readdirSync(WEEKLY_DIR)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .reverse(); // 최신 주차가 맨 앞
  const reports = [];
  for (const f of files) {
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(WEEKLY_DIR, f), "utf8"));
      reports.push(raw);
    } catch (e) {
      console.warn(`[WARN] ${f} 읽기 실패: ${e.message}`);
    }
  }
  return reports;
}

function getNextVersion(dir, weekId) {
  const prefix = `${weekId}_Weekly_Financial_Brief_v`;
  const files = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
  let maxVer = 0;
  for (const f of files) {
    if (!f.startsWith(prefix) || !f.endsWith(".html")) continue;
    const numStr = f.slice(prefix.length, -".html".length);
    const n = Number.parseInt(numStr, 10);
    if (!Number.isNaN(n) && n > maxVer) maxVer = n;
  }
  return maxVer + 1;
}

function packMarketMaster(krxMaster) {
  if (!krxMaster || !Array.isArray(krxMaster.items)) return null;
  const rows = krxMaster.items.map((x) => [
    String(x.code),
    String(x.name),
    x.market === "KOSDAQ" ? "Q" : "P",
    x.assetType === "ETF" ? "E" : x.assetType === "PREFERRED" ? "U" : "S",
    x.status === "HALTED" ? "H" : x.status === "DELISTED" ? "D" : "A",
  ]);
  return { meta: krxMaster.meta || {}, rows };
}

function buildWebHtml(reports, screener, versionTag, downloadFilename, password = "", marketMaster = null, marketPrices = null, signalHistory = null, firebaseConfig = null, aiReviews = null) {
  const isEncrypted = Boolean(password);
  const kstNow = new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().replace("T", " ").slice(0, 16) + " KST";
  const buildMeta = {
    updatedAtKst: kstNow,
    marketAsOfDate: screener?.asOfDate || marketPrices?.meta?.asOfDate || reports[0]?.meta?.targetDate || null,
    aiCommentDate: reports[0]?.meta?.aiCommentDate || reports[0]?.meta?.targetDate || null,
  };
  const payloadObj = { reports, screener, marketMaster, marketPrices, signalHistory, aiReviews, buildMeta, firebaseConfig, portfolio: null };
  const encryptedBlob = isEncrypted ? encryptSitePayload(payloadObj, password) : null;
  const payloadScript = isEncrypted
    ? `const ENCRYPTED_BUNDLE = ${JSON.stringify(encryptedBlob)}; let REPORTS = [], SCREENER_DATA = null, MARKET_MASTER = null, MARKET_PRICES = null, SIGNAL_HISTORY = null, AI_REVIEWS = null, BUILD_META = null, DEFAULT_FIREBASE_CONFIG = null, DEFAULT_PORTFOLIO = null;`
    : `const ENCRYPTED_BUNDLE = null; let REPORTS = ${JSON.stringify(reports).replace(/</g, "\\u003c")}; let SCREENER_DATA = ${JSON.stringify(screener).replace(/</g, "\\u003c")}; let MARKET_MASTER = ${JSON.stringify(marketMaster).replace(/</g, "\\u003c")}; let MARKET_PRICES = ${JSON.stringify(marketPrices).replace(/</g, "\\u003c")}; let SIGNAL_HISTORY = ${JSON.stringify(signalHistory).replace(/</g, "\\u003c")}; let AI_REVIEWS = ${JSON.stringify(aiReviews).replace(/</g, "\\u003c")}; let BUILD_META = ${JSON.stringify(buildMeta)}; let DEFAULT_FIREBASE_CONFIG = ${JSON.stringify(firebaseConfig)}; let DEFAULT_PORTFOLIO = null;`;

  const latestTitle = reports[0]?.meta
    ? `${reports[0].meta.reportTitle} · ${reports[0].meta.year}년 ${reports[0].meta.monthLabel} ${reports[0].meta.weekLabel} (${versionTag})`
    : `WEEKLY FINANCIAL BRIEF (${versionTag})`;

  return `<!DOCTYPE html>
<html lang="ko" data-theme="light">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
<title>${latestTitle}</title>
<style>
  /* HYUN Standard Design Tokens (Crimson #C8102E · Ivory #F5F1E8 · Pretendard Variable) */
  :root {
    --hy-primary: #C8102E;
    --hy-ivory: #F5F1E8;
    --hy-text: #45433F;
    --hy-border: #D9CFC0;
    --hy-background: #FAF8F4;
    --hy-surface: #FFFFFF;
    --hy-hover: #A90D27;
    --hy-active: #8C0B20;
    --hy-subtle: #F9E9EC;
    --hy-muted: #716B62;
    --hy-success: #34765A;
    --hy-info: #3D7098;
    --hy-warning: #94631A;
    --hy-error: #B42318;

    --bg: #FAF8F4;
    --surface: #FFFFFF;
    --surface-sub: #F5F1E8;
    --surface-anchor: #EFEAE0;
    --border: #D9CFC0;
    --text: #32302C;
    --text-sub: #5A564F;
    --text-muted: #716B62;
    --primary: #B84A5A;
    --primary-soft: #9E3B4A;
    --primary-bg: #F6E9EC;
    /* 금융 등락·경고 색상 (국내 증권사 표준 유지: 양봉/상승 #D32F2F, 음봉/하락 #1565C0) */
    --up: #D32F2F;
    --up-bg: #FDF0F0;
    --down: #1565C0;
    --down-bg: #EDF4FB;
    --flat: #716B62;
    --flat-bg: #F0ECE4;
    --shadow: 0 2px 10px rgba(69, 67, 63, 0.07);
    --radius: 12px;
  }

  [data-theme="dark"] {
    --bg: #161513;
    --surface: #211F1C;
    --surface-sub: #2A2723;
    --surface-anchor: #322E29;
    --border: #3E3932;
    --text: #F5F1E8;
    --text-sub: #D6CFC3;
    --text-muted: #A69E92;
    --primary: #E03E56;
    --primary-soft: #C8102E;
    --primary-bg: rgba(200, 16, 46, 0.16);
    --up: #F87171;
    --up-bg: rgba(248, 113, 113, 0.15);
    --down: #60A5FA;
    --down-bg: rgba(96, 165, 250, 0.15);
    --flat: #A69E92;
    --flat-bg: rgba(166, 158, 146, 0.14);
    --shadow: 0 4px 16px rgba(0, 0, 0, 0.42);
  }

  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  html { scroll-behavior: smooth; overflow-x: clip; }
  body {
    margin: 0;
    background: var(--bg);
    color: var(--text);
    font-family: "Pretendard Variable", Pretendard, "맑은 고딕", "Malgun Gothic", -apple-system, BlinkMacSystemFont, sans-serif;
    font-size: 14px;
    line-height: 1.55;
    overflow-x: clip;
    max-width: 100%;
  }

  /* 상단 고정 래퍼 (헤더 + 바로가기 탭 동시 고정) */
  .sticky-top {
    position: -webkit-sticky;
    position: sticky;
    top: 0;
    z-index: 100;
    box-shadow: 0 2px 12px rgba(69, 67, 63, 0.14);
  }

  /* 상단 헤더 (시안 C-3: 웜 샌드 초슬림 1단 통합 + 하단 파스텔 로즈 포인트 라인) */
  .topbar {
    background: #F2EDE4;
    color: #34302C;
    border-bottom: 2.5px solid #D47482;
    padding: 7px 14px;
    position: relative;
  }
  [data-theme="dark"] .topbar {
    background: #23201C;
    color: #F5F1E8;
    border-bottom-color: #B85A68;
  }
  .topbar-inner {
    max-width: 1120px;
    margin: 0 auto;
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 8px 12px;
  }
  .brand-wrap {
    display: flex;
    align-items: center;
    gap: 9px;
  }
  .brand-symbol {
    width: 28px;
    height: 28px;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .brand h1 {
    margin: 0;
    font-size: 15px;
    font-weight: 800;
    letter-spacing: -0.2px;
    color: var(--text);
    line-height: 1.25;
  }
  .brand h1 .ver-tag {
    font-size: 11.5px;
    font-weight: 700;
    color: #8A8278;
    margin-left: 4px;
  }
  .brand .meta-line {
    font-size: 11px;
    color: var(--text-muted);
    margin-top: 1px;
    line-height: 1.2;
  }
  .controls {
    display: flex;
    align-items: center;
    gap: 5px;
    flex-wrap: wrap;
  }
  .week-select {
    background: var(--surface);
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: 7px;
    padding: 4px 8px;
    font-size: 11.5px;
    font-weight: 600;
    cursor: pointer;
    outline: none;
  }
  .week-select option {
    background: var(--surface);
    color: var(--text);
  }
  .icon-btn {
    background: #FAF8F4;
    color: #554F47;
    border: 1px solid #DDD4C5;
    border-radius: 7px;
    padding: 4px 8px;
    font-size: 11.5px;
    font-weight: 600;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 3px;
    white-space: nowrap;
  }
  .icon-btn:hover { background: #FFFFFF; border-color: #D8A9B1; color: #9E3848; }
  [data-theme="dark"] .icon-btn {
    background: #2C2823;
    color: #E2DBD0;
    border-color: #463F37;
  }

  /* 섹션 빠른 이동 탭 */
  .nav-wrap {
    background: var(--surface);
    border-bottom: 1px solid var(--border);
  }
  .nav-tabs {
    max-width: 1120px;
    margin: 0 auto;
    display: flex;
    gap: 6px;
    padding: 9px 12px;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .nav-tabs::-webkit-scrollbar { display: none; }
  .nav-tab {
    flex: 0 0 auto;
    text-decoration: none;
    color: var(--text-sub);
    background: var(--surface-sub);
    border: 1px solid var(--border);
    padding: 5px 12px;
    border-radius: 999px;
    font-size: 12.5px;
    font-weight: 600;
    transition: all 0.15s ease;
  }
  .nav-tab:hover, .nav-tab.active {
    background: var(--primary);
    color: #FFFFFF;
    border-color: var(--primary);
  }

  /* 메인 컨테이너 */
  .container {
    max-width: 1120px;
    width: 100%;
    margin: 0 auto;
    padding: 16px 12px 40px;
  }

  /* 핵심 KPI 카드 */
  .kpi-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
    margin-bottom: 18px;
  }
  @media (min-width: 640px) {
    .kpi-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
  }
  @media (min-width: 1024px) {
    .kpi-grid { grid-template-columns: repeat(6, minmax(0, 1fr)); }
    .container { padding: 20px 16px 48px; }
    .brand h1 { font-size: 24px; }
  }
  .kpi-card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 11px 11px;
    box-shadow: var(--shadow);
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 4px;
    min-width: 0;
  }
  @media (max-width: 640px) {
    .topbar { padding: 8px 10px 7px; }
    .topbar-inner { gap: 6px; }
    .brand .eyebrow { display: none; }
    .brand h1 { font-size: 15.5px; }
    .brand .meta-line { font-size: 10.5px; margin-top: 1px; }
    .nav-tabs { padding: 6px 10px; }
    .nav-tab { padding: 4px 10px; font-size: 11.5px; }
    .card { scroll-margin-top: 145px; }
  }
  @media (max-width: 480px) {
    .kpi-val { font-size: 16px; }
    .spark { width: 42px; height: 20px; }
    .week-select { font-size: 11.5px; padding: 5px 7px; }
    .icon-btn { font-size: 11px; padding: 5px 7px; }
  }
  .kpi-top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 6px;
  }
  .kpi-label {
    font-size: 12px;
    font-weight: 700;
    color: var(--text-sub);
  }
  .kpi-date {
    font-size: 10.5px;
    color: var(--text-muted);
  }
  .kpi-val {
    font-size: 18px;
    font-weight: 800;
    letter-spacing: -0.3px;
    font-variant-numeric: tabular-nums;
  }
  .kpi-bottom {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-top: 2px;
  }
  .badge {
    display: inline-block;
    padding: 2px 7px;
    border-radius: 6px;
    font-size: 11.5px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .badge.up { color: var(--up); background: var(--up-bg); }
  .badge.down { color: var(--down); background: var(--down-bg); }
  .badge.flat { color: var(--flat); background: var(--flat-bg); }
  .spark { width: 56px; height: 22px; overflow: visible; }

  /* 섹션 카드 */
  .card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 16px;
    margin-bottom: 16px;
    box-shadow: var(--shadow);
    scroll-margin-top: 132px;
    min-width: 0;
    max-width: 100%;
  }
  .sec-head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 6px;
    padding-bottom: 10px;
    margin-bottom: 12px;
    border-bottom: 2px solid var(--primary);
  }
  .sec-num {
    font-size: 14px;
    font-weight: 800;
    color: var(--primary);
  }
  .sec-title {
    font-size: 16px;
    font-weight: 800;
  }
  .sec-unit {
    margin-left: auto;
    font-size: 11.5px;
    color: var(--text-muted);
  }
  .scroll-hint {
    display: none;
    font-size: 11px;
    color: var(--text-muted);
    margin-bottom: 6px;
    text-align: right;
  }
  @media (max-width: 767px) {
    .scroll-hint { display: block; }
    .card { padding: 14px 12px; }
  }

  /* 반응형 시계열 테이블 (첫 열 고정 + 가로 스크롤) */
  .table-wrap {
    width: 100%;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
    border: 1px solid var(--border);
    border-radius: 8px;
  }
  table {
    width: 100%;
    border-collapse: separate;
    border-spacing: 0;
    font-variant-numeric: tabular-nums;
  }
  .ts-table th, .ts-table td {
    padding: 7px 9px;
    border-bottom: 1px solid var(--border);
    border-right: 1px solid var(--border);
    white-space: nowrap;
    font-size: 12.5px;
  }
  .ts-table tr:last-child td { border-bottom: none; }
  .ts-table th:last-child, .ts-table td:last-child { border-right: none; }

  .ts-table thead th {
    background: #3B3834;
    color: #F5F1E8;
    text-align: center;
    font-weight: 700;
  }
  .ts-table thead tr.hdr-sub th {
    background: #4E4A44;
    font-weight: 600;
    font-size: 11.5px;
    line-height: 1.25;
  }
  .ts-table thead tr.hdr-sub th.is-anchor {
    background: #615B53;
    color: #F5F1E8;
  }
  .ts-table thead tr.hdr-sub th.is-prev-month {
    background: #524D47;
    color: #F5F1E8;
  }
  .ts-table thead th.hdr-prev-month {
    background: #334155;
  }
  .ts-table thead .wk {
    font-size: 10.5px;
    opacity: 0.88;
  }
  /* 첫 열 고정 */
  .ts-table th.sticky-col,
  .ts-table td.sticky-col {
    position: sticky;
    left: 0;
    z-index: 2;
    min-width: 96px;
  }
  .ts-table thead th.sticky-col { z-index: 3; }
  .ts-table td.sticky-col {
    background: var(--surface-sub);
    font-weight: 700;
    color: var(--text);
    box-shadow: 2px 0 6px rgba(0, 0, 0, 0.05);
    min-width: 118px;
  }
  .metric-src {
    display: block;
    font-size: 10px;
    font-weight: 500;
    color: var(--text-muted);
    margin-top: 1px;
    line-height: 1.2;
  }
  .ts-table td.num { text-align: right; }
  .ts-table td.is-anchor {
    background: var(--surface-anchor);
    color: var(--text-sub);
  }
  .ts-table td.is-prev-month {
    background: rgba(148, 163, 184, 0.16);
    color: var(--text-sub);
    font-weight: 600;
  }
  .ts-table td.chg {
    font-weight: 800;
    background: var(--surface-sub);
  }
  .ts-table td.reason-col {
    white-space: normal;
    min-width: 220px;
    max-width: 300px;
    font-size: 11.8px;
    line-height: 1.4;
    color: var(--text-sub);
    text-align: left;
  }

  /* 모바일 전용: 표 아래 변동 사유 리스트 (안 A) */
  .mobile-reasons {
    display: none;
    margin-top: 10px;
    padding: 10px 12px;
    background: var(--surface-sub);
    border: 1px solid var(--border);
    border-radius: 8px;
  }
  .mobile-reasons-title {
    font-size: 11.5px;
    font-weight: 800;
    color: var(--primary);
    margin-bottom: 6px;
    letter-spacing: 0.2px;
  }
  .mobile-reason-item {
    padding: 6px 0;
    border-bottom: 1px dashed var(--border);
    font-size: 12.5px;
    line-height: 1.45;
  }
  .mobile-reason-item:last-child { border-bottom: none; padding-bottom: 0; }
  .mobile-reason-head {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-bottom: 2px;
  }
  .mobile-reason-name {
    font-weight: 700;
    color: var(--text);
  }
  .mobile-reason-text {
    color: var(--text-sub);
  }
  @media (max-width: 768px) {
    .ts-table th.reason-th,
    .ts-table td.reason-col {
      display: none;
    }
    .mobile-reasons {
      display: block;
    }
  }
  .up { color: var(--up) !important; }
  .down { color: var(--down) !important; }
  .flat { color: var(--flat) !important; }

  /* 코멘트 박스 */
  .comment-box {
    margin-top: 12px;
    padding: 11px 13px;
    background: var(--surface-sub);
    border-left: 3.5px solid var(--primary);
    border-radius: 0 8px 8px 0;
    font-size: 13px;
    color: var(--text);
    line-height: 1.6;
  }
  .comment-label {
    font-size: 11px;
    font-weight: 800;
    color: var(--primary);
    margin-bottom: 3px;
    text-transform: uppercase;
    letter-spacing: 0.4px;
  }

  /* 뉴스 원문 아코디언 */
  .news-details {
    margin-top: 8px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--surface);
  }
  .news-details summary {
    padding: 8px 12px;
    font-size: 12px;
    font-weight: 700;
    color: var(--text-sub);
    cursor: pointer;
    list-style: none;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .news-details summary::-webkit-details-marker { display: none; }
  .news-details summary::after {
    content: "▾";
    font-size: 13px;
    transition: transform 0.15s;
  }
  .news-details[open] summary::after { transform: rotate(180deg); }
  .news-list {
    list-style: none;
    margin: 0;
    padding: 0 12px 10px;
    border-top: 1px solid var(--border);
  }
  .news-list li {
    padding: 7px 0;
    border-bottom: 1px dashed var(--border);
    font-size: 12.5px;
  }
  .news-list li:last-child { border-bottom: none; }
  .news-list a {
    color: var(--text);
    text-decoration: none;
    font-weight: 500;
  }
  .news-list a:hover { color: var(--primary); text-decoration: underline; }
  .news-src {
    display: inline-block;
    font-size: 11px;
    color: var(--text-muted);
    margin-left: 6px;
  }

  /* 2단 그리드 (거시 + 부동산) */
  .grid-2 {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
    margin-bottom: 16px;
  }
  @media (min-width: 820px) {
    .grid-2 { grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr); }
  }
  .grid-2 .card { margin-bottom: 0; }

  .simple-table th, .simple-table td {
    padding: 8px 10px;
    border-bottom: 1px solid var(--border);
    border-right: 1px solid var(--border);
    font-size: 12.5px;
  }
  .simple-table tr:last-child td { border-bottom: none; }
  .simple-table th:last-child, .simple-table td:last-child { border-right: none; }
  .simple-table thead th {
    background: #1B365D;
    color: #FFFFFF;
    text-align: center;
    font-weight: 700;
  }
  .simple-table td.lbl { background: var(--surface-sub); font-weight: 700; white-space: nowrap; }
  .simple-table td.c { text-align: center; }
  .simple-table td.r { text-align: right; }
  .note {
    font-size: 11.5px;
    color: var(--text-muted);
    margin-top: 7px;
  }

  footer {
    text-align: center;
    font-size: 11.5px;
    color: var(--text-muted);
    padding: 16px 12px 32px;
    border-top: 1px solid var(--border);
    max-width: 1120px;
    margin: 0 auto;
  }

  /* 인쇄 전용 A4 가로(Landscape) 1페이지 요약 보고서 */
  .print-only { display: none; }

  @page {
    size: A4 landscape;
    margin: 5.5mm 6.5mm;
  }
  @media print {
    html, body {
      background: #FFFFFF !important;
      color: #32302C !important;
      font-family: "맑은 고딕", "Malgun Gothic", sans-serif !important;
      font-size: 6.5pt !important;
      line-height: 1.22 !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .sticky-top, .topbar, .nav-wrap, main#app, footer { display: none !important; }
    .print-only { display: block !important; }
    .p-banner {
      background: #8C0B20;
      color: #F5F1E8;
      padding: 5px 10px;
      border-radius: 3px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 5px;
    }
    .p-banner h1 { margin: 0; font-size: 11.5pt; font-weight: 800; letter-spacing: 0.3px; color: #FFFFFF; }
    .p-banner .p-eyebrow { font-size: 5.8pt; color: #F5DFC6; letter-spacing: 0.6px; }
    .p-banner .p-meta { text-align: right; font-size: 6.5pt; color: #F9E9EC; }
    .p-sec-title {
      font-size: 7.2pt;
      font-weight: 800;
      color: #8C0B20;
      border-bottom: 1.2px solid #C8102E;
      padding-bottom: 1px;
      margin: 4px 0 2.5px;
      display: flex;
      justify-content: space-between;
      align-items: baseline;
    }
    .p-sec-title span.u { font-size: 5.8pt; font-weight: 500; color: #64748B; }
    .p-table {
      width: 100%;
      border-collapse: collapse;
      font-variant-numeric: tabular-nums;
      margin-bottom: 3px;
    }
    .p-table th, .p-table td {
      border: 0.45px solid #CBD5E1;
      padding: 1.5px 3px;
      font-size: 6.1pt;
    }
    .p-table thead th {
      background: #3B3834;
      color: #F5F1E8;
      text-align: center;
      font-weight: 700;
      line-height: 1.15;
    }
    .p-table thead th.p-pm { background: #524D47; }
    .p-table thead th.p-an { background: #615B53; }
    .p-table td.cat {
      background: #F1F5F9;
      font-weight: 700;
      text-align: center;
      color: #1B365D;
      white-space: nowrap;
      width: 4.5%;
    }
    .p-table td.nm {
      font-weight: 700;
      white-space: nowrap;
      width: 10.5%;
    }
    .p-table td.nm small {
      display: block;
      font-size: 4.8pt;
      font-weight: 400;
      color: #64748B;
      line-height: 1.05;
    }
    .p-table td.num { text-align: right; white-space: nowrap; width: 4.9%; }
    .p-table td.p-pm-td { background: #E9EEF5; font-weight: 600; color: #334155; }
    .p-table td.p-an-td { background: #F4F7FA; color: #475569; }
    .p-table td.chg { text-align: right; font-weight: 800; white-space: nowrap; width: 5.5%; background: #FAFAFA; }
    .p-table td.rsn { font-size: 5.9pt; color: #334155; line-height: 1.2; }
    .p-up { color: #C62828 !important; }
    .p-down { color: #1565C0 !important; }
    .p-flat { color: #64748B !important; }
    .p-flow-bar {
      background: #F8FAFC;
      border: 0.5px solid #CBD5E1;
      border-left: 2.5px solid #1B365D;
      padding: 2.5px 6px;
      font-size: 6.2pt;
      margin-bottom: 4px;
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
    }
    .p-grid-2 {
      display: grid;
      grid-template-columns: 1.15fr 1fr;
      gap: 7px;
      margin-top: 1px;
    }
    .p-box {
      border: 0.45px solid #CBD5E1;
      border-radius: 3px;
      padding: 3.5px 5.5px;
      background: #FFFFFF;
    }
    .p-list {
      margin: 1.5px 0 0;
      padding-left: 11px;
      font-size: 5.9pt;
      line-height: 1.25;
      color: #1F2937;
    }
    .p-list li { margin-bottom: 1.2px; }
    .p-foot {
      margin-top: 4px;
      padding-top: 2px;
      border-top: 0.5px solid #CBD5E1;
      display: flex;
      justify-content: space-between;
      font-size: 5.4pt;
      color: #64748B;
    }
  }
  ${getExtraStyles()}
</style>
</head>
<body>
  <div id="lockScreen" class="lock-screen" style="display:${isEncrypted ? "flex" : "none"}">
    <form class="lock-card" onsubmit="unlockApp(event)">
      <div class="lock-icon" style="display:flex;justify-content:center;margin-bottom:10px">
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="17 0 420 400" width="54" height="52" aria-label="HYUN 심볼"><path fill="#C8102E" fill-rule="evenodd" d="M67 196 C70 117 145 16 246 16 Q323 16 377 83 Q366 105 323 124 Q347 103 347 92 C335 66 294 34 239 34 C156 34 82 115 75 195ZM28 203 C144 209 327 145 370 110 Q397 90 393 63 Q442 88 418 153 Q405 144 398 128 C365 159 249 193 175 207 C83 225 52 228 28 203ZM70 236 C160 235 349 193 396 154 Q405 166 420 174 C432 405 121 474 70 236ZM123 263 Q170 249 193 222 Q137 255 98 253 L84 249 C101 315 177 375 259 363 L259 297 L285 293 L285 356 Q300 351 311 344 L311 282 Q240 300 202 283 Q262 280 346 262 L337 276 L337 324 Q392 269 391 177 L387 179 Q370 232 351 256 L322 263 Q342 237 357 189 L352 191 Q326 249 304 266 L276 271 Q300 246 317 200 L311 203 Q283 252 255 274 L226 278 Q260 246 277 209 L273 211 Q232 264 192 281 L166 276 Q210 256 236 216 L233 218 Q185 258 146 270Z"/></svg>
      </div>
      <h2>HYUN · FINANCIAL BRIEF</h2>
      <p>강력한 비밀번호를 입력하면 AES-256-GCM으로 복호화됩니다.<br/>(Korean Heritage, Modern Intelligence.)</p>
      <input id="pwInput" class="lock-input" type="password" autocomplete="current-password" placeholder="비밀번호 입력 (12자 이상)" autofocus />
      <button class="lock-btn" type="submit">잠금 해제</button>
      <div id="lockErr" class="lock-err"></div>
    </form>
  </div>

  <div id="pwModal" class="modal-backdrop" role="dialog" aria-modal="true" aria-label="설정 및 비밀번호 변경">
    <form class="modal-box" onsubmit="handlePasswordChange(event)">
      <h3>🔑 설정 · 비밀번호 변경 (AES-256-GCM)</h3>
      <div class="hint">
        <strong>변경 범위 구분 (정적 웹 특성):</strong><br/>
        • <b>브라우저 저장 데이터:</b> 현재 기기에 암호화 저장된 보유자산·매매일지·AI 진단 이력을 즉시 새 비밀번호로 재암호화합니다.<br/>
        • <b>정적 사이트 배포:</b> 새 비밀번호로 재암호화된 HTML 파일이 다운로드되며, 다음 빌드 반영을 위해 로컬 <code>.env</code>의 <code>REPORT_PASSWORD</code>도 변경해 주세요.
      </div>
      <div class="form-field" style="margin-bottom:8px"><label>현재 비밀번호</label><input id="curPwField" type="password" placeholder="현재 비밀번호 입력" ${isEncrypted ? "required" : ""} /></div>
      <div class="form-field"><label>새 비밀번호 (12자 이상, 영문+숫자/특수문자)</label><input id="newPwField" type="password" required placeholder="예: MyInvest#2026!Safe" oninput="onNewPwInput(this.value)" /></div>
      <div class="pw-strength"><div id="pwStrengthBar" class="pw-strength-bar"></div></div>
      <div id="pwStrengthTxt" style="font-size:11px;margin-bottom:8px;font-weight:700"></div>
      <div class="form-field" style="margin-bottom:10px"><label>새 비밀번호 확인</label><input id="cfmPwField" type="password" required placeholder="새 비밀번호 다시 입력" /></div>
      <div class="form-field" style="margin-bottom:12px">
        <label>적용 범위 선택</label>
        <select id="pwScopeField">
          <option value="BOTH">① 브라우저 저장 데이터 + ② 재암호화 HTML 다운로드 (권장)</option>
          <option value="LOCAL_ONLY">① 브라우저 저장 데이터만 재암호화</option>
        </select>
      </div>
      <div style="display:flex;gap:8px;justify-content:flex-end">
        <button class="btn-outline" type="button" onclick="closePasswordModal()">닫기</button>
        <button class="btn-primary" type="submit">비밀번호 변경 실행</button>
      </div>
      <div id="pwChangeMsg" style="margin-top:10px;font-size:12px;line-height:1.45;font-weight:600"></div>
    </form>
  </div>

  <div id="cloudSyncModal" class="modal-backdrop" role="dialog" aria-modal="true" aria-label="Firebase 실시간 동기화 설정">
    <form class="modal-box" onsubmit="connectFirebaseSync(event)">
      <h3>☁️ PC · 스마트폰 실시간 동기화 (Firebase Spark 무료)</h3>
      <div class="hint">
        <strong>보안 원칙:</strong> Firestore에는 브라우저에서 <b>AES-256-GCM 암호화된 암호문만</b> 저장되며 본인 UID 계정만 접근 가능합니다. (유료 전환·결제 계정 불필요)
      </div>
      <div class="form-field" style="margin-bottom:8px">
        <label>Firebase 웹 앱 설정 JSON (<code>apiKey, authDomain, projectId, appId</code>)</label>
        <textarea id="fbConfigField" rows="3" style="width:100%;padding:7px;border:1px solid var(--border);border-radius:7px;font-family:monospace;font-size:11.5px" placeholder='{"apiKey":"...","authDomain":"...","projectId":"...","appId":"..."}'></textarea>
      </div>
      <div class="form-field" style="margin-bottom:8px"><label>Firebase 본인 계정 이메일</label><input id="fbEmailField" type="email" required placeholder="본인 전용 계정 이메일" /></div>
      <div class="form-field" style="margin-bottom:8px"><label>Firebase 로그인 비밀번호 (볼트 암호와 별개)</label><input id="fbPassField" type="password" required placeholder="Firebase Auth 비밀번호" /></div>
      <label style="display:flex;align-items:center;gap:6px;font-size:12px;font-weight:700;margin-bottom:10px;cursor:pointer">
        <input id="fbCompanyPcMode" type="checkbox" /> 🏢 회사 PC 모드 (메모리 전용 인증 · localStorage 저장 차단)
      </label>
      <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end">
        <button class="btn-outline" type="button" onclick="closeCloudSyncModal()">닫기</button>
        <button class="btn-outline" type="button" onclick="migrateLocalToCloud()">📦 백업 후 클라우드 무손실 이관</button>
        <button class="btn-primary" type="submit">로그인 · 실시간 동기화 시작</button>
      </div>
      <div id="fbSyncMsg" style="margin-top:10px;font-size:12px;line-height:1.45;font-weight:600"></div>
    </form>
  </div>

  <div id="memoModal" class="modal-backdrop" role="dialog" aria-modal="true" aria-label="보유 고민 및 AI 상의 기록">
    <form class="modal-box" style="max-width:520px" onsubmit="submitHoldingMemo(event)">
      <h3 id="memoModalTitle">📝 보유 고민 · AI 상의 기록</h3>
      <input type="hidden" id="memoHoldingId" />
      <div class="hint">
        주가 반등 시 전량/분할 매도, 손절선 부근 보유/청산 고민 등 <b>AI와 상의한 내용과 내 생각</b>을 날짜별로 누적 기록합니다. (최초 매수 근거는 별도로 불변 보존됩니다.)
      </div>
      <div class="form-field" style="margin-bottom:8px">
        <label>기록 구분</label>
        <select id="memoCategory">
          <option value="익절·분할매도 고민">🎯 익절 · 분할매도 고민</option>
          <option value="손절·보유 고민">🚨 손절 · 추가 보유 고민</option>
          <option value="AI 상의 요약">🤖 AI와 상의한 내용 요약</option>
          <option value="시나리오 메모">📝 기타 시나리오 메모</option>
        </select>
      </div>
      <div class="form-field" style="margin-bottom:8px">
        <label>내 생각 · AI 상의 내용 *</label>
        <textarea id="memoContent" rows="4" required style="width:100%;padding:8px 10px;border:1px solid var(--border);border-radius:7px;background:var(--surface);color:var(--text);font-size:13px;line-height:1.5;resize:vertical" placeholder="예: 25,000원 반등 시 절반 매도할지 전량 정리할지 AI와 상의함. 거래량 동반 돌파 시 절반만 익절하고 나머지는 20일선 이탈까지 보유 예정."></textarea>
      </div>
      <div class="form-field" style="margin-bottom:12px">
        <label>결론 / 다음 행동 (선택)</label>
        <input id="memoReason" placeholder="예: 종가 기준 손절선 이탈 여부 확인 후 결정" />
      </div>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-bottom:12px">
        <button class="btn-outline" type="button" onclick="closeMemoModal()">닫기</button>
        <button class="btn-primary" type="submit">기록 저장</button>
      </div>
      <div style="border-top:1px solid var(--border);padding-top:10px">
        <div style="font-size:11.5px;font-weight:700;color:var(--text-sub);margin-bottom:6px">📚 기존 기록 이력</div>
        <div id="memoHistoryList" style="max-height:180px;overflow-y:auto;font-size:12px;line-height:1.5"></div>
      </div>
    </form>
  </div>

  <div id="appShell" style="display:${isEncrypted ? "none" : "block"}">
  <div class="sticky-top">
    <header class="topbar">
      <div class="topbar-inner">
        <div class="brand-wrap">
          <div class="brand-symbol" aria-hidden="true">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="17 0 420 400" width="28" height="27"><path fill="#B84A5A" fill-rule="evenodd" d="M67 196 C70 117 145 16 246 16 Q323 16 377 83 Q366 105 323 124 Q347 103 347 92 C335 66 294 34 239 34 C156 34 82 115 75 195ZM28 203 C144 209 327 145 370 110 Q397 90 393 63 Q442 88 418 153 Q405 144 398 128 C365 159 249 193 175 207 C83 225 52 228 28 203ZM70 236 C160 235 349 193 396 154 Q405 166 420 174 C432 405 121 474 70 236ZM123 263 Q170 249 193 222 Q137 255 98 253 L84 249 C101 315 177 375 259 363 L259 297 L285 293 L285 356 Q300 351 311 344 L311 282 Q240 300 202 283 Q262 280 346 262 L337 276 L337 324 Q392 269 391 177 L387 179 Q370 232 351 256 L322 263 Q342 237 357 189 L352 191 Q326 249 304 266 L276 271 Q300 246 317 200 L311 203 Q283 252 255 274 L226 278 Q260 246 277 209 L273 211 Q232 264 192 281 L166 276 Q210 256 236 216 L233 218 Q185 258 146 270Z"/></svg>
          </div>
          <div class="brand">
            <h1 id="reportTitle">HYUN BRIEF <span class="ver-tag">${versionTag}</span></h1>
            <div class="meta-line" id="reportMeta"></div>
          </div>
        </div>
        <div class="mode-tabs" role="tablist">
          <button class="mode-tab active" data-mode="screener" onclick="switchMode('screener')">📈 상승 차트 발굴</button>
          <button class="mode-tab" data-mode="portfolio" onclick="switchMode('portfolio')">💼 보유자산 · 매매일지</button>
          <button class="mode-tab" data-mode="macro" onclick="switchMode('macro')">📊 주간 경제지표</button>
        </div>
        <div class="controls">
          <select id="weekSelect" class="week-select" aria-label="주차 선택"></select>
          <button id="themeBtn" class="icon-btn" type="button" title="다크모드">🌙</button>
          <button id="downloadHtmlBtn" class="icon-btn" type="button">⬇️ 저장</button>
          <button id="printBtn" class="icon-btn" type="button" onclick="window.print()">🖨️ 인쇄</button>
          <button id="pwChangeBtn" class="icon-btn" type="button" onclick="openPasswordModal()">🔑 암호</button>
          ${isEncrypted ? '<button id="lockNowBtn" class="icon-btn" type="button" onclick="lockNow()" title="잠금">🔒</button>' : ""}
        </div>
      </div>
    </header>

    <nav id="macroNavWrap" class="nav-wrap" style="display:none" aria-label="섹션 바로가기">
      <div class="nav-tabs">
        <a class="nav-tab active" href="#kpi">핵심 요약</a>
        <a class="nav-tab" href="#sec-equities">01 주식</a>
        <a class="nav-tab" href="#sec-flows">수급</a>
        <a class="nav-tab" href="#sec-bonds">02 채권</a>
        <a class="nav-tab" href="#sec-fx">03 환율·원자재·코인</a>
        <a class="nav-tab" href="#sec-macro">04 거시·부동산</a>
        <a class="nav-tab" href="#sec-schedule">06 일정</a>
        <a class="nav-tab" href="#sec-finance">07 금융업 동향</a>
      </div>
    </nav>
  </div>

  <main class="container" id="app"></main>

  <section id="print-summary" class="print-only" aria-label="A4 1페이지 인쇄 요약본"></section>

  <footer>
    데이터 출처: Yahoo Finance · FRED · 네이버 금융 · DefiLlama · 업비트 · 한국부동산원 · KB부동산 · 주요 언론 보도<br/>
    본 통합 웹은 시장 지표·1차 정량 분석을 제공하며, 개인 보유자산·매매일지·AI 진단 이력은 현재 브라우저에 AES-256-GCM 암호화 저장되어 공개 배포 파일에는 포함되지 않습니다.
  </footer>
  </div>

<script>
${payloadScript}

const esc = (s) => String(s ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;");

const fmtNum = (val, dec = 2) => {
  if (val == null || Number.isNaN(Number(val))) return "—";
  return Number(val).toLocaleString("en-US", {
    minimumFractionDigits: dec,
    maximumFractionDigits: dec,
  });
};

const fmtFlow = (val) => {
  if (val == null || Number.isNaN(Number(val))) return "—";
  const n = Math.round(Number(val));
  return (n > 0 ? "+" : "") + n.toLocaleString("en-US");
};

const fmtChange = (row) => {
  const v = row.weeklyChange;
  if (v == null || Number.isNaN(Number(v))) return { text: "—", cls: "flat" };
  const n = Number(v);
  const cls = n > 0 ? "up" : n < 0 ? "down" : "flat";
  const sign = n > 0 ? "+" : "";
  if (row.changeType === "pct") return { text: sign + n.toFixed(2) + "%", cls };
  if (row.changeType === "bp") return { text: sign + n.toFixed(1) + "bp", cls };
  if (row.changeType === "diff") return { text: sign + n.toFixed(row.decimals) + (row.unit || ""), cls };
  if (row.changeType === "sum") return { text: sign + Math.round(n).toLocaleString("en-US"), cls };
  return { text: sign + n, cls };
};

const calcRePct = (recent, base) => {
  if (recent == null || base == null || base === 0) return { text: "—", cls: "flat" };
  const pct = ((recent / base) - 1) * 100;
  const cls = pct > 0 ? "up" : pct < 0 ? "down" : "flat";
  return { text: (pct > 0 ? "+" : "") + pct.toFixed(2) + "%", cls };
};

function renderSparkline(row, cols) {
  const pts = cols.map((c) => row.values?.[c.date]).filter((v) => v != null && !Number.isNaN(Number(v)));
  if (pts.length < 2) return "";
  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const span = max - min || 1;
  const w = 56, h = 22, pad = 2;
  const coords = pts.map((v, i) => {
    const x = pad + (i / (pts.length - 1)) * (w - pad * 2);
    const y = h - pad - ((v - min) / span) * (h - pad * 2);
    return x.toFixed(1) + "," + y.toFixed(1);
  }).join(" ");
  const chg = row.weeklyChange ?? 0;
  const stroke = chg > 0 ? "var(--up)" : chg < 0 ? "var(--down)" : "var(--flat)";
  return \`<svg class="spark" viewBox="0 0 \${w} \${h}" aria-hidden="true"><polyline fill="none" stroke="\${stroke}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" points="\${coords}" /></svg>\`;
}

function renderNewsAccordion(items, label) {
  if (!items || items.length === 0) return "";
  const safeHref = (u) => {
    try { const p = new URL(String(u || "")); return (p.protocol === "https:" || p.protocol === "http:") ? p.href : "#"; } catch { return "#"; }
  };
  const lis = items.slice(0, 6).map((it) => {
    const cleanTitle = (it.title || "").replace(/\\s+-\\s+[^-]+$/, "");
    return \`<li><a href="\${esc(safeHref(it.link))}" target="_blank" rel="noopener noreferrer">\${esc(cleanTitle)}</a><span class="news-src">\${esc(it.source || "")}</span></li>\`;
  }).join("");
  return \`
    <details class="news-details">
      <summary>📰 \${esc(label)} 관련 기사 원문 보기 (\${Math.min(items.length, 6)}건)</summary>
      <ul class="news-list">\${lis}</ul>
    </details>
  \`;
}

function renderTimeSeriesCard(section, meta, commentText, metricComments, newsItems, anchorId) {
  const cols = meta.columns;
  const prevMonthCols = cols.filter((c) => c.kind === "prevMonth");
  const curMonthCols = cols.filter((c) => c.kind !== "prevMonth");
  const changeHeader = section.id === "flows" ? "주간 누적" : "주간변동";

  const rowsHtml = section.rows.map((row) => {
    const chg = fmtChange(row);
    const tds = cols.map((c) => {
      const val = row.values?.[c.date];
      const kindCls = c.kind === "prevMonth" ? " is-prev-month" : c.kind === "anchor" ? " is-anchor" : "";
      if (section.id === "flows") {
        const fCls = val > 0 ? " up" : val < 0 ? " down" : " flat";
        return \`<td class="num\${kindCls}\${val != null ? fCls : ""}">\${fmtFlow(val)}</td>\`;
      }
      return \`<td class="num\${kindCls}">\${fmtNum(val, row.decimals)}</td>\`;
    }).join("");
    const srcHtml = row.source ? \`<span class="metric-src">\${esc(row.source)}</span>\` : "";
    const reason = metricComments?.[row.key] || "—";
    return \`<tr><td class="sticky-col">\${esc(row.label)}\${srcHtml}</td>\${tds}<td class="num chg \${chg.cls}">\${chg.text}</td><td class="reason-col">\${esc(reason)}</td></tr>\`;
  }).join("");

  const commentHtml = commentText
    ? \`<div class="comment-box"><div class="comment-label">Weekly Summary</div>\${esc(commentText).replace(/\\n/g, "<br>")}</div>\`
    : "";

  const prevMonthTh = prevMonthCols.length > 0
    ? \`<th colspan="\${prevMonthCols.length}" class="hdr-prev-month">\${esc(meta.prevMonthLabel || "전월말")}</th>\`
    : "";

  const mobileReasonsHtml = section.rows.map((row) => {
    const chg = fmtChange(row);
    const reason = metricComments?.[row.key] || "—";
    return \`
      <div class="mobile-reason-item">
        <div class="mobile-reason-head">
          <span class="mobile-reason-name">\${esc(row.label)}</span>
          <span class="badge \${chg.cls}">\${chg.text}</span>
        </div>
        <div class="mobile-reason-text">\${esc(reason)}</div>
      </div>
    \`;
  }).join("");

  return \`
    <section class="card" id="\${anchorId}">
      <div class="sec-head">
        <span class="sec-num">\${esc(section.number)}</span>
        <span class="sec-title">\${esc(section.title)}</span>
        <span class="sec-unit">\${esc(section.unitNote)}</span>
      </div>
      <div class="scroll-hint">← 표를 좌우로 밀어 일별 추이를 확인하세요 (변동 사유는 표 아래) →</div>
      <div class="table-wrap">
        <table class="ts-table">
          <thead>
            <tr>
              <th rowspan="2" class="sticky-col">\${esc(meta.weekLabel)}</th>
              \${prevMonthTh}
              <th colspan="\${curMonthCols.length}">\${esc(meta.monthLabel)}</th>
              <th rowspan="2">\${changeHeader}</th>
              <th rowspan="2" class="reason-th">변동 사유 (코멘트)</th>
            </tr>
            <tr class="hdr-sub">
              \${cols.map((c) => {
                const thCls = c.kind === "prevMonth" ? "is-prev-month" : c.kind === "anchor" ? "is-anchor" : "";
                return \`<th class="\${thCls}">\${esc(c.dayLabel)}<br><span class="wk">\${esc(c.weekday)}</span></th>\`;
              }).join("")}
            </tr>
          </thead>
          <tbody>\${rowsHtml}</tbody>
        </table>
      </div>
      <div class="mobile-reasons">
        <div class="mobile-reasons-title">📌 \${esc(section.title)} 변동 사유</div>
        \${mobileReasonsHtml}
      </div>
      \${commentHtml}
      \${renderNewsAccordion(newsItems, section.title)}
    </section>
  \`;
}

function renderReport(data) {
  const { meta, sections, macro, realestate, schedule, metricComments, comments, newsContext } = data;
  document.getElementById("reportTitle").textContent = (meta.reportTitle || "WEEKLY FINANCIAL BRIEF") + " · ${versionTag}";
  document.getElementById("reportMeta").textContent =
    \`\${meta.year}년 \${meta.monthLabel} \${meta.weekLabel} · 기준일 \${meta.targetDate} · 주간비교 \${meta.prevFriday} 대비\`;

  const allRows = sections.flatMap((s) => s.rows);
  const findRow = (key) => allRows.find((r) => r.key === key);
  const kpiKeys = ["kospi", "sp500", "kr_10y", "us_10y", "usdkrw", "wti"];
  const kpiHtml = kpiKeys.map((k) => {
    const r = findRow(k);
    if (!r) return "";
    const chg = fmtChange(r);
    const valStr = r.latestVal != null ? fmtNum(r.latestVal, r.decimals) + (r.changeType === "bp" ? "%" : "") : "—";
    const dtShort = r.latestDate ? r.latestDate.slice(5) : "";
    return \`
      <div class="kpi-card">
        <div class="kpi-top">
          <span class="kpi-label">\${esc(r.label)}</span>
          <span class="kpi-date">\${esc(dtShort)}</span>
        </div>
        <div class="kpi-val">\${valStr}</div>
        <div class="kpi-bottom">
          <span class="badge \${chg.cls}">\${chg.text}</span>
          \${renderSparkline(r, meta.columns)}
        </div>
      </div>
    \`;
  }).join("");

  const eqSec = sections.find((s) => s.id === "equities");
  const flowSec = sections.find((s) => s.id === "flows");
  const bondSec = sections.find((s) => s.id === "bonds");
  const fxSec = sections.find((s) => s.id === "fx_commodities");
  const cats = newsContext?.categories || {};

  const fmtRate = (v) => (v == null ? "—" : Number(v).toFixed(2) + "%");
  const fmtCpi = (o) => (o?.value == null ? "—" : Number(o.value).toFixed(1) + "%" + (o.period ? \` (\${o.period})\` : ""));
  const fmtBp = (v) => (v == null ? "—" : (Number(v) > 0 ? "+" : "") + Number(v).toFixed(1));

  const reLatest = realestate?.latest?.index;
  const re1w = calcRePct(reLatest, realestate?.prev1w?.index);
  const re4w = calcRePct(reLatest, realestate?.prev4w?.index);
  const reYr = calcRePct(reLatest, realestate?.prevYearEnd?.index);

  const reWeeklyHtml = (realestate?.weeklyIndicators || []).length > 0
    ? \`
      <div class="table-wrap" style="margin-top:10px">
        <table class="simple-table">
          <thead><tr><th>주요 지표</th><th>최신 수치</th><th>출처</th><th>변동 사유 / 코멘트</th></tr></thead>
          <tbody>
            \${realestate.weeklyIndicators.map((it) => \`
              <tr>
                <td class="lbl">\${esc(it.label)}</td>
                <td class="c"><strong>\${esc(it.value)}</strong></td>
                <td style="font-size:11.5px;color:var(--text-muted)">\${esc(it.source)}</td>
                <td style="font-size:12px">\${esc(it.comment)}</td>
              </tr>
            \`).join("")}
          </tbody>
        </table>
      </div>
    \`
    : "";

  document.getElementById("app").innerHTML = \`
    <section id="kpi" class="kpi-grid">\${kpiHtml}</section>

    \${eqSec ? renderTimeSeriesCard(eqSec, meta, "", metricComments, null, "sec-equities") : ""}
    \${flowSec ? renderTimeSeriesCard(flowSec, meta, comments?.equities || "", metricComments, cats.equities, "sec-flows") : ""}
    \${bondSec ? renderTimeSeriesCard(bondSec, meta, comments?.bonds || "", metricComments, cats.bonds, "sec-bonds") : ""}
    \${fxSec ? renderTimeSeriesCard(fxSec, meta, comments?.fx_commodities || "", metricComments, [...(cats.fx_commodities || []).slice(0, 3), ...(cats.stablecoin || []).slice(0, 3)], "sec-fx") : ""}

    <div class="grid-2" id="sec-macro">
      <section class="card">
        <div class="sec-head">
          <span class="sec-num">04</span>
          <span class="sec-title">거시경제</span>
          <span class="sec-unit">최신 발표치 · 출처 명시</span>
        </div>
        <div class="table-wrap">
          <table class="simple-table">
            <thead><tr><th>구분</th><th>한국</th><th>미국</th></tr></thead>
            <tbody>
              <tr>
                <td class="lbl">기준금리<span class="metric-src">한은 / FRED (DFEDTARU)</span></td>
                <td class="c">\${fmtRate(macro?.kr_base_rate?.value)}</td>
                <td class="c">\${fmtRate(macro?.us_base_rate?.value)}</td>
              </tr>
              <tr>
                <td class="lbl">CPI YoY<span class="metric-src">통계청 / FRED (CPIAUCSL)</span></td>
                <td class="c">\${fmtCpi(macro?.kr_cpi_yoy)}</td>
                <td class="c">\${fmtCpi(macro?.us_cpi_yoy)}</td>
              </tr>
              <tr><td class="lbl">직전 변경(bp)</td><td class="c">\${fmtBp(macro?.kr_base_rate?.change_bp)}</td><td class="c">\${fmtBp(macro?.us_base_rate?.change_bp)}</td></tr>
              <tr><td class="lbl">적용일</td><td class="c">\${esc(macro?.kr_base_rate?.effective_date || "—")}</td><td class="c">\${esc(macro?.us_base_rate?.effective_date || "—")}</td></tr>
            </tbody>
          </table>
        </div>
        <div class="note">미국 기준금리는 연방기금 목표범위 상단(FRED DFEDTARU)</div>
      </section>

      <section class="card">
        <div class="sec-head">
          <span class="sec-num">05</span>
          <span class="sec-title">서울 부동산시장</span>
          <span class="sec-unit">한국부동산원 R-ONE · KB부동산</span>
        </div>
        <div class="table-wrap">
          <table class="simple-table">
            <thead><tr><th>구분 (R-ONE 매매지수)</th><th>최근</th><th>1주 전</th><th>4주 전</th><th>전년 말</th></tr></thead>
            <tbody>
              <tr>
                <td class="lbl">매매지수<span class="metric-src">한국부동산원 R-ONE</span></td>
                <td class="r">\${fmtNum(realestate?.latest?.index, 2)}</td>
                <td class="r">\${fmtNum(realestate?.prev1w?.index, 2)}</td>
                <td class="r">\${fmtNum(realestate?.prev4w?.index, 2)}</td>
                <td class="r">\${fmtNum(realestate?.prevYearEnd?.index, 2)}</td>
              </tr>
              <tr>
                <td class="lbl">기준일</td>
                <td class="c">\${esc(realestate?.latest?.date || "—")}</td>
                <td class="c">\${esc(realestate?.prev1w?.date || "—")}</td>
                <td class="c">\${esc(realestate?.prev4w?.date || "—")}</td>
                <td class="c">\${esc(realestate?.prevYearEnd?.date || "—")}</td>
              </tr>
              <tr>
                <td class="lbl">기간 변동률</td>
                <td class="c">—</td>
                <td class="r \${re1w.cls}"><strong>\${re1w.text}</strong></td>
                <td class="r \${re4w.cls}"><strong>\${re4w.text}</strong></td>
                <td class="r \${reYr.cls}"><strong>\${reYr.text}</strong></td>
              </tr>
            </tbody>
          </table>
        </div>
        \${reWeeklyHtml}
        <div class="note">산출 기준: (최근 지수 ÷ 비교 시점 지수 − 1) × 100 · 매주 목요일 공표</div>
        \${renderNewsAccordion(cats.realestate, "서울 부동산")}
      </section>
    </div>

    <section class="card" id="sec-schedule">
      <div class="sec-head">
        <span class="sec-num">06</span>
        <span class="sec-title">주요 경제일정</span>
        <span class="sec-unit">한국시간(KST) 기준</span>
      </div>
      <div class="table-wrap">
        <table class="simple-table">
          <thead><tr><th style="width:18%">국가</th><th style="width:26%">발표일시</th><th>주요 일정</th></tr></thead>
          <tbody>
            \${(schedule || []).map((s) => \`<tr><td class="c"><strong>\${esc(s.country)}</strong></td><td class="c">\${esc(s.datetime || "—")}</td><td>\${esc(s.event)}</td></tr>\`).join("")}
          </tbody>
        </table>
      </div>
    </section>

    <section class="card" id="sec-finance">
      <div class="sec-head">
        <span class="sec-num">07</span>
        <span class="sec-title">금융업 주요 동향</span>
        <span class="sec-unit">주간 핵심 이슈</span>
      </div>
      <div class="comment-box" style="margin-top:0">
        \${esc(comments?.finance_industry || "특이사항 없음").replace(/\\n/g, "<br>")}
      </div>
      \${renderNewsAccordion(cats.finance_industry, "금융업·규제")}
    </section>
  \`;

  renderPrintSummary(data);
}

function renderPrintSummary(data) {
  const { meta, sections, macro, realestate, schedule, metricComments, comments } = data;
  const eqRows = sections.find((s) => s.id === "equities")?.rows || [];
  const flowRows = sections.find((s) => s.id === "flows")?.rows || [];
  const bondRows = sections.find((s) => s.id === "bonds")?.rows || [];
  const fxRows = sections.find((s) => s.id === "fx_commodities")?.rows || [];

  const cols = meta.columns;
  const prevWeekDate = meta.prevFriday;

  const groups = [
    { cat: "주식", rows: eqRows },
    { cat: "채권", rows: bondRows },
    { cat: "환율·원자재·코인", rows: fxRows },
  ];

  const colHeadersHtml = cols.map((c) => {
    const cls = c.kind === "prevMonth" ? "p-pm" : c.kind === "anchor" ? "p-an" : "";
    const topLbl = c.kind === "prevMonth" ? (meta.prevMonthLabel || "전월말") : c.dayLabel;
    return \`<th class="\${cls}">\${esc(topLbl)}<br/>\${esc(c.weekday)}</th>\`;
  }).join("");

  const tableRowsHtml = groups.map((g) => {
    return g.rows.map((r, idx) => {
      const chg = fmtChange(r);
      const pCls = chg.cls === "up" ? "p-up" : chg.cls === "down" ? "p-down" : "p-flat";
      const catCell = idx === 0 ? \`<td class="cat" rowspan="\${g.rows.length}">\${esc(g.cat)}</td>\` : "";
      const rsn = metricComments?.[r.key] || "—";
      const valCells = cols.map((c) => {
        const v = r.values?.[c.date];
        const tdCls = c.kind === "prevMonth" ? "num p-pm-td" : c.kind === "anchor" ? "num p-an-td" : "num";
        const isLatest = c.date === r.latestDate;
        return \`<td class="\${tdCls}">\${isLatest ? "<strong>" + fmtNum(v, r.decimals) + "</strong>" : fmtNum(v, r.decimals)}</td>\`;
      }).join("");
      return \`
        <tr>
          \${catCell}
          <td class="nm">\${esc(r.label)}<small>\${esc(r.source || "")}</small></td>
          \${valCells}
          <td class="chg \${pCls}">\${chg.text}</td>
          <td class="rsn">\${esc(rsn)}</td>
        </tr>
      \`;
    }).join("");
  }).join("");

  const flowBarHtml = flowRows.map((r) => {
    const chg = fmtChange(r);
    const pCls = chg.cls === "up" ? "p-up" : chg.cls === "down" ? "p-down" : "p-flat";
    return \`<span><strong>\${esc(r.label)}</strong> <span class="\${pCls}">\${chg.text}억</span></span>\`;
  }).join("");

  const fmtRate = (v) => (v == null ? "—" : Number(v).toFixed(2) + "%");
  const fmtCpi = (o) => (o?.value == null ? "—" : Number(o.value).toFixed(1) + "%" + (o.period ? \`(\${o.period})\` : ""));

  const reList = (realestate?.weeklyIndicators || []).map((it) =>
    \`<li><strong>\${esc(it.label)}</strong> \${esc(it.value)} — \${esc(it.comment)} <span style="color:#64748B">(\${esc(it.source)})</span></li>\`
  ).join("");

  const schedList = (schedule || []).map((s) =>
    \`<li><strong>[\${esc(s.country)} \${esc(s.datetime || "")}]</strong> \${esc(s.event)}</li>\`
  ).join("");

  const finLines = (comments?.finance_industry || "특이사항 없음")
    .split("\\n")
    .filter((l) => l.trim())
    .map((l) => \`<li>\${esc(l.replace(/^[•\\-\\s]+/, ""))}</li>\`)
    .join("");

  document.getElementById("print-summary").innerHTML = \`
    <div class="p-banner">
      <div>
        <div class="p-eyebrow">WEEKLY ECONOMIC &amp; MARKET MONITOR · A4 LANDSCAPE 1-PAGE SUMMARY</div>
        <h1>\${esc(meta.reportTitle || "WEEKLY FINANCIAL BRIEF")} · ${versionTag}</h1>
      </div>
      <div class="p-meta">
        <strong>\${esc(meta.year)}년 \${esc(meta.monthLabel)} \${esc(meta.weekLabel)}</strong> · 기준일: \${esc(meta.targetDate)} · 주간비교: \${esc(prevWeekDate)} 대비
      </div>
    </div>

    <div class="p-sec-title">01 핵심 금융시장 주간 흐름 및 변동 요인 <span class="u">전월말 · 주차 마감일 · 금주 영업일(월~금) 전체 흐름 · 주간변동</span></div>
    <table class="p-table">
      <thead>
        <tr>
          <th>구분</th>
          <th>지표 (출처)</th>
          \${colHeadersHtml}
          <th>주간변동</th>
          <th>주요 변동 요인</th>
        </tr>
      </thead>
      <tbody>\${tableRowsHtml}</tbody>
    </table>

    <div class="p-flow-bar">
      <strong>국내 증시 주간 누적 수급(네이버 금융):</strong>
      \${flowBarHtml}
    </div>

    <div class="p-grid-2">
      <div class="p-box">
        <div class="p-sec-title" style="margin-top:0">02 거시경제 · 서울 부동산 <span class="u">최신 공표 기준</span></div>
        <table class="p-table" style="margin-bottom:3px">
          <thead><tr><th>구분</th><th>한국 (한은·통계청)</th><th>미국 (FRED)</th></tr></thead>
          <tbody>
            <tr><td><strong>기준금리</strong></td><td class="num">\${fmtRate(macro?.kr_base_rate?.value)} (\${esc(macro?.kr_base_rate?.effective_date || "—")})</td><td class="num">\${fmtRate(macro?.us_base_rate?.value)} (\${esc(macro?.us_base_rate?.effective_date || "—")})</td></tr>
            <tr><td><strong>CPI YoY</strong></td><td class="num">\${fmtCpi(macro?.kr_cpi_yoy)}</td><td class="num">\${fmtCpi(macro?.us_cpi_yoy)}</td></tr>
          </tbody>
        </table>
        <ul class="p-list">\${reList}</ul>
      </div>

      <div class="p-box">
        <div class="p-sec-title" style="margin-top:0">03 주요 경제일정 · 금융업 동향 <span class="u">KST 기준</span></div>
        <ul class="p-list">\${schedList}</ul>
        <div class="p-sec-title" style="margin-top:3.5px">금융업 주요 동향</div>
        <ul class="p-list">\${finLines}</ul>
      </div>
    </div>

    <div class="p-foot">
      <span>데이터 출처: Yahoo Finance · 미 연준 FRED · 네이버 금융 · DefiLlama · 업비트 · 한국부동산원 · KB부동산 · 주요 언론 보도</span>
      <span>웹 리포트: https://weekly-fin-brief-kr.github.io/weekly-brief/</span>
    </div>
  \`;
}

${getExtraClientScript()}

let currentMode = "screener";

window.switchMode = function(mode) {
  currentMode = mode;
  document.querySelectorAll(".mode-tab").forEach((b) => {
    b.classList.toggle("active", b.dataset.mode === mode);
  });
  const navWrap = document.getElementById("macroNavWrap");
  if (navWrap) navWrap.style.display = mode === "macro" ? "block" : "none";
  const weekSel = document.getElementById("weekSelect");
  if (weekSel) weekSel.style.display = mode === "macro" ? "inline-block" : "none";

  if (mode === "macro") {
    const idx = Number(document.getElementById("weekSelect")?.value || 0);
    if (REPORTS[idx]) renderReport(REPORTS[idx]);
  } else if (mode === "screener") {
    renderScreenerView();
  } else if (mode === "portfolio") {
    renderPortfolioView();
  }
  window.scrollTo({ top: 0, behavior: "smooth" });
};

async function initAppAfterUnlock() {
  const selectEl = document.getElementById("weekSelect");
  selectEl.innerHTML = "";
  REPORTS.forEach((r, idx) => {
    const opt = document.createElement("option");
    opt.value = String(idx);
    opt.textContent = \`\${r.meta.year}년 \${r.meta.monthLabel} \${r.meta.weekLabel} (\${r.meta.weekId})\`;
    selectEl.appendChild(opt);
  });
  selectEl.onchange = (e) => {
    if (currentMode === "macro") renderReport(REPORTS[Number(e.target.value)]);
  };

  // 암호화 로컬 볼트 초기화 및 기존 평문 자동 무손실 이관
  if (typeof hydrateEncryptedPortfolio === "function") {
    await hydrateEncryptedPortfolio();
  }
  // 개인 기기 재접속 시 기존 Firebase 로그인 세션 자동 재연결
  if (typeof autoResumeFirebaseSync === "function") {
    autoResumeFirebaseSync();
  }
  // 헤더 메타 정보 및 A4 인쇄 요약본 준비 (시안 C-3: HYUN BRIEF + 회색 v19 + 슬림 메타라인)
  if (REPORTS.length > 0) {
    const m = REPORTS[0].meta;
    const updShort = BUILD_META?.updatedAtKst ? BUILD_META.updatedAtKst.slice(11, 16) : "";
    const mktDate = (BUILD_META?.marketAsOfDate || m.targetDate || "").slice(5);
    const aiDate = (BUILD_META?.aiCommentDate || m.targetDate || "").slice(5);
    document.getElementById("reportTitle").innerHTML = 'HYUN BRIEF <span class="ver-tag">${versionTag}</span>';
    document.getElementById("reportMeta").textContent = \`기준 \${mktDate} · AI \${aiDate}\${updShort ? " · 갱신 " + updShort : ""}\`;
    renderPrintSummary(REPORTS[0]);
  }

  document.getElementById("lockScreen").style.display = "none";
  document.getElementById("appShell").style.display = "block";
  // 요구사항 §2: 상승 차트 발굴을 메인 화면으로 배치
  switchMode("screener");
}

function b64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function decryptWithPassword(pw) {
  if (!window.crypto || !window.crypto.subtle) {
    throw new Error("이 브라우저 환경에서는 Web Crypto 복호화를 지원하지 않습니다. HTTPS(GitHub Pages) 또는 Chrome에서 열어주세요.");
  }
  return decryptBundleWeb(ENCRYPTED_BUNDLE, pw);
}

window.unlockApp = async function(e) {
  if (e) e.preventDefault();
  const pw = document.getElementById("pwInput").value;
  const errEl = document.getElementById("lockErr");
  errEl.textContent = "복호화 중...";
  try {
    const data = await decryptWithPassword(pw);
    REPORTS = data.reports || [];
    SCREENER_DATA = data.screener || null;
    MARKET_MASTER = data.marketMaster || null;
    MARKET_PRICES = data.marketPrices || null;
    SIGNAL_HISTORY = data.signalHistory || null;
    AI_REVIEWS = data.aiReviews || null;
    BUILD_META = data.buildMeta || null;
    DEFAULT_FIREBASE_CONFIG = data.firebaseConfig || null;
    DEFAULT_PORTFOLIO = data.portfolio || null;
    ACTIVE_SESSION_PW = pw;
    if (!ACTIVE_VAULT_PW) ACTIVE_VAULT_PW = pw;
    document.getElementById("pwInput").value = "";
    errEl.textContent = "";
    initAppAfterUnlock();
  } catch (err) {
    errEl.textContent = err.message && err.message.includes("Web Crypto") ? err.message : "비밀번호가 올바르지 않습니다.";
  }
};

window.lockNow = function() {
  ACTIVE_SESSION_PW = "";
  ACTIVE_VAULT_PW = "";
  location.reload();
};

// 다크모드 토글
const themeBtn = document.getElementById("themeBtn");
themeBtn.addEventListener("click", () => {
  const html = document.documentElement;
  const isDark = html.getAttribute("data-theme") === "dark";
  html.setAttribute("data-theme", isDark ? "light" : "dark");
  themeBtn.textContent = isDark ? "🌙" : "☀️";
});

// 퀵탭 활성화 상태
document.querySelectorAll(".nav-tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".nav-tab").forEach((t) => t.classList.remove("active"));
    tab.classList.add("active");
  });
});

// 버전 포함 HTML 파일 다운로드 버튼 (암호화 세션에서는 잠금 초기 상태로 정리하여 개인 DOM 미노출)
const dlBtn = document.getElementById("downloadHtmlBtn");
if (dlBtn) {
  dlBtn.addEventListener("click", () => {
    const docClone = document.documentElement.cloneNode(true);
    if (ENCRYPTED_BUNDLE) {
      const cApp = docClone.querySelector("#app"); if (cApp) cApp.innerHTML = "";
      const cPr = docClone.querySelector("#print-summary"); if (cPr) cPr.innerHTML = "";
      const cLk = docClone.querySelector("#lockScreen"); if (cLk) cLk.style.display = "flex";
      const cSh = docClone.querySelector("#appShell"); if (cSh) cSh.style.display = "none";
      const cMd = docClone.querySelector("#pwModal"); if (cMd) cMd.classList.remove("open");
      const cTi = docClone.querySelector("#reportTitle"); if (cTi) cTi.textContent = "WEEKLY FINANCIAL BRIEF";
      const cMt = docClone.querySelector("#reportMeta"); if (cMt) cMt.textContent = "";
      const cWs = docClone.querySelector("#weekSelect"); if (cWs) cWs.innerHTML = "";
      docClone.querySelectorAll("input[type='password']").forEach(el => { el.value = ""; el.removeAttribute("value"); });
    }
    const htmlDoc = "<!DOCTYPE html>\\n" + docClone.outerHTML;
    const blob = new Blob([htmlDoc], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "${downloadFilename}";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });
}

// 초기 진입: 비암호화면 바로 렌더, 암호화면 잠금 화면에서 직접 인증 (sessionStorage 평문 비밀번호 미저장)
if (!ENCRYPTED_BUNDLE) {
  initAppAfterUnlock();
}
</script>
</body>
</html>`;
}

function main() {
  const allowPublish = process.argv.includes("--publish");
  const reports = loadAllWeeklyReports();
  if (reports.length === 0) {
    console.error("[ERROR] data/weekly/*.json 파일이 없습니다. 먼저 build_weekly.mjs를 실행하세요.");
    process.exit(1);
  }
  const screener = fs.existsSync(SCREENER_PUBLIC_PATH)
    ? JSON.parse(fs.readFileSync(SCREENER_PUBLIC_PATH, "utf8"))
    : null;
  const privatePrices = fs.existsSync(PRIVATE_PRICES_PATH)
    ? JSON.parse(fs.readFileSync(PRIVATE_PRICES_PATH, "utf8"))
    : { priceMap: {} };

  // 공개 유니버스 80종목 시세맵만 통합 홈페이지 보유자산 자동 평가용으로 첨부 (개인 종목 미포함)
  if (screener && !screener.priceMap) {
    const pubPriceMap = {};
    const universeList = JSON.parse(fs.readFileSync(path.join(ROOT, "config", "kospi_universe.json"), "utf8")).stocks || [];
    const uniSet = new Set(universeList.map((u) => u.ticker));
    for (const [tk, val] of Object.entries(privatePrices.priceMap || {})) {
      if (uniSet.has(tk)) pubPriceMap[tk] = val;
    }
    screener.priceMap = pubPriceMap;
  }

  const rawPw = process.env.REPORT_PASSWORD || "";
  if (rawPw && !isStrongSitePassword(rawPw)) {
    console.error("[SECURITY BLOCK] .env의 REPORT_PASSWORD가 보안 정책(12자 이상 영문+숫자/특수문자, 단순 숫자 불가)을 충족하지 않습니다.");
    process.exit(1);
  }

  const latestWeekId = reports[0]?.meta?.weekId || "weekly";
  const nextVer = getNextVersion(WEB_DIR, latestWeekId);
  const versionTag = `v${nextVer}`;
  const versionedFilename = `${latestWeekId}_Weekly_Financial_Brief_${versionTag}.html`;
  const outPath = path.join(WEB_DIR, versionedFilename);
  const publicIndexPath = path.join(PUBLIC_DIR, "index.html");

  const krxMasterRaw = fs.existsSync(KRX_MASTER_PATH)
    ? JSON.parse(fs.readFileSync(KRX_MASTER_PATH, "utf8"))
    : null;
  const marketMaster = packMarketMaster(krxMasterRaw);
  const marketPrices = fs.existsSync(KRX_PRICES_PATH)
    ? JSON.parse(fs.readFileSync(KRX_PRICES_PATH, "utf8"))
    : null;
  if (krxMasterRaw?.meta?.batchId && marketPrices?.meta?.batchId && krxMasterRaw.meta.batchId !== marketPrices.meta.batchId) {
    console.error("[ERROR] krx_master.json과 krx_prices.json의 batchId가 불일치합니다. collect_krx_master.mjs를 다시 실행하세요.");
    process.exit(1);
  }

  const signalHistory = fs.existsSync(SIGNAL_HISTORY_PATH)
    ? JSON.parse(fs.readFileSync(SIGNAL_HISTORY_PATH, "utf8"))
    : null;
  const aiReviews = fs.existsSync(AI_REVIEWS_PATH)
    ? JSON.parse(fs.readFileSync(AI_REVIEWS_PATH, "utf8"))
    : null;
  const firebaseConfig = fs.existsSync(FIREBASE_CONFIG_PATH)
    ? JSON.parse(fs.readFileSync(FIREBASE_CONFIG_PATH, "utf8"))
    : null;

  const html = buildWebHtml(reports, screener, versionTag, versionedFilename, rawPw, marketMaster, marketPrices, signalHistory, firebaseConfig, aiReviews);

  // T22: 공개 산출물 비밀값·개인자산 필드 자동 검사 게이트
  const scan = scanPublicOutputForSecrets(html, rawPw ? [rawPw] : []);
  if (!scan.ok) {
    console.error("[SECURITY BLOCK] 공개 산출물 검사 실패:", scan.findings);
    process.exit(1);
  }

  fs.writeFileSync(outPath, html, "utf8");
  fs.writeFileSync(publicIndexPath, html, "utf8");
  console.log(`[OK] 3탭 통합 홈페이지 생성 완료 (${versionTag}, 암호화: ${rawPw ? "AES-256-GCM ON" : "OFF"}, 보안검사 PASS): ${outPath}`);
  console.log(`[OK] 로컬 검토용 인덱스: ${publicIndexPath}`);

  // 비공개 로컬 보유자산 UI 별도 생성 (비공개 시세맵 사용)
  const privateHtml = buildPrivatePortfolioHtml(privatePrices.priceMap || {});
  const privatePath = path.join(PRIVATE_DIR, "portfolio_local.html");
  fs.writeFileSync(privatePath, privateHtml, "utf8");
  console.log(`[OK] 비공개 로컬 보유자산 UI 생성 완료: ${privatePath}`);

  // 실제 GitHub Pages 배포 폴더는 --publish 명시 시에만 복사 (승인 전 자동 배포 방지)
  if (allowPublish) {
    if (fs.existsSync(DEPLOY_DIR)) {
      const deployVerPath = path.join(DEPLOY_DIR, versionedFilename);
      const deployIdxPath = path.join(DEPLOY_DIR, "index.html");
      fs.writeFileSync(deployVerPath, html, "utf8");
      fs.writeFileSync(deployIdxPath, html, "utf8");
      console.log(`[DEPLOY] --publish 확인됨 -> GitHub 배포 폴더 복사 완료: ${deployIdxPath}`);
    } else {
      // GitHub Actions에서 weekly-brief 저장소 루트 자체에서 실행되는 경우
      const rootIdxPath = path.join(ROOT, "index.html");
      fs.writeFileSync(rootIdxPath, html, "utf8");
      console.log(`[DEPLOY] --publish 확인됨 -> 저장소 루트 index.html 갱신 완료: ${rootIdxPath}`);
    }
  } else {
    console.log("[INFO] 실제 공개 배포(weekly-brief/)는 사용자 승인 대기 상태입니다. (배포 시 --publish 옵션 사용)");
  }
}

main();
