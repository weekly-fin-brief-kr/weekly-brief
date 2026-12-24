#!/usr/bin/env node
/**
 * 주간(월~금) 집계 및 주차별 앵커 컬럼 생성 스크립트
 * - 규칙: 해당 월의 이전 주차 금요일들(앵커) + 이번 주 평일(월~금) + 주간변동
 *   예) 12월 3주차: 4일(금) | 11일(금) | 14일(월) | 15일(화) | 16일(수) | 17일(목) | 18일(금) | 주간변동
 * - 기존 주간 JSON에 작성된 Gemini 코멘트·수동 항목(부동산/일정/금융업 동향)은 보존
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const CONFIG_PATH = path.join(ROOT, "config", "indicators.json");
const DAILY_DIR = path.join(ROOT, "data", "daily");
const WEEKLY_DIR = path.join(ROOT, "data", "weekly");
const NEWS_DIR = path.join(ROOT, "data", "news");
const MACRO_PATH = path.join(ROOT, "data", "macro_latest.json");

fs.mkdirSync(WEEKLY_DIR, { recursive: true });

const DAY_NAMES_KO = ["일", "월", "화", "수", "목", "금", "토"];

function parseArgs() {
  const args = process.argv.slice(2);
  let targetDate = null;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--date" && args[i + 1]) {
      targetDate = args[i + 1];
      i++;
    }
  }
  if (!targetDate) {
    const kst = new Date(Date.now() + 9 * 60 * 60 * 1000);
    targetDate = kst.toISOString().slice(0, 10);
  }
  return { targetDate };
}

function toUTCDate(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function fmtDate(d) {
  return d.toISOString().slice(0, 10);
}

function addDays(d, n) {
  return new Date(d.getTime() + n * 86400 * 1000);
}

function loadDailyValue(dateStr, metricKey) {
  const filePath = path.join(DAILY_DIR, `${dateStr}.json`);
  if (!fs.existsSync(filePath)) return null;
  try {
    const data = JSON.parse(fs.readFileSync(filePath, "utf8"));
    if (data.manual && data.manual[metricKey] != null) return Number(data.manual[metricKey]);
    if (data.metrics && data.metrics[metricKey] != null) return Number(data.metrics[metricKey]);
  } catch {}
  return null;
}

// 해당 날짜 또는 직전 영업일(최대 3일 전)에서 값 찾기 (휴장일 대응)
function loadAnchorValue(dateStr, metricKey) {
  const exact = loadDailyValue(dateStr, metricKey);
  if (exact != null) return { value: exact, actualDate: dateStr };
  const base = toUTCDate(dateStr);
  for (let offset = 1; offset <= 3; offset++) {
    const prevStr = fmtDate(addDays(base, -offset));
    const v = loadDailyValue(prevStr, metricKey);
    if (v != null) return { value: v, actualDate: prevStr };
  }
  return { value: null, actualDate: null };
}

// 주차 컬럼 구조 생성 (첨부 양식 기준)
function buildWeekColumns(targetDateStr) {
  const ref = toUTCDate(targetDateStr);
  const dow = ref.getUTCDay(); // 0=일, 1=월, ..., 6=토
  // 토/일인 경우 직전 금요일이 속한 주로 계산
  const effectiveRef = dow === 0 ? addDays(ref, -2) : dow === 6 ? addDays(ref, -1) : ref;
  const effDow = effectiveRef.getUTCDay(); // 1(월)~5(금)

  const year = effectiveRef.getUTCFullYear();
  const month = effectiveRef.getUTCMonth(); // 0-indexed
  const monday = addDays(effectiveRef, -(effDow - 1));
  const friday = addDays(monday, 4);

  // 해당 월 1일부터 이번 주 월요일 전날까지의 모든 금요일 수집
  const anchorDates = [];
  const monthStart = new Date(Date.UTC(year, month, 1));
  // 전월 말 마지막 평일(영업일) 계산
  let prevMonthEndDate = addDays(monthStart, -1);
  while (prevMonthEndDate.getUTCDay() === 0 || prevMonthEndDate.getUTCDay() === 6) {
    prevMonthEndDate = addDays(prevMonthEndDate, -1);
  }
  const prevMonthEnd = fmtDate(prevMonthEndDate);
  const prevMonthNum = prevMonthEndDate.getUTCMonth() + 1;

  for (let d = new Date(monthStart); d < monday; d = addDays(d, 1)) {
    if (d.getUTCDay() === 5) {
      anchorDates.push(fmtDate(d));
    }
  }

  // 이번 주 평일(월~금) 중 해당 월에 속하는 날짜 (1주차가 화요일 시작인 경우 1일부터)
  const weekDates = [];
  for (let i = 0; i < 5; i++) {
    const d = addDays(monday, i);
    // 1주차에 전월 날짜가 섞여 있으면 해당 월 1일 이후만 포함 (첨부 1주차 규칙)
    if (anchorDates.length === 0 && d.getUTCMonth() !== month) continue;
    weekDates.push(fmtDate(d));
  }

  const weekNumber = anchorDates.length + 1;
  const monthStr = String(month + 1).padStart(2, "0");
  const weekId = `${year}-${monthStr}-W${weekNumber}`;

  const columns = [
    {
      date: prevMonthEnd,
      dayLabel: `${prevMonthNum}/${prevMonthEndDate.getUTCDate()}`,
      weekday: DAY_NAMES_KO[prevMonthEndDate.getUTCDay()],
      kind: "prevMonth",
      groupLabel: `${prevMonthNum}월말`,
    },
    ...anchorDates.map((dateStr) => {
      const d = toUTCDate(dateStr);
      return {
        date: dateStr,
        dayLabel: `${d.getUTCDate()}일`,
        weekday: DAY_NAMES_KO[d.getUTCDay()],
        kind: "anchor",
      };
    }),
    ...weekDates.map((dateStr) => {
      const d = toUTCDate(dateStr);
      return {
        date: dateStr,
        dayLabel: `${d.getUTCDate()}일`,
        weekday: DAY_NAMES_KO[d.getUTCDay()],
        kind: "current",
      };
    }),
  ];

  // 직전 금요일(주간변동 비교 기준일)
  let prevFriday = anchorDates.length > 0 ? anchorDates[anchorDates.length - 1] : null;
  if (!prevFriday) {
    prevFriday = prevMonthEnd;
  }

  return {
    weekId,
    year,
    month: month + 1,
    weekNumber,
    monthLabel: `${month + 1}월`,
    prevMonthLabel: `${prevMonthNum}월말`,
    prevMonthEnd,
    weekLabel: `${weekNumber}주차`,
    targetDate: targetDateStr,
    prevFriday,
    columns,
    anchorDates,
    weekDates,
  };
}

function loadLatestNews() {
  if (!fs.existsSync(NEWS_DIR)) return {};
  const files = fs
    .readdirSync(NEWS_DIR)
    .filter((f) => f.endsWith(".json"))
    .sort();
  if (files.length === 0) return {};
  const latestFile = path.join(NEWS_DIR, files[files.length - 1]);
  try {
    return JSON.parse(fs.readFileSync(latestFile, "utf8"));
  } catch {
    return {};
  }
}

function main() {
  const { targetDate } = parseArgs();
  const config = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
  const meta = buildWeekColumns(targetDate);
  const weeklyPath = path.join(WEEKLY_DIR, `${meta.weekId}.json`);

  // 기존 파일이 있으면 코멘트·수동 입력값 보존
  let existing = {};
  if (fs.existsSync(weeklyPath)) {
    try {
      existing = JSON.parse(fs.readFileSync(weeklyPath, "utf8"));
    } catch {}
  }

  const macro = fs.existsSync(MACRO_PATH)
    ? JSON.parse(fs.readFileSync(MACRO_PATH, "utf8"))
    : config.macroDefaults;

  const sections = config.sections.map((sec) => {
    const rows = sec.metrics.map((m) => {
      const values = {};
      for (const col of meta.columns) {
        if (col.kind === "anchor" || col.kind === "prevMonth") {
          const { value } = loadAnchorValue(col.date, m.key);
          values[col.date] = value;
        } else {
          values[col.date] = loadDailyValue(col.date, m.key);
        }
      }

      // 주간변동 계산
      let weeklyChange = null;
      let latestDate = null;
      let latestVal = null;

      for (let i = meta.weekDates.length - 1; i >= 0; i--) {
        const d = meta.weekDates[i];
        if (values[d] != null) {
          latestDate = d;
          latestVal = values[d];
          break;
        }
      }

      if (m.changeType === "sum") {
        let sum = 0;
        let hasAny = false;
        for (const d of meta.weekDates) {
          if (values[d] != null) {
            sum += values[d];
            hasAny = true;
          }
        }
        weeklyChange = hasAny ? Math.round(sum) : null;
      } else if (latestVal != null) {
        const { value: baseVal } = loadAnchorValue(meta.prevFriday, m.key);
        if (baseVal != null && baseVal !== 0) {
          if (m.changeType === "pct") {
            weeklyChange = Number((((latestVal / baseVal) - 1) * 100).toFixed(2));
          } else if (m.changeType === "bp") {
            weeklyChange = Number(((latestVal - baseVal) * 100).toFixed(1));
          } else if (m.changeType === "diff") {
            weeklyChange = Number((latestVal - baseVal).toFixed(m.decimals));
          }
        }
      }

      return {
        ...m,
        values,
        latestDate,
        latestVal,
        weeklyChange,
      };
    });

    return {
      id: sec.id,
      number: sec.number,
      title: sec.title,
      unitNote: sec.unitNote,
      rows,
    };
  });

  const newsBundle = loadLatestNews();

  const weeklyReport = {
    meta: {
      ...meta,
      reportTitle: config.reportTitle,
      subtitle: config.subtitle,
      generatedAt: new Date().toISOString(),
    },
    sections,
    macro: existing.macro || macro,
    realestate: existing.realestate || {
      source: "한국부동산원 R-ONE · KB부동산 (매주 목요일 공표)",
      latest: { index: null, date: "" },
      prev1w: { index: null, date: "" },
      prev4w: { index: null, date: "" },
      prevYearEnd: { index: null, date: "" },
      weeklyNote: {
        reb_sale_wow: "",
        reb_jeonse_wow: "",
        kb_sale_wow: "",
        kb_buyer_index: "",
        survey_date: "",
        comment: "",
      },
    },
    schedule: existing.schedule || [
      { country: "한국", datetime: "", event: "(차주 주요 일정 입력 또는 Gemini 자동 정리)" },
      { country: "미국", datetime: "", event: "(차주 주요 일정 입력 또는 Gemini 자동 정리)" },
    ],
    metricComments: existing.metricComments || {},
    comments: existing.comments || {
      equities: "[Gemini 코멘트 대기] 이번 주 국내·미국 증시 핵심 변동 사유 및 수급 요약",
      bonds: "[Gemini 코멘트 대기] 한·미 국채 금리 변동 사유 요약",
      fx_commodities: "[Gemini 코멘트 대기] 원/달러 환율, 국제유가, 금, BTC 주요 변동 사유",
      finance_industry: "[Gemini 코멘트 대기] 이번 주 금융업·규제 주요 동향",
    },
    newsContext: newsBundle,
  };

  fs.writeFileSync(weeklyPath, JSON.stringify(weeklyReport, null, 2), "utf8");
  console.log(`=== 주간 집계 완료: ${meta.weekId} (${meta.monthLabel} ${meta.weekLabel}) ===`);
  console.log(
    `컬럼 구성: ${meta.columns.map((c) => `${c.dayLabel}(${c.weekday})`).join(" | ")} | 주간변동`
  );
  console.log(`저장 경로: ${weeklyPath}`);
}

main();
