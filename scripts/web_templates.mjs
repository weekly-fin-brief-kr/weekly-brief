/**
 * 투자 통합시스템 v6 — 3탭 통합 UI 모듈
 * - [주간 경제지표] | [상승 차트 발굴] | [보유자산 · 매매일지]
 * - 강력 비밀번호(최소 12자, 영문/숫자/특수문자 조합) AES-256-GCM 잠금 + [🔑 비밀번호 변경] 화면
 * - 보유자산: v6 원장 무결성(초과매도 차단, 스타일 고정, 손절 하향 금지, STOP_REVIEW_URGENT 최우선, revision 충돌 방지)
 */

export function getExtraStyles() {
  return `
  /* 잠금 화면 (HYUN 파스텔 웜 샌드) & 비밀번호 변경 모달 */
  .lock-screen {
    min-height: 100vh;
    display: flex;
    align-items: center;
    justify-content: center;
    background: linear-gradient(135deg, #F2EDE4 0%, #FAF8F4 100%);
    padding: 20px;
  }
  .lock-card {
    background: #FFFFFF;
    color: #32302C;
    border: 1px solid #E2D9CB;
    border-top: 3px solid #D47482;
    border-radius: 16px;
    padding: 28px 24px;
    width: 100%;
    max-width: 390px;
    box-shadow: 0 16px 40px rgba(69, 67, 63, 0.12);
    text-align: center;
  }
  .lock-icon { font-size: 32px; margin-bottom: 6px; }
  .lock-card h2 { margin: 0 0 6px; font-size: 18px; color: #34302C; }
  .lock-card p { margin: 0 0 16px; font-size: 12px; color: #716B62; line-height: 1.5; }
  .lock-input {
    width: 100%;
    padding: 11px 13px;
    font-size: 15px;
    text-align: center;
    border: 1.5px solid #D9CFC0;
    border-radius: 10px;
    outline: none;
    margin-bottom: 10px;
  }
  .lock-input:focus { border-color: #B84A5A; }
  .lock-btn {
    width: 100%;
    padding: 11px;
    background: #B84A5A;
    color: #FFFFFF;
    border: none;
    border-radius: 10px;
    font-size: 14px;
    font-weight: 700;
    cursor: pointer;
  }
  .lock-btn:hover { background: #9E3B4A; }
  .lock-err { color: #D32F2F; font-size: 12px; margin-top: 8px; min-height: 18px; font-weight: 600; }

  .modal-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(15, 23, 42, 0.65);
    display: none;
    align-items: center;
    justify-content: center;
    z-index: 300;
    padding: 16px;
  }
  .modal-backdrop.open { display: flex; }
  .modal-box {
    background: var(--surface);
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: 14px;
    padding: 22px 20px;
    width: 100%;
    max-width: 420px;
    box-shadow: 0 20px 50px rgba(0, 0, 0, 0.35);
  }
  .modal-box h3 { margin: 0 0 6px; font-size: 16px; color: var(--primary); }
  .modal-box .hint { font-size: 11.5px; color: var(--text-muted); margin-bottom: 14px; line-height: 1.45; }
  .pw-strength { height: 5px; border-radius: 99px; background: var(--border); margin: 4px 0 10px; overflow: hidden; }
  .pw-strength-bar { height: 100%; width: 0%; transition: all 0.2s; }

  /* 메인 3대 탭 (시안 C-3: 헤더 내 알약형 초슬림 통합) */
  .mode-tabs {
    display: flex;
    gap: 6px;
    overflow-x: auto;
    scrollbar-width: none;
    align-items: center;
  }
  .mode-tabs::-webkit-scrollbar { display: none; }
  .mode-tab {
    flex: 0 0 auto;
    background: rgba(255, 255, 255, 0.5);
    color: #655E56;
    border: 1px solid #E2D9CA;
    border-radius: 999px;
    padding: 5px 12px;
    font-size: 12.5px;
    font-weight: 700;
    cursor: pointer;
    transition: all 0.15s;
    white-space: nowrap;
  }
  .mode-tab:hover { background: #FFFFFF; color: #A23B4B; border-color: #DFC0C6; }
  .mode-tab.active {
    background: #FFFFFF;
    color: #A23B4B;
    border-color: #DBAAB2;
    box-shadow: 0 1px 4px rgba(162, 59, 75, 0.12);
  }
  [data-theme="dark"] .mode-tab { background: #2C2823; color: #C9C1B5; border-color: #423C34; }
  [data-theme="dark"] .mode-tab.active { background: #362A2C; color: #F5C2CA; border-color: #B85A68; }

  /* 스크리너 & 포트폴리오 공용 UI */
  .style-switch {
    display: inline-flex;
    background: var(--surface-sub);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 3px;
    gap: 3px;
  }
  .style-btn {
    border: none;
    background: transparent;
    color: var(--text-sub);
    padding: 5px 11px;
    border-radius: 6px;
    font-size: 12px;
    font-weight: 700;
    cursor: pointer;
  }
  .style-btn.active { background: var(--primary); color: #FFFFFF; }

  .summary-strip {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
    margin-bottom: 16px;
  }
  @media (min-width: 768px) {
    .summary-strip { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  }
  .stat-card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 12px 14px;
    box-shadow: var(--shadow);
  }
  .stat-lbl { font-size: 11.5px; color: var(--text-muted); font-weight: 600; }
  .stat-val { font-size: 18px; font-weight: 800; margin-top: 3px; font-variant-numeric: tabular-nums; }
  .stat-sub { font-size: 11px; color: var(--text-sub); margin-top: 2px; }

  .stock-card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 16px;
    margin-bottom: 16px;
    box-shadow: var(--shadow);
  }
  .stock-head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
    padding-bottom: 10px;
    margin-bottom: 12px;
    border-bottom: 1.5px solid var(--border);
  }
  .stock-title { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
  .stock-name { font-size: 17px; font-weight: 800; }
  .stock-code { font-size: 12px; color: var(--text-muted); font-weight: 600; }
  .pill {
    display: inline-block;
    padding: 2px 8px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 700;
    background: var(--primary-bg);
    color: var(--primary);
  }
  .pill.warn { background: #FEF3C7; color: #B45309; }
  .pill.danger { background: var(--up-bg); color: var(--up); }
  .pill.good { background: #DCFCE7; color: #15803D; }

  .stock-body { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; }
  @media (min-width: 900px) { .stock-body { grid-template-columns: 1.15fr 1fr; } }
  .chart-box { background: var(--surface-sub); border: 1px solid var(--border); border-radius: 10px; padding: 10px; }
  .chart-legend { display: flex; flex-wrap: wrap; gap: 10px; font-size: 11px; color: var(--text-sub); margin-bottom: 6px; }
  .spec-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
  .spec-item { background: var(--surface-sub); border: 1px solid var(--border); border-radius: 8px; padding: 8px 10px; }
  .spec-item.full { grid-column: 1 / -1; }
  .spec-k { font-size: 10.5px; color: var(--text-muted); font-weight: 700; margin-bottom: 2px; }
  .spec-v { font-size: 12.5px; font-weight: 700; color: var(--text); line-height: 1.4; }
  .spec-v small { font-weight: 500; color: var(--text-sub); display: block; margin-top: 2px; }

  .btn-primary { background: var(--primary); color: #FFFFFF; border: none; border-radius: 8px; padding: 7px 12px; font-size: 12px; font-weight: 700; cursor: pointer; }
  .btn-primary:hover { opacity: 0.9; }
  .btn-outline { background: transparent; color: var(--text); border: 1px solid var(--border); border-radius: 8px; padding: 6px 11px; font-size: 12px; font-weight: 600; cursor: pointer; }
  .btn-outline:hover { background: var(--surface-sub); }
  .btn-danger { background: var(--up-bg); color: var(--up); border: 1px solid transparent; border-radius: 8px; padding: 6px 10px; font-size: 12px; font-weight: 700; cursor: pointer; }

  .form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin-bottom: 10px; }
  @media (min-width: 768px) { .form-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
  .form-field { display: flex; flex-direction: column; gap: 3px; }
  .form-field.full { grid-column: 1 / -1; }
  .form-field label { font-size: 11px; font-weight: 700; color: var(--text-sub); }
  .form-field input, .form-field select { padding: 7px 9px; border: 1px solid var(--border); border-radius: 7px; background: var(--surface); color: var(--text); font-size: 13px; }
  .ai-panel { margin-top: 10px; padding: 11px 13px; background: var(--primary-bg); border-left: 3.5px solid var(--primary); border-radius: 0 8px 8px 0; font-size: 12.5px; line-height: 1.55; }
  .ai-panel h4 { margin: 0 0 5px; font-size: 12px; color: var(--primary); }

  /* 전종목 자동완성 검색창 (KOSPI · KOSDAQ · ETF) */
  .ac-wrap { position: relative; }
  .ac-row { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
  .ac-filter { padding: 7px 8px; border: 1px solid var(--border); border-radius: 7px; background: var(--surface); color: var(--text); font-size: 12.5px; font-weight: 700; min-width: 92px; }
  .ac-input { flex: 1; min-width: 190px; padding: 8px 10px; border: 1.5px solid var(--primary); border-radius: 7px; background: var(--surface); color: var(--text); font-size: 16px; }
  .ac-list { position: absolute; left: 0; right: 0; top: calc(100% + 4px); z-index: 60; background: var(--surface); border: 1px solid var(--border); border-radius: 10px; box-shadow: 0 10px 26px rgba(15,23,42,0.16); max-height: 270px; overflow-y: auto; display: none; }
  .ac-list.open { display: block; }
  .ac-item { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 10px 11px; border-bottom: 1px solid var(--border); cursor: pointer; min-height: 44px; }
  .ac-item:last-child { border-bottom: none; }
  .ac-item:hover, .ac-item.active { background: var(--primary-bg); }
  .ac-name { font-weight: 700; font-size: 13px; color: var(--text); }
  .ac-sub { font-size: 11px; color: var(--text-muted); font-variant-numeric: tabular-nums; margin-top: 1px; }
  .ac-right { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .ac-price { font-size: 12.5px; font-weight: 700; color: var(--text); }
  .ac-badge { display: inline-block; padding: 1px 6px; border-radius: 5px; font-size: 10px; font-weight: 800; margin-left: 4px; vertical-align: middle; }
  .ac-b-kospi { background: #E0E7FF; color: #1E3A8A; }
  .ac-b-kosdaq { background: #DCFCE7; color: #166534; }
  .ac-b-etf { background: #FEF3C7; color: #92400E; }
  .ac-b-pref { background: #F3E8FF; color: #6B21A8; }
  .ac-b-halted { background: #FEE2E2; color: #991B1B; }
`;
}

