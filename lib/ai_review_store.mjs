#!/usr/bin/env node
/**
 * AI 2차 정성 검토 결과 검증·누적 히스토리 저장 모듈
 * - 4단계 판정 구분: REVIEWED_PASS(정성 통과) | REVIEWED_WATCH(관찰 유지) | REVIEWED_REJECT(정성 탈락) | UNREVIEWED(검토 대기)
 * - 최신 판정과 함께 종목별·검토일자별 누적 이력(history[])을 삭제 없이 보존
 * - XSS 패턴 및 스키마 검증 후 data/ai_reviews.json 원자적 저장
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
export const AI_REVIEWS_PATH = path.join(ROOT, "data", "ai_reviews.json");

export const ALLOWED_VERDICTS = new Set(["REVIEWED_PASS", "REVIEWED_WATCH", "REVIEWED_REJECT", "UNREVIEWED"]);
const XSS_RE = /<\s*script|on\w+\s*=|javascript:/i;

export function createEmptyAiReviews() {
  return {
    schemaVersion: 1,
    updatedAt: null,
    latestByCode: {}, // { [code]: reviewEntry }
    history: [],      // 누적 정성 검토 히스토리 (종목·검토일자·판정·근거·교차검증 결과)
  };
}

export function validateAndMergeAiReviews(existingStore, newEntries = []) {
  const base = existingStore && existingStore.latestByCode
    ? JSON.parse(JSON.stringify(existingStore))
    : createEmptyAiReviews();

  if (!Array.isArray(newEntries) || newEntries.length === 0) {
    throw new Error("EMPTY_AI_REVIEW_ENTRIES");
  }

  let addedCount = 0;
  for (const raw of newEntries) {
    const rawStr = JSON.stringify(raw || {});
    if (XSS_RE.test(rawStr)) throw new Error("XSS_DETECTED_IN_AI_REVIEW");

    const code = String(raw.code || raw.instrumentId || "").trim().toUpperCase().replace(/^KR:/, "").replace(/\.(KS|KQ)$/, "");
    if (!code) throw new Error("MISSING_CODE");
    if (!ALLOWED_VERDICTS.has(raw.verdict)) throw new Error(`INVALID_VERDICT:${raw.verdict}`);
    if (!raw.reviewedAt || !/^\d{4}-\d{2}-\d{2}$/.test(String(raw.reviewedAt))) {
      throw new Error(`INVALID_REVIEWED_AT:${raw.reviewedAt}`);
    }

    const entry = {
      reviewId: `${code}_${raw.reviewedAt}_${raw.verdict}`,
      code,
      name: String(raw.name || code).slice(0, 80),
      asOf: String(raw.asOf || raw.reviewedAt),
      reviewedAt: String(raw.reviewedAt),
      verdict: raw.verdict,
      participatingAIs: String(raw.participatingAIs || "Gemini + Codex").slice(0, 120),
      summary: String(raw.summary || "").slice(0, 1000),
      chartAndWaist: String(raw.chartAndWaist || "").slice(0, 800),
      risksAndOpposite: String(raw.risksAndOpposite || "").slice(0, 800),
      stopTargetOpinion: String(raw.stopTargetOpinion || "").slice(0, 800),
      codexCrossCheck: String(raw.codexCrossCheck || "").slice(0, 800),
      algorithmVersion: String(raw.algorithmVersion || "v6.0"),
      configVersion: String(raw.configVersion || "v6_research"),
    };

    base.latestByCode[code] = entry;
    // 동일 종목·동일 검토일 재반영 시 해당 날짜 레코드만 갱신하고 과거 날짜 이력은 그대로 누적 보존
    const dupIdx = base.history.findIndex((h) => h.code === code && h.reviewedAt === entry.reviewedAt);
    if (dupIdx >= 0) base.history[dupIdx] = entry;
    else base.history.push(entry);
    addedCount++;
  }

  base.updatedAt = new Date().toISOString();
  return { store: base, addedCount };
}

export function saveAiReviewsAtomic(store, targetPath = AI_REVIEWS_PATH) {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  const tmp = targetPath + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(store, null, 2), "utf8");
  fs.renameSync(tmp, targetPath);
}
