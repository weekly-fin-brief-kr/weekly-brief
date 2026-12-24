#!/usr/bin/env node
/**
 * 비공개 로컬 전용 보유자산·거래원장·매매일지 UI 생성기 (v6 REQ-SEC03~05, REQ-H01~06)
 * - 공개 GitHub Pages와 완전 분리 (output/private/portfolio_local.html)
 * - 20자 이상 강력 비밀번호 기반 PBKDF2-HMAC-SHA256(600,000회) + AES-256-GCM 암호화 파일 저장/불러오기
 * - 6자리 숫자 비밀번호 거절, revision 충돌 방지, 거래원장 중복 import 방지, 기존 단타 기록 격리
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const SCREENER_PATH = path.join(ROOT, "data", "screener_latest.json");
const PRIVATE_DIR = path.join(ROOT, "output", "private");

fs.mkdirSync(PRIVATE_DIR, { recursive: true });

export function buildPrivatePortfolioHtml(priceMap = {}) {
  const safePriceJson = JSON.stringify(priceMap).replace(/</g, "\\u003c");
  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:;" />
<title>비공개 로컬 보유자산·거래원장 (v6)</title>
<style>
  :root { --bg:#F3F6FA; --surface:#FFF; --sub:#F8FAFC; --border:#E2E8F0; --text:#0F172A; --muted:#64748B; --primary:#1B365D; --up:#D32F2F; --down:#1565C0; }
  * { box-sizing:border-box; }
  body { margin:0; font-family:-apple-system,BlinkMacSystemFont,"Malgun Gothic",sans-serif; background:var(--bg); color:var(--text); font-size:13.5px; }
  header { background:linear-gradient(135deg,#13294B,#1E4073); color:#FFF; padding:14px 18px; }
  header h1 { margin:0; font-size:18px; }
  header .sub { font-size:11.5px; color:#CBD5E1; margin-top:3px; }
  .wrap { max-width:1100px; margin:16px auto; padding:0 12px 40px; }
  .card { background:var(--surface); border:1px solid var(--border); border-radius:12px; padding:16px; margin-bottom:14px; }
  .card h2 { margin:0 0 10px; font-size:15px; color:var(--primary); border-bottom:1.5px solid var(--primary); padding-bottom:5px; }
  .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(170px,1fr)); gap:8px; margin-bottom:10px; }
  .field { display:flex; flex-direction:column; gap:3px; }
  .field label { font-size:11px; font-weight:700; color:var(--muted); }
  .field input, .field select, .field textarea { padding:7px 9px; border:1px solid var(--border); border-radius:7px; font-size:13px; }
  .btn { background:var(--primary); color:#FFF; border:none; border-radius:7px; padding:8px 13px; font-size:12.5px; font-weight:700; cursor:pointer; }
  .btn.outline { background:#FFF; color:var(--text); border:1px solid var(--border); }
  .btn.danger { background:#FEECEC; color:var(--up); }
  table { width:100%; border-collapse:collapse; font-size:12.5px; }
  th, td { border:1px solid var(--border); padding:6px 8px; text-align:left; }
  thead th { background:#1B365D; color:#FFF; }
  .r { text-align:right; font-variant-numeric:tabular-nums; }
  .up { color:var(--up); font-weight:700; }
  .down { color:var(--down); font-weight:700; }
  .warn-box { background:#FEF3C7; border-left:4px solid #D97706; padding:9px 12px; border-radius:0 8px 8px 0; font-size:12px; margin-bottom:12px; }
</style>
</head>
<body>
<header>
  <h1>🔒 비공개 로컬 보유자산 · 거래원장 관리 (v6)</h1>
  <div class="sub">공개 GitHub Pages와 완전 분리 · PBKDF2-HMAC-SHA256(600,000회) + AES-256-GCM 암호화 파일 전용</div>
</header>
<div class="wrap">
  <div class="warn-box">
    <strong>보안 및 운영 원칙:</strong> 본 화면은 내 PC/신뢰 로컬 환경 전용입니다. 6자리 숫자 비밀번호는 거절되며, <strong>20자 이상 강력한 비밀번호/구문</strong>으로 암호화된 원장 파일(<code>.vault.json</code>)을 저장·불러오기 하세요. 시스템은 실제 주문을 실행하지 않으며, 손절·익절 알림은 거래원장을 자동 변경하지 않습니다.
  </div>

  <section class="card">
    <h2>1. 암호화 원장 파일 저장 / 불러오기 (AES-256-GCM · 600,000회)</h2>
    <div class="grid">
      <div class="field"><label>암호화 비밀번호 (최소 20자 이상, 6자리 숫자 불가)</label><input id="vaultPw" type="password" placeholder="20자 이상 강력한 비밀번호 입력" /></div>
      <div class="field"><label>기기 식별자 (충돌 추적용)</label><input id="deviceId" value="local-pc" /></div>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
      <button class="btn" type="button" onclick="exportEncryptedVault()">🔐 암호화 원장 내보내기 (.vault.json)</button>
      <label class="btn outline" style="cursor:pointer">📂 암호화 원장 불러오기<input type="file" accept=".json" style="display:none" onchange="importEncryptedVault(event)"/></label>
      <span id="vaultMeta" style="font-size:12px;color:var(--muted)"></span>
    </div>
    <div id="vaultMsg" style="margin-top:8px;font-size:12px;font-weight:700"></div>
  </section>

  <section class="card">
    <h2>2. 거래 체결 등록 (Append-Only 거래원장 · 마디/추세 스타일 고정)</h2>
    <form onsubmit="addTransaction(event)">
      <div class="grid">
        <div class="field"><label>종목 티커 (예: 005930.KS)</label><input id="txTicker" required placeholder="005930.KS" /></div>
        <div class="field"><label>종목명</label><input id="txName" required placeholder="삼성전자" /></div>
        <div class="field"><label>계획 ID (재진입 시 새 ID)</label><input id="txPlanId" required value="plan_001" /></div>
        <div class="field"><label>매매 스타일 (중도 변경 금지)</label><select id="txStyle"><option value="MADI">마디 매매</option><option value="TREND">추세 매매</option></select></div>
        <div class="field"><label>구분</label><select id="txSide"><option value="BUY">매수 (BUY)</option><option value="SELL">매도 (SELL)</option></select></div>
        <div class="field"><label>체결 단가 (원)</label><input id="txPrice" type="number" required /></div>
        <div class="field"><label>체결 수량 (주)</label><input id="txQty" type="number" required /></div>
        <div class="field"><label>수수료+세금 (원)</label><input id="txFees" type="number" value="0" /></div>
        <div class="field"><label>최초 절대 손절가 (원 · 변경불가)</label><input id="txStop" type="number" /></div>
        <div class="field"><label>1차 목표가 (원)</label><input id="txTarget" type="number" /></div>
      </div>
      <button class="btn" type="submit">+ 거래원장 기록 추가</button>
    </form>
  </section>

  <section class="card">
    <h2>3. 현재 보유 포지션 (원장 파생 계산 · 손절 우선순위 알림)</h2>
    <div style="overflow-x:auto">
      <table>
        <thead><tr><th>종목 (Plan)</th><th>스타일</th><th class="r">보유수량</th><th class="r">가중평균단가</th><th class="r">장마감 현재가</th><th class="r">평가손익</th><th class="r">현행 손절가</th><th>상태 판정</th></tr></thead>
        <tbody id="posBody"></tbody>
      </table>
    </div>
  </section>

  <section class="card">
    <h2>4. 거래원장 이력 (Append-Only · 중복 ID 차단)</h2>
    <div style="overflow-x:auto">
      <table>
        <thead><tr><th>시각</th><th>ID</th><th>종목</th><th>구분</th><th class="r">단가</th><th class="r">수량</th><th class="r">비용</th></tr></thead>
        <tbody id="txBody"></tbody>
      </table>
    </div>
  </section>
</div>

<script>
const PRICE_MAP = ${safePriceJson};
let VAULT = { schemaVersion: 2, revision: 0, updatedAt: null, deviceId: "local-pc", transactions: [], plans: {} };

function validatePw(pw) {
  if (!pw || /^\\d{1,12}$/.test(pw.trim())) return "6자리 숫자 등 단순 숫자 비밀번호는 거절됩니다.";
  if (pw.length < 20) return "비밀번호는 최소 20자 이상이어야 합니다.";
  if (new Set(pw).size < 6) return "문자 다양성이 부족합니다.";
  return null;
}

function bytesToB64(buf) {
  let s = "";
  const arr = new Uint8Array(buf);
  for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return btoa(s);
}
function b64ToBytes(b64) {
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return arr;
}

async function exportEncryptedVault() {
  const pw = document.getElementById("vaultPw").value;
  const err = validatePw(pw);
  const msg = document.getElementById("vaultMsg");
  if (err) { msg.style.color = "#D32F2F"; msg.textContent = "❌ " + err; return; }
  if (!window.crypto?.subtle) { msg.style.color = "#D32F2F"; msg.textContent = "❌ Web Crypto 미지원 환경입니다."; return; }

  VAULT.revision = (VAULT.revision || 0) + 1;
  VAULT.updatedAt = new Date().toISOString();
  VAULT.deviceId = document.getElementById("deviceId").value || "local-pc";

  const meta = { envelopeVersion: 1, schemaVersion: 2, kdf: "PBKDF2-HMAC-SHA256", iterations: 600000, alg: "AES-256-GCM" };
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const baseKey = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveKey"]);
  const aesKey = await crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: meta.iterations, hash: "SHA-256" }, baseKey, { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
  const aad = new TextEncoder().encode(JSON.stringify(meta));
  const encBuf = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad }, aesKey, new TextEncoder().encode(JSON.stringify(VAULT))));
  const ct = encBuf.slice(0, encBuf.length - 16);
  const tag = encBuf.slice(encBuf.length - 16);

  const envelope = { ...meta, salt: bytesToB64(salt), iv: bytesToB64(iv), tag: bytesToB64(tag), ciphertext: bytesToB64(ct) };
  const blob = new Blob([JSON.stringify(envelope, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "private_portfolio_rev" + VAULT.revision + ".vault.json";
  a.click();
  URL.revokeObjectURL(url);
  msg.style.color = "#15803D";
  msg.textContent = "✅ 암호화 원장 저장 완료 (revision " + VAULT.revision + ")";
  renderAll();
}

async function importEncryptedVault(ev) {
  const file = ev.target.files?.[0];
  if (!file) return;
  const pw = document.getElementById("vaultPw").value;
  const err = validatePw(pw);
  const msg = document.getElementById("vaultMsg");
  if (err) { msg.style.color = "#D32F2F"; msg.textContent = "❌ " + err; return; }

  try {
    const env = JSON.parse(await file.text());
    const meta = { envelopeVersion: env.envelopeVersion, schemaVersion: env.schemaVersion, kdf: env.kdf, iterations: env.iterations, alg: env.alg };
    const salt = b64ToBytes(env.salt);
    const iv = b64ToBytes(env.iv);
    const ct = b64ToBytes(env.ciphertext);
    const tag = b64ToBytes(env.tag);
    const combined = new Uint8Array(ct.length + tag.length);
    combined.set(ct, 0); combined.set(tag, ct.length);

    const baseKey = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveKey"]);
    const aesKey = await crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: env.iterations, hash: "SHA-256" }, baseKey, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
    const plainBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode(JSON.stringify(meta)) }, aesKey, combined);
    const incoming = JSON.parse(new TextDecoder().decode(plainBuf));

    if ((incoming.revision || 0) <= (VAULT.revision || 0) && (VAULT.transactions || []).length > 0) {
      msg.style.color = "#D32F2F";
      msg.textContent = "⚠️ 충돌 감지: 불러온 파일(rev " + (incoming.revision || 0) + ")이 현재(rev " + (VAULT.revision || 0) + ")보다 같거나 오래되어 덮어쓰기를 차단했습니다.";
      return;
    }
    // 거래 ID 중복 제거 병합
    const txMap = new Map();
    for (const tx of VAULT.transactions || []) txMap.set(tx.tradeId, tx);
    for (const tx of incoming.transactions || []) { if (!txMap.has(tx.tradeId)) txMap.set(tx.tradeId, tx); }
    VAULT = { ...incoming, transactions: [...txMap.values()] };
    msg.style.color = "#15803D";
    msg.textContent = "✅ 복호화 및 병합 성공 (revision " + VAULT.revision + ", 거래 " + VAULT.transactions.length + "건)";
    renderAll();
  } catch {
    msg.style.color = "#D32F2F";
    msg.textContent = "❌ 복호화 실패: 비밀번호가 틀렸거나 파일이 손상되었습니다. (평문 fallback 없음)";
  }
}

function addTransaction(e) {
  e.preventDefault();
  const ticker = document.getElementById("txTicker").value.trim();
  const name = document.getElementById("txName").value.trim();
  const planId = document.getElementById("txPlanId").value.trim();
  const style = document.getElementById("txStyle").value;
  const side = document.getElementById("txSide").value;
  const price = Number(document.getElementById("txPrice").value);
  const qty = Number(document.getElementById("txQty").value);
  const fees = Number(document.getElementById("txFees").value || 0);
  const stop = Number(document.getElementById("txStop").value || 0) || null;
  const target = Number(document.getElementById("txTarget").value || 0) || null;

  if (side === "SELL") {
    let curQty = 0;
    for (const t of VAULT.transactions || []) {
      if (t.instrumentId === ticker && t.planId === planId) {
        curQty += t.side === "BUY" ? t.qty : -t.qty;
      }
    }
    if (qty > curQty) {
      alert("초과 매도 오류: 현재 보유 수량(" + curQty + "주)을 초과하여 매도(" + qty + "주)할 수 없습니다.");
      return;
    }
  }
  const existingPlan = VAULT.plans[planId];
  if (existingPlan && existingPlan.style !== style) {
    alert("동일 계획(planId) 내에서 매매 스타일을 중도 변경할 수 없습니다.");
    return;
  }
  if (!existingPlan && side === "BUY") {
    VAULT.plans[planId] = { planId, instrumentId: ticker, name, style, initialAbsoluteStop: stop, activeStop: stop, targetPrice: target, revisions: [] };
  }
  VAULT.transactions.push({
    tradeId: "tx_" + Date.now() + "_" + Math.floor(Math.random() * 1000),
    instrumentId: ticker, name, planId, style, side, price, qty, fees,
    executedAt: new Date().toISOString().slice(0, 10),
  });
  renderAll();
  e.target.reset();
}

function renderAll() {
  document.getElementById("vaultMeta").textContent = "현재 revision: " + (VAULT.revision || 0) + " · 거래 " + (VAULT.transactions || []).length + "건";
  const posMap = new Map();
  for (const tx of VAULT.transactions || []) {
    const k = tx.instrumentId + "::" + tx.planId;
    let p = posMap.get(k) || { instrumentId: tx.instrumentId, name: tx.name, planId: tx.planId, style: tx.style, qty: 0, avgCost: 0 };
    if (tx.side === "BUY") {
      const nextCost = p.qty * p.avgCost + tx.qty * tx.price + (tx.fees || 0);
      p.qty += tx.qty;
      p.avgCost = nextCost / p.qty;
    } else if (tx.side === "SELL") {
      if (tx.qty > p.qty) continue;
      p.qty -= tx.qty;
    }
    if (p.qty > 0) posMap.set(k, p); else posMap.delete(k);
  }

  const posBody = document.getElementById("posBody");
  posBody.textContent = "";
  if (posMap.size === 0) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 8; td.style.textAlign = "center"; td.style.color = "#64748B";
    td.textContent = "보유 포지션이 없습니다. 위 폼에서 체결 거래를 등록하거나 암호화 원장을 불러오세요.";
    tr.appendChild(td); posBody.appendChild(tr);
  } else {
    for (const p of posMap.values()) {
      const cur = PRICE_MAP[p.instrumentId]?.price ?? null;
      const plan = VAULT.plans[p.planId] || {};
      const stop = plan.activeStop ?? plan.initialAbsoluteStop ?? null;
      const target = plan.targetPrice ?? null;
      const pnl = cur != null ? Math.round((cur - p.avgCost) * p.qty) : null;
      const pnlPct = cur != null && p.avgCost > 0 ? (((cur / p.avgCost) - 1) * 100).toFixed(2) : null;
      let status = "HOLD_REVIEW";
      if (cur == null) status = "DATA_ISSUE";
      else if (stop && cur <= stop) status = "🚨 STOP_REVIEW_URGENT";
      else if (target && cur >= target) status = "🎯 TARGET_REVIEW";

      const tr = document.createElement("tr");
      const cells = [
        p.name + " (" + p.planId + ")",
        p.style,
        p.qty.toLocaleString(),
        Math.round(p.avgCost).toLocaleString() + "원",
        cur != null ? cur.toLocaleString() + "원" : "시세없음",
        pnl != null ? (pnl > 0 ? "+" : "") + pnl.toLocaleString() + "원 (" + pnlPct + "%)" : "—",
        stop ? stop.toLocaleString() + "원" : "미설정",
        status,
      ];
      cells.forEach((txt, idx) => {
        const td = document.createElement("td");
        if (idx >= 2 && idx <= 6) td.className = "r";
        if (idx === 5 && pnl != null) td.className += pnl > 0 ? " up" : pnl < 0 ? " down" : "";
        td.textContent = txt;
        tr.appendChild(td);
      });
      posBody.appendChild(tr);
    }
  }

  const txBody = document.getElementById("txBody");
  txBody.textContent = "";
  for (const tx of [...(VAULT.transactions || [])].reverse()) {
    const tr = document.createElement("tr");
    [tx.executedAt, tx.tradeId, tx.name, tx.side, tx.price.toLocaleString(), tx.qty.toLocaleString(), (tx.fees || 0).toLocaleString()].forEach((txt, idx) => {
      const td = document.createElement("td");
      if (idx >= 4) td.className = "r";
      td.textContent = txt;
      tr.appendChild(td);
    });
    txBody.appendChild(tr);
  }
}
renderAll();
</script>
</body>
</html>`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const screener = fs.existsSync(SCREENER_PATH) ? JSON.parse(fs.readFileSync(SCREENER_PATH, "utf8")) : { priceMap: {} };
  const html = buildPrivatePortfolioHtml(screener.priceMap || {});
  const outPath = path.join(PRIVATE_DIR, "portfolio_local.html");
  fs.writeFileSync(outPath, html, "utf8");
  console.log(`[OK] 비공개 로컬 보유자산 UI 생성 완료: ${outPath}`);
}
