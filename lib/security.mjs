/**
 * 보안·암호화·XSS 방어·공개 산출물 비밀값 검사 모듈 (v6 REQ-SEC01~SEC05)
 * - 6자리 숫자 비밀번호 폐기 및 거절 (최소 20자 이상 강력 비밀번호/구문 요구)
 * - PBKDF2-HMAC-SHA256 (600,000회 기본) + AES-256-GCM + versioned envelope
 * - Node.js crypto <-> 브라우저 Web Crypto 완벽 호환 (ciphertext + 16B tag)
 */

import crypto from "node:crypto";

export const DEFAULT_KDF_ITERATIONS = 600000;
export const MIN_PASSWORD_LENGTH = 20;

export function validateStrongPassword(password) {
  if (typeof password !== "string") {
    return { ok: false, reason: "비밀번호는 문자열이어야 합니다." };
  }
  if (/^\d{1,12}$/.test(password.trim())) {
    return { ok: false, reason: "숫자만으로 구성된 짧은 비밀번호(6자리 등)는 보안상 거절됩니다." };
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return {
      ok: false,
      reason: `비밀번호는 최소 ${MIN_PASSWORD_LENGTH}자 이상의 무작위 문자열 또는 강력한 구문이어야 합니다.`,
    };
  }
  const uniqueChars = new Set(password).size;
  if (uniqueChars < 6) {
    return { ok: false, reason: "비밀번호의 문자 다양성이 부족합니다." };
  }
  return { ok: true };
}

export function encryptVault(payloadObj, password, options = {}) {
  const pwCheck = validateStrongPassword(password);
  if (!pwCheck.ok) {
    throw new Error(`WEAK_PASSWORD: ${pwCheck.reason}`);
  }
  const iterations = options.iterations ?? DEFAULT_KDF_ITERATIONS;
  const salt = options.salt || crypto.randomBytes(16);
  const iv = options.iv || crypto.randomBytes(12);
  if (salt.length < 16) throw new Error("Salt must be at least 16 bytes");
  if (iv.length !== 12) throw new Error("GCM IV must be exactly 12 bytes");

  if (options.usedIvs && options.usedIvs.has(iv.toString("base64"))) {
    throw new Error("IV_REUSE_DETECTED: 동일한 키에서 IV 재사용은 금지됩니다.");
  }
  if (options.usedIvs) options.usedIvs.add(iv.toString("base64"));

  const meta = {
    envelopeVersion: 1,
    schemaVersion: options.schemaVersion ?? 1,
    kdf: "PBKDF2-HMAC-SHA256",
    iterations,
    alg: "AES-256-GCM",
  };
  const aadBuf = Buffer.from(JSON.stringify(meta), "utf8");
  const key = crypto.pbkdf2Sync(password, salt, iterations, 32, "sha256");
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(aadBuf);

  const plain = Buffer.from(JSON.stringify(payloadObj), "utf8");
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    ...meta,
    salt: salt.toString("base64"),
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    ciphertext: encrypted.toString("base64"),
  };
}

export function decryptVault(envelope, password) {
  const pwCheck = validateStrongPassword(password);
  if (!pwCheck.ok) {
    throw new Error(`WEAK_PASSWORD: ${pwCheck.reason}`);
  }
  if (!envelope || envelope.envelopeVersion !== 1 || envelope.alg !== "AES-256-GCM") {
    throw new Error("INVALID_ENVELOPE: 지원하지 않는 암호화 봉투 형식입니다.");
  }
  const salt = Buffer.from(envelope.salt, "base64");
  const iv = Buffer.from(envelope.iv, "base64");
  const tag = Buffer.from(envelope.tag, "base64");
  const ct = Buffer.from(envelope.ciphertext, "base64");
  if (tag.length !== 16 || iv.length !== 12) {
    throw new Error("CORRUPTED_ENVELOPE: IV 또는 인증 태그 길이가 손상되었습니다.");
  }

  const meta = {
    envelopeVersion: envelope.envelopeVersion,
    schemaVersion: envelope.schemaVersion,
    kdf: envelope.kdf,
    iterations: envelope.iterations,
    alg: envelope.alg,
  };
  const aadBuf = Buffer.from(JSON.stringify(meta), "utf8");
  const key = crypto.pbkdf2Sync(password, salt, envelope.iterations, 32, "sha256");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAAD(aadBuf);
  decipher.setAuthTag(tag);

  const plain = Buffer.concat([decipher.update(ct), decipher.final()]);
  return JSON.parse(plain.toString("utf8"));
}

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function sanitizeUrl(rawUrl) {
  if (typeof rawUrl !== "string") return "";
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith("#")) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.href;
    }
  } catch {}
  return "";
}

/**
 * 공개 배포 산출물(HTML/JSON) 내 민감정보·개인자산 필드·비밀값 검사 (T22)
 */
export function scanPublicOutputForSecrets(content, extraForbidden = []) {
  const findings = [];
  const defaultPatterns = [
    { name: "ENV_PASSWORD_KEY", re: /REPORT_PASSWORD\s*=/i },
    { name: "PRIVATE_LEDGER_DATA", re: /"transactions"\s*:\s*\[/i },
    { name: "PRIVATE_HOLDINGS_DATA", re: /"holdings"\s*:\s*\[\s*\{/i },
    { name: "LEGACY_6DIGIT_PW", re: /141220/ },
    { name: "PRIVATE_KEY_HEADER", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
    { name: "API_TOKEN_LEAK", re: /(?:ghp_|sk-|AIza)[A-Za-z0-9_\-]{12,}/ },
  ];

  for (const p of defaultPatterns) {
    if (p.re.test(content)) {
      findings.push({ rule: p.name, message: `공개 산출물에서 금지 패턴(${p.name})이 감지되었습니다.` });
    }
  }
  for (const secret of extraForbidden) {
    if (secret && typeof secret === "string" && secret.length >= 4 && content.includes(secret)) {
      findings.push({ rule: "CUSTOM_SECRET", message: "공개 산출물에서 금지된 민감 문자열이 감지되었습니다." });
    }
  }
  return { ok: findings.length === 0, findings };
}
