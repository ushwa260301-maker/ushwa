#!/usr/bin/env node
/**
 * `plant_taxa` 파서 dry-run (T12-2) — **쓰지 않는다.**
 *
 *   SUPABASE_URL=… SUPABASE_SERVICE_KEY=… \
 *     node species-catalog/tests/dry-run-plant-taxa-parser.mjs
 *
 *   node species-catalog/tests/dry-run-plant-taxa-parser.mjs --json=rows.json   # 네트워크 없이
 *
 * DB 에 저장된 원문(`shpe_raw` · `grw_evrnt_raw`)을 **지금의 파서**로 다시 읽어,
 * 지금 DB 값과 달라지는 행만 보여 준다. 파서 규칙을 고친 뒤 UPDATE 를 할지
 * 정하기 전에, 무엇이 바뀌는지 먼저 보려는 것이다.
 *
 * ## 하지 않는 것
 *
 *   · UPDATE · INSERT · DELETE · UPSERT — 요청은 전부 GET 이다.
 *   · KNA API 호출 — 저장된 원문만 쓴다.
 *
 * ## 파서는 복사하지 않는다
 *
 * `services/knaTaxonText.js` 의 `toTaxonRow()` 를 그대로 부른다. 그 안에서
 * `growthFormFrom` · `sunlightFrom` · `floweringMonthsFrom` 이 돈다. 함수 셋을
 * 여기서 직접 부르지 않는 이유는 **어느 원문이 어느 필드로 가는가**(형태 원문 →
 * 생육형·개화시기, 생육환경 원문 → 광조건)를 여기에 다시 적지 않기 위해서다.
 * 두 군데 적으면 한쪽만 고쳐졌을 때 dry-run 이 실제 적재와 다른 답을 낸다.
 *
 * ## 키
 *
 * 환경변수로만 받는다. `plant_taxa` 의 RLS 는 로그인한 사용자만 읽게 한다
 * (`to authenticated`). publishable/anon 키로는 **0행**이 오고, 그걸 "변경 없음"
 * 으로 보고하면 틀린 결론이 된다 — 0행이면 경고를 낸다.
 */

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { toTaxonRow } from "../services/knaTaxonText.js";

export const TABLE = "plant_taxa";
export const COLUMNS = "scientific_name,korean_name,growth_form,sunlight,flowering_months,shpe_raw,grw_evrnt_raw";

/** 비교하는 필드. 이 셋만 파서가 원문에서 뽑는다 — 과·속은 API 필드라 대상이 아니다. */
export const FIELDS = ["growth_form", "sunlight", "flowering_months"];

// ------------------------------------------------------------
// 읽기 (GET 만)
// ------------------------------------------------------------

/**
 * 테이블 전량을 GET 으로 읽는다. PostgREST `max-rows` 가 1000 이라 나눠 받는다
 * — `verify-plant-images-loaded.mjs` 의 `fetchRows` 와 같은 방식이다.
 */
