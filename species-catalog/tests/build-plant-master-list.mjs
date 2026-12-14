#!/usr/bin/env node
/**
 * Plant Master 그룹 리스트 생성기 — `docs/plant-master/<group>.json` → 목록 · 조회 파일.
 *
 *   node species-catalog/tests/build-plant-master-list.mjs            # 생성
 *   node species-catalog/tests/build-plant-master-list.mjs --check    # 생성물이 최신인지만 확인
 *
 * 기준 데이터는 JSON 하나다. 사람이 읽는 목록(md)과 KNA 일괄 조회용 이름 파일은
 * 거기서 **만들어진다** — 손으로 고치지 않는다. 두 군데를 손으로 고치면 갈라진다.
 *
 * ## 검증 (하나라도 어긋나면 만들지 않는다)
 *
 *   · 거래 품명은 모두 **정확히 한 곳**에 있다 — 초화 항목의 trade 이거나 other_groups.
 *     빠진 품명은 리스트에서 조용히 사라진 것이고, 두 번 나온 품명은 두 식물로 세어진다.
 *   · 항목의 거래 건수·수량은 원본(trade-names-*.json)과 같다 — 옮겨 적다 틀리지 않게.
 *   · 조회할 국명(knaQuery)은 QUERY · RETRY · REGISTERED 에만 있고, HUMAN · HOLD 에는
 *     없다 — 사람이 정하기 전의 이름을 조회 파일에 넣지 않는다.
 *   · REGISTERED 는 plant_taxa 값(taxa)을 갖는다.
 *
 * DB 와 네트워크를 쓰지 않는다.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const DIR = path.join(HERE, "..", "docs", "plant-master");

export const STATUS_ORDER = ["REGISTERED", "RETRY", "QUERY", "HUMAN", "HOLD"];
const NEEDS_QUERY = new Set(["REGISTERED", "RETRY", "QUERY"]);

const SOURCE_LABEL = { trade: "거래", mvp: "MVP", book: "책", plant_taxa: "plant_taxa" };

/** @returns {string[]} 오류 목록. 비어 있으면 통과. */
export function validate(data, trade) {
  const errors = [];
  const tradeRows = new Map((trade?.rows || []).map(r => [r.name, r]));
  const seen = new Map();   // 거래 품명 → 들어간 자리
  const mark = (name, where) => {
    if (seen.has(name)) errors.push(`거래 품명 '${name}' 이 두 곳에 있다: ${seen.get(name)} · ${where}`);
    else seen.set(name, where);
  };

  const names = new Set();
  for (const e of data.entries || []) {
    const at = `entries['${e.name}']`;
    if (!e.name) { errors.push("이름 없는 항목"); continue; }
    if (names.has(e.name)) errors.push(`항목 이름 중복: ${e.name}`);
    names.add(e.name);
    if (!STATUS_ORDER.includes(e.status)) errors.push(`${at}: 모르는 status ${e.status}`);
    const hasQuery = typeof e.knaQuery === "string" && e.knaQuery.trim() !== "";
    if (NEEDS_QUERY.has(e.status) && !hasQuery) errors.push(`${at}: ${e.status} 인데 knaQuery 가 없다`);
    if (!NEEDS_QUERY.has(e.status) && e.knaQuery != null) errors.push(`${at}: ${e.status} 인데 knaQuery 가 있다`);
    if (e.status === "REGISTERED" && !e.taxa) errors.push(`${at}: REGISTERED 인데 taxa 가 없다`);
    if (!Array.isArray(e.sources) || !e.sources.length) errors.push(`${at}: sources 가 없다`);
    for (const t of e.trade || []) {
      const src = tradeRows.get(t.name);
      if (!src) { errors.push(`${at}: 거래 원본에 없는 품명 '${t.name}'`); continue; }
      if (src.cases !== t.cases || src.qty !== t.qty) {
        errors.push(`${at}: '${t.name}' 수치가 원본과 다르다 (${t.cases}/${t.qty} ≠ ${src.cases}/${src.qty})`);
      }
      mark(t.name, at);
    }
    if ((e.trade || []).length && !e.sources?.includes("trade")) errors.push(`${at}: 거래가 있는데 sources 에 trade 가 없다`);
  }

  for (const [group, list] of Object.entries(data.other_groups || {})) {
    if (!Array.isArray(list)) continue;          // note · book_not_chohwa 같은 설명 칸
    for (const name of list) {
      if (!tradeRows.has(name)) errors.push(`other_groups['${group}']: 거래 원본에 없는 품명 '${name}'`);
      mark(name, `other_groups['${group}']`);
    }
  }

  for (const name of tradeRows.keys()) {
    if (!seen.has(name)) errors.push(`거래 품명 '${name}' 이 어디에도 없다`);
  }
  return errors;
}

