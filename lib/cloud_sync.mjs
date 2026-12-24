/**
 * Firebase Cloud Firestore 암호화 실시간 동기화 보조 로직 (순수 함수 · Node 테스트 가능)
 * - Firestore에는 오직 AES-256-GCM 암호문 봉투(envelope)만 저장 (평문 holdings/journal 금지)
 * - 동시 수정 충돌 감지 및 ID 기반 무손실 병합(PC + 스마트폰 동시 편집 보호)
 * - localStorage -> Firestore 무손실 이관 정합성 검증
 */

import { encryptVault, decryptVault } from "./security.mjs";

export function prepareCloudEnvelope({ plaintextVault, password, baseRevision = 0, keyVersion = 1, deviceId = "web", iterations = 250000 }) {
  if (!plaintextVault || typeof plaintextVault !== "object") {
    throw new Error("INVALID_VAULT_PAYLOAD");
  }
  const nextRevision = Number(baseRevision) + 1;
  const payload = {
    ...plaintextVault,
    revision: nextRevision,
    updatedAt: new Date().toISOString(),
  };
  const enc = encryptVault(payload, password, { iterations });
  return {
    ...enc,
    revision: nextRevision,
    keyVersion: Number(keyVersion) || 1,
    deviceId: String(deviceId || "web"),
    updatedAt: payload.updatedAt,
  };
}

export function decryptCloudEnvelope(envelope, password) {
  if (!envelope || !envelope.ciphertext) throw new Error("EMPTY_CLOUD_ENVELOPE");
  return decryptVault(envelope, password);
}

/**
 * 배열 항목을 id 기준으로 무손실 병합 (동일 id는 updatedAt/최신 상태 우선, 신규 항목 모두 보존)
 */
function mergeById(remoteArr = [], localArr = []) {
  const map = new Map();
  for (const item of remoteArr) {
    if (item && item.id) map.set(item.id, item);
  }
  for (const item of localArr) {
    if (!item || !item.id) continue;
    const existing = map.get(item.id);
    if (!existing) {
      map.set(item.id, item);
    } else {
      // 동일 항목 동시 수정 시 이력 배열(thesisHistory, diagnosisHistory)은 합집합 보존
      const mergedThesis = dedupeByKey([...(existing.thesisHistory || []), ...(item.thesisHistory || [])], (x) => `${x.changedAt}|${x.newText}`);
      const mergedDiag = dedupeByKey([...(existing.diagnosisHistory || []), ...(item.diagnosisHistory || [])], (x) => `${x.analyzedAt}|${x.primaryStatus}`);
      const rTs = existing.updatedAt || existing.buyDate || "";
      const lTs = item.updatedAt || item.buyDate || "";
      const winner = lTs >= rTs ? { ...existing, ...item } : { ...item, ...existing };
      if (mergedThesis.length > 0) winner.thesisHistory = mergedThesis;
      if (mergedDiag.length > 0) winner.diagnosisHistory = mergedDiag;
      map.set(item.id, winner);
    }
  }
  return [...map.values()];
}

function dedupeByKey(arr, keyFn) {
  const seen = new Set();
  const out = [];
  for (const x of arr) {
    const k = keyFn(x);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(x);
  }
  return out;
}

/**
 * PC와 스마트폰 동시 수정 충돌 감지 및 무손실 병합
 * - remoteRevision === localBaseRevision -> 충돌 없음 (FAST_FORWARD)
 * - remoteRevision > localBaseRevision -> 동시 수정 감지 -> 무손실 병합 후 remoteRevision + 1 (MERGED_CONFLICT)
 */
export function resolveSyncConflict({ localBaseRevision = 0, remoteRevision = 0, localVault, remoteVault }) {
  if (remoteRevision <= localBaseRevision || !remoteVault) {
    return {
      status: "FAST_FORWARD",
      mergedVault: { ...localVault, revision: Math.max(localBaseRevision, remoteRevision) + 1 },
      nextRevision: Math.max(localBaseRevision, remoteRevision) + 1,
    };
  }
  const merged = {
    schemaVersion: Math.max(localVault?.schemaVersion || 3, remoteVault?.schemaVersion || 3),
    revision: remoteRevision + 1,
    updatedAt: new Date().toISOString(),
    holdings: mergeById(remoteVault.holdings, localVault.holdings),
    watchlist: mergeById(remoteVault.watchlist, localVault.watchlist),
    journal: mergeById(remoteVault.journal, localVault.journal),
    monthlyReports: mergeById(remoteVault.monthlyReports, localVault.monthlyReports),
  };
  return {
    status: "MERGED_CONFLICT",
    mergedVault: merged,
    nextRevision: remoteRevision + 1,
  };
}

/**
 * localStorage -> Firestore 무손실 이관 정합성 검증 (건수 · 매입원가 · ID 완전 일치 확인)
 */
export function verifyMigrationIntegrity(sourceVault, roundtripVault) {
  const sH = sourceVault?.holdings || [];
  const rH = roundtripVault?.holdings || [];
  const sJ = sourceVault?.journal || [];
  const rJ = roundtripVault?.journal || [];
  const sW = sourceVault?.watchlist || [];
  const rW = roundtripVault?.watchlist || [];

  const sumCost = (arr) => arr.reduce((acc, h) => acc + Number(h.buyPrice || 0) * Number(h.qty || 0), 0);
  const idList = (arr) => arr.map((x) => String(x?.id || "")).sort().join(",");
  const errors = [];
  if (sH.length !== rH.length) errors.push(`HOLDINGS_COUNT_MISMATCH(${sH.length}!=${rH.length})`);
  if (sJ.length !== rJ.length) errors.push(`JOURNAL_COUNT_MISMATCH(${sJ.length}!=${rJ.length})`);
  if (sW.length !== rW.length) errors.push(`WATCHLIST_COUNT_MISMATCH(${sW.length}!=${rW.length})`);
  if (sumCost(sH) !== sumCost(rH)) errors.push(`HOLDINGS_COST_MISMATCH(${sumCost(sH)}!=${sumCost(rH)})`);
  if (idList(sH) !== idList(rH)) errors.push("HOLDINGS_ID_MISMATCH");
  if (idList(sJ) !== idList(rJ)) errors.push("JOURNAL_ID_MISMATCH");
  if (idList(sW) !== idList(rW)) errors.push("WATCHLIST_ID_MISMATCH");

  return { ok: errors.length === 0, errors };
}
