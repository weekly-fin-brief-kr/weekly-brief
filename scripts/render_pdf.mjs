#!/usr/bin/env node
/**
 * 주간 경제지표 JSON -> HTML 렌더링 -> Chrome/Edge Headless A4 PDF 변환 스크립트
 * 사용법:
 *   node scripts/render_pdf.mjs                     (가장 최신 주간 JSON 자동 선택)
 *   node scripts/render_pdf.mjs --week 2026-12-W3   (특정 주차 지정)
 *   node scripts/render_pdf.mjs --landscape         (가로 A4 출력)
 */

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const WEEKLY_DIR = path.join(ROOT, "data", "weekly");
const OUTPUT_DIR = path.join(ROOT, "output");

fs.mkdirSync(OUTPUT_DIR, { recursive: true });

function parseArgs() {
  const args = process.argv.slice(2);
  let weekId = null;
  let landscape = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--week" && args[i + 1]) {
      weekId = args[i + 1];
      i++;
    } else if (args[i] === "--landscape") {
      landscape = true;
    }
  }
  return { weekId, landscape };
}

function findLatestWeeklyFile() {
  if (!fs.existsSync(WEEKLY_DIR)) return null;
  const files = fs
    .readdirSync(WEEKLY_DIR)
    .filter((f) => f.endsWith(".json"))
    .sort();
  if (files.length === 0) return null;
  return path.join(WEEKLY_DIR, files[files.length - 1]);
}