export function getExtraClientScript() {
  return `
// === 강력 비밀번호 정책 검사 (12자 이상 + 영문/숫자/특수문자 중 2종 이상, 단순 숫자 금지) ===
function checkPasswordStrength(pw) {
  if (!pw || typeof pw !== "string") return { ok: false, score: 0, msg: "비밀번호를 입력하세요." };
  if (/^\\d{1,12}$/.test(pw.trim())) return { ok: false, score: 15, msg: "숫자만으로 된 비밀번호(6자리 등)는 보안상 사용할 수 없습니다." };
  const hasAlpha = /[A-Za-z]/.test(pw);
  const hasNum = /[0-9]/.test(pw);
  const hasSym = /[^A-Za-z0-9]/.test(pw);
  const kinds = [hasAlpha, hasNum, hasSym].filter(Boolean).length;
  let score = Math.min(100, pw.length * 5 + kinds * 15);
  if (pw.length < 12) return { ok: false, score: Math.min(score, 45), msg: "최소 12자 이상 입력하세요. (현재 " + pw.length + "자)" };
  if (kinds < 2) return { ok: false, score: 50, msg: "영문·숫자·특수문자 중 2종 이상을 조합해 주세요." };
  return { ok: true, score, msg: pw.length >= 16 && kinds === 3 ? "매우 안전함" : "사용 가능 (안전)" };
}

function bytesToB64(buf) {
  let s = "";
  const arr = new Uint8Array(buf);
  for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return btoa(s);
}

async function encryptBundleWeb(obj, password, iterations = 250000) {
  const meta = { envelopeVersion: 1, schemaVersion: 2, kdf: "PBKDF2-HMAC-SHA256", iterations, alg: "AES-256-GCM" };
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const baseKey = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  const aesKey = await crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations, hash: "SHA-256" }, baseKey, { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
  const aad = new TextEncoder().encode(JSON.stringify(meta));
  const encBuf = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad }, aesKey, new TextEncoder().encode(JSON.stringify(obj))));
  const ct = encBuf.slice(0, encBuf.length - 16);
  const tag = encBuf.slice(encBuf.length - 16);
  return { ...meta, salt: bytesToB64(salt), iv: bytesToB64(iv), tag: bytesToB64(tag), ciphertext: bytesToB64(ct) };
}

async function decryptBundleWeb(env, password) {
  const meta = { envelopeVersion: env.envelopeVersion, schemaVersion: env.schemaVersion, kdf: env.kdf, iterations: env.iterations, alg: env.alg };
  const salt = b64ToBytes(env.salt);
  const iv = b64ToBytes(env.iv);
  const ct = b64ToBytes(env.ciphertext);
  const tag = b64ToBytes(env.tag);
  const combined = new Uint8Array(ct.length + tag.length);
  combined.set(ct, 0); combined.set(tag, ct.length);
  const baseKey = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  const aesKey = await crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: env.iterations, hash: "SHA-256" }, baseKey, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
  const plainBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode(JSON.stringify(meta)) }, aesKey, combined);
  return JSON.parse(new TextDecoder().decode(plainBuf));
}

// === 비밀번호 변경 모달 제어 ===
window.openPasswordModal = function() {
  document.getElementById("pwModal").classList.add("open");
  document.getElementById("pwChangeMsg").textContent = "";
};
window.closePasswordModal = function() {
  document.getElementById("pwModal").classList.remove("open");
};
window.onNewPwInput = function(val) {
  const st = checkPasswordStrength(val);
  const bar = document.getElementById("pwStrengthBar");
  const txt = document.getElementById("pwStrengthTxt");
  bar.style.width = st.score + "%";
  bar.style.background = !st.ok ? "#D32F2F" : st.score >= 85 ? "#16A34A" : "#D97706";
  txt.textContent = st.msg;
  txt.style.color = !st.ok ? "#D32F2F" : "#15803D";
};

window.handlePasswordChange = async function(e) {
  e.preventDefault();
  const curPw = document.getElementById("curPwField").value;
  const newPw = document.getElementById("newPwField").value;
  const cfmPw = document.getElementById("cfmPwField").value;
  const scope = document.getElementById("pwScopeField")?.value || "BOTH";
  const msg = document.getElementById("pwChangeMsg");

  if (VAULT_LOCKED_SEPARATE) {
    msg.style.color = "#D32F2F";
    msg.textContent = "❌ 먼저 [보유자산 · 매매일지] 탭에서 기존 로컬 볼트 비밀번호를 해제한 뒤 변경해 주세요.";
    return;
  }

  // 현재 비밀번호 검증 (LOCAL_ONLY는 로컬 볼트 기준, BOTH는 정적 사이트 번들 기준)
  const encRaw = localStorage.getItem(VAULT_ENC_KEY);
  if (scope === "LOCAL_ONLY" && encRaw) {
    try {
      await decryptBundleWeb(JSON.parse(encRaw), curPw);
    } catch {
      msg.style.color = "#D32F2F";
      msg.textContent = "❌ 현재 로컬 볼트 비밀번호가 일치하지 않습니다.";
      return;
    }
  } else if (ENCRYPTED_BUNDLE) {
    try {
      await decryptWithPassword(curPw);
    } catch {
      msg.style.color = "#D32F2F";
      msg.textContent = "❌ 현재 비밀번호가 일치하지 않습니다.";
      return;
    }
  }
  const st = checkPasswordStrength(newPw);
  if (!st.ok) { msg.style.color = "#D32F2F"; msg.textContent = "❌ " + st.msg; return; }
  if (newPw !== cfmPw) { msg.style.color = "#D32F2F"; msg.textContent = "❌ 새 비밀번호 확인이 일치하지 않습니다."; return; }

  if (scope === "BOTH" && !ENCRYPTED_BUNDLE) {
    msg.style.color = "#D32F2F";
    msg.textContent = "❌ 비암호화 개발 HTML에서는 정적 사이트 재암호화를 수행할 수 없습니다. 로컬 .env에 REPORT_PASSWORD를 설정한 뒤 render_web.mjs를 실행해 주세요.";
    return;
  }

  msg.style.color = "var(--primary)";
  msg.textContent = "⏳ 새 비밀번호로 AES-256-GCM 재암호화 중...";

  try {
    // 범위 1: 브라우저 저장 개인자산·매매일지 즉시 재암호화 (클라우드 연결 시 keyVersion 증가하여 타 기기 동기화 반영)
    const pf = loadPortfolioState();
    ACTIVE_VAULT_PW = newPw;
    if (scope === "BOTH") ACTIVE_SESSION_PW = newPw;
    await persistEncryptedPortfolio(pf, newPw, true);

    if (scope === "BOTH") {
      // 범위 2: 정적 사이트 배포용 재암호화 HTML 다운로드 (개인자산·렌더링 DOM·메타정보 모두 초기화한 잠금 상태로 저장)
      const newBundle = await encryptBundleWeb({ reports: REPORTS, screener: SCREENER_DATA, marketMaster: MARKET_MASTER, marketPrices: MARKET_PRICES, signalHistory: SIGNAL_HISTORY, aiReviews: AI_REVIEWS, buildMeta: BUILD_META, firebaseConfig: DEFAULT_FIREBASE_CONFIG, portfolio: null }, newPw, 250000);
      const docClone = document.documentElement.cloneNode(true);
      const cloneApp = docClone.querySelector("#app"); if (cloneApp) cloneApp.innerHTML = "";
      const clonePrint = docClone.querySelector("#print-summary"); if (clonePrint) clonePrint.innerHTML = "";
      const cloneLock = docClone.querySelector("#lockScreen"); if (cloneLock) cloneLock.style.display = "flex";
      const cloneShell = docClone.querySelector("#appShell"); if (cloneShell) cloneShell.style.display = "none";
      const cloneModal = docClone.querySelector("#pwModal"); if (cloneModal) cloneModal.classList.remove("open");
      const cloneTitle = docClone.querySelector("#reportTitle"); if (cloneTitle) cloneTitle.textContent = "WEEKLY FINANCIAL BRIEF";
      const cloneMeta = docClone.querySelector("#reportMeta"); if (cloneMeta) cloneMeta.textContent = "";
      const cloneSel = docClone.querySelector("#weekSelect"); if (cloneSel) cloneSel.innerHTML = "";
      docClone.querySelectorAll("input[type='password']").forEach(el => { el.value = ""; el.removeAttribute("value"); });
      const rawHtml = "<!DOCTYPE html>\\n" + docClone.outerHTML;
      const replaced = rawHtml.replace(/const ENCRYPTED_BUNDLE = .*?;/, () => "const ENCRYPTED_BUNDLE = " + JSON.stringify(newBundle) + ";");
      const blob = new Blob([replaced], { type: "text/html;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "Weekly_Financial_Brief_reencrypted.html";
      a.click();
      URL.revokeObjectURL(url);
      msg.style.color = "#15803D";
      msg.textContent = "✅ [범위 1+2 완료] 브라우저 저장 데이터 재암호화 완료 + 새 비밀번호 HTML 다운로드 완료! (로컬 .env의 REPORT_PASSWORD도 새 비밀번호로 업데이트하세요)";
    } else {
      msg.style.color = "#15803D";
      msg.textContent = "✅ [범위 1 완료] 현재 브라우저의 개인자산·매매일지가 별도 로컬 비밀번호로 재암호화되었습니다. 다음 접속 시 [보유자산] 탭에서 이 비밀번호로 잠금 해제할 수 있습니다.";
    }
  } catch (err) {
    msg.style.color = "#D32F2F";
    msg.textContent = "❌ 재암호화 실패: " + err.message;
  }
};

// === SVG 캔들 차트 작도기 (20/60/120/240일선 + 65봉/장기 전환) ===
let chartWindowBars = 65;
function renderCandleChart(fullChart, waistZone, planObj) {
  if (!fullChart || fullChart.length < 5) return '<div style="padding:20px;text-align:center;color:var(--text-muted)">차트 데이터 없음</div>';
  const chart = fullChart.slice(-chartWindowBars);
  const W = 540, H = 225, padL = 8, padR = 64, padT = 14, padB = 22;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const prices = chart.flatMap(b => [b.h, b.l]);
  if (planObj?.stop) prices.push(planObj.stop);
  if (planObj?.firstResistance) prices.push(planObj.firstResistance);
  if (waistZone?.referencePrice) prices.push(waistZone.referencePrice);

  const minP = Math.min(...prices) * 0.985;
  const maxP = Math.max(...prices) * 1.015;
  const span = maxP - minP || 1;
  const yOf = (p) => padT + ((maxP - p) / span) * plotH;
  const xStep = plotW / chart.length;
  const candleW = Math.max(1.6, xStep * 0.62);

  const hLines = [];
  if (planObj?.firstResistance) hLines.push({ p: planObj.firstResistance, lbl: "1차저항 " + planObj.firstResistance.toLocaleString(), col: "#16A34A", dash: "4,3" });
  if (waistZone?.referencePrice) hLines.push({ p: waistZone.referencePrice, lbl: "허리후보 " + waistZone.referencePrice.toLocaleString(), col: "#D97706", dash: "3,3" });
  if (planObj?.stop) hLines.push({ p: planObj.stop, lbl: "손절선 " + planObj.stop.toLocaleString(), col: "#DC2626", dash: "2,2" });

  let lastLabelY = -999;
  const hLinesSvg = hLines.sort((a, b) => b.p - a.p).map(ln => {
    const y = yOf(ln.p);
    if (y < padT - 4 || y > padT + plotH + 4) return "";
    const ly = Math.abs(y - lastLabelY) < 11 ? lastLabelY + 11 : y;
    lastLabelY = ly;
    return \`<line x1="\${padL}" y1="\${y.toFixed(1)}" x2="\${W - padR}" y2="\${y.toFixed(1)}" stroke="\${ln.col}" stroke-width="1" stroke-dasharray="\${ln.dash}" opacity="0.85"/>
            <text x="\${W - padR + 3}" y="\${(ly + 3).toFixed(1)}" font-size="8" font-weight="700" fill="\${ln.col}">\${ln.lbl}</text>\`;
  }).join("");

  const candlesSvg = chart.map((b, i) => {
    const cx = padL + i * xStep + xStep / 2;
    const isUp = b.c >= b.o;
    const col = isUp ? "#D32F2F" : "#1565C0";
    const yH = yOf(b.h), yL = yOf(b.l), yO = yOf(b.o), yC = yOf(b.c);
    const top = Math.min(yO, yC);
    const bh = Math.max(1.2, Math.abs(yC - yO));
    return \`<line x1="\${cx.toFixed(1)}" y1="\${yH.toFixed(1)}" x2="\${cx.toFixed(1)}" y2="\${yL.toFixed(1)}" stroke="\${col}" stroke-width="1"/>
            <rect x="\${(cx - candleW / 2).toFixed(1)}" y="\${top.toFixed(1)}" width="\${candleW.toFixed(1)}" height="\${bh.toFixed(1)}" fill="\${col}"/>\`;
  }).join("");

  const buildMaPath = (key, col, width = 1.2) => {
    const pts = chart.map((b, i) => b[key] ? \`\${(padL + i * xStep + xStep / 2).toFixed(1)},\${yOf(b[key]).toFixed(1)}\` : null).filter(Boolean);
    if (pts.length < 2) return "";
    return \`<polyline fill="none" stroke="\${col}" stroke-width="\${width}" points="\${pts.join(" ")}" />\`;
  };

  const ticks = [0, Math.floor(chart.length / 3), Math.floor((chart.length * 2) / 3), chart.length - 1];
  const xLabelsSvg = ticks.map(idx => {
    const cx = padL + idx * xStep + xStep / 2;
    return \`<text x="\${cx.toFixed(1)}" y="\${H - 5}" text-anchor="middle" font-size="8" fill="var(--text-muted)">\${chart[idx].d}</text>\`;
  }).join("");

  return \`
    <svg viewBox="0 0 \${W} \${H}" style="width:100%;height:auto;display:block">
      \${hLinesSvg}
      \${candlesSvg}
      \${buildMaPath("m20", "#F59E0B", 1.3)}
      \${buildMaPath("m60", "#8B5CF6", 1.2)}
      \${buildMaPath("m120", "#0EA5E9", 1.1)}
      \${buildMaPath("m240", "#475569", 1.0)}
      \${xLabelsSvg}
    </svg>
  \`;
}

let currentStyle = "MADI";
window.setScreenerStyle = function(st) { currentStyle = st; renderScreenerView(); };
window.setChartWindow = function(bars) { chartWindowBars = bars; renderScreenerView(); };

// === [상승 차트 발굴] 탭 ===
function renderScreenerView() {
  const sc = SCREENER_DATA;
  const app = document.getElementById("app");
  if (!sc) {
    app.innerHTML = '<div class="card">스크리너 데이터가 없습니다. <code>node scripts/run_screener.mjs</code>를 먼저 실행하세요.</div>';
    return;
  }

  const getAiReviewBadge = (verdict) => {
    if (verdict === "REVIEWED_PASS") return '<span class="pill good">✅ 정성 통과</span>';
    if (verdict === "REVIEWED_WATCH") return '<span class="pill warn">👀 관찰 유지</span>';
    if (verdict === "REVIEWED_REJECT") return '<span class="pill danger">❌ 정성 탈락</span>';
    return '<span class="pill">⏳ 검토 대기</span>';
  };

  const renderCard = (c, isWatch = false) => {
    const plan = c.plans?.[currentStyle] || c.plans?.MADI || {};
    const chgCls = c.dayChangePct > 0 ? "up" : c.dayChangePct < 0 ? "down" : "flat";
    const sign = c.dayChangePct > 0 ? "+" : "";
    const cc120 = c.candleCounting?.cc120;
    const aiRev = AI_REVIEWS?.latestByCode?.[c.code] || null;
    const aiHist = (AI_REVIEWS?.history || []).filter(x => x.code === c.code);
    const statusBadge = isWatch
      ? '<span class="pill warn">WATCH (관찰군)</span>'
      : '<span class="pill good">1차 정량 통과</span> ' + getAiReviewBadge(aiRev?.verdict);

    const aiBoxHtml = isWatch ? "" : aiRev
      ? \`<div class="ai-panel" style="margin-top:10px;border-left-color:\${aiRev.verdict === "REVIEWED_PASS" ? "#34765A" : aiRev.verdict === "REVIEWED_REJECT" ? "#B42318" : "#94631A"}">
          <h4>🤖 AI 2차 정성 검토 결과 \${getAiReviewBadge(aiRev.verdict)} <span style="font-weight:500;color:var(--text-muted);margin-left:6px">검토일 \${esc(aiRev.reviewedAt)} · \${esc(aiRev.participatingAIs)}</span></h4>
          <div style="font-weight:700;margin-bottom:4px">\${esc(aiRev.summary)}</div>
          <div style="font-size:12px;color:var(--text-sub)"><b>• 차트·허리·매물대:</b> \${esc(aiRev.chartAndWaist)}</div>
          <div style="font-size:12px;color:var(--text-sub)"><b>• 반대근거·리스크:</b> \${esc(aiRev.risksAndOpposite)}</div>
          <div style="font-size:12px;color:var(--text-sub)"><b>• 손절·목표·진입 의견:</b> \${esc(aiRev.stopTargetOpinion)}</div>
          \${aiRev.codexCrossCheck ? \`<div style="font-size:11.5px;color:var(--text-muted);margin-top:3px"><b>• 교차검증 요약:</b> \${esc(aiRev.codexCrossCheck)}</div>\` : ""}
          \${aiHist.length > 1 ? \`<details style="margin-top:5px"><summary style="cursor:pointer;font-size:11.5px;font-weight:700;color:var(--primary)">📚 과거 정성 검토 이력 (\${aiHist.length}건)</summary>
            <div style="margin-top:4px;font-size:11.5px">\${[...aiHist].reverse().map(h => \`<div>[\${esc(h.reviewedAt)}] \${getAiReviewBadge(h.verdict)} \${esc(h.summary)}</div>\`).join("")}</div>
          </details>\` : ""}
        </div>\`
      : \`<div class="ai-panel" style="margin-top:10px">
          <h4>🤖 AI 2차 정성 검토: ⏳ 검토 대기</h4>
          <div style="font-size:12px;color:var(--text-sub)">1차 정량 통과 후보입니다. Antigravity 대화창에서 <b>"정량 통과 종목 2차 정성 검토해 줘"</b>라고 요청하시면 Gemini+Codex 교차검증 결과가 여기에 반영됩니다.</div>
        </div>\`;

    return \`
      <article class="stock-card">
        <div class="stock-head">
          <div class="stock-title">
            <span class="stock-name">\${esc(c.name)}</span>
            <span class="stock-code">\${esc(c.code)} · \${esc(c.sector)}</span>
            \${statusBadge}
            <span class="pill">\${esc(c.pattern)}</span>
          </div>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
            <div style="text-align:right">
              <strong style="font-size:17px">\${c.price.toLocaleString()}원</strong>
              <span class="badge \${chgCls}" style="margin-left:4px">\${sign}\${c.dayChangePct}%</span>
              <div style="font-size:11px;color:var(--text-muted)">거래대금(근사) \${(c.avgTradingValueBillion || 0).toLocaleString()}억 · 240일선 \${c.ma240Available ? "확보" : "미확보"}</div>
            </div>
            <button class="btn-primary" type="button" onclick="addToWatchlist('\${esc(c.ticker)}')">+ 매입 계획 담기</button>
          </div>
        </div>

        <div class="stock-body">
          <div class="chart-box">
            <div class="chart-legend">
              <span><b style="color:#F59E0B">━</b> 20일</span>
              <span><b style="color:#8B5CF6">━</b> 60일</span>
              <span><b style="color:#0EA5E9">━</b> 120일</span>
              <span><b style="color:#475569">━</b> 240일</span>
              <span><b style="color:#16A34A">┄</b> 1차저항</span>
              <span><b style="color:#D97706">┄</b> 허리후보</span>
            </div>
            \${renderCandleChart(c.chart, c.waistZone, plan)}
          </div>

          <div class="spec-grid">
            <div class="spec-item"><div class="spec-k">① 상태 · 국면 (AI 검토 전)</div><div class="spec-v">\${esc(c.status)} / \${esc(c.phase)}<small>돌파판별: \${esc(c.breakoutState)}</small></div></div>
            <div class="spec-item"><div class="spec-k">③ 이평선 · 캔들 카운팅</div><div class="spec-v">\${esc(c.ma?.alignment || "—")}<small>120일: \${cc120?.available ? (cc120.isRisingToday ? "당일 상승(C>C-120)" : "당일 하락") : "부족"} · 이격 \${c.ma?.disp20 ?? "—"}%</small></div></div>
            <div class="spec-item"><div class="spec-k">② 허리 후보 · 1차 저항</div><div class="spec-v">허리 \${c.waistZone?.referencePrice ? c.waistZone.referencePrice.toLocaleString() + "원" : "—"}<small>1차 저항 \${plan.firstResistance ? plan.firstResistance.toLocaleString() + "원" : "미확인"} · 독립터치 \${c.touchSummary?.count ?? 0}회</small></div></div>
            <div class="spec-item"><div class="spec-k">⑤ 1차 저항 기준 RR (\${currentStyle})</div><div class="spec-v">\${plan.rawRR != null ? "무비용 " + plan.rawRR.toFixed(2) + ":1" : "보류"}<small>보수적 \${plan.conservativeRR != null ? plan.conservativeRR.toFixed(2) + ":1" : "—"} · 최대진입 \${plan.maxEntryNoCost ? Math.round(plan.maxEntryNoCost).toLocaleString() + "원" : "—"}</small></div></div>
            <div class="spec-item"><div class="spec-k">⑥ 보조 파동 목표 (N / E)</div><div class="spec-v" style="color:#15803D">N: \${plan.secondaryTargets?.nTarget ? plan.secondaryTargets.nTarget.toLocaleString() + "원" : "—"}<small>E: \${plan.secondaryTargets?.eTarget ? plan.secondaryTargets.eTarget.toLocaleString() + "원" : "—"}</small></div></div>
            <div class="spec-item"><div class="spec-k">조정 거래량 · 박스 트랩</div><div class="spec-v">기준봉비 \${c.pullbackVolAssessment?.vsBase != null ? Math.round(c.pullbackVolAssessment.vsBase * 100) + "%" : "—"}<small>평시비 \${c.pullbackVolAssessment?.vsNormal != null ? c.pullbackVolAssessment.vsNormal + "배" : "—"} · 실패돌파 \${c.trapSummary?.count ?? 0}회</small></div></div>
            <div class="spec-item full"><div class="spec-k">④ 정량 판별 사유 (\${esc(sc.configVersion)})</div><div class="spec-v" style="font-weight:500">\${(c.reasonCodes || []).join(" · ") || "—"}<small>※ 1차 정량 결과이며 최종 매매 판단은 사용자 본인의 몫입니다.</small></div></div>
          </div>
        </div>
        \${aiBoxHtml}
      </article>
    \`;
  };

  app.innerHTML = \`
    <div class="summary-strip">
      <div class="stat-card"><div class="stat-lbl">스캔 기준일 · 버전</div><div class="stat-val">\${esc(sc.asOfDate)}</div><div class="stat-sub">\${esc(sc.algorithmVersion || "v6.0")} · \${esc(sc.configVersion)}</div></div>
      <div class="stat-card"><div class="stat-lbl">정상 수집 / 전체</div><div class="stat-val">\${sc.scannedCount} / \${sc.universeCount}</div><div class="stat-sub">실패·품질차단: \${sc.failedCount}건</div></div>
      <div class="stat-card"><div class="stat-lbl">1차 정량 통과 (검토 대기)</div><div class="stat-val up">\${sc.reviewPendingCount}종목</div><div class="stat-sub">AI 2차 정성 검토 전</div></div>
      <div class="stat-card"><div class="stat-lbl">관찰군 (WATCH)</div><div class="stat-val">\${sc.watchCount}종목</div><div class="stat-sub">저항 접근·수렴 대기</div></div>
    </div>

    <div class="card" style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;padding:12px 16px">
      <div style="font-size:12px;color:var(--text-sub)"><strong>코스피 현물 일봉(마디·추세)</strong> · 분봉/단타/숏 제외 · C/D 연구 가설 프로필</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <div class="style-switch">
          <button class="style-btn \${currentStyle === "MADI" ? "active" : ""}" onclick="setScreenerStyle('MADI')">마디 (기본)</button>
          <button class="style-btn \${currentStyle === "TREND" ? "active" : ""}" onclick="setScreenerStyle('TREND')">추세</button>
        </div>
        <div class="style-switch">
          <button class="style-btn \${chartWindowBars === 65 ? "active" : ""}" onclick="setChartWindow(65)">65봉</button>
          <button class="style-btn \${chartWindowBars === 180 ? "active" : ""}" onclick="setChartWindow(180)">장기(180봉)</button>
        </div>
      </div>
    </div>

    <h3 style="margin:6px 0 10px;font-size:15px;color:var(--primary)">🔍 1차 정량 후보 — AI 검토 대기 (\${sc.candidates.length}건)</h3>
    \${sc.candidates.length ? sc.candidates.map(c => renderCard(c, false)).join("") : '<div class="card">현재 기준일에서 1차 정량 통과 종목이 없습니다. 아래 관찰군을 참고하세요.</div>'}

    <h3 style="margin:18px 0 10px;font-size:15px;color:var(--text-sub)">👀 관찰군 (WATCH, \${(sc.watchCandidates || []).length}건)</h3>
    \${(sc.watchCandidates || []).map(c => renderCard(c, true)).join("")}

    \${SIGNAL_HISTORY?.signals?.length ? \`
      <section class="card" style="margin-top:16px">
        <div class="sec-head">
          <span class="sec-num">H</span>
          <span class="sec-title">1차 정량 통과 누적 이력 &amp; 5·20·60거래일 성과 추적</span>
          <span class="sec-unit">통과 종목 전용 (총 \${SIGNAL_HISTORY.signals.length}회차 · 최종처리 \${esc(SIGNAL_HISTORY.lastProcessedDate || "—")})</span>
        </div>
        <div class="table-wrap">
          <table class="simple-table">
            <thead><tr><th>최초발굴일</th><th>종목</th><th>2차 정성</th><th>연속일수</th><th>당시가/손절/목표</th><th>손익비</th><th>5/20/60거래일</th><th>도달 판정</th></tr></thead>
            <tbody>
              \${[...SIGNAL_HISTORY.signals].reverse().slice(0, 20).map(s => {
                const ini = s.initialSnapshot || {};
                const tr = s.tracking || {};
                const rev = AI_REVIEWS?.latestByCode?.[s.code];
                const fmtR = (v) => v == null ? "—" : (v > 0 ? "+" : "") + v + "%";
                return \`<tr>
                  <td class="c">\${esc(s.firstDetectedDate)}</td>
                  <td class="lbl">\${esc(s.name)}<span class="metric-src">\${esc(s.code)} · \${esc(s.algorithmVersion || "v6.0")}</span></td>
                  <td class="c">\${getAiReviewBadge(rev?.verdict)}</td>
                  <td class="c"><strong>\${s.consecutiveDays || 1}일</strong></td>
                  <td class="r">\${ini.price ? ini.price.toLocaleString() : "—"} / \${ini.stop ? ini.stop.toLocaleString() : "—"} / \${ini.target ? ini.target.toLocaleString() : "—"}</td>
                  <td class="c">\${ini.rawRR != null ? ini.rawRR.toFixed(2) + ":1" : "—"}</td>
                  <td class="c">\${fmtR(tr.ret5d)} / \${fmtR(tr.ret20d)} / \${fmtR(tr.ret60d)}</td>
                  <td class="c"><span class="pill">\${esc(tr.hitOrder || "OPEN")}</span></td>
                </tr>\`;
              }).join("")}
            </tbody>
          </table>
        </div>
      </section>\` : ""}
  \`;
}

// === [보유자산 · 매매일지] 통합 탭 (브라우저 AES-256 암호화 + Firebase Spark 실시간 암호화 동기화) ===
const LEGACY_PLAIN_KEY = "weekly_brief_portfolio_v6";
const VAULT_ENC_KEY = "weekly_brief_vault_enc_v6";
const FB_CONFIG_KEY = "weekly_brief_fb_config_v1";
const DEVICE_ID = "dev_" + Math.random().toString(36).slice(2, 10);
let ACTIVE_SESSION_PW = "";
let ACTIVE_VAULT_PW = "";
let ACTIVE_KEY_VERSION = 1;
let VAULT_LOCKED_SEPARATE = false;
let COMPANY_PC_MODE = false;
let CLOUD_SYNC = { connected: false, initialSynced: false, pendingRemoteEnv: null, status: "로컬 암호화 모드 (클라우드 미연결)", lastSyncedAt: null, userEmail: null, remoteRevision: 0, unsub: null, db: null, auth: null, uid: null, fsMod: null };
let vaultSaveQueue = Promise.resolve();
let PORTFOLIO_CACHE = { schemaVersion: 3, revision: 0, holdings: [], watchlist: [], journal: [], monthlyReports: [] };

function mergeVaultArraysClient(remoteArr = [], localArr = []) {
  const m = new Map();
  const dedupe = (arr, kFn) => {
    const seen = new Set();
    return arr.filter(x => { const k = kFn(x); if (seen.has(k)) return false; seen.add(k); return true; });
  };
  remoteArr.forEach(x => { if (x?.id) m.set(x.id, x); });
  localArr.forEach(x => {
    if (!x?.id) return;
    const prev = m.get(x.id);
    if (!prev) { m.set(x.id, x); return; }
    const mergedT = dedupe([...(prev.thesisHistory || []), ...(x.thesisHistory || [])], t => t.changedAt + "|" + t.newText);
    const mergedD = dedupe([...(prev.diagnosisHistory || []), ...(x.diagnosisHistory || [])], d => d.analyzedAt + "|" + d.primaryStatus);
    const winner = (x.updatedAt || x.buyDate || "") >= (prev.updatedAt || prev.buyDate || "") ? { ...prev, ...x } : { ...x, ...prev };
    if (mergedT.length) winner.thesisHistory = mergedT;
    if (mergedD.length) winner.diagnosisHistory = mergedD;
    m.set(x.id, winner);
  });
  return [...m.values()];
}

async function persistEncryptedPortfolio(state, pwOverride = null, bumpKeyVersion = false, strictThrow = false) {
  if (VAULT_LOCKED_SEPARATE && !pwOverride) {
    throw new Error("로컬 암호화 볼트가 잠겨 있어 덮어쓰기가 차단되었습니다. 먼저 볼트 잠금을 해제해 주세요.");
  }
  const pw = pwOverride || ACTIVE_VAULT_PW || ACTIVE_SESSION_PW;
  if (!pw || !window.crypto?.subtle) {
    throw new Error("암호화 비밀번호 또는 Web Crypto API가 없어 평문 저장이 차단되었습니다.");
  }
  const baseRev = CLOUD_SYNC.remoteRevision || 0;
  const nextKeyVer = bumpKeyVersion ? ACTIVE_KEY_VERSION + 1 : ACTIVE_KEY_VERSION;
  PORTFOLIO_CACHE = state;
  const enc = await encryptBundleWeb(state, pw, 250000);
  const cloudEnvelope = { ...enc, revision: state.revision || 1, keyVersion: nextKeyVer, deviceId: DEVICE_ID, updatedAt: state.updatedAt || new Date().toISOString() };

  // 회사 PC 모드에서는 localStorage에 암호문조차 기록하지 않음 (메모리 전용)
  if (!COMPANY_PC_MODE) {
    localStorage.setItem(VAULT_ENC_KEY, JSON.stringify(cloudEnvelope));
    localStorage.removeItem(LEGACY_PLAIN_KEY);
  }

  // Firebase 실시간 동기화 연결 상태이면 트랜잭션으로 충돌 방지 저장
  if (CLOUD_SYNC.connected && CLOUD_SYNC.db && CLOUD_SYNC.uid && CLOUD_SYNC.fsMod) {
    try {
      const { doc, runTransaction } = CLOUD_SYNC.fsMod;
      const ref = doc(CLOUD_SYNC.db, "users", CLOUD_SYNC.uid, "vault", "primary");
      await runTransaction(CLOUD_SYNC.db, async (tx) => {
        const snap = await tx.get(ref);
        let finalState = state;
        let nextRev = 1;
        if (snap.exists()) {
          const remoteEnv = snap.data();
          const remoteRev = Number(remoteEnv.revision || 0);
          if (remoteRev > baseRev) {
            if (bumpKeyVersion) {
              throw new Error("다른 기기에서 최신 변경(rev " + remoteRev + ")이 감지되었습니다. 먼저 동기화를 완료한 뒤 비밀번호를 변경해 주세요.");
            }
            // 동시 수정 충돌 감지 -> 원격 복호화 후 ID 기반 무손실 병합
            const remotePlain = await decryptBundleWeb(remoteEnv, pw);
            finalState = {
              ...remotePlain,
              ...state,
              holdings: mergeVaultArraysClient(remotePlain.holdings, state.holdings),
              watchlist: mergeVaultArraysClient(remotePlain.watchlist, state.watchlist),
              journal: mergeVaultArraysClient(remotePlain.journal, state.journal),
              monthlyReports: mergeVaultArraysClient(remotePlain.monthlyReports, state.monthlyReports),
              revision: remoteRev + 1,
              updatedAt: new Date().toISOString(),
            };
            PORTFOLIO_CACHE = finalState;
          }
          nextRev = remoteRev + 1;
        }
        const finalEnc = await encryptBundleWeb(finalState, pw, 250000);
        tx.set(ref, { ...finalEnc, revision: nextRev, keyVersion: nextKeyVer, deviceId: DEVICE_ID, updatedAt: new Date().toISOString() });
        CLOUD_SYNC.remoteRevision = nextRev;
      });
      ACTIVE_KEY_VERSION = nextKeyVer;
      CLOUD_SYNC.lastSyncedAt = new Date().toLocaleTimeString("ko-KR");
      CLOUD_SYNC.status = "실시간 동기화 완료";
      const stEl = document.getElementById("cloudSyncStatusTxt");
      if (stEl) stEl.textContent = "🟢 " + CLOUD_SYNC.status + " (" + CLOUD_SYNC.lastSyncedAt + ")";
    } catch (syncErr) {
      CLOUD_SYNC.status = "동기화 오류: " + (syncErr.code || syncErr.message || "알 수 없는 오류");
      console.warn("[CLOUD_SYNC_WARN]", syncErr);
      const stEl = document.getElementById("cloudSyncStatusTxt");
      if (stEl) stEl.textContent = "⚠️ " + CLOUD_SYNC.status;
      if (strictThrow || bumpKeyVersion) throw syncErr;
    }
  } else {
    ACTIVE_KEY_VERSION = nextKeyVer;
  }
}

window.openCloudSyncModal = function() {
  const modal = document.getElementById("cloudSyncModal");
  if (!modal) return;
  const cfgEl = document.getElementById("fbConfigField");
  if (cfgEl) {
    let savedCfg = null;
    try { savedCfg = localStorage.getItem(FB_CONFIG_KEY); } catch {}
    if (savedCfg) cfgEl.value = savedCfg;
    else if (DEFAULT_FIREBASE_CONFIG) cfgEl.value = JSON.stringify(DEFAULT_FIREBASE_CONFIG, null, 2);
  }
  const msgEl = document.getElementById("fbSyncMsg");
  if (msgEl) {
    msgEl.style.color = "var(--primary)";
    msgEl.textContent = DEFAULT_FIREBASE_CONFIG?.projectId ? "ℹ️ 프로젝트(" + DEFAULT_FIREBASE_CONFIG.projectId + ") 설정이 자동 입력되었습니다. 이메일·비밀번호로 로그인하세요." : "";
  }
  modal.classList.add("open");
};

window.closeCloudSyncModal = function() {
  document.getElementById("cloudSyncModal")?.classList.remove("open");
};

window.connectFirebaseSync = async function(e) {
  if (e) e.preventDefault();
  const msg = document.getElementById("fbSyncMsg");
  const cfgText = document.getElementById("fbConfigField").value.trim();
  const email = document.getElementById("fbEmailField").value.trim();
  const pass = document.getElementById("fbPassField").value;
  COMPANY_PC_MODE = Boolean(document.getElementById("fbCompanyPcMode")?.checked);

  let fbConfig;
  try {
    fbConfig = JSON.parse(cfgText);
    if (!fbConfig.apiKey || !fbConfig.projectId) throw new Error("apiKey, projectId 필수");
  } catch (err) {
    msg.style.color = "#D32F2F";
    msg.textContent = "❌ Firebase 설정 JSON 오류: " + err.message;
    return;
  }

  msg.style.color = "var(--primary)";
  msg.textContent = "⏳ Firebase Spark 공식 SDK 로드 및 인증 중...";

  try {
    const [appMod, authMod, fsMod] = await Promise.all([
      import("https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js"),
      import("https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js"),
      import("https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js"),
    ]);
    const app = appMod.getApps().length ? appMod.getApps()[0] : appMod.initializeApp(fbConfig);
    const auth = authMod.getAuth(app);
    await authMod.setPersistence(auth, COMPANY_PC_MODE ? authMod.inMemoryPersistence : authMod.browserLocalPersistence);
    const cred = await authMod.signInWithEmailAndPassword(auth, email, pass);
    let db;
    try {
      db = fsMod.initializeFirestore(app, { localCache: fsMod.memoryLocalCache() });
    } catch {
      db = fsMod.getFirestore(app);
    }

    if (!COMPANY_PC_MODE) {
      try { localStorage.setItem(FB_CONFIG_KEY, JSON.stringify(fbConfig)); } catch {}
    }

    attachCloudSyncListener(db, auth, cred.user, fsMod);

    CLOUD_SYNC.lastSyncedAt = new Date().toLocaleTimeString("ko-KR");
    CLOUD_SYNC.status = COMPANY_PC_MODE ? "실시간 동기화 (회사 PC 메모리 전용)" : "실시간 동기화 연결됨";
    msg.style.color = "#15803D";
    msg.textContent = "✅ " + cred.user.email + " 연결 완료! 이제 PC와 스마트폰 간 실시간 암호화 동기화가 동작합니다.";
    document.getElementById("fbPassField").value = "";
    renderPortfolioView();
  } catch (err) {
    msg.style.color = "#D32F2F";
    msg.textContent = "❌ Firebase 연결 실패: " + err.message;
  }
};

function attachCloudSyncListener(db, auth, user, fsMod) {
  CLOUD_SYNC.db = db;
  CLOUD_SYNC.auth = auth;
  CLOUD_SYNC.uid = user.uid;
  CLOUD_SYNC.userEmail = user.email;
  CLOUD_SYNC.fsMod = fsMod;
  CLOUD_SYNC.connected = true;

  if (CLOUD_SYNC.unsub) CLOUD_SYNC.unsub();
  const ref = fsMod.doc(db, "users", user.uid, "vault", "primary");
  CLOUD_SYNC.unsub = fsMod.onSnapshot(ref, async (snap) => {
    const hasLocalData = (PORTFOLIO_CACHE.holdings?.length || 0) + (PORTFOLIO_CACHE.journal?.length || 0) + (PORTFOLIO_CACHE.watchlist?.length || 0) > 0;
    if (!snap.exists()) {
      CLOUD_SYNC.initialSynced = true;
      // 클라우드가 비어 있고 현재 기기에 이미 등록된 자산이 있으면 즉시 자동 암호화 업로드
      if (hasLocalData && !VAULT_LOCKED_SEPARATE) {
        try {
          PORTFOLIO_CACHE.revision = (PORTFOLIO_CACHE.revision || 0) + 1;
          PORTFOLIO_CACHE.updatedAt = new Date().toISOString();
          await persistEncryptedPortfolio(PORTFOLIO_CACHE);
        } catch (upErr) {
          console.warn("[INITIAL_UPLOAD_WARN]", upErr);
        }
      }
      return;
    }
    const remoteEnv = snap.data();
    if (remoteEnv.deviceId === DEVICE_ID && Number(remoteEnv.revision) === CLOUD_SYNC.remoteRevision) return;
    const tryPw = ACTIVE_VAULT_PW || ACTIVE_SESSION_PW;
    try {
      const plain = await decryptBundleWeb(remoteEnv, tryPw);
      if (!CLOUD_SYNC.initialSynced && hasLocalData) {
        PORTFOLIO_CACHE = {
          ...plain,
          holdings: mergeVaultArraysClient(plain.holdings, PORTFOLIO_CACHE.holdings),
          watchlist: mergeVaultArraysClient(plain.watchlist, PORTFOLIO_CACHE.watchlist),
          journal: mergeVaultArraysClient(plain.journal, PORTFOLIO_CACHE.journal),
          monthlyReports: mergeVaultArraysClient(plain.monthlyReports, PORTFOLIO_CACHE.monthlyReports),
        };
        CLOUD_SYNC.initialSynced = true;
        CLOUD_SYNC.remoteRevision = Number(remoteEnv.revision || 0);
        // 병합된 결과를 클라우드에도 반영해 타 기기와 완전 일치
        await persistEncryptedPortfolio(PORTFOLIO_CACHE);
      } else {
        PORTFOLIO_CACHE = plain;
        CLOUD_SYNC.initialSynced = true;
        CLOUD_SYNC.remoteRevision = Number(remoteEnv.revision || 0);
      }
      CLOUD_SYNC.pendingRemoteEnv = null;
      ACTIVE_KEY_VERSION = Number(remoteEnv.keyVersion || 1);
      VAULT_LOCKED_SEPARATE = false;
      CLOUD_SYNC.lastSyncedAt = new Date().toLocaleTimeString("ko-KR");
      CLOUD_SYNC.status = "실시간 동기화 수신";
      if (!COMPANY_PC_MODE) localStorage.setItem(VAULT_ENC_KEY, JSON.stringify(remoteEnv));
      if (currentMode === "portfolio") renderPortfolioView();
    } catch {
      CLOUD_SYNC.pendingRemoteEnv = remoteEnv;
      VAULT_LOCKED_SEPARATE = true;
      CLOUD_SYNC.status = "타 기기 암호 변경 감지 (새 볼트 비밀번호 필요)";
      if (currentMode === "portfolio") renderPortfolioView();
    }
  });
}

// 개인 기기(스마트폰/개인PC) 재접속 시 기존 Firebase 로그인 세션이 있으면 자동 실시간 동기화 재개
window.autoResumeFirebaseSync = async function() {
  if (COMPANY_PC_MODE || CLOUD_SYNC.connected) return;
  let cfgText = null;
  try { cfgText = localStorage.getItem(FB_CONFIG_KEY); } catch {}
  if (!cfgText) return;
  try {
    const fbConfig = JSON.parse(cfgText);
    const [appMod, authMod, fsMod] = await Promise.all([
      import("https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js"),
      import("https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js"),
      import("https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js"),
    ]);
    const app = appMod.getApps().length ? appMod.getApps()[0] : appMod.initializeApp(fbConfig);
    const auth = authMod.getAuth(app);
    authMod.onAuthStateChanged(auth, (user) => {
      if (!user || CLOUD_SYNC.connected) return;
      let db;
      try { db = fsMod.initializeFirestore(app, { localCache: fsMod.memoryLocalCache() }); }
      catch { db = fsMod.getFirestore(app); }
      attachCloudSyncListener(db, auth, user, fsMod);
      CLOUD_SYNC.status = "실시간 동기화 자동 연결됨";
      if (currentMode === "portfolio") renderPortfolioView();
    });
  } catch (e) {
    console.warn("[AUTO_RESUME_SYNC_WARN]", e);
  }
};

window.migrateLocalToCloud = async function() {
  if (!CLOUD_SYNC.connected || !CLOUD_SYNC.fsMod) { alert("먼저 Firebase 로그인을 완료해 주세요."); return; }
  const pf = loadPortfolioState();
  try {
    // 1단계: 무손실 보호를 위해 로컬 암호화 백업 자동 다운로드
    if (typeof exportEncryptedPortfolio === "function") await exportEncryptedPortfolio();
    // 2단계: 클라우드에 strictThrow=true로 암호화 저장
    pf.revision = (pf.revision || 0) + 1;
    pf.updatedAt = new Date().toISOString();
    await persistEncryptedPortfolio(pf, null, false, true);
    // 3단계: 서버 재조회 -> 복호화 -> 원본 건수/ID 대조 검증
    const { doc, getDoc } = CLOUD_SYNC.fsMod;
    const ref = doc(CLOUD_SYNC.db, "users", CLOUD_SYNC.uid, "vault", "primary");
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new Error("서버 저장 문서를 확인할 수 없습니다.");
    const verified = await decryptBundleWeb(snap.data(), ACTIVE_VAULT_PW || ACTIVE_SESSION_PW);
    if ((verified.holdings?.length || 0) < (pf.holdings?.length || 0) || (verified.journal?.length || 0) < (pf.journal?.length || 0)) {
      throw new Error("서버 재조회 검증에서 데이터 건수 불일치가 감지되었습니다.");
    }
    alert("✅ 백업 다운로드 + Firestore 암호화 저장 + 서버 재조회 복호화 검증까지 완료되었습니다!");
  } catch (err) {
    alert("❌ 클라우드 이관 실패 (로컬 데이터는 안전하게 보존됨): " + err.message);
  }
};

window.companyPcSafeLogout = async function() {
  if (!confirm("회사 PC 안전 로그아웃을 실행할까요?\\n(Firebase 로그아웃 + 메모리 복호화 데이터 제거 + 브라우저 로컬 캐시 삭제 후 잠금 화면으로 이동합니다)")) return;
  try { if (CLOUD_SYNC.unsub) CLOUD_SYNC.unsub(); } catch {}
  try { if (CLOUD_SYNC.auth) await CLOUD_SYNC.auth.signOut(); } catch {}
  ACTIVE_SESSION_PW = "";
  ACTIVE_VAULT_PW = "";
  PORTFOLIO_CACHE = { schemaVersion: 3, revision: 0, holdings: [], watchlist: [], journal: [], monthlyReports: [] };
  try {
    localStorage.removeItem(VAULT_ENC_KEY);
    localStorage.removeItem(LEGACY_PLAIN_KEY);
    localStorage.removeItem(FB_CONFIG_KEY);
    sessionStorage.clear();
  } catch {}
  location.reload();
};

window.unlockLocalVault = async function(e) {
  if (e) e.preventDefault();
  const pw = document.getElementById("localVaultPwInput")?.value || "";
  const errEl = document.getElementById("localVaultErr");
  const targetEnv = CLOUD_SYNC.pendingRemoteEnv || (localStorage.getItem(VAULT_ENC_KEY) ? JSON.parse(localStorage.getItem(VAULT_ENC_KEY)) : null);
  if (!targetEnv) { VAULT_LOCKED_SEPARATE = false; renderPortfolioView(); return; }
  try {
    PORTFOLIO_CACHE = await decryptBundleWeb(targetEnv, pw);
    ACTIVE_VAULT_PW = pw;
    if (CLOUD_SYNC.pendingRemoteEnv) {
      CLOUD_SYNC.remoteRevision = Number(targetEnv.revision || 0);
      ACTIVE_KEY_VERSION = Number(targetEnv.keyVersion || 1);
      CLOUD_SYNC.pendingRemoteEnv = null;
      CLOUD_SYNC.status = "새 비밀번호로 실시간 동기화 재개";
      if (!COMPANY_PC_MODE) localStorage.setItem(VAULT_ENC_KEY, JSON.stringify(targetEnv));
    }
    VAULT_LOCKED_SEPARATE = false;
    renderPortfolioView();
  } catch {
    if (errEl) errEl.textContent = "❌ 볼트 비밀번호가 일치하지 않습니다. (기존 데이터 보호 중)";
  }
};

window.hydrateEncryptedPortfolio = async function() {
  const encRaw = localStorage.getItem(VAULT_ENC_KEY);
  const tryPw = ACTIVE_VAULT_PW || ACTIVE_SESSION_PW;
  if (encRaw) {
    if (tryPw && window.crypto?.subtle) {
      try {
        PORTFOLIO_CACHE = await decryptBundleWeb(JSON.parse(encRaw), tryPw);
        ACTIVE_VAULT_PW = tryPw;
        VAULT_LOCKED_SEPARATE = false;
        return;
      } catch {
        // LOCAL_ONLY 변경 등으로 사이트 비밀번호와 다를 때 빈 원장 덮어쓰기 절대 차단
        VAULT_LOCKED_SEPARATE = true;
        return;
      }
    } else {
      VAULT_LOCKED_SEPARATE = true;
      return;
    }
  }
  // 기존 평문 저장 데이터가 있으면 무손실 이관 후 즉시 암호화 저장
  const plainRaw = localStorage.getItem(LEGACY_PLAIN_KEY);
  if (plainRaw) {
    try {
      PORTFOLIO_CACHE = JSON.parse(plainRaw);
      if (tryPw && window.crypto?.subtle) {
        await persistEncryptedPortfolio(PORTFOLIO_CACHE, tryPw);
      }
      return;
    } catch {}
  }
  VAULT_LOCKED_SEPARATE = false;
  PORTFOLIO_CACHE = { schemaVersion: 3, revision: 0, holdings: [], watchlist: [], journal: [], monthlyReports: [] };
};

function loadPortfolioState() {
  return PORTFOLIO_CACHE;
}

function savePortfolioState(state) {
  if (VAULT_LOCKED_SEPARATE) {
    alert("🔒 로컬 볼트가 별도 비밀번호로 잠겨 있어 저장이 차단되었습니다. 먼저 볼트 잠금을 해제해 주세요.");
    return;
  }
  state.revision = (state.revision || 0) + 1;
  state.updatedAt = new Date().toISOString();
  const snapshot = JSON.parse(JSON.stringify(state));
  vaultSaveQueue = vaultSaveQueue
    .then(() => persistEncryptedPortfolio(snapshot))
    .catch((err) => alert("⚠️ 브라우저 암호화 저장 실패: " + err.message));
}

function captureMacroSnapshot() {
  const rep = REPORTS?.[0];
  if (!rep) return {};
  const allRows = (rep.sections || []).flatMap(s => s.rows || []);
  const valOf = (k) => allRows.find(r => r.key === k)?.latestVal ?? null;
  return {
    asOf: rep.meta?.targetDate || new Date().toISOString().slice(0, 10),
    kospi: valOf("kospi"),
    usdkrw: valOf("usdkrw"),
    kr10y: valOf("kr_10y"),
    us10y: valOf("us_10y"),
  };
}

function findStockInScreener(ticker) {
  const code = normalizeCodeClient(ticker);
  const all = [...(SCREENER_DATA?.candidates || []), ...(SCREENER_DATA?.watchCandidates || [])];
  return all.find(x => x.ticker === ticker || normalizeCodeClient(x.ticker) === code) || null;
}

// === 전종목 마스터(KOSPI · KOSDAQ · ETF) 언팩 · 자동완성 검색 · 일별 시세 해석 ===
let UNPACKED_MASTER_CACHE = null;

function normalizeCodeClient(raw) {
  if (raw == null) return "";
  let s = String(raw).trim().toUpperCase();
  if (s.startsWith("KR:")) s = s.slice(3);
  if (s.endsWith(".KS") || s.endsWith(".KQ")) s = s.slice(0, -3);
  return s;
}

function getMarketMasterList() {
  if (UNPACKED_MASTER_CACHE) return UNPACKED_MASTER_CACHE;
  const rows = MARKET_MASTER?.rows || [];
  UNPACKED_MASTER_CACHE = rows.map(r => {
    const code = String(r[0]);
    const name = String(r[1]);
    const market = r[2] === "Q" ? "KOSDAQ" : "KOSPI";
    const assetType = r[3] === "E" ? "ETF" : r[3] === "U" ? "PREFERRED" : "STOCK";
    const status = r[4] === "H" ? "HALTED" : r[4] === "D" ? "DELISTED" : "ACTIVE";
    return {
      id: "KR:" + code,
      code,
      yahooTicker: code + (market === "KOSDAQ" ? ".KQ" : ".KS"),
      name,
      market,
      assetType,
      status,
    };
  });
  return UNPACKED_MASTER_CACHE;
}

function findMasterByCode(rawCodeOrTicker) {
  const code = normalizeCodeClient(rawCodeOrTicker);
  if (!code) return null;
  return getMarketMasterList().find(x => x.code === code) || null;
}

function searchMarketMasterClient(query, marketFilter = "ALL", limit = 15) {
  const rawQ = String(query || "").trim();
  if (!rawQ) return [];
  const qNorm = rawQ.toLowerCase().replace(/\\s+/g, "");
  const qCode = normalizeCodeClient(rawQ).toLowerCase();
  const list = getMarketMasterList();
  const scored = [];
  for (let i = 0; i < list.length; i++) {
    const it = list[i];
    if (marketFilter !== "ALL") {
      if (marketFilter === "ETF" && it.assetType !== "ETF") continue;
      if (marketFilter === "KOSPI" && (it.market !== "KOSPI" || it.assetType === "ETF")) continue;
      if (marketFilter === "KOSDAQ" && it.market !== "KOSDAQ") continue;
    }
    const codeL = it.code.toLowerCase();
    const nameCompact = it.name.toLowerCase().replace(/\\s+/g, "");
    let score = 0;
    if (codeL === qCode) score = 1000;
    else if (qCode.length >= 2 && codeL.startsWith(qCode)) score = 800;
    else if (nameCompact === qNorm) score = 950;
    else if (nameCompact.startsWith(qNorm)) score = 700;
    else if (nameCompact.includes(qNorm)) score = 500;
    else if (qCode.length >= 3 && codeL.includes(qCode)) score = 400;
    else continue;
    if (it.status === "DELISTED") score -= 250;
    else if (it.status === "HALTED") score -= 100;
    scored.push({ it, score });
  }
  scored.sort((a, b) => b.score - a.score || a.it.name.length - b.it.name.length || a.it.name.localeCompare(b.it.name, "ko"));
  return scored.slice(0, limit).map(x => x.it);
}

function resolveHoldingMarketInfo(h) {
  const code = normalizeCodeClient(h.code || h.ticker);
  const master = findMasterByCode(code);
  const mp = MARKET_PRICES?.prices?.[code] || null;
  const sp = SCREENER_DATA?.priceMap?.[h.ticker] || SCREENER_DATA?.priceMap?.[code + ".KS"] || SCREENER_DATA?.priceMap?.[code + ".KQ"] || null;
  const expectedDate = SCREENER_DATA?.asOfDate || MARKET_PRICES?.meta?.asOfDate || null;
  const diag = findStockInScreener(h.ticker);

  let price = null, changePct = null, priceAsOfDate = null, priceSource = "MISSING";
  let instStatus = master?.status || h.instrumentStatus || "ACTIVE";

  if (mp && mp.c != null && Number.isFinite(Number(mp.c)) && Number(mp.c) > 0) {
    price = Number(mp.c);
    changePct = mp.r != null && Number.isFinite(Number(mp.r)) ? Number(mp.r) : null;
    priceAsOfDate = mp.d || null;
    priceSource = "MARKET_BULK";
    if (instStatus === "ACTIVE" && mp.s) instStatus = mp.s;
  } else if (sp && sp.price != null && Number.isFinite(Number(sp.price)) && Number(sp.price) > 0) {
    price = Number(sp.price);
    changePct = sp.changePct != null && Number.isFinite(Number(sp.changePct)) ? Number(sp.changePct) : null;
    priceAsOfDate = sp.asOfDate || null;
    priceSource = "SCREENER_MAP";
  } else if (h.manualPrice != null && Number.isFinite(Number(h.manualPrice)) && Number(h.manualPrice) > 0) {
    price = Number(h.manualPrice);
    priceAsOfDate = h.manualPriceDate || null;
    priceSource = "MANUAL";
  }

  const isMissing = price == null;
  const isStale = Boolean(!isMissing && expectedDate && priceAsOfDate && priceAsOfDate < expectedDate);
  const market = h.market || master?.market || (String(h.ticker || "").endsWith(".KQ") ? "KOSDAQ" : "KOSPI");
  const assetType = h.assetType || master?.assetType || "STOCK";
  const instrumentId = h.instrumentId || ("KR:" + code);

  return {
    code, instrumentId, market, assetType, instStatus,
    price, changePct, priceAsOfDate, priceSource, expectedDate,
    isMissing, isStale, diag,
    aiChartCapability: diag ? "SCREENER_FULL" : "PRICE_ONLY_MANUAL_AI",
  };
}

window.addToWatchlist = function(ticker) {
  const item = findStockInScreener(ticker);
  if (!item) return;
  const pf = loadPortfolioState();
  if ((pf.watchlist || []).some(w => w.ticker === ticker)) {
    alert(item.name + " 종목은 이미 매입 계획에 담겨 있습니다.");
    return;
  }
  const plan = item.plans?.[currentStyle] || item.plans?.MADI || {};
  pf.watchlist = pf.watchlist || [];
  pf.watchlist.push({
    id: "w_" + Date.now(),
    ticker, name: item.name, sector: item.sector, style: currentStyle, pattern: item.pattern,
    targetEntry: item.price, stopPrice: plan.stop || item.waistZone?.referencePrice || null,
    targetPrice: plan.firstResistance || null, rr: plan.rawRR || null,
    note: (item.reasonCodes || []).join(", "), addedAt: new Date().toISOString().slice(0, 10),
  });
  savePortfolioState(pf);
  alert(item.name + " 종목을 [보유자산 · 매매일지] 신규 매입 계획에 담았습니다!");
};

function buildChartProSellAdvice(h) {
  const mk = h.mk || {};
  if (mk.instStatus === "DELISTED") return { badge: "🚫 상장폐지", cls: "danger", headline: "정리매매·상장폐지 절차 확인 필요", detail: "정상 거래 불가 상태입니다. 증권사 공지 및 정리매매 일정을 즉시 확인하세요." };
  if (mk.instStatus === "HALTED") return { badge: "⏸ 거래정지", cls: "warn", headline: "거래재개 공시 확인 대기", detail: "거래정지 해제 시 변동성이 크므로 시초가 및 거래량 확인 후 대응하세요." };
  if (mk.isMissing || h.curPrice == null) return { badge: "ℹ️ 시세 미확인", cls: "warn", headline: "수동 현재가 입력 후 진단 가능", detail: "상단 [💲 수동 현재가] 버튼으로 현재가를 입력하면 차트프로 매도 기준이 즉시 계산됩니다." };

  const cur = h.curPrice;
  const buy = h.buyPrice;
  const stop = h.stopPrice;
  const target = h.targetPrice;
  const pnlPct = h.pnlPct ?? 0;

  if (stop && cur <= stop) {
    const gapPct = Number((((cur / stop) - 1) * 100).toFixed(1));
    const bounceTarget = Math.round(Math.min(stop, cur * 1.07));
    return {
      badge: "🚨 즉시 손절·탈출 검토",
      cls: "danger",
      headline: "절대 손절선(" + stop.toLocaleString() + "원) 이탈 상태 (" + gapPct + "%)",
      detail: "차트프로 원칙상 절대 손절선 이탈 시 추가 물타기를 금지합니다. 즉시 비중 축소(손절)하거나, 단기 기술적 반등 시 " + bounceTarget.toLocaleString() + "원 부근에서 탈출 계획을 실행하세요.",
    };
  }
  if (pnlPct <= -15) {
    const emergencyStop = Math.round(cur * 0.93);
    const bounceRef = Math.round(cur * 1.12);
    return {
      badge: "⚠️ 깊은 손실 · 반등 탈출 계획",
      cls: "danger",
      headline: "평단가 대비 " + pnlPct + "% 하락 — 물타기 금지 구간",
      detail: (stop ? "현재 손절선(" + stop.toLocaleString() + "원) 점검이 필요합니다. " : "손절가가 미설정 상태입니다. ") +
        "추가 매수(물타기) 대신 ① 최종 방어선(" + emergencyStop.toLocaleString() + "원 부근) 설정 ② 반등 시 " + bounceRef.toLocaleString() + "원~저항선 부근 분할 탈출을 검토하세요.",
    };
  }
  if (stop && cur <= stop * 1.02) {
    return {
      badge: "⚠️ 손절선 근접 경계",
      cls: "danger",
      headline: "절대 손절선(" + stop.toLocaleString() + "원)까지 2% 이내 근접",
      detail: "종가 기준 " + stop.toLocaleString() + "원 이탈 시 원칙대로 손절 실행 여부를 점검하세요. (장중 일시 이탈보다 종가 기준 확인 권장)",
    };
  }
  if (target && cur >= target) {
    return {
      badge: "🎯 1차 목표가 도달 · 분할 익절",
      cls: "good",
      headline: "1차 목표가(" + target.toLocaleString() + "원) 도달 — 수익 실현 구간",
      detail: "보유 물량의 30~50% 분할 익절을 검토하고, 잔여 물량의 손절선을 평단가(" + buy.toLocaleString() + "원) 이상으로 상향(본전 보호)해 추세를 이어가세요.",
    };
  }
  if (pnlPct >= 10 && (!stop || stop < buy)) {
    return {
      badge: "📈 수익 구간 · 손절 상향 검토",
      cls: "good",
      headline: "수익률 +" + pnlPct + "% — 익절 보호(손절선 본전 상향) 구간",
      detail: "추세가 살아있는 동안 보유를 유지하되, [손절 설정/상향] 버튼으로 손절선을 평단가(" + buy.toLocaleString() + "원) 부근으로 올려 수익이 손실로 전환되지 않게 방어하세요.",
    };
  }
  return {
    badge: "✅ 보유 유지 (계획 범위 내)",
    cls: "good",
    headline: stop ? "손절선(" + stop.toLocaleString() + "원) 위 정상 보유 구간" : "정상 보유 구간 (절대 손절가 설정 권장)",
    detail: stop
      ? "종가 기준 " + stop.toLocaleString() + "원 이탈 전까지 보유를 유지" + (target ? "하며 1차 목표가(" + target.toLocaleString() + "원) 도달 시 분할 익절을 준비하세요." : "하며 직전 고점·저항선 부근에서 분할 익절을 검토하세요.")
      : "현재 손절가가 비어 있습니다. [손절 설정/상향] 버튼으로 본인만의 절대 손절선을 정해두면 이탈 시 자동으로 경고해 드립니다.",
  };
}

function renderPortfolioView() {
  if (VAULT_LOCKED_SEPARATE) {
    document.getElementById("app").innerHTML = \`
      <section class="card" style="max-width:460px;margin:24px auto;text-align:center">
        <div style="font-size:28px;margin-bottom:8px">🔐</div>
        <h3 style="margin:0 0 8px">로컬 보유자산 볼트 별도 잠금 해제</h3>
        <p style="font-size:12.5px;color:var(--text-sub);line-height:1.5;margin-bottom:14px">
          브라우저 저장 데이터 비밀번호가 사이트 배포 비밀번호와 다릅니다.<br/>
          기존 데이터 보호를 위해 덮어쓰기가 차단되어 있습니다. 로컬 볼트 비밀번호를 입력해 주세요.
        </p>
        <form onsubmit="unlockLocalVault(event)" style="display:flex;gap:8px;justify-content:center">
          <input id="localVaultPwInput" type="password" required placeholder="로컬 볼트 비밀번호 입력" style="flex:1;padding:8px 10px;border:1px solid var(--border);border-radius:8px" />
          <button class="btn-primary" type="submit">해제</button>
        </form>
        <div id="localVaultErr" style="color:var(--up);font-size:12px;margin-top:8px;font-weight:700"></div>
      </section>\`;
    return;
  }
  const pf = loadPortfolioState();
  const priceMap = SCREENER_DATA?.priceMap || {};

  let totalCost = 0, totalPricedCost = 0, totalEval = 0, totalRiskAmt = 0, alertCount = 0, unpricedCount = 0;
  const sectorMap = new Map();

  const enrichedHoldings = (pf.holdings || []).map(h => {
    const mk = resolveHoldingMarketInfo(h);
    const curPrice = mk.price; // 시세 누락 시 null 유지 (매입가로 위장 금지)
    const cost = h.buyPrice * h.qty;
    const evalAmt = curPrice != null ? curPrice * h.qty : null;
    const pnl = evalAmt != null ? evalAmt - cost : null;
    const pnlPct = pnl != null && cost > 0 ? Number(((pnl / cost) * 100).toFixed(2)) : null;
    const riskAmt = curPrice != null && h.stopPrice ? Math.max(0, Math.round((curPrice - h.stopPrice) * h.qty)) : null;
    const sector = h.sector || mk.diag?.sector || (mk.assetType === "ETF" ? "국내 ETF" : "미분류");

    totalCost += cost;
    if (evalAmt != null) {
      totalPricedCost += cost;
      totalEval += evalAmt;
      sectorMap.set(sector, (sectorMap.get(sector) || 0) + evalAmt);
    } else {
      unpricedCount++;
    }
    if (riskAmt != null) totalRiskAmt += riskAmt;

    let status = "HOLD_REVIEW", statusCls = "good";
    if (mk.instStatus === "DELISTED") { status = "🚫 상장폐지"; statusCls = "danger"; alertCount++; }
    else if (mk.instStatus === "HALTED") { status = "⏸ 거래정지"; statusCls = "warn"; alertCount++; }
    else if (mk.isMissing) { status = "DATA_ISSUE (시세미확인)"; statusCls = "warn"; }
    else if (h.stopPrice && curPrice <= h.stopPrice) { status = mk.isStale ? "🚨 STOP_REVIEW (지연시세)" : "🚨 STOP_REVIEW_URGENT"; statusCls = "danger"; alertCount++; }
    else if (h.stopPrice && curPrice <= h.stopPrice * 1.02) { status = "⚠️ 손절가 근접"; statusCls = "danger"; alertCount++; }
    else if (h.targetPrice && curPrice >= h.targetPrice) { status = "🎯 TARGET_REVIEW"; statusCls = "warn"; alertCount++; }

    return {
      ...h, sector, curPrice, hasLivePrice: !mk.isMissing,
      mk, cost, evalAmt, pnl, pnlPct, riskAmt, status, statusCls, diag: mk.diag,
    };
  });

  const totalPnl = totalEval - totalPricedCost;
  const totalPnlPct = totalPricedCost > 0 ? Number(((totalPnl / totalPricedCost) * 100).toFixed(2)) : 0;
  const totalPnlCls = totalPnl > 0 ? "up" : totalPnl < 0 ? "down" : "flat";
  const portfolioRiskPct = totalEval > 0 ? Number(((totalRiskAmt / totalEval) * 100).toFixed(2)) : 0;
  const topSector = [...sectorMap.entries()].sort((a, b) => b[1] - a[1])[0];
  const topSectorWeight = topSector && totalEval > 0 ? (topSector[1] / totalEval) * 100 : 0;
  const topSectorStr = topSector && totalEval > 0 ? \`\${topSector[0]} \${topSectorWeight.toFixed(0)}%\` : "—";
  const riskLevel = portfolioRiskPct >= 8 || topSectorWeight >= 50 ? "높음(HIGH)" : portfolioRiskPct >= 4 || topSectorWeight >= 35 ? "보통(MODERATE)" : "안정(LOW)";

  const jList = pf.journal || [];
  const winCount = jList.filter(j => j.pnl > 0).length;
  const winRate = jList.length ? Math.round((winCount / jList.length) * 100) : 0;

  // 장기 투자 역량 집계 (4.4 — 5건 미만 표본 부족 유보, PROFIT/LOSS/BREAKEVEN 명시 분기)
  const sampleSufficient = jList.length >= 5;
  const matrix = { PG: 0, PB: 0, LG: 0, LB: 0, BG: 0, BB: 0 };
  const violMap = Object.create(null);
  for (const j of jList) {
    const out = j.outcome || (j.pnl > 0 ? "PROFIT" : j.pnl < 0 ? "LOSS" : "BREAKEVEN");
    if (j.decisionQuality === "GOOD_PROCESS") {
      if (out === "PROFIT") matrix.PG++; else if (out === "LOSS") matrix.LG++; else matrix.BG++;
    } else if (j.decisionQuality === "BAD_PROCESS") {
      if (out === "PROFIT") matrix.PB++; else if (out === "LOSS") matrix.LB++; else matrix.BB++;
    }
    for (const v of j.violationTags || []) violMap[v] = (violMap[v] || 0) + 1;
  }
  const violStr = Object.entries(violMap).map(([k, v]) => \`\${k} \${v}회\`).join(" · ") || "기록 없음";

  const masterCounts = MARKET_MASTER?.meta?.counts || {};
  const masterDate = MARKET_PRICES?.meta?.asOfDate || MARKET_MASTER?.meta?.asOfDate || SCREENER_DATA?.asOfDate || "—";
  const masterSummaryTxt = masterCounts.total
    ? \`전종목 \${masterCounts.total.toLocaleString()}개 (KOSPI·KOSDAQ·ETF) · 시세 기준일 \${masterDate} (지연 종가)\`
    : "전종목 마스터 미수집 (수동 입력 가능)";

  const holdingsHtml = enrichedHoldings.length === 0
    ? '<div style="padding:18px;text-align:center;color:var(--text-muted)">아직 등록된 보유자산이 없습니다. 위 입력창에서 보유 종목을 등록해 주세요.</div>'
    : enrichedHoldings.map(h => {
        const pCls = h.pnl == null ? "flat" : h.pnl > 0 ? "up" : h.pnl < 0 ? "down" : "flat";
        const dHist = h.diagnosisHistory || [];
        const latestDiag = dHist.length > 0 ? dHist[dHist.length - 1] : null;
        const prevDiag = dHist.length > 1 ? dHist[dHist.length - 2] : null;
        const snap = h.entrySnapshot || {};
        const thesisHist = h.thesisHistory || [];

        const diagDiffHtml = latestDiag && prevDiag
          ? \`<div style="margin-top:5px;padding:6px 8px;background:var(--surface);border-radius:6px;font-size:11.5px">
              <strong>⑤ 직전 진단(\${esc(prevDiag.analyzedAt)}) 대비 변경:</strong>
              상태 <code>\${esc(prevDiag.primaryStatus)}</code> → <code>\${esc(latestDiag.primaryStatus)}</code> ·
              시나리오 <code>\${esc(prevDiag.scenarioValidity || "—")}</code> → <code>\${esc(latestDiag.scenarioValidity || "—")}</code> ·
              손절제안 <code>\${prevDiag.proposedStop ?? "—"}</code> → <code>\${latestDiag.proposedStop ?? "—"}</code> ·
              사유: \${esc(latestDiag.changeReason || "신규 일봉 반영")}
             </div>\`
          : \`<div style="margin-top:4px;font-size:11.5px;color:var(--text-muted)">⑤ 분석 이력: 총 \${dHist.length}건 저장됨 (수동 AI 분석 반영 시 자동 비교)</div>\`;

        const mk = h.mk || {};
        const marketBadgeCls = mk.assetType === "ETF" ? "ac-b-etf" : mk.market === "KOSDAQ" ? "ac-b-kosdaq" : "ac-b-kospi";
        const marketBadgeTxt = mk.assetType === "ETF" ? "ETF" : mk.assetType === "PREFERRED" ? (mk.market + " 우선주") : (mk.market || "KOSPI");
        const priceBasisTxt = mk.isMissing
          ? "⛔ 시세 미확인 (평가·손익 집계 제외 · 수동 현재가 입력 필요)"
          : mk.priceSource === "MANUAL"
            ? \`✏️ 수동 입력가 (\${esc(mk.priceAsOfDate || "일자미상")})\`
            : !mk.priceAsOfDate
              ? "⚠️ 거래일 미확인 (지연 시세)"
              : mk.isStale
                ? \`⚠️ 이전 종가 (\${esc(mk.priceAsOfDate)} · 최신 \${esc(mk.expectedDate)} 미반영)\`
                : \`종가 기준일 \${esc(mk.priceAsOfDate)} (지연 시세)\`;
        const aiScopeBadge = mk.aiChartCapability === "SCREENER_FULL"
          ? '<span class="pill good">📊 심층 차트 연동</span>'
          : '<span class="pill">ℹ️ 심층 차트 미포함 · 수동 AI 진단</span>';

        return \`
          <div class="stock-card" style="margin-bottom:14px">
            <div class="stock-head">
              <div class="stock-title">
                <span class="stock-name">\${esc(h.name)}</span>
                <span class="ac-badge \${marketBadgeCls}">\${esc(marketBadgeTxt)}</span>
                <span class="stock-code">\${esc(mk.instrumentId || h.ticker)} · \${esc(h.sector)}</span>
                <span class="pill">\${h.style === "TREND" ? "추세(고정)" : "마디(고정)"}</span>
                <span class="pill \${h.statusCls}">\${h.status}</span>
                \${aiScopeBadge}
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap">
                <button class="btn-outline" onclick="copyAiDiagPrompt('\${h.id}')">🤖 AI 심층진단 복사</button>
                <button class="btn-outline" onclick="importAiDiagJson('\${h.id}')">📥 AI 답변 붙여넣기</button>
                <button class="btn-outline" onclick="recordThesisUpdate('\${h.id}')">📝 고민·상의 기록</button>
                <button class="btn-outline" onclick="updateManualPrice('\${h.id}')">💲 수동 현재가</button>
                <button class="btn-outline" onclick="raiseStop('\${h.id}')">\${h.stopPrice ? "손절 상향" : "손절 설정"}</button>
                <button class="btn-primary" onclick="closeHolding('\${h.id}', \${h.curPrice != null ? h.curPrice : "null"})">청산·복기</button>
                <button class="btn-danger" onclick="deleteHolding('\${h.id}')">삭제</button>
              </div>
            </div>

            <div class="spec-grid" style="margin-bottom:10px">
              <div class="spec-item"><div class="spec-k">매입단가 · 수량 · 보유기간</div><div class="spec-v">\${h.buyPrice.toLocaleString()}원 × \${h.qty.toLocaleString()}주<small>매입 \${h.cost.toLocaleString()}원 · 예상기간: \${esc(h.expectedHorizon || "미입력")}</small></div></div>
              <div class="spec-item"><div class="spec-k">평가기준가 · 평가금액 · ④ 위험금액</div><div class="spec-v">\${mk.isMissing ? "미확인" : h.curPrice.toLocaleString() + "원 (" + h.evalAmt.toLocaleString() + "원)"}<small>\${priceBasisTxt} · 위험금액: <b>\${h.riskAmt != null ? h.riskAmt.toLocaleString() + "원" : "—"}</b></small></div></div>
              <div class="spec-item"><div class="spec-k">평가손익</div><div class="spec-v \${pCls}">\${h.pnl == null ? "미평가 (시세 미확인)" : (h.pnl > 0 ? "+" : "") + h.pnl.toLocaleString() + "원 (" + (h.pnlPct > 0 ? "+" : "") + h.pnlPct + "%)"}</div></div>
              <div class="spec-item"><div class="spec-k">최초→현행 절대 손절 / 목표가</div><div class="spec-v"><span class="up">\${h.initialStop ? h.initialStop.toLocaleString() + "→" : ""}\${h.stopPrice ? h.stopPrice.toLocaleString() + "원" : "미설정"}</span> / <span style="color:#15803D">\${h.targetPrice ? h.targetPrice.toLocaleString() + "원" : "미설정"}</span></div></div>
              <div class="spec-item full">
                <div class="spec-k">최초 매수 근거(불변 보존 · \${esc(h.buyDate)}) &amp; 당시 스냅샷</div>
                <div class="spec-v" style="font-weight:500">
                  <strong>매수 이유:</strong> \${esc(h.initialThesis || h.memo || "미입력")} · <strong>예상 시나리오:</strong> \${esc(h.expectedScenario || "미입력")}
                  <small>당시 스냅샷: KOSPI \${snap.kospi != null ? Number(snap.kospi).toLocaleString(undefined, { maximumFractionDigits: 2 }) : "—"} · 원/달러 \${snap.usdkrw != null ? Number(snap.usdkrw).toLocaleString(undefined, { maximumFractionDigits: 1 }) : "—"} · 국고10Y \${snap.kr10y != null ? Number(snap.kr10y).toFixed(3) : "—"}%</small>
                  \${thesisHist.length ? \`<details style="margin-top:6px"><summary style="cursor:pointer;font-weight:700;color:var(--primary);font-size:11.5px">📝 보유 고민 · AI 상의 기록 (\${thesisHist.length}건 펼쳐보기)</summary>
                    <div style="margin-top:6px;display:flex;flex-direction:column;gap:5px">
                      \${[...thesisHist].reverse().map((m, rIdx) => \`<div style="padding:6px 8px;background:var(--surface);border:1px solid var(--border);border-radius:6px;font-size:11.5px">
                        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:2px">
                          <span><b>[\${esc(m.changedAt || "")}]</b> <span class="pill" style="font-size:10px">\${esc(m.category || "시나리오 메모")}</span></span>
                          <button type="button" class="btn-danger" style="padding:1px 6px;font-size:10px" onclick="deleteHoldingMemo('\${h.id}', \${thesisHist.length - 1 - rIdx})">삭제</button>
                        </div>
                        <div style="white-space:pre-wrap">\${esc(m.newText || "")}</div>
                        \${m.reason ? \`<div style="color:var(--text-muted);margin-top:2px">→ 결론: \${esc(m.reason)}</div>\` : ""}
                      </div>\`).join("")}
                    </div>
                  </details>\` : \`<small style="margin-top:4px">보유 고민·AI 상의 기록 0건 (상단 [📝 고민·상의 기록] 버튼으로 추가)</small>\`}
                </div>
              </div>
            </div>

            \${(() => {
              const adv = buildChartProSellAdvice(h);
              return \`<div class="ai-panel" style="margin-bottom:8px;border-left-color:\${adv.cls === "danger" ? "#DC2626" : adv.cls === "good" ? "#16A34A" : "#D97706"}">
                <h4>🧭 차트프로 기준 자동 매도 시점 진단 <span class="pill \${adv.cls}" style="margin-left:6px">\${adv.badge}</span></h4>
                <div style="font-weight:700;margin-bottom:3px">\${esc(adv.headline)}</div>
                <div style="color:var(--text-sub)">\${esc(adv.detail)}</div>
              </div>\`;
            })()}

            \${h.diag?.chart ? \`<div class="chart-box" style="margin-bottom:8px">\${renderCandleChart(h.diag.chart, h.diag.waistZone, { stop: h.stopPrice, firstResistance: h.targetPrice })}</div>\` : ""}

            <div class="ai-panel">
              <h4>🤖 AI 심층 진단 기록 (뉴스·기업 분석이 필요할 때만 선택 사용)</h4>
              \${latestDiag
                ? \`<div><strong>① 차트 분석 (\${esc(latestDiag.analyzedAt)}):</strong> \${esc(latestDiag.chartAnalysis || "—")}</div>
                   <div><strong>② 거시·기업 분석:</strong> \${esc(latestDiag.macroCompanyAnalysis || "—")}</div>
                   <div><strong>③ 매매 대응 (\${esc(latestDiag.primaryStatus)}):</strong> \${esc(latestDiag.actionPlan || "—")} \${latestDiag.proposedStop ? "(손절 상향 제안: " + Number(latestDiag.proposedStop).toLocaleString() + "원 — 사용자 승인 필요)" : ""}</div>\`
                : \`<div style="color:var(--text-sub)">뉴스·실적까지 포함한 심층 진단이 필요하면 상단 <b>[🤖 AI 심층진단 복사]</b> → Gemini/ChatGPT 대화창에 붙여넣기 → 답변을 <b>[📥 AI 답변 붙여넣기]</b>로 저장하세요.</div>\`}
              \${diagDiffHtml}
            </div>
          </div>
        \`;
      }).join("");

  const watchHtml = (pf.watchlist || []).length === 0
    ? '<tr><td colspan="7" class="c" style="color:var(--text-muted)">매입 계획이 없습니다. [상승 차트 발굴] 탭에서 "+ 매입 계획 담기"를 눌러 추가하세요.</td></tr>'
    : pf.watchlist.map(w => \`
        <tr>
          <td class="lbl">\${esc(w.name)}<span class="metric-src">\${esc(w.ticker)}</span></td>
          <td class="c">\${esc(w.pattern || "—")}</td>
          <td class="r">\${Number(w.targetEntry || 0).toLocaleString()}원</td>
          <td class="r up">\${w.stopPrice ? Number(w.stopPrice).toLocaleString() + "원" : "—"}</td>
          <td class="r" style="color:#15803D">\${w.targetPrice ? Number(w.targetPrice).toLocaleString() + "원" : "—"}</td>
          <td style="font-size:11.5px">\${esc(w.note || "")}</td>
          <td class="c" style="white-space:nowrap">
            <button class="btn-primary" style="padding:4px 8px;font-size:11px" onclick="executeWatch('\${w.id}')">체결→보유</button>
            <button class="btn-danger" style="padding:4px 7px;font-size:11px" onclick="deleteWatch('\${w.id}')">삭제</button>
          </td>
        </tr>
      \`).join("");

  const journalHtml = jList.length === 0
    ? '<tr><td colspan="8" class="c" style="color:var(--text-muted)">아직 청산 기록이 없습니다. 보유자산에서 "청산·복기"를 누르면 매매일지에 기록됩니다.</td></tr>'
    : jList.map(j => {
        const cls = j.pnl > 0 ? "up" : j.pnl < 0 ? "down" : "flat";
        const qLbl = j.decisionQuality === "GOOD_PROCESS" ? "좋은 과정" : j.decisionQuality === "BAD_PROCESS" ? "나쁜 과정" : j.decisionQuality === "MIXED" ? "혼합" : "미평가";
        const aiRev = j.aiReview ? \`[타당성] \${j.aiReview.entryValidity || ""} / [적용] \${j.aiReview.nextAction || ""}\` : (j.review || "—");
        return \`
          <tr>
            <td class="c">\${esc(j.sellDate)}</td>
            <td class="lbl">\${esc(j.name)}</td>
            <td class="r">\${j.buyPrice.toLocaleString()} → \${j.sellPrice.toLocaleString()}</td>
            <td class="r \${cls}"><strong>\${j.pnl > 0 ? "+" : ""}\${j.pnl.toLocaleString()}원 (\${j.pnlPct > 0 ? "+" : ""}\${j.pnlPct}%)</strong></td>
            <td class="c"><span class="pill \${j.decisionQuality === "GOOD_PROCESS" ? "good" : j.decisionQuality === "BAD_PROCESS" ? "danger" : "warn"}">\${qLbl}</span></td>
            <td class="c">\${esc(j.ruleFollowed || "O")}</td>
            <td style="font-size:11.5px">\${esc(aiRev)}</td>
            <td class="c" style="white-space:nowrap">
              <button class="btn-outline" style="padding:3px 7px;font-size:11px" onclick="copyJournalReviewPrompt('\${j.id}')">📋 복기요청</button>
              <button class="btn-outline" style="padding:3px 7px;font-size:11px" onclick="importJournalReviewJson('\${j.id}')">📥 반영</button>
            </td>
          </tr>
        \`;
      }).join("");

  document.getElementById("app").innerHTML = \`
    <div class="card" style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;padding:10px 14px;margin-bottom:12px">
      <div id="cloudSyncStatusTxt" style="font-size:12px;font-weight:700;color:var(--text-sub)">
        \${CLOUD_SYNC.connected ? "🟢 " + esc(CLOUD_SYNC.status) + " (" + esc(CLOUD_SYNC.userEmail || "") + " · " + esc(CLOUD_SYNC.lastSyncedAt || "") + ")" : "🔒 " + esc(CLOUD_SYNC.status)}
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <button class="btn-outline" type="button" onclick="openCloudSyncModal()">☁️ 동기화 설정·로그인</button>
        <button class="btn-danger" type="button" onclick="companyPcSafeLogout()">🏢 회사 PC 안전 로그아웃</button>
      </div>
    </div>

    <div class="summary-strip">
      <div class="stat-card"><div class="stat-lbl">총 매입 / 평가금액</div><div class="stat-val">\${totalEval.toLocaleString()}원</div><div class="stat-sub">매입 \${totalCost.toLocaleString()}원 · \${enrichedHoldings.length}종목\${unpricedCount ? " (미평가 " + unpricedCount + "건)" : ""}</div></div>
      <div class="stat-card"><div class="stat-lbl">총 평가손익</div><div class="stat-val \${totalPnlCls}">\${totalPnl > 0 ? "+" : ""}\${totalPnl.toLocaleString()}원</div><div class="stat-sub \${totalPnlCls}">수익률 \${totalPnlPct > 0 ? "+" : ""}\${totalPnlPct}% · 알림 \${alertCount}건</div></div>
      <div class="stat-card"><div class="stat-lbl">④ 포트폴리오 위험금액</div><div class="stat-val up">\${totalRiskAmt.toLocaleString()}원</div><div class="stat-sub">총 평가대비 \${portfolioRiskPct}% · 수준: \${riskLevel}</div></div>
      <div class="stat-card"><div class="stat-lbl">④ 업종 집중도 / 승률</div><div class="stat-val">\${esc(topSectorStr)}</div><div class="stat-sub">청산 \${jList.length}건 · 승률 \${winRate}%</div></div>
    </div>

    <section class="card">
      <div class="sec-head">
        <span class="sec-num">A</span>
        <span class="sec-title">보유자산 등록 (코스피 · 코스닥 · 국내 ETF 전종목 검색)</span>
        <span class="sec-unit">\${esc(masterSummaryTxt)}</span>
      </div>
      <form id="holdingForm" onsubmit="submitHolding(event)">
        <div class="form-grid">
          <div class="form-field full ac-wrap">
            <label>🔍 종목명 또는 종목코드 검색 (코스피 · 코스닥 · ETF 자동완성 / 미수집 종목은 아래 직접 입력)</label>
            <div class="ac-row">
              <select id="hfMarketFilter" class="ac-filter" onchange="onMarketSearchInput()">
                <option value="ALL">전체 시장</option>
                <option value="KOSPI">KOSPI</option>
                <option value="KOSDAQ">KOSDAQ</option>
                <option value="ETF">국내 ETF</option>
              </select>
              <input id="hfSearch" class="ac-input" type="search" autocomplete="off" placeholder="예: 삼성전자, 005930, 에코프로, KODEX 200, 0000D0..." oninput="onMarketSearchInput()" onfocus="onMarketSearchInput()" />
            </div>
            <div id="hfSuggest" class="ac-list" role="listbox" aria-label="종목 검색 결과"></div>
            <input type="hidden" id="hfCode" />
            <input type="hidden" id="hfMarket" value="" />
            <input type="hidden" id="hfAssetType" value="" />
          </div>
          <div class="form-field"><label>종목명 *</label><input id="hfName" required placeholder="검색 선택 또는 직접 입력" /></div>
          <div class="form-field"><label>종목코드 / 티커 *</label><input id="hfTicker" required placeholder="예: 005930.KS 또는 196170.KQ" oninput="onManualTickerEdit()" /></div>
          <div class="form-field">
            <label>매매 스타일 (고정)</label>
            <select id="hfStyle"><option value="MADI">마디 매매</option><option value="TREND">추세 매매</option></select>
          </div>
          <div class="form-field"><label>매입단가·평단가 (원) *</label><input id="hfBuyPrice" type="number" required placeholder="75000" /></div>
          <div class="form-field"><label>보유수량 (주) *</label><input id="hfQty" type="number" required placeholder="100" /></div>
          <div class="form-field"><label>절대 손절가 (원 · 선택)</label><input id="hfStop" type="number" placeholder="비워두면 미설정" /></div>
          <div class="form-field"><label>1차 목표가 (원 · 선택)</label><input id="hfTarget" type="number" placeholder="선택 입력" /></div>
          <div class="form-field"><label>수동 현재가 (미수집 종목용)</label><input id="hfManualPrice" type="number" placeholder="선택 입력" /></div>
          <div class="form-field"><label>예상 보유기간 (선택)</label><input id="hfHorizon" placeholder="예: 2~4주" /></div>
          <div class="form-field"><label>매수 이유 (선택 · 불변 기록)</label><input id="hfThesis" placeholder="선택 입력 (예: 120일 우상향)" /></div>
          <div class="form-field full"><label>예상 상승 시나리오 (선택)</label><input id="hfScenario" placeholder="선택 입력 (예: 1차 저항 도달 시 절반 익절)" /></div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:space-between">
          <button class="btn-primary" type="submit">+ 보유종목 등록</button>
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <button class="btn-outline" type="button" onclick="exportEncryptedPortfolio()">🔐 암호화 백업(.vault.json)</button>
            <label class="btn-outline" style="cursor:pointer">📂 암호화 불러오기<input type="file" accept=".json" style="display:none" onchange="importEncryptedPortfolio(event)"/></label>
          </div>
        </div>
      </form>
    </section>

    <h3 style="margin:6px 0 10px;font-size:15px;color:var(--primary)">💼 보유자산 관리대장 &amp; 5대 AI 심층 진단 (\${enrichedHoldings.length}종목)</h3>
    \${holdingsHtml}

    <section class="card">
      <div class="sec-head"><span class="sec-num">B</span><span class="sec-title">신규 자산 매입 계획 (워치리스트)</span><span class="sec-unit">상승 차트 발굴 연동</span></div>
      <div class="table-wrap">
        <table class="simple-table">
          <thead><tr><th>종목</th><th>패턴</th><th>예정가</th><th>절대 손절가</th><th>목표가</th><th>진입 조건</th><th>관리</th></tr></thead>
          <tbody>\${watchHtml}</tbody>
        </table>
      </div>
    </section>

    <section class="card">
      <div class="sec-head"><span class="sec-num">C</span><span class="sec-title">AI 매매일지 &amp; 투자 복기 (결과 vs 의사결정 품질 분리)</span><span class="sec-unit">사후 편향 금지</span></div>
      <div class="table-wrap">
        <table class="simple-table">
          <thead><tr><th>청산일</th><th>종목</th><th>매수 → 매도</th><th>결과(손익)</th><th>과정(품질)</th><th>계획준수</th><th>복기 요약</th><th>AI 복기</th></tr></thead>
          <tbody>\${journalHtml}</tbody>
        </table>
      </div>
    </section>

    <section class="card">
      <div class="sec-head">
        <span class="sec-num">D</span>
        <span class="sec-title">장기 투자 역량 개선 &amp; 월별 AI 보고서</span>
        <span class="sec-unit">\${sampleSufficient ? "표본 충족 (" + jList.length + "건)" : "표본 부족 (" + jList.length + "/5건 — 단정 유보)"}</span>
      </div>
      <div class="spec-grid" style="margin-bottom:10px">
        <div class="spec-item"><div class="spec-k">결과 × 의사결정 품질 매트릭스</div><div class="spec-v">수익+좋은과정: \${matrix.PG}건 · 손실+좋은과정: \${matrix.LG}건<small>수익+나쁜과정(운): \${matrix.PB}건 · 손실+나쁜과정: \${matrix.LB}건</small></div></div>
        <div class="spec-item"><div class="spec-k">반복 위반 태그 빈도</div><div class="spec-v">\${esc(violStr)}<small>\${sampleSufficient ? "월별 역량 보고서 생성 가능" : "표본 5건 미만 — 성향·패턴 우위 판단 유보"}</small></div></div>
      </div>
      <button class="btn-outline" type="button" onclick="copyMonthlyCompetencyPrompt()">📋 월별 AI 역량 개선 보고서 요청 복사</button>
    </section>
  \`;
}

window.onMarketSearchInput = function() {
  const input = document.getElementById("hfSearch");
  const filter = document.getElementById("hfMarketFilter")?.value || "ALL";
  const box = document.getElementById("hfSuggest");
  if (!input || !box) return;
  const q = input.value.trim();
  if (!q) { box.classList.remove("open"); box.innerHTML = ""; return; }
  const matches = searchMarketMasterClient(q, filter, 15);
  if (matches.length === 0) {
    box.innerHTML = '<div style="padding:10px 12px;font-size:12px;color:var(--text-muted)">일치하는 종목이 없습니다. 아래 종목명·종목코드·수동 현재가를 직접 입력해 등록할 수 있습니다.</div>';
    box.classList.add("open");
    return;
  }
  const mpMap = MARKET_PRICES?.prices || {};
  box.innerHTML = matches.map(it => {
    const p = mpMap[it.code];
    const bCls = it.assetType === "ETF" ? "ac-b-etf" : it.market === "KOSDAQ" ? "ac-b-kosdaq" : "ac-b-kospi";
    const bTxt = it.assetType === "ETF" ? "ETF" : it.market;
    const prefTag = it.assetType === "PREFERRED" ? '<span class="ac-badge ac-b-pref">우선주</span>' : "";
    const statusTag = it.status === "HALTED" ? '<span class="ac-badge ac-b-halted">거래정지</span>' : it.status === "DELISTED" ? '<span class="ac-badge ac-b-halted">상장폐지</span>' : "";
    const priceStr = p?.c ? Number(p.c).toLocaleString() + "원" : "시세미확인";
    const chgVal = p?.r != null && Number.isFinite(Number(p.r)) ? Number(p.r) : null;
    const chgStr = chgVal != null ? ((chgVal > 0 ? "+" : "") + chgVal + "%") : "";
    const chgCls = chgVal > 0 ? "up" : chgVal < 0 ? "down" : "flat";
    return \`<div class="ac-item" role="option" data-code="\${esc(it.code)}">
      <div>
        <div class="ac-name">\${esc(it.name)}<span class="ac-badge \${bCls}">\${esc(bTxt)}</span>\${prefTag}\${statusTag}</div>
        <div class="ac-sub">\${esc(it.code)} · \${esc(it.id)}</div>
      </div>
      <div class="ac-right">
        <div class="ac-price">\${priceStr}</div>
        <div class="ac-sub \${chgCls}">\${chgStr} \${p?.d ? "(" + esc(p.d.slice(5)) + ")" : ""}</div>
      </div>
    </div>\`;
  }).join("");
  box.classList.add("open");
};

window.onManualTickerEdit = function() {
  const cEl = document.getElementById("hfCode"); if (cEl) cEl.value = "";
  const mEl = document.getElementById("hfMarket"); if (mEl) mEl.value = "";
  const aEl = document.getElementById("hfAssetType"); if (aEl) aEl.value = "";
};

window.selectMarketInstrument = function(code) {
  const it = findMasterByCode(code);
  const box = document.getElementById("hfSuggest");
  if (box) box.classList.remove("open");
  if (!it) return;
  document.getElementById("hfSearch").value = it.name + " (" + it.code + ")";
  document.getElementById("hfCode").value = it.code;
  document.getElementById("hfMarket").value = it.market;
  document.getElementById("hfAssetType").value = it.assetType;
  document.getElementById("hfName").value = it.name;
  document.getElementById("hfTicker").value = it.yahooTicker;
  // 종목 재선택 시 이전 종목의 손절가·목표가·수동현재가 초기화
  document.getElementById("hfStop").value = "";
  document.getElementById("hfTarget").value = "";
  const mpInput = document.getElementById("hfManualPrice"); if (mpInput) mpInput.value = "";

  const mp = MARKET_PRICES?.prices?.[it.code];
  const sp = SCREENER_DATA?.priceMap?.[it.yahooTicker];
  const latestPrice = mp?.c || sp?.price || null;
  document.getElementById("hfBuyPrice").value = latestPrice || "";

  const diag = findStockInScreener(it.yahooTicker);
  if (diag) {
    const p = diag.plans?.MADI || {};
    if (p.stop) document.getElementById("hfStop").value = p.stop;
    if (p.firstResistance) document.getElementById("hfTarget").value = p.firstResistance;
  }
};

document.addEventListener("click", (ev) => {
  const itemEl = ev.target.closest?.("#hfSuggest .ac-item[data-code]");
  if (itemEl) {
    selectMarketInstrument(itemEl.getAttribute("data-code"));
    return;
  }
  const wrap = document.querySelector(".ac-wrap");
  const box = document.getElementById("hfSuggest");
  if (box && wrap && !wrap.contains(ev.target)) box.classList.remove("open");
});

window.updateManualPrice = function(id) {
  const pf = loadPortfolioState();
  const h = (pf.holdings || []).find(x => x.id === id);
  if (!h) return;
  const curStr = prompt(h.name + " 수동 현재가(원) 입력 (비우면 자동 시세로 복귀):", h.manualPrice ? String(h.manualPrice) : "");
  if (curStr === null) return;
  if (curStr.trim() === "") {
    delete h.manualPrice;
    delete h.manualPriceDate;
  } else {
    const val = Number(curStr);
    if (!Number.isFinite(val) || val <= 0) { alert("양수 금액을 입력하세요."); return; }
    h.manualPrice = val;
    h.manualPriceDate = new Date().toISOString().slice(0, 10);
  }
  savePortfolioState(pf);
  renderPortfolioView();
};

window.submitHolding = function(e) {
  e.preventDefault();
  const tickerRaw = document.getElementById("hfTicker").value.trim().toUpperCase();
  const name = document.getElementById("hfName").value.trim();
  const tickerCode = normalizeCodeClient(tickerRaw);
  const hiddenCode = document.getElementById("hfCode")?.value.trim().toUpperCase() || "";
  const code = tickerCode || hiddenCode;
  if (!code || !/^[0-9A-Z]{6}$/.test(code)) { alert("종목코드는 6자리 영숫자(예: 005930, 0000D0)로 입력해 주세요."); return; }
  const master = findMasterByCode(code);
  const suffixMarket = tickerRaw.endsWith(".KQ") ? "KOSDAQ" : tickerRaw.endsWith(".KS") ? "KOSPI" : "";
  const market = master?.market || suffixMarket || document.getElementById("hfMarket")?.value || "KOSPI";
  const assetType = master?.assetType || document.getElementById("hfAssetType")?.value || "STOCK";
  const ticker = master?.yahooTicker || (code + (market === "KOSDAQ" ? ".KQ" : ".KS"));
  const instrumentId = master?.id || ("KR:" + code);

  const style = document.getElementById("hfStyle").value;
  const buyPrice = Number(document.getElementById("hfBuyPrice").value);
  const qty = Number(document.getElementById("hfQty").value);
  const stopRaw = document.getElementById("hfStop").value.trim();
  const stopPrice = stopRaw ? Number(stopRaw) : null;
  const targetPrice = Number(document.getElementById("hfTarget").value) || null;
  const manualPriceVal = Number(document.getElementById("hfManualPrice")?.value) || null;
  const expectedHorizon = document.getElementById("hfHorizon").value.trim();
  const initialThesis = document.getElementById("hfThesis").value.trim();
  const expectedScenario = document.getElementById("hfScenario").value.trim();

  if (!Number.isFinite(buyPrice) || buyPrice <= 0) { alert("매입단가는 0보다 큰 숫자여야 합니다."); return; }
  if (!Number.isInteger(qty) || qty <= 0) { alert("보유수량은 1 이상의 정수여야 합니다."); return; }
  if (stopPrice != null && (!Number.isFinite(stopPrice) || stopPrice <= 0 || stopPrice >= buyPrice)) { alert("절대 손절가를 입력할 경우 0보다 크고 매입단가보다 낮아야 합니다."); return; }
  if (targetPrice != null && targetPrice <= buyPrice) { alert("1차 목표가는 매입단가보다 높아야 합니다."); return; }
  if (manualPriceVal != null && manualPriceVal <= 0) { alert("수동 현재가는 0보다 큰 숫자여야 합니다."); return; }

  const diag = findStockInScreener(ticker);
  const latestMp = MARKET_PRICES?.prices?.[code]?.c ?? SCREENER_DATA?.priceMap?.[ticker]?.price ?? manualPriceVal ?? buyPrice;
  const pf = loadPortfolioState();
  pf.holdings = pf.holdings || [];
  pf.holdings.push({
    id: "h_" + Date.now(),
    instrumentId, code, ticker, name, market, assetType,
    instrumentStatus: master?.status || "ACTIVE",
    sector: diag?.sector || (assetType === "ETF" ? "국내 ETF" : "미분류"),
    style, buyPrice, qty,
    initialStop: stopPrice, stopPrice, targetPrice,
    manualPrice: manualPriceVal,
    manualPriceDate: manualPriceVal ? new Date().toISOString().slice(0, 10) : null,
    expectedHorizon, initialThesis, expectedScenario,
    entrySnapshot: { ...captureMacroSnapshot(), entryMarketPrice: latestMp, patternAtEntry: diag?.pattern || (assetType === "ETF" ? "ETF_MANUAL" : "MANUAL"), maAlignment: diag?.ma?.alignment || "UNKNOWN" },
    thesisHistory: [],
    diagnosisHistory: [],
    buyDate: new Date().toISOString().slice(0, 10),
  });
  savePortfolioState(pf);
  renderPortfolioView();
};

function renderMemoModalHistory(h) {
  const listEl = document.getElementById("memoHistoryList");
  if (!listEl) return;
  const hist = h?.thesisHistory || [];
  if (hist.length === 0) {
    listEl.innerHTML = '<div style="color:var(--text-muted);padding:8px 0">아직 저장된 기록이 없습니다.</div>';
    return;
  }
  listEl.innerHTML = [...hist].reverse().map((m, rIdx) => \`
    <div style="padding:7px 9px;margin-bottom:6px;background:var(--surface-sub);border:1px solid var(--border);border-radius:7px">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:3px">
        <span><b>\${esc(m.changedAt || "")}</b> · <span class="pill" style="font-size:10px">\${esc(m.category || "시나리오 메모")}</span></span>
        <button type="button" class="btn-danger" style="padding:2px 6px;font-size:10.5px" onclick="deleteHoldingMemo('\${h.id}', \${hist.length - 1 - rIdx})">삭제</button>
      </div>
      <div style="white-space:pre-wrap">\${esc(m.newText || "")}</div>
      \${m.reason ? \`<div style="color:var(--text-muted);margin-top:2px;font-size:11px">→ 결론: \${esc(m.reason)}</div>\` : ""}
    </div>
  \`).join("");
}

window.recordThesisUpdate = function(id) {
  const pf = loadPortfolioState();
  const h = (pf.holdings || []).find(x => x.id === id);
  if (!h) return;
  document.getElementById("memoHoldingId").value = h.id;
  document.getElementById("memoModalTitle").textContent = "📝 " + h.name + " — 보유 고민 · AI 상의 기록";
  document.getElementById("memoContent").value = "";
  document.getElementById("memoReason").value = "";
  renderMemoModalHistory(h);
  document.getElementById("memoModal").classList.add("open");
};

window.closeMemoModal = function() {
  document.getElementById("memoModal")?.classList.remove("open");
};

window.submitHoldingMemo = function(e) {
  e.preventDefault();
  const id = document.getElementById("memoHoldingId").value;
  const category = document.getElementById("memoCategory").value;
  const newText = document.getElementById("memoContent").value.trim();
  const reason = document.getElementById("memoReason").value.trim();
  if (!newText) return;
  const pf = loadPortfolioState();
  const h = (pf.holdings || []).find(x => x.id === id);
  if (!h) return;
  h.thesisHistory = h.thesisHistory || [];
  h.thesisHistory.push({
    changedAt: new Date().toISOString().slice(0, 10),
    category,
    newText,
    reason,
  });
  savePortfolioState(pf);
  renderMemoModalHistory(h);
  document.getElementById("memoContent").value = "";
  document.getElementById("memoReason").value = "";
  renderPortfolioView();
};

window.deleteHoldingMemo = function(id, idx) {
  if (!confirm("이 기록을 삭제할까요?")) return;
  const pf = loadPortfolioState();
  const h = (pf.holdings || []).find(x => x.id === id);
  if (!h || !Array.isArray(h.thesisHistory)) return;
  h.thesisHistory.splice(idx, 1);
  savePortfolioState(pf);
  renderMemoModalHistory(h);
  renderPortfolioView();
};

window.copyAiDiagPrompt = function(id) {
  const pf = loadPortfolioState();
  const h = (pf.holdings || []).find(x => x.id === id);
  if (!h) return;
  // 민감 정보(수량·매입단가·계좌금액) 제외하고 비식별 구조 정보만 복사
  const mk = resolveHoldingMarketInfo(h);
  const payload = {
    reviewType: "HOLDING",
    asOf: mk.priceAsOfDate || SCREENER_DATA?.asOfDate || new Date().toISOString().slice(0, 10),
    instrumentId: mk.instrumentId || h.ticker,
    name: h.name,
    market: mk.market,
    assetType: mk.assetType,
    aiChartCapability: mk.aiChartCapability,
    style: h.style,
    initialStop: h.initialStop,
    activeStop: h.stopPrice,
    targetPrice: h.targetPrice,
    initialThesis: h.initialThesis,
    expectedScenario: h.expectedScenario,
    latestPrice: mk.price,
    macroSnapshot: captureMacroSnapshot(),
    prevDiagnosis: (h.diagnosisHistory || []).slice(-1)[0] || null,
  };
  const promptText =
    "[보유종목 AI 심층 진단 요청 — prompts/holding_prompt_v1.md 기준]\\n" +
    "아래 비식별 종목 데이터를 바탕으로 ①차트 ②거시·기업 ③매매대응(상승·횡보·하락 시나리오)을 분석하고 JSON만 반환해 주세요.\\n" +
    '응답 형식: {"analyzedAt":"YYYY-MM-DD","primaryStatus":"HOLD_REVIEW|STOP_REVIEW_URGENT|SCENARIO_BROKEN|TARGET_REVIEW|STOP_RAISE_PROPOSED|UNKNOWN","chartAnalysis":"...","macroCompanyAnalysis":"...","actionPlan":"...","scenarioValidity":"VALID|BROKEN|UNCERTAIN","proposedStop":null,"changeReason":"..."}\\n\\n' +
    JSON.stringify(payload, null, 2);
  navigator.clipboard?.writeText(promptText).then(() => alert("비식별 AI 진단 요청 프롬프트가 복사되었습니다! Gemini/ChatGPT 대화창에 붙여넣으세요.")).catch(() => prompt("아래 내용을 복사하세요:", promptText));
};

window.importAiDiagJson = function(id) {
  const pf = loadPortfolioState();
  const h = (pf.holdings || []).find(x => x.id === id);
  if (!h) return;
  const raw = prompt(h.name + " AI 진단 결과 JSON을 붙여넣으세요:");
  if (!raw) return;
  try {
    if (/<\\s*script|on\\w+\\s*=|javascript:/i.test(raw)) throw new Error("위험한 스크립트 패턴 차단");
    const obj = JSON.parse(raw);
    const ALLOWED_STATUS = new Set(["HOLD_REVIEW", "HOLD_ON_PLAN", "STOP_REVIEW_URGENT", "SCENARIO_BROKEN", "TARGET_REVIEW", "STOP_RAISE_PROPOSED", "TRAILING_STOP_REVIEW", "UNKNOWN"]);
    const ALLOWED_SCEN = new Set(["VALID", "BROKEN", "UNCERTAIN"]);
    if (!obj.analyzedAt || !/^\\d{4}-\\d{2}-\\d{2}$/.test(String(obj.analyzedAt))) throw new Error("analyzedAt은 YYYY-MM-DD 형식이어야 합니다.");
    if (!ALLOWED_STATUS.has(obj.primaryStatus)) throw new Error("허용되지 않은 primaryStatus: " + obj.primaryStatus);
    if (obj.proposedStop != null && (!Number.isFinite(Number(obj.proposedStop)) || Number(obj.proposedStop) <= 0)) throw new Error("proposedStop은 양수 숫자여야 합니다.");
    const clip = (s) => String(s || "").slice(0, 1500);
    const normalized = {
      analyzedAt: String(obj.analyzedAt),
      primaryStatus: String(obj.primaryStatus),
      scenarioValidity: ALLOWED_SCEN.has(obj.scenarioValidity) ? obj.scenarioValidity : "UNCERTAIN",
      chartAnalysis: clip(obj.chartAnalysis),
      macroCompanyAnalysis: clip(obj.macroCompanyAnalysis),
      actionPlan: clip(obj.actionPlan),
      proposedStop: obj.proposedStop != null ? Number(obj.proposedStop) : null,
      changeReason: clip(obj.changeReason),
    };
    h.diagnosisHistory = h.diagnosisHistory || [];
    h.diagnosisHistory.push(normalized); // 손절가·목표가·보유수량은 절대 자동 변경하지 않음
    savePortfolioState(pf);
    renderPortfolioView();
    alert("✅ AI 심층 진단이 이력에 반영되었습니다. (손절가/목표가는 승인 없이 자동 변경되지 않습니다)");
  } catch (err) {
    alert("❌ JSON 검증 실패: " + err.message);
  }
};

window.copyJournalReviewPrompt = function(id) {
  const pf = loadPortfolioState();
  const j = (pf.journal || []).find(x => x.id === id);
  if (!j) return;
  const payload = {
    reviewType: "JOURNAL_REVIEW",
    name: j.name, style: j.style, buyDate: j.buyDate, sellDate: j.sellDate,
    pnlPct: j.pnlPct, outcome: j.outcome, decisionQuality: j.decisionQuality,
    initialThesis: j.initialThesis, entrySnapshot: j.entrySnapshot, ruleFollowed: j.ruleFollowed,
  };
  const txt =
    "[AI 매매 복기 요청 — prompts/journal_review_prompt_v1.md 기준]\\n" +
    "사후 편향을 배제하고, 매수 당시 정보 기준으로 수익 결과와 의사결정 품질을 분리 평가해 JSON만 반환하세요.\\n" +
    '형식: {"decisionQuality":"GOOD_PROCESS|BAD_PROCESS|MIXED","entryValidity":"...","actualDrivers":"...","exitValidity":"...","planAdherence":"FOLLOWED|VIOLATED|PARTIAL","violationTags":[],"nextAction":"..."}\\n\\n' +
    JSON.stringify(payload, null, 2);
  navigator.clipboard?.writeText(txt).then(() => alert("AI 복기 요청 프롬프트가 복사되었습니다!")).catch(() => prompt("복사하세요:", txt));
};

window.importJournalReviewJson = function(id) {
  const pf = loadPortfolioState();
  const j = (pf.journal || []).find(x => x.id === id);
  if (!j) return;
  const raw = prompt(j.name + " AI 복기 JSON을 붙여넣으세요:");
  if (!raw) return;
  try {
    if (/<\\s*script|on\\w+\\s*=|javascript:/i.test(raw)) throw new Error("XSS 패턴 차단");
    const obj = JSON.parse(raw);
    const ALLOWED_Q = new Set(["GOOD_PROCESS", "BAD_PROCESS", "MIXED", "UNREVIEWED"]);
    const ALLOWED_ADH = new Set(["FOLLOWED", "VIOLATED", "PARTIAL", "UNKNOWN"]);
    const ALLOWED_TAGS = new Set(["CHASE_BUY", "STOP_DELAY", "STYLE_CHANGE", "AVERAGING_DOWN", "EARLY_EXIT", "PLAN_VIOLATION"]);
    if (obj.decisionQuality && !ALLOWED_Q.has(obj.decisionQuality)) throw new Error("허용되지 않은 decisionQuality");
    const clip = (s) => String(s || "").slice(0, 1500);
    const cleanTags = Array.isArray(obj.violationTags) ? obj.violationTags.filter(t => ALLOWED_TAGS.has(t)) : j.violationTags || [];
    if (obj.decisionQuality) j.decisionQuality = obj.decisionQuality;
    j.violationTags = cleanTags;
    j.aiReview = {
      entryValidity: clip(obj.entryValidity),
      actualDrivers: clip(obj.actualDrivers),
      exitValidity: clip(obj.exitValidity),
      planAdherence: ALLOWED_ADH.has(obj.planAdherence) ? obj.planAdherence : "UNKNOWN",
      nextAction: clip(obj.nextAction),
    };
    savePortfolioState(pf);
    renderPortfolioView();
    alert("✅ AI 복기 결과가 반영되었습니다!");
  } catch (err) {
    alert("❌ 복기 JSON 검증 실패: " + err.message);
  }
};

window.copyMonthlyCompetencyPrompt = function() {
  const pf = loadPortfolioState();
  const jList = pf.journal || [];
  const summary = {
    reviewType: "MONTHLY_COMPETENCY",
    totalTrades: jList.length,
    sampleStatus: jList.length >= 5 ? "SUFFICIENT" : "INSUFFICIENT_HOLD_JUDGMENT",
    trades: jList.map(j => ({ sellDate: j.sellDate, style: j.style, pnlPct: j.pnlPct, outcome: j.outcome, decisionQuality: j.decisionQuality, violationTags: j.violationTags || [], ruleFollowed: j.ruleFollowed })),
  };
  const txt =
    "[월별 AI 투자 역량 개선 보고서 요청 — prompts/journal_review_prompt_v1.md 기준]\\n" +
    "표본이 5건 미만이면 일반화 판단을 유보하고, 반복 실수·강점/약점·우선 개선 습관을 정리해 주세요.\\n\\n" +
    JSON.stringify(summary, null, 2);
  navigator.clipboard?.writeText(txt).then(() => alert("월별 역량 보고서 요청이 복사되었습니다!")).catch(() => prompt("복사하세요:", txt));
};

window.raiseStop = function(id) {
  const pf = loadPortfolioState();
  const h = (pf.holdings || []).find(x => x.id === id);
  if (!h) return;
  const promptMsg = h.stopPrice
    ? h.name + " 새 절대 손절가(원) 입력 (현재: " + h.stopPrice.toLocaleString() + "원, 하향 불가):"
    : h.name + " 최초 절대 손절가(원) 설정:";
  const nextStr = prompt(promptMsg, h.stopPrice ? String(h.stopPrice) : "");
  if (!nextStr) return;
  const nextStop = Number(nextStr);
  if (!Number.isFinite(nextStop) || nextStop <= 0) { alert("0보다 큰 금액을 입력하세요."); return; }
  if (h.stopPrice && nextStop <= h.stopPrice) {
    alert("손절선은 현재 손절가(" + h.stopPrice.toLocaleString() + "원)보다 높게 상향만 가능합니다. (하향 금지)");
    return;
  }
  if (!h.initialStop) h.initialStop = nextStop;
  h.stopPrice = nextStop;
  savePortfolioState(pf);
  renderPortfolioView();
};

window.deleteHolding = function(id) {
  if (!confirm("이 보유종목을 삭제할까요?")) return;
  const pf = loadPortfolioState();
  pf.holdings = (pf.holdings || []).filter(h => h.id !== id);
  savePortfolioState(pf);
  renderPortfolioView();
};

window.closeHolding = function(id, defaultSellPrice) {
  const pf = loadPortfolioState();
  const h = (pf.holdings || []).find(x => x.id === id);
  if (!h) return;
  const sellQtyStr = prompt(h.name + " 매도 수량(주) 입력 (최대 " + h.qty + "주):", String(h.qty));
  if (!sellQtyStr) return;
  const sellQty = Number(sellQtyStr);
  if (!sellQty || sellQty <= 0 || sellQty > h.qty) { alert("초과 매도 오류: 1 ~ " + h.qty + "주 범위로 입력하세요."); return; }
  const sellStr = prompt(h.name + " 매도 단가(원) 입력:", defaultSellPrice != null ? String(defaultSellPrice) : "");
  if (!sellStr) return;
  const sellPrice = Number(sellStr);
  if (!Number.isFinite(sellPrice) || sellPrice <= 0) { alert("매도 단가는 0보다 큰 숫자여야 합니다."); return; }
  const ruleFollowed = prompt("매매계획·손절 원칙을 준수했나요? (O / X / 부분)", "O") || "O";
  const qChoice = prompt("의사결정 과정 품질 (결과와 분리 평가): GOOD_PROCESS / BAD_PROCESS / MIXED", ruleFollowed === "O" ? "GOOD_PROCESS" : "BAD_PROCESS") || "MIXED";
  const vTagsRaw = prompt("위반 태그 (없으면 빈칸, 쉼표 구분: CHASE_BUY, STOP_DELAY, STYLE_CHANGE, AVERAGING_DOWN):", "") || "";
  const review = prompt("복기 메모:", "") || "";

  const pnl = Math.round((sellPrice - h.buyPrice) * sellQty);
  const pnlPct = Number((((sellPrice / h.buyPrice) - 1) * 100).toFixed(2));
  const outcome = pnl > 0 ? "PROFIT" : pnl < 0 ? "LOSS" : "BREAKEVEN";
  const violationTags = vTagsRaw.split(",").map(s => s.trim()).filter(Boolean);

  pf.journal = pf.journal || [];
  pf.journal.unshift({
    id: "j_" + Date.now(), holdingId: h.id, instrumentId: h.instrumentId || ("KR:" + normalizeCodeClient(h.code || h.ticker)),
    code: h.code || normalizeCodeClient(h.ticker), ticker: h.ticker, name: h.name, style: h.style,
    buyDate: h.buyDate, sellDate: new Date().toISOString().slice(0, 10),
    buyPrice: h.buyPrice, sellPrice, qty: sellQty, pnl, pnlPct,
    outcome, decisionQuality: qChoice, ruleFollowed, violationTags,
    initialStop: h.initialStop, finalStop: h.stopPrice, targetPrice: h.targetPrice,
    initialThesis: h.initialThesis, expectedScenario: h.expectedScenario,
    entrySnapshot: h.entrySnapshot,
    thesisHistory: JSON.parse(JSON.stringify(h.thesisHistory || [])),
    diagnosisHistory: JSON.parse(JSON.stringify(h.diagnosisHistory || [])),
    review,
  });
  if (sellQty === h.qty) pf.holdings = pf.holdings.filter(x => x.id !== id);
  else h.qty -= sellQty;
  savePortfolioState(pf);
  renderPortfolioView();
};

window.executeWatch = function(id) {
  const pf = loadPortfolioState();
  const w = (pf.watchlist || []).find(x => x.id === id);
  if (!w) return;
  const buyStr = prompt(w.name + " 실제 체결 단가(원):", String(w.targetEntry || ""));
  if (!buyStr) return;
  const qtyStr = prompt(w.name + " 매수 수량(주):", "10");
  if (!qtyStr) return;
  const thesis = (prompt(w.name + " 최초 매수 이유 (필수 입력):", w.note || "") || "").trim();
  if (!thesis) { alert("최초 매수 이유는 필수 입력 항목입니다."); return; }
  pf.holdings = pf.holdings || [];
  pf.holdings.push({
    id: "h_" + Date.now(), ticker: w.ticker, name: w.name, sector: w.sector || "미분류", style: w.style || "MADI",
    buyPrice: Number(buyStr), qty: Number(qtyStr),
    initialStop: w.stopPrice, stopPrice: w.stopPrice, targetPrice: w.targetPrice,
    initialThesis: thesis, expectedScenario: "", expectedHorizon: "",
    entrySnapshot: { ...captureMacroSnapshot(), entryMarketPrice: Number(buyStr), patternAtEntry: w.pattern || "WATCH" },
    thesisHistory: [], diagnosisHistory: [],
    buyDate: new Date().toISOString().slice(0, 10),
  });
  pf.watchlist = pf.watchlist.filter(x => x.id !== id);
  savePortfolioState(pf);
  renderPortfolioView();
};

window.deleteWatch = function(id) {
  const pf = loadPortfolioState();
  pf.watchlist = (pf.watchlist || []).filter(x => x.id !== id);
  savePortfolioState(pf);
  renderPortfolioView();
};

window.exportEncryptedPortfolio = async function() {
  const pw = ACTIVE_SESSION_PW || prompt("암호화 백업 비밀번호 입력 (12자 이상, 영문+숫자/특수문자):");
  const st = checkPasswordStrength(pw);
  if (!st.ok) { alert("비밀번호 정책 미달: " + st.msg); return; }
  const pf = loadPortfolioState();
  const env = await encryptBundleWeb(pf, pw, 250000);
  const blob = new Blob([JSON.stringify(env, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "portfolio_rev" + (pf.revision || 0) + ".vault.json";
  a.click();
  URL.revokeObjectURL(url);
};

window.importEncryptedPortfolio = async function(ev) {
  const file = ev.target.files?.[0];
  if (!file) return;
  const pw = ACTIVE_SESSION_PW || prompt("복호화 비밀번호 입력:");
  if (!pw) return;
  try {
    const env = JSON.parse(await file.text());
    const incoming = await decryptBundleWeb(env, pw);
    const cur = loadPortfolioState();
    if ((incoming.revision || 0) <= (cur.revision || 0) && (cur.holdings || []).length > 0) {
      if (!confirm("⚠️ 불러온 파일(rev " + (incoming.revision || 0) + ")이 현재(rev " + (cur.revision || 0) + ")보다 오래되었거나 같습니다. 그래도 덮어쓸까요?")) return;
    }
    await persistEncryptedPortfolio(incoming);
    renderPortfolioView();
    alert("✅ 암호화 자산 백업을 복호화하여 불러왔습니다!");
  } catch {
    alert("❌ 복호화 실패: 비밀번호가 틀렸거나 파일이 손상되었습니다.");
  }
};
`;
}
