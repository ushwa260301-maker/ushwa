#!/usr/bin/env node
/**
 * KNA 일괄 조회 결과 → 사람 검토표 · plant_taxa 행 후보 · (승인분만) SQL (T12-5C).
 *
 *   node species-catalog/tests/kna-batch-review.mjs --result=../chohwa-kna-result.json
 *   node species-catalog/tests/kna-batch-review.mjs --result=../chohwa-kna-result.json --approve=../chohwa-approved.txt
 *   node species-catalog/tests/kna-batch-review.mjs --result=… --group=jipi-grass   # 그룹 하나만 맥락으로 (기본: 모든 그룹)
 *
 * 합의된 흐름의 ④ 사람 검토 · ⑤ 등록 확정 자리다. **DB 에 접속하지 않는다.**
 * SQL 은 만들기만 하고 실행하지 않는다 — 실행은 사람이 SQL Editor 에서 한다.
 *
 * ## 만드는 것 (결과 파일 옆에)
 *
 *   <이름>-review.md        판정 · 후보 · 뽑은 값 · 원문 앞부분 · 책 학명과의 대조
 *   <이름>-taxa-rows.json   FOUND 의 plant_taxa 행 후보 (approved 표시)
 *   <이름>-approved.sql     --approve 목록에 있고 FOUND 인 것만 upsert. 목록이 없으면 만들지 않는다
 *
 * ## 승인 규칙
 *
 *   · 승인 목록은 사람이 쓴다 — 한 줄에 국명 하나.
 *   · FOUND 가 아닌 이름(NO_MATCH · AMBIGUOUS · INCOMPLETE …)을 승인하면 거절한다.
 *     정확 일치 1건이 아닌 것은 적재 대상이 아니다.
 *   · 승인 목록에 없는 FOUND 는 행 후보로만 남고 SQL 에 들어가지 않는다.
 *
 * plant_taxa 에는 도감번호(plantPilbkNo) 칸이 없다 — 행 후보 JSON 에는 sourceId 를
 * 함께 남기지만 SQL 에는 넣지 않는다(스키마를 바꾸지 않는다).
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { canonicalScientificName } from "../services/scientificName.js";
import { readNames } from "./kna-batch-normalize.mjs";

/** plant_taxa 컬럼 — `supabase/2026-09-23_plant_taxa.sql` 과 적재기 COLUMNS 와 같은 순서. */
export const TAXA_COLUMNS = ["scientific_name", "korean_name", "family", "genus",
                             "growth_form", "sunlight", "flowering_months",
                             "shpe_raw", "grw_evrnt_raw", "synced_at"];

/** normalized record → plant_taxa 행. 적재기 `toTaxonRow` 결과와 같은 칸 · 같은 의미. */
export function toTaxaRow(rec) {
  if (!rec) return null;
  return {
    scientific_name: rec.scientificName,
    korean_name: rec.koreanName,
    family: rec.family ?? null,
    genus: rec.genus ?? null,
    growth_form: rec.growthForm ?? null,
    sunlight: rec.lightCondition ?? null,
    flowering_months: rec.bloomMonths?.length ? rec.bloomMonths : null,
    shpe_raw: rec.rawSourceText?.shpe ?? null,
    grw_evrnt_raw: rec.rawSourceText?.grwEvrntDesc ?? null,
    synced_at: rec.fetchedAt ?? null
  };
}

const lit = v => {
  if (v == null) return "null";
  if (Array.isArray(v)) return v.length ? `'{${v.join(",")}}'` : "null";
  const s = String(v);
  return s === "" ? "null" : `'${s.replace(/'/g, "''")}'`;
};

/** upsert SQL — 적재기 `toSql` 과 같은 모양. 실행하지 않는다. */
export function toSql(rows) {
  if (!rows.length) return "";
  const values = rows.map(r => `  (${TAXA_COLUMNS.map(c => lit(r[c])).join(", ")})`).join(",\n");
  return `insert into public.plant_taxa\n  (${TAXA_COLUMNS.join(", ")})\nvalues\n${values}\n` +
    "on conflict (scientific_name) do update set\n" +
    TAXA_COLUMNS.filter(c => c !== "scientific_name").map(c => `      ${c} = excluded.${c}`).join(",\n") + ";\n";
}