function findBrowserExecutable() {
  const candidates = [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fmtNum(val, decimals = 2) {
  if (val == null || Number.isNaN(Number(val))) return "—";
  return Number(val).toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function fmtFlow(val) {
  if (val == null || Number.isNaN(Number(val))) return "—";
  const n = Math.round(Number(val));
  const sign = n > 0 ? "+" : "";
  return `${sign}${n.toLocaleString("en-US")}`;
}

function fmtChange(row) {
  const v = row.weeklyChange;
  if (v == null || Number.isNaN(Number(v))) return { text: "—", cls: "chg-flat" };
  const n = Number(v);
  const cls = n > 0 ? "chg-up" : n < 0 ? "chg-down" : "chg-flat";
  const sign = n > 0 ? "+" : "";
  if (row.changeType === "pct") return { text: `${sign}${n.toFixed(2)}%`, cls };
  if (row.changeType === "bp") return { text: `${sign}${n.toFixed(1)}bp`, cls };
  if (row.changeType === "diff") {
    return { text: `${sign}${n.toFixed(row.decimals)}${row.unit || ""}`, cls };
  }
  if (row.changeType === "sum") {
    return { text: `${sign}${Math.round(n).toLocaleString("en-US")}`, cls };
  }
  return { text: `${sign}${n}`, cls };
}

function calcRealestatePct(recent, base) {
  if (recent == null || base == null || base === 0) return { text: "—", cls: "chg-flat" };
  const pct = ((recent / base) - 1) * 100;
  const sign = pct > 0 ? "+" : "";
  const cls = pct > 0 ? "chg-up" : pct < 0 ? "chg-down" : "chg-flat";
  return { text: `${sign}${pct.toFixed(2)}%`, cls };
}

function renderTimeSeriesTable(section, meta, commentText, metricComments) {
  const cols = meta.columns;
  const changeHeader = section.id === "flows" ? "주간 누적" : "주간변동";

  const headerTop = `
    <tr class="hdr-top">
      <th rowspan="2" class="col-name">${esc(meta.weekLabel)}</th>
      <th colspan="${cols.length}" class="col-month">${esc(meta.monthLabel)}</th>
      <th rowspan="2" class="col-chg">${changeHeader}</th>
      <th rowspan="2" class="col-reason">변동 사유 (코멘트)</th>
    </tr>
    <tr class="hdr-sub">
      ${cols
        .map(
          (c) =>
            `<th class="${c.kind === "anchor" ? "is-anchor" : "is-cur"}">${esc(
              c.dayLabel
            )}<br><span class="wk">${esc(c.weekday)}</span></th>`
        )
        .join("")}
    </tr>
  `;

  const bodyRows = section.rows
    .map((row) => {
      const chg = fmtChange(row);
      const cells = cols
        .map((c) => {
          const val = row.values?.[c.date];
          const cls = c.kind === "anchor" ? "num is-anchor" : "num";
          if (section.id === "flows") {
            const flowCls =
              val > 0 ? "chg-up" : val < 0 ? "chg-down" : "chg-flat";
            return `<td class="${cls} ${val != null ? flowCls : ""}">${fmtFlow(val)}</td>`;
          }
          return `<td class="${cls}">${fmtNum(val, row.decimals)}</td>`;
        })
        .join("");

      const srcHtml = row.source ? `<div class="src-sub">${esc(row.source)}</div>` : "";
      const reason = metricComments?.[row.key] || "—";

      return `
        <tr>
          <td class="label">${esc(row.label)}${srcHtml}</td>
          ${cells}
          <td class="num chg ${chg.cls}">${chg.text}</td>
          <td class="reason">${esc(reason)}</td>
        </tr>
      `;
    })
    .join("");

  const commentHtml = commentText
    ? `<div class="comment-box">${esc(commentText).replace(/\n/g, "<br>")}</div>`
    : "";

  return `
    <section class="sec">
      <div class="sec-head">
        <span class="sec-num">${esc(section.number)}</span>
        <span class="sec-title">${esc(section.title)}</span>
        <span class="sec-unit">${esc(section.unitNote)}</span>
      </div>
      <table class="ts-table">
        <thead>${headerTop}</thead>
        <tbody>${bodyRows}</tbody>
      </table>
      ${commentHtml}
    </section>
  `;
}

function buildHtml(data, landscape) {
  const { meta, sections, macro, realestate, schedule, metricComments, comments } = data;

  const eqSec = sections.find((s) => s.id === "equities");
  const flowSec = sections.find((s) => s.id === "flows");
  const bondSec = sections.find((s) => s.id === "bonds");
  const fxSec = sections.find((s) => s.id === "fx_commodities");

  const reLatest = realestate?.latest?.index;
  const re1w = calcRealestatePct(reLatest, realestate?.prev1w?.index);
  const re4w = calcRealestatePct(reLatest, realestate?.prev4w?.index);
  const reYr = calcRealestatePct(reLatest, realestate?.prevYearEnd?.index);

  const fmtRate = (v) => (v == null ? "—" : `${Number(v).toFixed(2)}%`);
  const fmtCpi = (o) =>
    o?.value == null ? "—" : `${Number(o.value).toFixed(1)}%${o.period ? ` (${o.period})` : ""}`;
  const fmtBp = (v) => {
    if (v == null) return "—";
    const n = Number(v);
    return `${n > 0 ? "+" : ""}${n.toFixed(1)}`;
  };

  const pageSizeCss = landscape ? "A4 landscape" : "A4 portrait";

  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8" />
<title>${esc(meta.reportTitle)} - ${esc(meta.weekId)}</title>
<style>
  @page {
    size: ${pageSizeCss};
    margin: 9mm 10mm 9mm 10mm;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 0;
    font-family: "Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif;
    color: #1F2937;
    font-size: 8.2pt;
    line-height: 1.35;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .banner {
    background: #1B365D;
    color: #FFFFFF;
    padding: 10px 14px;
    border-radius: 3px;
    display: flex;
    justify-content: space-between;
    align-items: flex-end;
    margin-bottom: 10px;
  }
  .banner-left .eyebrow {
    font-size: 7pt;
    letter-spacing: 0.8px;
    color: #B8C9E0;
    margin-bottom: 2px;
  }
  .banner-left h1 {
    margin: 0;
    font-size: 15pt;
    font-weight: 800;
    letter-spacing: 0.4px;
  }
  .banner-right {
    text-align: right;
    font-size: 7.5pt;
    color: #DCE6F2;
  }
  .banner-right .week-badge {
    display: inline-block;
    background: #2D538A;
    color: #FFF;
    padding: 2px 7px;
    border-radius: 2px;
    font-weight: 700;
    margin-bottom: 3px;
  }
  .sec {
    margin-bottom: 8px;
    page-break-inside: avoid;
  }
  .sec-head {
    display: flex;
    align-items: baseline;
    border-bottom: 1.5px solid #1B365D;
    padding-bottom: 2px;
    margin-bottom: 4px;
  }
  .sec-num {
    font-size: 9pt;
    font-weight: 800;
    color: #1B365D;
    margin-right: 5px;
  }
  .sec-title {
    font-size: 9pt;
    font-weight: 700;
    color: #111827;
  }
  .sec-unit {
    margin-left: auto;
    font-size: 6.8pt;
    color: #6B7280;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-variant-numeric: tabular-nums;
  }
  .ts-table th, .ts-table td {
    border: 0.5px solid #D1D5DB;
    padding: 2.5px 4px;
  }
  .ts-table thead th {
    background: #1B365D;
    color: #FFFFFF;
    font-weight: 600;
    text-align: center;
    font-size: 7.2pt;
    line-height: 1.2;
  }
  .ts-table thead tr.hdr-sub th {
    background: #2C4A75;
    font-weight: 500;
    font-size: 7pt;
  }
  .ts-table thead tr.hdr-sub th.is-anchor {
    background: #425B7C;
    color: #E5EDF7;
  }
  .ts-table thead .wk {
    font-size: 6.5pt;
    opacity: 0.9;
  }
  .ts-table td.label {
    font-weight: 600;
    background: #F9FAFB;
    white-space: nowrap;
    width: 12%;
  }
  .src-sub {
    font-size: 5.5pt;
    font-weight: 400;
    color: #6B7280;
    margin-top: 1px;
  }
  .ts-table td.num {
    text-align: right;
    white-space: nowrap;
    font-size: 7pt;
  }
  .ts-table td.is-anchor {
    background: #F1F5F9;
    color: #475569;
  }
  .ts-table td.chg {
    font-weight: 700;
    background: #FAFAFA;
    width: 8%;
  }
  .ts-table td.reason {
    font-size: 6.6pt;
    color: #374151;
    line-height: 1.3;
    width: 26%;
  }
  .chg-up { color: #C62828; }
  .chg-down { color: #1565C0; }
  .chg-flat { color: #6B7280; }
  .comment-box {
    margin-top: 3px;
    padding: 4px 7px;
    background: #F8FAFC;
    border-left: 2.5px solid #1B365D;
    font-size: 7.4pt;
    color: #374151;
    line-height: 1.4;
  }
  .grid-2 {
    display: grid;
    grid-template-columns: 1fr 1.25fr;
    gap: 10px;
    margin-bottom: 8px;
  }
  .simple-table th, .simple-table td {
    border: 0.5px solid #D1D5DB;
    padding: 3px 5px;
    font-size: 7.4pt;
  }
  .simple-table thead th {
    background: #1B365D;
    color: #FFF;
    text-align: center;
    font-weight: 600;
  }
  .simple-table td.c { text-align: center; }
  .simple-table td.r { text-align: right; font-variant-numeric: tabular-nums; }
  .simple-table td.lbl { font-weight: 600; background: #F9FAFB; }
  .note {
    font-size: 6.5pt;
    color: #6B7280;
    margin-top: 2px;
  }
  .footer {
    margin-top: 8px;
    padding-top: 4px;
    border-top: 0.7px solid #CBD5E1;
    display: flex;
    justify-content: space-between;
    font-size: 6.5pt;
    color: #64748B;
  }
</style>
</head>
<body>
  <div class="banner">
    <div class="banner-left">
      <div class="eyebrow">WEEKLY ECONOMIC &amp; MARKET MONITOR</div>
      <h1>${esc(meta.reportTitle)}</h1>
    </div>
    <div class="banner-right">
      <div class="week-badge">${esc(meta.year)}년 ${esc(meta.monthLabel)} ${esc(meta.weekLabel)}</div><br/>
      기준일: ${esc(meta.targetDate)} · 주간비교: ${esc(meta.prevFriday)} 대비
    </div>
  </div>

  ${eqSec ? renderTimeSeriesTable(eqSec, meta, "", metricComments) : ""}
  ${flowSec ? renderTimeSeriesTable(flowSec, meta, "", metricComments) : ""}
  ${bondSec ? renderTimeSeriesTable(bondSec, meta, "", metricComments) : ""}
  ${fxSec ? renderTimeSeriesTable(fxSec, meta, "", metricComments) : ""}

  <div class="grid-2">
    <section class="sec" style="margin-bottom:0">
      <div class="sec-head">
        <span class="sec-num">04</span>
        <span class="sec-title">거시경제</span>
        <span class="sec-unit">최신 발표치 기준</span>
      </div>
      <table class="simple-table">
        <thead>
          <tr><th>구분</th><th>한국</th><th>미국</th></tr>
        </thead>
        <tbody>
          <tr>
            <td class="lbl">기준금리</td>
            <td class="c">${fmtRate(macro?.kr_base_rate?.value)}</td>
            <td class="c">${fmtRate(macro?.us_base_rate?.value)}</td>
          </tr>
          <tr>
            <td class="lbl">CPI YoY</td>
            <td class="c">${fmtCpi(macro?.kr_cpi_yoy)}</td>
            <td class="c">${fmtCpi(macro?.us_cpi_yoy)}</td>
          </tr>
          <tr>
            <td class="lbl">직전 변경(bp)</td>
            <td class="c">${fmtBp(macro?.kr_base_rate?.change_bp)}</td>
            <td class="c">${fmtBp(macro?.us_base_rate?.change_bp)}</td>
          </tr>
          <tr>
            <td class="lbl">적용일</td>
            <td class="c">${esc(macro?.kr_base_rate?.effective_date || "—")}</td>
            <td class="c">${esc(macro?.us_base_rate?.effective_date || "—")}</td>
          </tr>
        </tbody>
      </table>
      <div class="note">미국 기준금리는 연방기금 목표범위 상단(FRED DFEDTARU)</div>
    </section>

    <section class="sec" style="margin-bottom:0">
      <div class="sec-head">
        <span class="sec-num">05</span>
        <span class="sec-title">서울 부동산시장</span>
        <span class="sec-unit">한국부동산원 R-ONE · 주간 아파트 매매</span>
      </div>
      <table class="simple-table">
        <thead>
          <tr><th>구분</th><th>최근</th><th>1주 전</th><th>4주 전</th><th>전년 말</th></tr>
        </thead>
        <tbody>
          <tr>
            <td class="lbl">매매지수</td>
            <td class="r">${fmtNum(realestate?.latest?.index, 2)}</td>
            <td class="r">${fmtNum(realestate?.prev1w?.index, 2)}</td>
            <td class="r">${fmtNum(realestate?.prev4w?.index, 2)}</td>
            <td class="r">${fmtNum(realestate?.prevYearEnd?.index, 2)}</td>
          </tr>
          <tr>
            <td class="lbl">기준일</td>
            <td class="c">${esc(realestate?.latest?.date || "—")}</td>
            <td class="c">${esc(realestate?.prev1w?.date || "—")}</td>
            <td class="c">${esc(realestate?.prev4w?.date || "—")}</td>
            <td class="c">${esc(realestate?.prevYearEnd?.date || "—")}</td>
          </tr>
          <tr>
            <td class="lbl">기간 변동률</td>
            <td class="c">—</td>
            <td class="r ${re1w.cls}"><strong>${re1w.text}</strong></td>
            <td class="r ${re4w.cls}"><strong>${re4w.text}</strong></td>
            <td class="r ${reYr.cls}"><strong>${reYr.text}</strong></td>
          </tr>
        </tbody>
      </table>
      <div class="note">산출 기준: (최근 지수 ÷ 비교 시점 지수 − 1) × 100</div>
    </section>
  </div>

  <section class="sec">
    <div class="sec-head">
      <span class="sec-num">06</span>
      <span class="sec-title">차주 주요 경제일정</span>
      <span class="sec-unit">한국시간(KST) 기준</span>
    </div>
    <table class="simple-table">
      <thead>
        <tr><th style="width:12%">국가</th><th style="width:22%">발표일시</th><th>주요 일정</th></tr>
      </thead>
      <tbody>
        ${(schedule || [])
          .map(
            (s) =>
              `<tr><td class="c">${esc(s.country)}</td><td class="c">${esc(
                s.datetime || "—"
              )}</td><td>${esc(s.event)}</td></tr>`
          )
          .join("")}
      </tbody>
    </table>
  </section>

  <section class="sec">
    <div class="sec-head">
      <span class="sec-num">07</span>
      <span class="sec-title">금융업 주요 동향</span>
      <span class="sec-unit">주간 핵심 이슈</span>
    </div>
    <div class="comment-box" style="margin-top:0">${esc(
      comments?.finance_industry || "특이사항 없음"
    ).replace(/\n/g, "<br>")}</div>
  </section>

  <div class="footer">
    <span>데이터 출처: Yahoo Finance · FRED · 네이버 금융 · 한국부동산원 · 주요 언론 보도</span>
    <span>원본 파일: data/weekly/${esc(meta.weekId)}.json | — 미개장 또는 미확인</span>
  </div>
</body>
</html>`;
}

function main() {
  const { weekId, landscape } = parseArgs();
  const weeklyPath = weekId
    ? path.join(WEEKLY_DIR, `${weekId}.json`)
    : findLatestWeeklyFile();

  if (!weeklyPath || !fs.existsSync(weeklyPath)) {
    console.error("[ERROR] 주간 JSON 파일을 찾을 수 없습니다. 먼저 build_weekly.mjs를 실행하세요.");
    process.exit(1);
  }

  const data = JSON.parse(fs.readFileSync(weeklyPath, "utf8"));
  const resolvedWeekId = data.meta.weekId;
  const htmlPath = path.join(OUTPUT_DIR, `${resolvedWeekId}_Weekly_Financial_Brief.html`);
  const pdfPath = path.join(OUTPUT_DIR, `${resolvedWeekId}_Weekly_Financial_Brief.pdf`);

  const html = buildHtml(data, landscape);
  fs.writeFileSync(htmlPath, html, "utf8");
  console.log(`[OK] HTML 생성 완료: ${htmlPath}`);

  const browser = findBrowserExecutable();
  if (!browser) {
    console.warn("[WARN] Chrome 또는 Edge를 찾을 수 없어 PDF 변환을 건너뜁니다. HTML을 브라우저에서 인쇄하세요.");
    return;
  }

  const fileUrl = pathToFileURL(htmlPath).href;
  try {
    execFileSync(
      browser,
      [
        "--headless=new",
        "--disable-gpu",
        "--no-sandbox",
        "--no-pdf-header-footer",
        `--print-to-pdf=${pdfPath}`,
        fileUrl,
      ],
      { stdio: "pipe", timeout: 30000 }
    );
    console.log(`[OK] PDF 생성 완료: ${pdfPath}`);
  } catch (e) {
    console.error(`[ERROR] PDF 변환 실패: ${e.message}`);
    process.exit(1);
  }
}

main();
