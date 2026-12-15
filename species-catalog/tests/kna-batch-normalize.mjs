#!/usr/bin/env node
/**
 * KNA 식물자원 일괄 조회 → normalized record JSON (T12-5B) — **DB 에 쓰지 않는다.**
 *
 *   KNA_SERVICE_KEY=… node species-catalog/tests/kna-batch-normalize.mjs \
 *     --names-file=species-catalog/docs/plant-master/chohwa-kna-batch.txt --out=../chohwa-kna-result.json
 *
 * 이름마다 `services/knaPlantResource.js` 의 `findExactPlant` 를 부른다 — 국명 정확
 * 일치 1건만 FOUND 이고, 나머지(NO_MATCH · AMBIGUOUS · INCOMPLETE · DETAIL_FAILED ·
 * ERROR)는 레코드 없이 사유와 후보 목록만 남긴다. 결과 파일은 사람이 검토하는
 * 재료다. `plant_taxa` 적재는 검토가 끝난 뒤 따로 정한다.
 *
 * ## 인증 오류면 멈춘다
 *
 * 키·승인·사용량 문제(포털 코드 20·21·22·30·31·32·33, HTTP 401·403)는 이름을 바꿔
 * 다시 불러도 같다. 첫 번째에서 나면 나머지는 부르지 않고 SKIPPED 로 남긴다 —
 * 같은 실패로 하루 사용량을 태우지 않는다.
 *
 * ## 키는 남지 않는다
 *
 * 출력 줄과 결과 파일 모두 probe 의 `scrubber` 를 지난다(URL 의 serviceKey 값과
 * 키의 세 형태를 지운다). 키는 환경변수로만 받는다.
 */

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import * as K from "../services/knaPlantResource.js";
import { scrubber } from "./probe-kna-plant-resource.mjs";

/** 이름을 바꿔도 같은 결과가 나는 오류 — 키·승인·사용량. */
const AUTH_CODES = new Set(["20", "21", "22", "30", "31", "32", "33"]);

export function isAuthFailure(error) {
  if (!error) return false;
  if (error.code && AUTH_CODES.has(String(error.code))) return true;
  return error.type === K.ERROR.HTTP && (error.httpStatus === 401 || error.httpStatus === 403);
}

/** 이름 파일 — 한 줄에 하나, 빈 줄과 `#` 주석은 건너뛴다. 중복은 한 번만. */
export function readNames(text) {
  const out = [];
  for (const line of String(text ?? "").split(/\r?\n/)) {
    const name = K.nfcTrim(line.replace(/#.*/, ""));
    if (name && !out.includes(name)) out.push(name);
  }
  return out;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

/**
 * @returns {Promise<{generatedAt, api, total, summary, stoppedBy, results}>}
 */
export async function runBatch({ names, serviceKey, fetchImpl, log = console.log, delayMs = 300,
                                 timeoutMs, now = () => new Date().toISOString() }) {
  const say = scrubber(serviceKey);
  const results = [];
  let stoppedBy = null;

  for (const [i, query] of names.entries()) {
    if (stoppedBy) {
      results.push({ query, status: "SKIPPED", reason: `앞선 인증 오류로 부르지 않음 (${stoppedBy})` });
      continue;
    }
    if (i > 0 && delayMs > 0) await sleep(delayMs);

    const r = await K.findExactPlant(query, { serviceKey, fetchImpl, timeoutMs, now: now() });
    const row = { query, status: r.status };
    if (r.reason) row.reason = r.reason;
    if (r.error) row.error = r.error;
    if (r.candidates?.length) row.candidates = r.candidates;
    if (r.matches?.length) row.matches = r.matches;
    if (r.record) row.record = r.record;
    results.push(row);

    const tail = r.record ? `${r.record.scientificName} (${r.record.sourceId})`
      : r.error ? `${r.error.type}${r.error.code ? ` ${r.error.code}` : ""}${r.error.httpStatus ? ` HTTP ${r.error.httpStatus}` : ""}`
      : r.reason || "";
    log(say(`[${i + 1}/${names.length}] ${query} → ${r.status}${tail ? `  ${tail}` : ""}`));

    if (isAuthFailure(r.error)) {
      stoppedBy = `${r.error.code ? `code ${r.error.code}` : `HTTP ${r.error.httpStatus}`}`;
      log(say(`    인증·승인·사용량 오류 — 나머지 ${names.length - i - 1}건은 부르지 않는다`));
    }
  }

  const summary = {};
  for (const r of results) summary[r.status] = (summary[r.status] || 0) + 1;
  return { generatedAt: now(), api: K.API_BASE, total: names.length, summary, stoppedBy, results };
}

function arg(argv, name) {
  const hit = argv.find(a => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : "";
}

async function main(argv) {
  const serviceKey = process.env.KNA_SERVICE_KEY || "";
  const namesFile = arg(argv, "names-file");
  const out = arg(argv, "out") || "kna-batch-result.json";
  if (!serviceKey.trim()) { console.error("✗ KNA_SERVICE_KEY 환경변수가 없습니다. 요청하지 않았습니다."); process.exit(1); }
  if (!namesFile) { console.error("✗ --names-file=… 이 필요합니다."); process.exit(1); }

  const names = readNames(fs.readFileSync(namesFile, "utf8"));
  console.log(`대상 ${names.length}건 · ${K.API_BASE} · DB 에는 쓰지 않는다\n`);
  const report = await runBatch({ names, serviceKey });

  // 결과 파일도 한 번 더 가린다 — 오류 문구·원문에 키가 섞일 일은 없지만 확인 비용이 0 이다.
  const body = scrubber(serviceKey)(JSON.stringify(report, null, 2)) + "\n";
  fs.writeFileSync(path.resolve(out), body, "utf8");

  console.log(`\n요약 : ${Object.entries(report.summary).map(([k, v]) => `${k} ${v}`).join(" · ")}`);
  console.log(`결과 : ${path.resolve(out)}`);
  process.exit(0);
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  main(process.argv.slice(2)).catch(err => {
    console.error("✗", scrubber(process.env.KNA_SERVICE_KEY)(err?.message || err));
    process.exit(1);
  });
}