const tradeOf = e => (e.trade || []).reduce((a, t) => ({ cases: a.cases + t.cases, qty: a.qty + t.qty }), { cases: 0, qty: 0 });

/** 상태 순서, 같은 상태 안에서는 거래 건수 → 수량 → 이름. */
export function sortEntries(entries) {
  return entries.slice().sort((a, b) =>
    STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) ||
    tradeOf(b).cases - tradeOf(a).cases || tradeOf(b).qty - tradeOf(a).qty ||
    a.name.localeCompare(b.name, "ko"));
}

/** KNA 정확 일치 조회에 넣을 이름 — QUERY · RETRY 만. 등록된 것은 다시 묻지 않는다. */
export function batchNames(data) {
  return sortEntries(data.entries).filter(e => e.status === "QUERY" || e.status === "RETRY").map(e => e.knaQuery);
}

/**
 * 사람 검토용 후보 수집 — HUMAN 항목의 **거래 품명 그대로**. 조회해도 정확 일치가
 * 아니면 채택되지 않고 KNA 후보 목록만 남는다(그 목록이 사람이 국명을 정할 재료다).
 */
export function candidateNames(data) {
  return sortEntries(data.entries).filter(e => e.status === "HUMAN").flatMap(e => (e.trade || []).map(t => t.name));
}

/** 이 그룹이 다루는 이름 전부 — 조회명과 거래 품명. 근거 SQL 이 묻는 대상이다. */
export function evidenceNames(data) {
  const out = [];
  for (const e of sortEntries(data.entries)) {
    for (const n of [e.knaQuery, e.name, ...(e.trade || []).map(t => t.name)]) {
      if (n && !out.includes(n)) out.push(n);
    }
  }
  return out;
}

const sqlText = s => `'${String(s).replace(/'/g, "''")}'`;

/**
 * 근거 확인 SQL — **SELECT 만.** Supabase SQL Editor 에 붙여 넣거나 읽기 전용으로 돌린다.
 *
 * `plant_images.korean_name` 일치는 "KNA 자료에 그 이름이 있다"는 신호일 뿐 학명
 * 확정이 아니다 — 결과는 사람이 QUERY / HUMAN 을 다시 정하는 근거로만 쓴다.
 */
export function evidenceSql(data, group) {
  const names = evidenceNames(data);
  return [
    `-- Plant Master ${data.group} — 근거 확인 (읽기 전용, ${group}.json 에서 생성)`,
    "-- plant_images 국명 일치 = KNA 자료에 이름이 있다는 신호. 학명 확정이 아니다.",
    "with names(name, ord) as (",
    "  select * from (values",
    names.map((n, i) => `    (${sqlText(n)}, ${i + 1})`).join(",\n"),
    "  ) v(name, ord)",
    ")",
    "select n.name,",
    "       (select count(*) from public.plant_images p where p.korean_name = n.name) as images_exact,",
    "       (select string_agg(distinct p.scientific_name, ' | ') from public.plant_images p",
    "         where p.korean_name = n.name) as images_scientific_names,",
    "       exists (select 1 from public.plant_taxa t where t.korean_name = n.name) as in_plant_taxa",
    "  from names n",
    " order by n.ord;",
    ""
  ].join("\n");
}