/** 책 학명과 KNA 학명이 같은 분류군을 말하는가 — canonical 비교. 판정이 아니라 확인 신호다. */
export function bookAgreement(entry, rec) {
  const book = entry?.book?.scientific_name;
  if (!book || !rec) return null;
  const a = canonicalScientificName(book), b = rec.scientificNameCanonical || canonicalScientificName(rec.scientificName);
  return { book, kna: rec.scientificName, same: a.toLowerCase() === b.toLowerCase() };
}

/**
 * @param {object} report   kna-batch-normalize 결과
 * @param {object} [group]  docs/plant-master/<group>.json (맥락: 거래 · 책)
 * @param {string[]} [approved]
 */
export function review(report, group = null, approved = null) {
  const byQuery = new Map((group?.entries || []).map(e => [e.knaQuery || e.name, e]));
  const errors = [];
  const rows = [];
  const results = report?.results || [];

  if (approved) {
    for (const name of approved) {
      const r = results.find(x => x.query === name);
      if (!r) errors.push(`승인 '${name}' — 조회 결과에 없다`);
      else if (r.status !== "FOUND") errors.push(`승인 '${name}' — ${r.status} 라 적재 대상이 아니다 (FOUND 만)`);
    }
  }
  for (const r of results) {
    if (r.status !== "FOUND") continue;
    rows.push({ query: r.query, sourceId: r.record.sourceId,
                approved: Boolean(approved?.includes(r.query)), row: toTaxaRow(r.record) });
  }
  const approvedRows = errors.length ? [] : rows.filter(x => x.approved).map(x => x.row);
  return { errors, rows, sql: approved && !errors.length ? toSql(approvedRows) : null,
           markdown: renderReview(report, byQuery, rows) };
}