export async function fetchRows(base, key, pageSize = 1000) {
  const url = String(base).replace(/\/+$/, "");
  const out = [];
  for (let offset = 0; ; offset += pageSize) {
    const res = await fetch(
      `${url}/rest/v1/${TABLE}?select=${encodeURIComponent(COLUMNS)}` +
      `&order=scientific_name&limit=${pageSize}&offset=${offset}`,
      { method: "GET", headers: { apikey: key, Authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 300)}`);
    const batch = await res.json();
    out.push(...batch);
    if (batch.length < pageSize) break;
  }
  return out;
}

// ------------------------------------------------------------
// 비교
// ------------------------------------------------------------

/** 빈 문자열과 null 을 같게 본다 — 적재기가 둘을 섞어 쓰지 않지만, 손으로 고친 행이 있을 수 있다. */
function normText(v) {
  const s = String(v ?? "").trim();
  return s === "" ? null : s;
}

/**
 * 개화월은 받는 경로마다 모양이 다르다. PostgREST 는 `[7,8]`, SQL Editor 에서
 * 내보낸 JSON 은 `"{7,8}"` 문자열로 준다. 정렬된 정수 배열로 맞춘 뒤 비교한다.
 */
function normMonths(v) {
  if (v == null || v === "") return null;
  let arr = v;
  if (typeof v === "string") {
    const s = v.trim();
    if (/^\{.*\}$/.test(s)) arr = s.slice(1, -1).split(",").filter(Boolean);
    else { try { arr = JSON.parse(s); } catch { return null; } }
  }
  if (!Array.isArray(arr)) return null;
  const nums = [...new Set(arr.map(Number).filter(Number.isInteger))].sort((a, b) => a - b);
  return nums.length ? nums : null;
}

const NORMALIZE = { growth_form: normText, sunlight: normText, flowering_months: normMonths };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * 행 하나 → 바뀌는 필드 목록. 바뀌는 것이 없으면 빈 배열.
 *
 * `kind` 를 함께 준다. UPDATE 전에 가장 먼저 봐야 할 것이 **지워짐**이다 —
 * 지금 값이 있는데 새 파서가 못 찾는다면, 규칙이 좁아졌거나 손으로 넣은 값이다.
 *
 * @returns {Array<{field, before, after, kind}>|null} 학명이 없어 비교할 수 없으면 null
 */
export function diffRow(row) {
  const next = toTaxonRow({
    scientificName:       row.scientific_name,
    koreanName:           row.korean_name,
    formRaw:              row.shpe_raw ?? "",
    growthEnvironmentRaw: row.grw_evrnt_raw ?? ""
  });
  if (!next) return null;

  const changes = [];
  for (const field of FIELDS) {
    const before = NORMALIZE[field](row[field]);
    const after  = NORMALIZE[field](next[field]);
    if (same(before, after)) continue;
    changes.push({ field, before, after,
                   kind: before == null ? "새로 채움" : after == null ? "지워짐" : "바뀜" });
  }
  return changes;
}

/** 전체 요약. 출력과 테스트가 같은 숫자를 보도록 한 곳에서 센다. */
export function summarize(rows) {
  const changed = [];
  let uncomparable = 0;
  const byField = Object.fromEntries(FIELDS.map(f => [f, 0]));
  const byKind = { "새로 채움": 0, "바뀜": 0, "지워짐": 0 };

  for (const row of rows) {
    const changes = diffRow(row);
    if (changes === null) { uncomparable++; continue; }
    if (!changes.length) continue;
    changed.push({ row, changes });
    for (const c of changes) { byField[c.field]++; byKind[c.kind]++; }
  }
  return { total: rows.length, changed, byField, byKind, uncomparable };
}

// ------------------------------------------------------------
// 출력
// ------------------------------------------------------------

const show = v => v == null ? "—" : Array.isArray(v) ? `{${v.join(",")}}` : v;

export function report({ total, changed, byField, byKind, uncomparable }) {
  const lines = [];
  changed.forEach(({ row, changes }, i) => {
    lines.push(`[${i + 1}] ${row.korean_name || "(국명 없음)"} / ${row.scientific_name}`);
    for (const c of changes) {
      lines.push(`    ${c.field.padEnd(16)} 현재 ${show(c.before)}  →  재계산 ${show(c.after)}   (${c.kind})`);
    }
  });
  if (!changed.length) lines.push("달라지는 행 없음.");

  lines.push("", "── 요약 " + "─".repeat(44));
  lines.push(`전체 행 수            : ${total}`);
  lines.push(`변경 예상 행 수       : ${changed.length}`);
  lines.push(`growth_form 변경      : ${byField.growth_form}`);
  lines.push(`sunlight 변경         : ${byField.sunlight}`);
  lines.push(`flowering_months 변경 : ${byField.flowering_months}`);
  lines.push(`  (새로 채움 ${byKind["새로 채움"]} · 바뀜 ${byKind["바뀜"]} · 지워짐 ${byKind["지워짐"]})`);
  if (uncomparable) lines.push(`비교 불가 (학명 없음) : ${uncomparable}`);
  if (byKind["지워짐"]) {
    lines.push("", `⚠ 지금 있는 값이 ${byKind["지워짐"]}건 사라진다. UPDATE 전에 해당 행 원문을 확인할 것.`);
  }
  lines.push("", "쓰지 않았다 — GET 만 했다. UPDATE 는 이 결과를 보고 따로 정한다.");
  return lines.join("\n");
}

// ------------------------------------------------------------
// CLI
// ------------------------------------------------------------

/** BOM 을 뗀다 — `import-plant-images.mjs` 의 `stripBom` 과 같은 방식(눈에 보이는 코드만 쓴다). */
function stripBom(text) {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function readJson(file) {
  const raw = JSON.parse(stripBom(fs.readFileSync(path.resolve(file), "utf8")));
  return Array.isArray(raw) ? raw : (raw.rows || raw.data || []);
}

async function main(argv) {
  const flags = Object.fromEntries(argv.slice(2).filter(a => a.startsWith("--")).map(a => {
    const [k, v] = a.replace(/^--/, "").split("=");
    return [k, v ?? true];
  }));

  let rows;
  if (flags.json) {
    rows = readJson(flags.json);
    console.log(`읽기    : ${flags.json} (${rows.length}행)\n`);
  } else {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_KEY;
    if (!url || !key) {
      console.error("✗ SUPABASE_URL · SUPABASE_SERVICE_KEY 환경변수가 필요합니다 " +
                    "(키는 인자나 파일이 아니라 환경변수로만 받는다). 네트워크 없이는 --json=파일");
      process.exit(1);
    }
    rows = await fetchRows(url, key);
    console.log(`읽기    : ${TABLE} (${rows.length}행, GET)\n`);
  }

  if (!rows.length) {
    console.error(flags.json
      ? `⚠ ${flags.json} 에 행이 없다. '변경 없음'이 아니다 — 내보낸 파일을 확인할 것.`
      : "⚠ 0행을 받았다. '변경 없음'이 아니다 — plant_taxa 는 RLS 가 authenticated 만 " +
        "읽게 하므로 publishable/anon 키로는 0행이 온다. SUPABASE_SERVICE_KEY 를 확인할 것.");
    process.exit(1);
  }

  console.log(report(summarize(rows)));
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  main(process.argv).catch(err => { console.error("✗", err.message); process.exit(1); });
}