const cell = v => String(v ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");

export function renderMarkdown(data, trade) {
  const entries = sortEntries(data.entries);
  const count = s => entries.filter(e => e.status === s).length;
  const lines = [];
  lines.push(`# ${data.title}`, "");
  lines.push("> 이 파일은 `chohwa.json` 에서 만들어진다 — 손으로 고치지 말고 JSON 을 고친 뒤",
             "> `node species-catalog/tests/build-plant-master-list.mjs` 를 실행한다.", "");
  lines.push(`**${entries.length}종** — ` + STATUS_ORDER.map(s => `${s} ${count(s)}`).join(" · "), "");
  lines.push(`> ${data.judgment}`, "");

  lines.push("## 상태", "");
  for (const s of STATUS_ORDER) lines.push(`- **${s}** — ${data.status_legend[s]}`);
  lines.push("");

  lines.push("## 목록", "");
  lines.push("| 상태 | 이름 | KNA 조회명 | 거래(건/수량) | 출처 | 이름 유형 | 근거 · 비고 |");
  lines.push("|---|---|---|---|---|---|---|");
  for (const e of entries) {
    const t = (e.trade || []).map(x => `${x.name} ${x.cases}/${x.qty}`).join(", ") || "—";
    const notes = [];
    if (e.taxa) notes.push(`plant_taxa: ${e.taxa.scientific_name} · ${e.taxa.family} · ${e.taxa.genus}` +
                           (e.taxa.rawText ? " · 원문 있음" : " · 원문 없음") +
                           (e.taxa.unreproduced?.length ? ` · 재현 안 됨: ${e.taxa.unreproduced.join("; ")}` : ""));
    if (e.book) notes.push(`책: ${e.book.scientific_name} · ${e.book.light} · ` +
                           `${e.book.flowering ? `${e.book.flowering[0]}~${e.book.flowering[1]}월` : "개화 —"} · ${e.book.height}`);
    if (e.note) notes.push(e.note);
    lines.push(`| ${e.status} | ${cell(e.name)} | ${cell(e.knaQuery ?? "—")} | ${cell(t)} | ` +
               `${cell(e.sources.map(s => SOURCE_LABEL[s] || s).join(", "))} | ${cell(e.nameType)} | ${cell(notes.join(" / ") || "—")} |`);
  }
  lines.push("");

  lines.push("## KNA 일괄 조회", "");
  lines.push("정확 일치 조회 대상(`chohwa-kna-batch.txt`): " + batchNames(data).join(", "), "");
  lines.push("사람 검토용 후보 수집(`chohwa-kna-candidates.txt`, 거래 품명 그대로): " + candidateNames(data).join(", "), "");

  lines.push("## 다른 그룹으로 본 거래 품명 (예상)", "");
  for (const [group, list] of Object.entries(data.other_groups)) {
    if (!Array.isArray(list)) continue;
    lines.push(`- **${group}** (${list.length}): ${list.join(", ")}`);
  }
  const book = data.other_groups.book_not_chohwa;
  if (book) {
    lines.push("", `- ${book.note}: ` + Object.entries(book).filter(([k]) => k !== "note")
      .map(([k, v]) => `${k} — ${v.join(", ")}`).join(" · "));
  }
  lines.push("");

  lines.push("## 근거", "");
  for (const [k, v] of Object.entries(data.basis)) lines.push(`- **${k}** — ${v}`);
  if (trade?.caveat) lines.push(`- **거래 수치 주의** — ${trade.caveat}`);
  lines.push("");
  return lines.join("\n");
}

export function build(group = "chohwa", tradeFile = "trade-names-2026-09-30.json") {
  const data = JSON.parse(fs.readFileSync(path.join(DIR, `${group}.json`), "utf8"));
  const trade = JSON.parse(fs.readFileSync(path.join(DIR, tradeFile), "utf8"));
  const errors = validate(data, trade);
  return {
    errors,
    files: errors.length ? {} : {
      [`${group}-list.md`]: renderMarkdown(data, trade),
      [`${group}-kna-batch.txt`]: batchNames(data).join("\n") + "\n",
      [`${group}-kna-candidates.txt`]: candidateNames(data).join("\n") + "\n",
      [`${group}-evidence.sql`]: evidenceSql(data, group)
    }
  };
}

function main(argv) {
  const check = argv.includes("--check");
  const { errors, files } = build();
  if (errors.length) {
    console.error(`✗ 검증 실패 ${errors.length}건 — 만들지 않았다`);
    for (const e of errors) console.error("  · " + e);
    process.exit(1);
  }
  let stale = 0;
  for (const [name, body] of Object.entries(files)) {
    const p = path.join(DIR, name);
    const cur = fs.existsSync(p) ? fs.readFileSync(p, "utf8") : null;
    if (check) {
      if (cur !== body) { stale++; console.error(`✗ ${name} 가 최신이 아니다`); }
      else console.log(`✓ ${name}`);
    } else {
      fs.writeFileSync(p, body, "utf8");
      console.log(`✓ ${name}${cur === body ? " (변경 없음)" : ""}`);
    }
  }
  if (stale) process.exit(1);
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) main(process.argv.slice(2));