const cut = (s, n) => { const t = String(s ?? "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n) + "…" : t || "—"; };
const months = m => m?.length ? m.join(", ") + "월" : "—";

function renderReview(report, byQuery, rows) {
  const L = [];
  const results = report?.results || [];
  L.push("# KNA 일괄 조회 검토", "");
  L.push(`- 조회 시각: ${report?.generatedAt ?? "—"} · API: ${report?.api ?? "—"} · ${results.length}건`);
  L.push(`- 요약: ${Object.entries(report?.summary || {}).map(([k, v]) => `${k} ${v}`).join(" · ") || "—"}`);
  if (report?.stoppedBy) L.push(`- **인증·승인·사용량 오류로 중단** (${report.stoppedBy}) — 키 상태를 먼저 확인한다`);
  L.push("- 적재 대상은 FOUND(국명 정확 일치 1건)뿐이다. 승인은 사람이 승인 목록 파일에 국명을 적어 한다.", "");

  L.push("| # | 조회명 | 판정 | 학명 (KNA) | 과 · 속 | 생육형 | 개화 | 광조건 | 도감번호 | 확인할 것 |");
  L.push("|---|---|---|---|---|---|---|---|---|---|");
  results.forEach((r, i) => {
    const rec = r.record;
    const entry = byQuery.get(r.query);
    const checks = [];
    const agree = bookAgreement(entry, rec);
    if (agree && !agree.same) checks.push(`책 학명과 다름 (책: ${agree.book})`);
    if (agree?.same) checks.push("책 학명과 같음");
    if (rec && !rec.rawSourceText?.shpe) checks.push("형태 원문 없음");
    if (rec?.parseWarnings?.length) checks.push(`뽑기 경고 ${rec.parseWarnings.length}`);
    if (r.status === "AMBIGUOUS") checks.push(`같은 국명 ${r.matches?.length ?? "?"}건: ${(r.matches || []).map(m => m.scientificName).join(" / ")}`);
    if (r.status === "NO_MATCH" && r.candidates?.length) checks.push(`후보: ${r.candidates.map(c => c.koreanName).join(", ")}`);
    if (r.status === "INCOMPLETE" || r.status === "SKIPPED") checks.push(r.reason || "");
    if (r.error) checks.push(`${r.error.type}${r.error.code ? ` ${r.error.code} ${r.error.codeName || ""}` : ""}${r.error.httpStatus ? ` HTTP ${r.error.httpStatus}` : ""}`.trim());
    L.push(`| ${i + 1} | ${r.query} | ${r.status} | ${rec ? rec.scientificName : "—"} | ` +
           `${rec ? `${rec.family ?? "—"} · ${rec.genus ?? "—"}` : "—"} | ${rec?.growthForm ?? "—"} | ` +
           `${rec ? months(rec.bloomMonths) : "—"} | ${rec?.lightCondition ?? "—"} | ${rec?.sourceId ?? "—"} | ` +
           `${checks.filter(Boolean).join(" / ").replace(/\|/g, "\\|") || "—"} |`);
  });
  L.push("");

  const found = results.filter(r => r.status === "FOUND");
  if (found.length) {
    L.push("## FOUND 원문 (앞부분) — 뽑은 값과 대조", "");
    for (const r of found) {
      L.push(`### ${r.query} — ${r.record.scientificName}`, "");
      L.push(`- 형태: ${cut(r.record.rawSourceText?.shpe, 240)}`);
      L.push(`- 생육환경: ${cut(r.record.rawSourceText?.grwEvrntDesc, 160)}`, "");
    }
  }
  L.push(`plant_taxa 행 후보: ${rows.length}건 (승인 ${rows.filter(x => x.approved).length})`, "");
  return L.join("\n");
}

const PM_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "docs", "plant-master");

/**
 * 검토 맥락(거래 · 책) — `--group=<key>` 면 그 그룹만, 없으면 **모든 그룹 파일**을 합친다
 * (all-kna-batch.txt 로 조회한 결과를 검토할 때).
 */
export function loadGroupContext(key = "") {
  const files = key ? [`${key}.json`]
    : fs.readdirSync(PM_DIR).filter(f => f.endsWith(".json") && f !== "groups.json" && !f.startsWith("trade-names-"));
  const entries = [];
  for (const f of files) {
    const p = path.join(PM_DIR, f);
    if (!fs.existsSync(p)) continue;
    const d = JSON.parse(fs.readFileSync(p, "utf8"));
    if (Array.isArray(d.entries) && d.key) entries.push(...d.entries);
  }
  return entries.length ? { entries } : null;
}

function arg(argv, name) {
  const hit = argv.find(a => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : "";
}

function main(argv) {
  const resultFile = arg(argv, "result");
  if (!resultFile) { console.error("✗ --result=<일괄 조회 결과 JSON> 이 필요합니다."); process.exit(1); }
  const groupName = arg(argv, "group");
  const approveFile = arg(argv, "approve");
  const report = JSON.parse(fs.readFileSync(resultFile, "utf8"));
  const group = loadGroupContext(groupName);
  const approved = approveFile ? readNames(fs.readFileSync(approveFile, "utf8")) : null;

  const out = review(report, group, approved);
  if (out.errors.length) {
    console.error(`✗ 승인 목록 오류 ${out.errors.length}건 — SQL 을 만들지 않았다`);
    for (const e of out.errors) console.error("  · " + e);
  }
  const base = resultFile.replace(/\.json$/i, "");
  fs.writeFileSync(`${base}-review.md`, out.markdown, "utf8");
  fs.writeFileSync(`${base}-taxa-rows.json`, JSON.stringify(out.rows, null, 2) + "\n", "utf8");
  console.log(`✓ ${base}-review.md`);
  console.log(`✓ ${base}-taxa-rows.json  (행 후보 ${out.rows.length} · 승인 ${out.rows.filter(x => x.approved).length})`);
  if (out.sql) { fs.writeFileSync(`${base}-approved.sql`, out.sql, "utf8"); console.log(`✓ ${base}-approved.sql  — 실행하지 않았다. SQL Editor 에서 검토 후 실행`); }
  else if (approved && !out.errors.length) console.log("  승인된 FOUND 가 없어 SQL 을 만들지 않았다");
  process.exit(out.errors.length ? 1 : 0);
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) main(process.argv.slice(2));
