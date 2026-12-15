#!/usr/bin/env node
/**
 * 국립수목원 식물자원 API 실측 probe (T12-5A) — **읽기만 한다.**
 *
 *   KNA_SERVICE_KEY=… node species-catalog/tests/probe-kna-plant-resource.mjs [--name=산수국]
 *
 * `services/knaPlantResource.js` 의 `findExactPlant` 를 **그대로** 부른다 — 키 처리,
 * 요청 구성, 정확 일치 판정이 모두 client 의 것이다. 이 파일은 그 호출을 지켜보고
 * 호출마다 무엇이 오갔는지만 적는다.
 *
 * ## 하지 않는 것
 *
 *   · DB 접속 — Supabase 를 모른다. `plant_taxa` · `species` 에 쓰지 않는다.
 *   · 키를 여러 형태로 바꿔 가며 부르기 — 환경변수 하나를 client 방식 그대로 쓴다.
 *   · `scnmSearch` · `reqPlantGnrlNm`.
 *
 * ## 키는 출력되지 않는다
 *
 * 모든 출력은 `say()` 를 지난다. 거기서 URL 의 `serviceKey` 값을 `[REDACTED]` 로
 * 바꾸고, 키의 세 형태(원문 · 디코딩 · 인코딩)를 한 번 더 지운다. 응답 본문은
 * 그대로 찍지 않는다 — 해석한 값(코드 · 건수 · 국명 · 필드명)만 찍는다.
 */

import { pathToFileURL } from "node:url";
import * as K from "../services/knaPlantResource.js";

const REDACTED = "[REDACTED]";

/** 출력 한 줄에서 키를 지운다. URL 의 serviceKey 값은 모양과 상관없이 통째로 가린다. */
export function scrubber(serviceKey) {
  const hide = K.redactor(serviceKey);
  return s => hide(String(s ?? "").replace(/([?&]serviceKey=)[^&\s]*/gi, `$1${REDACTED}`))
    .replace(/\*\*\*/g, REDACTED);
}

/**
 * fetch 를 감싸 호출마다 오퍼레이션 · HTTP 상태 · 본문을 남긴다.
 * 본문은 **해석용**이다 — 그대로 출력하지 않는다.
 */
function recordingFetch(base, calls) {
  return async (url, opts) => {
    const u = new URL(url);
    const call = { op: u.pathname.split("/").pop(), url: String(url),
                   params: Object.fromEntries([...u.searchParams].filter(([k]) => k !== "serviceKey")) };
    calls.push(call);
    try {
      const res = await base(url, opts);
      const body = await res.text();
      Object.assign(call, { status: res.status, body });
      return { ok: res.ok, status: res.status, async text() { return body; } };
    } catch (err) {
      call.thrown = err?.name || "Error";
      throw err;
    }
  };
}

/** 호출 하나를 사람이 읽는 줄로. */
function describeCall(i, call, say) {
  say(`[${i + 1}] ${call.op}  ${Object.entries(call.params).map(([k, v]) => `${k}=${v}`).join(" · ")}`);
  say(`    GET ${call.url}`);
  if (call.thrown) { say(`    응답 없음 (${call.thrown})`); return null; }

  const p = K.parseResponse(call.body);
  const parts = [`HTTP ${call.status}`];
  if (p.kind === "ok") {
    parts.push(`resultCode ${p.resultCode ?? "(없음)"}`, `resultMsg ${p.resultMsg ?? "(없음)"}`);
    if (p.totalCount != null) parts.push(`totalCount ${p.totalCount}`);
    parts.push(`item ${p.items.length}건`);
  } else if (p.kind === "api_error") {
    const name = K.COMMON_CODES[p.code];
    parts.push(`resultCode ${p.code}`, `resultMsg ${p.message || "(없음)"}`,
               name && name !== p.message ? `(${name})` : "");
  } else {
    parts.push(`해석 불가 — ${p.message}`);
  }
  say(`    ${parts.filter(Boolean).join(" · ")}`);
  return p;
}

/**
 * probe 본체. 출력은 `log` 로만 한다(테스트가 가로챈다).
 * @returns {Promise<object>} findExactPlant 결과
 */
