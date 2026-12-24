/**
 * AI 2차 정성 분석 증거 패킷 생성·경량 프롬프트 로더·JSON 응답 스키마/XSS 검증 모듈
 * (v6 REQ-A01~A03, T21)
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

export const PROMPT_PATHS = {
  DISCOVERY: path.join(ROOT, "prompts", "discovery_prompt_v1.md"),
  HOLDING: path.join(ROOT, "prompts", "holding_prompt_v1.md"),
};

export const ALLOWED_STATUS = {
  DISCOVERY: new Set(["REVIEWED_SETUP", "WATCH", "REJECTED", "UNKNOWN"]),
  HOLDING: new Set([
    "STOP_REVIEW_URGENT",
    "SCENARIO_BROKEN",
    "EXIT_REVIEW",
    "TARGET_REVIEW",
    "STOP_RAISE_PROPOSED",
    "HOLD_REVIEW",
    "UNKNOWN",
  ]),
};

export function loadLightweightPrompt(reviewType) {
  const filePath = PROMPT_PATHS[reviewType];
  if (!filePath || !fs.existsSync(filePath)) {
    throw new Error(`PROMPT_NOT_FOUND: ${reviewType} 프롬프트 파일이 없습니다.`);
  }
  return fs.readFileSync(filePath, "utf8");
}

/**
 * 보유종목/발굴용 비식별 증거 패킷 생성 (계좌금액·매입단가·수량·개인메모 전송 차단)
 */
export function buildEvidencePacket({ runId, dataVersion, configVersion, reviewType, quantResult, bars }) {
  const safeBars = (bars || []).slice(-65).map((b) => ({
    d: b.tradingDate || b.date,
    o: b.o,
    h: b.h,
    l: b.l,
    c: b.c,
    v: b.v,
  }));
  return {
    schemaVersion: 1,
    runId,
    dataVersion,
    configVersion,
    reviewType,
    instrumentId: quantResult.instrumentId,
    asOf: quantResult.asOf,
    priceBasis: "KRX_DAILY_OHLCV",
    quantSummary: {
      price: quantResult.price,
      status: quantResult.status,
      pattern: quantResult.pattern,
      phase: quantResult.phase,
      ma: quantResult.ma,
      candleCounting: quantResult.candleCounting,
      wave: quantResult.wave,
      waistZone: quantResult.waistZone,
      touchSummary: quantResult.touchSummary,
      trapSummary: quantResult.trapSummary,
      reasonCodes: quantResult.reasonCodes,
    },
    recentBars: safeBars,
  };
}

function containsXssPayload(val) {
  if (typeof val === "string") {
    return /<\s*script|on\w+\s*=|javascript:|<\s*iframe|<\s*img\b/i.test(val);
  }
  if (Array.isArray(val)) return val.some(containsXssPayload);
  if (val && typeof val === "object") return Object.values(val).some(containsXssPayload);
  return false;
}

/**
 * AI 응답 JSON 계약·메타데이터 일치·수치 무결성·XSS 검증 (T21)
 */
export function validateAiReviewResponse(resp, expected) {
  const errors = [];
  if (!resp || typeof resp !== "object" || Array.isArray(resp)) {
    return { valid: false, errors: ["응답이 유효한 JSON 객체가 아닙니다."] };
  }

  // 1) 식별자 및 기준일·버전 일치 검증 (configVersion 포함)
  for (const field of ["runId", "instrumentId", "asOf", "dataVersion", "configVersion", "reviewType"]) {
    if (expected?.[field] && resp[field] !== expected[field]) {
      errors.push(`MISMATCH_${field.toUpperCase()}: 기대값(${expected[field]}) != 응답값(${resp[field]})`);
    }
  }

  // 2) 허용 status enum 검증
  const allowed = ALLOWED_STATUS[resp.reviewType];
  if (!allowed || !allowed.has(resp.status)) {
    errors.push(`INVALID_STATUS: ${resp.reviewType}에서 허용되지 않는 상태(${resp.status})입니다.`);
  }

  // 3) 가격/수치 무결성 검증
  if (resp.proposedStop !== null && resp.proposedStop !== undefined) {
    if (typeof resp.proposedStop !== "number" || !Number.isFinite(resp.proposedStop) || resp.proposedStop <= 0) {
      errors.push("INVALID_PROPOSED_STOP: 제안 손절가가 비정상 수치입니다.");
    }
  }
  if (resp.proposedTargets !== undefined && resp.proposedTargets !== null) {
    if (!Array.isArray(resp.proposedTargets)) {
      errors.push("INVALID_PROPOSED_TARGETS_TYPE: proposedTargets는 배열이어야 합니다.");
    } else {
      for (const t of resp.proposedTargets) {
        if (typeof t !== "number" || !Number.isFinite(t) || t <= 0) {
          errors.push("INVALID_PROPOSED_TARGET: 제안 목표가에 비정상 수치가 포함되었습니다.");
          break;
        }
      }
    }
  }

  // 4) XSS 텍스트 차단
  if (containsXssPayload(resp)) {
    errors.push("XSS_DETECTED: 응답 텍스트에 위험한 HTML/스크립트 패턴이 포함되어 반려되었습니다.");
  }

  return {
    valid: errors.length === 0,
    errors,
    sanitized: errors.length === 0 ? resp : null,
  };
}
