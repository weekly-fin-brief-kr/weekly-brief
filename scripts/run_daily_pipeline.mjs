#!/usr/bin/env node
/**
 * 평일 장마감 후 자동/수동 일일 파이프라인 통합 실행기 (GitHub Actions & 로컬 공용)
 * 실행 순서:
 *   1) 경제지표 일별 수집 (collect_daily.mjs — 기존 AI 코멘트 보존)
 *   2) 국내 전종목 마스터·종가 일괄 수집 (collect_krx_master.mjs)
 *   3) 상승 차트 1차 정량 스크리닝 + 통과 이력 누적 + 5·20·60거래일 성과 추적 (run_screener.mjs)
 *   4) 통합 HTML 빌드 및 보안 검사 게이트 (render_web.mjs, --publish 전달 시 배포 폴더 반영)
 *
 * 실패 보호 원칙:
 *   - 필수 단계(전종목 수집, 스크리닝, 빌드/보안검사) 중 하나라도 실패하면 즉시 중단(exit 1)하여
 *     기존 정상 배포본(index.html)을 덮어쓰지 않고 보존한다.
 */

import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const allowPublish = process.argv.includes("--publish");
const skipMacro = process.argv.includes("--skip-macro");

function runStep(label, scriptRel, args = [], required = true) {
  const fullPath = path.join(ROOT, scriptRel);
  console.log(`\n[PIPELINE] ▶ ${label} (${scriptRel})`);
  const res = spawnSync(process.execPath, [fullPath, ...args], {
    cwd: ROOT,
    stdio: "inherit",
    env: process.env,
  });
  if (res.status !== 0) {
    if (required) {
      console.error(`[PIPELINE ABORT] 필수 단계 실패: ${label} (exit=${res.status}) — 기존 정상 배포본을 유지합니다.`);
      process.exit(res.status || 1);
    } else {
      console.warn(`[PIPELINE WARN] 선택 단계 경고: ${label} (exit=${res.status}) — 기존 데이터를 유지하고 계속 진행합니다.`);
    }
  }
}

console.log(`=== 일일 자동 파이프라인 시작 (${new Date().toISOString()}) | publish=${allowPublish} ===`);
if (!skipMacro) {
  runStep("1/5 경제지표 일별 수집 (한국+미국 마감 지표)", "scripts/collect_daily.mjs", [], false);
  runStep("2/5 주간경제지표 집계 (기존 AI 코멘트 보존)", "scripts/build_weekly.mjs", [], false);
}
runStep("3/5 전종목 마스터·일별 시세 일괄 수집", "scripts/collect_krx_master.mjs", [], true);
runStep("4/5 상승 차트 스크리닝 및 통과 이력·성과 추적", "scripts/run_screener.mjs", [], true);
runStep(
  "5/5 통합 HTML 생성 및 보안 스캔 게이트",
  "scripts/render_web.mjs",
  allowPublish ? ["--publish"] : [],
  true
);
console.log(`\n=== 일일 자동 파이프라인 완료 (${new Date().toISOString()}) ===`);