export async function runProbe({ serviceKey, name = "산수국", fetchImpl = globalThis.fetch,
                                 log = console.log, timeoutMs } = {}) {
  const say = line => log(scrubber(serviceKey)(line));
  const calls = [];

  say(`대상    : ${K.API_BASE}  (공공데이터포털 15143513 · 식물자원 조회 서비스)`);
  say(`검색어  : ${name}`);
  say(`키 처리 : client 방식 그대로 — 입력에 %XX 가 ${/%[0-9A-Fa-f]{2}/.test(String(serviceKey ?? "")) ? "있어 한 번 디코딩한 뒤" : "없어 그대로"}` +
      ` URLSearchParams 가 한 번 인코딩 (값은 출력하지 않음)`);
  say("");

  const r = await K.findExactPlant(name, { serviceKey, fetchImpl: recordingFetch(fetchImpl, calls), timeoutMs });

  // ── 호출별 ─────────────────────────────────────────────────────────────
  calls.forEach((call, i) => {
    const p = describeCall(i, call, say);
    if (!p || p.kind !== "ok") return;
    if (call.op === "plantPilbkSearch") {
      const rows = p.items.map(it => `${it.plantGnrlNm ?? "(국명 없음)"}(${it.plantPilbkNo ?? "번호 없음"})`);
      say(`    후보    : ${rows.join(" · ") || "(없음)"}`);
      if (p.items.length && p.items.every(it => !it.plantGnrlNm)) {
        say("    검색 행에 국명(plantGnrlNm)이 없다 — 후보마다 상세로 국명을 확인한다");
      }
    } else {
      say(`    필드    : ${p.items[0] ? Object.keys(p.items[0]).join(", ") : "(행 없음)"}`);
    }
  });

  // ── 판정 ───────────────────────────────────────────────────────────────
  const details = calls.filter(c => c.op === "plantPilbkInfo").length;
  say("");
  say(`상세 호출 : ${details ? `${details}회` : "하지 않음"}`);
  if (r.candidates?.length) {
    say(`후보(판정 기준) : ${r.candidates.map(c => `${c.koreanName}(${c.sourceId})`).join(" · ")}`);
  }
  if (r.matches?.length) {
    say(`정확 일치 : ${r.matches.length}건 — ${r.matches.map(m => `${m.koreanName} / ${m.scientificName} / ${m.sourceId}`).join(" · ")}`);
  } else if (!r.error) {
    say("정확 일치 : 0건");
  }
  if (r.reason) say(`사유      : ${r.reason}`);
  if (r.error) {
    const e = r.error;
    say(`오류      : ${e.type}${e.httpStatus ? ` · HTTP ${e.httpStatus}` : ""}` +
        `${e.code ? ` · code ${e.code}${e.codeName ? ` (${e.codeName})` : ""}` : ""} — ${e.message}`);
  }

  if (r.record) {
    const { rawSourceText, ...rec } = r.record;
    say("");
    say("normalized record:");
    say(JSON.stringify(rec, null, 2));
    say(`rawSourceText (글자 수): ${Object.entries(rawSourceText)
      .map(([k, v]) => `${k} ${v == null ? "—" : v.length}`).join(" · ")}`);
  }

  say("");
  say(`최종 status : ${r.status}`);
  say("쓰지 않았다 — KNA 조회만 했고 DB 에는 접속하지 않았다.");
  return r;
}

function argValue(argv, name) {
  const hit = argv.find(a => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : "";
}

async function main(argv) {
  const serviceKey = process.env.KNA_SERVICE_KEY || "";
  if (!serviceKey.trim()) {
    console.error("✗ KNA_SERVICE_KEY 환경변수가 없습니다. 요청하지 않았습니다.");
    process.exit(1);
  }
  const name = argValue(argv, "name") || "산수국";
  const r = await runProbe({ serviceKey, name });
  process.exit(r.status === K.STATUS.FOUND ? 0 : 2);
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  main(process.argv.slice(2)).catch(err => {
    // 예외 문구에도 키가 섞일 수 있다 — 가린 뒤에만 내보낸다.
    console.error("✗", scrubber(process.env.KNA_SERVICE_KEY)(err?.message || err));
    process.exit(1);
  });
}
