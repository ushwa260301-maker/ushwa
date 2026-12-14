#!/usr/bin/env node
/**
 * Plant Master 그룹 리스트 생성기 — `docs/plant-master/*.json` → 목록 · 조회 파일.
 *
 *   node species-catalog/tests/build-plant-master-list.mjs            # 생성
 *   node species-catalog/tests/build-plant-master-list.mjs --check    # 생성물이 최신인지만 확인
 *
 * ## 기준 데이터
 *
 *   groups.json          **분류의 유일한 기준** — 거래 품명 하나하나와 거래 밖 이름(책 ·
 *                        MVP · 계획)이 어느 식물군인가. 분류를 여기에만 적는다.
 *   <key>.json           그룹 하나의 항목 (chohwa.json · jipi-grass.json …)
 *   trade-names-*.json   거래 품명 원본 (건수 · 수량)
 *
 * 사람이 읽는 목록(md) · KNA 조회 파일 · 근거 SQL 은 여기서 **만들어진다** — 손으로
 * 고치지 않는다. 두 군데를 손으로 고치면 갈라진다.
 *
 * ## 검증 (하나라도 어긋나면 만들지 않는다)
 *
 *   · groups.json 에 거래 품명이 **모두 · 한 번씩** 있다. 빠진 품명은 리스트에서 조용히
 *     사라진 것이고, 두 그룹에 들어간 품명은 두 식물로 세어진다.
 *   · 그룹 파일의 항목은 groups.json 이 그 그룹으로 분류한 품명과 **정확히** 맞는다 —
 *     빠진 품명도, 다른 그룹의 품명도 없다. 거래가 없는 항목은 groups.extra 에 있다.
 *   · 항목의 거래 건수·수량은 원본과 같다 — 옮겨 적다 틀리지 않게.
 *   · 조회할 국명(knaQuery)은 QUERY · RETRY · REGISTERED 에 반드시 있고, HUMAN · HOLD 에는
 *     없다 — 사람이 정하기 전의 이름을 조회 파일에 넣지 않는다. PHASE2(교목 등)는 이름
 *     형태를 기록해 둘 수 있지만 조회 파일에는 들어가지 않는다.
 *   · REGISTERED 는 plant_taxa 값(taxa)을 갖는다.
 *
 * DB 와 네트워크를 쓰지 않는다.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const DIR = path.join(HERE, "..", "docs", "plant-master");
export const TRADE_FILE = "trade-names-2026-09-30.json";

export const STATUS_ORDER = ["REGISTERED", "RETRY", "QUERY", "HUMAN", "HOLD", "PHASE2"];
const NEEDS_QUERY = new Set(["REGISTERED", "RETRY", "QUERY"]);
/** 조회명을 가지면 안 되는 상태 — 사람이 정하기 전이거나 무엇인지 모른다. PHASE2 는 둘 다 허용. */
const NO_QUERY = new Set(["HUMAN", "HOLD"]);

const SOURCE_LABEL = { trade: "거래", mvp: "MVP", book: "책", plan: "계획", plant_taxa: "plant_taxa" };

/** groups.json 자체 — 거래 품명이 모두 한 번씩, 알려진 그룹으로. */
export function validateGroups(groups, trade) {
  const errors = [];
  const known = new Set(Object.keys(groups?.groups || {}));
  const tradeNames = new Set((trade?.rows || []).map(r => r.name));
  for (const [name, key] of Object.entries(groups?.trade || {})) {
    if (!tradeNames.has(name)) errors.push(`groups.trade: 거래 원본에 없는 품명 '${name}'`);
    if (!known.has(key)) errors.push(`groups.trade['${name}']: 모르는 그룹 ${key}`);
  }
  for (const name of tradeNames) {
    if (!(name in (groups?.trade || {}))) errors.push(`거래 품명 '${name}' 이 groups.json 에 없다`);
  }
  for (const [name, x] of Object.entries(groups?.extra || {})) {
    if (!known.has(x?.group)) errors.push(`groups.extra['${name}']: 모르는 그룹 ${x?.group}`);
    if (tradeNames.has(name)) errors.push(`groups.extra['${name}']: 거래 품명은 groups.trade 에 둔다`);
  }
  return errors;
}

/** 그룹 파일 하나 — groups.json 의 분류와 정확히 맞는가. @returns {string[]} */
export function validate(data, trade, groups) {
  const errors = [];
  const key = data?.key;
  const tradeRows = new Map((trade?.rows || []).map(r => [r.name, r]));
  if (!groups?.groups?.[key]) errors.push(`그룹 키 '${key}' 가 groups.json 에 없다`);

  const covered = new Map();    // 이 그룹이 다룬 거래 품명 → 항목
  const names = new Set();
  for (const e of data.entries || []) {
    const at = `${key}['${e.name}']`;
    if (!e.name) { errors.push(`${key}: 이름 없는 항목`); continue; }
    if (names.has(e.name)) errors.push(`${key}: 항목 이름 중복: ${e.name}`);
    names.add(e.name);
    if (!STATUS_ORDER.includes(e.status)) errors.push(`${at}: 모르는 status ${e.status}`);
    const hasQuery = typeof e.knaQuery === "string" && e.knaQuery.trim() !== "";
    if (NEEDS_QUERY.has(e.status) && !hasQuery) errors.push(`${at}: ${e.status} 인데 knaQuery 가 없다`);
    if (NO_QUERY.has(e.status) && e.knaQuery != null) errors.push(`${at}: ${e.status} 인데 knaQuery 가 있다`);
    if (e.status === "REGISTERED" && !e.taxa) errors.push(`${at}: REGISTERED 인데 taxa 가 없다`);
    if (!Array.isArray(e.sources) || !e.sources.length) errors.push(`${at}: sources 가 없다`);

    for (const t of e.trade || []) {
      const src = tradeRows.get(t.name);
      if (!src) { errors.push(`${at}: 거래 원본에 없는 품명 '${t.name}'`); continue; }
      if (src.cases !== t.cases || src.qty !== t.qty) {
        errors.push(`${at}: '${t.name}' 수치가 원본과 다르다 (${t.cases}/${t.qty} ≠ ${src.cases}/${src.qty})`);
      }
      const g = groups?.trade?.[t.name];
      if (g !== key) errors.push(`${at}: '${t.name}' 은 groups.json 에서 ${g ?? "분류 없음"} 이다 (이 파일은 ${key})`);
      if (covered.has(t.name)) errors.push(`${key}: 거래 품명 '${t.name}' 이 두 항목에 있다: ${covered.get(t.name)} · ${e.name}`);
      else covered.set(t.name, e.name);
    }
    if ((e.trade || []).length && !e.sources?.includes("trade")) errors.push(`${at}: 거래가 있는데 sources 에 trade 가 없다`);
    if (!(e.trade || []).length) {
      const x = groups?.extra?.[e.name];
      if (!x) errors.push(`${at}: 거래가 없는 항목은 groups.extra 에 있어야 한다`);
      else if (x.group !== key) errors.push(`${at}: groups.extra 에서 ${x.group} 이다 (이 파일은 ${key})`);
    }
  }

  for (const [name, g] of Object.entries(groups?.trade || {})) {
    if (g === key && !covered.has(name)) errors.push(`${key}: groups.json 이 이 그룹으로 분류한 '${name}' 이 항목에 없다`);
  }
  for (const [name, x] of Object.entries(groups?.extra || {})) {
    if (x.group === key && !names.has(name)) errors.push(`${key}: groups.extra 의 '${name}' 이 항목에 없다`);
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
 * 사람 검토용 후보 수집 — HUMAN 항목의 **거래 품명 그대로**(거래가 없으면 항목 이름).
 * 조회해도 정확 일치가 아니면 채택되지 않고 KNA 후보 목록만 남는다 — 그 목록이
 * 사람이 국명을 정할 재료다.
 */
export function candidateNames(data) {
  return sortEntries(data.entries).filter(e => e.status === "HUMAN")
    .flatMap(e => (e.trade || []).length ? e.trade.map(t => t.name) : [e.name]);
}

/** 이 그룹이 다루는 이름 전부 — 조회명 · 이름 · 거래 품명. 근거 SQL 이 묻는 대상이다. */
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
export function evidenceSql(data, key = data.key) {
  const names = evidenceNames(data);
  return [
    `-- Plant Master ${data.group} — 근거 확인 (읽기 전용, ${key}.json 에서 생성)`,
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

export function renderMarkdown(data, trade, groups) {
  const key = data.key;
  const entries = sortEntries(data.entries);
  const count = s => entries.filter(e => e.status === s).length;
  const L = [];
  L.push(`# ${data.title}`, "");
  L.push(`> 이 파일은 \`${key}.json\` · \`groups.json\` 에서 만들어진다 — 손으로 고치지 말고 JSON 을 고친 뒤`,
         "> `node species-catalog/tests/build-plant-master-list.mjs` 를 실행한다.", "");
  L.push(`**${entries.length}종** — ` + STATUS_ORDER.map(s => `${s} ${count(s)}`).join(" · "), "");
  L.push(`> ${groups.judgment}`, "");

  L.push("## 상태", "");
  for (const s of STATUS_ORDER) L.push(`- **${s}** — ${groups.status_legend[s]}`);
  L.push("");

  L.push("## 목록", "");
  L.push("| 상태 | 이름 | KNA 조회명 | 거래(건/수량) | 출처 | 이름 유형 | 근거 · 비고 |");
  L.push("|---|---|---|---|---|---|---|");
  for (const e of entries) {
    const t = (e.trade || []).map(x => `${x.name} ${x.cases}/${x.qty}`).join(", ") || "—";
    const notes = [];
    if (e.taxa) notes.push(`plant_taxa: ${e.taxa.scientific_name} · ${e.taxa.family} · ${e.taxa.genus}` +
                           (e.taxa.rawText ? " · 원문 있음" : " · 원문 없음") +
                           (e.taxa.unreproduced?.length ? ` · 재현 안 됨: ${e.taxa.unreproduced.join("; ")}` : ""));
    if (e.book) notes.push(`책: ${e.book.scientific_name} · ${e.book.light} · ` +
                           `${e.book.flowering ? `${e.book.flowering[0]}~${e.book.flowering[1]}월` : "개화 —"} · ${e.book.height}`);
    if (e.note) notes.push(e.note);
    L.push(`| ${e.status} | ${cell(e.name)} | ${cell(e.knaQuery ?? "—")} | ${cell(t)} | ` +
           `${cell(e.sources.map(s => SOURCE_LABEL[s] || s).join(", "))} | ${cell(e.nameType)} | ${cell(notes.join(" / ") || "—")} |`);
  }
  L.push("");

  L.push("## KNA 일괄 조회", "");
  L.push(`정확 일치 조회 대상(\`${key}-kna-batch.txt\`): ` + (batchNames(data).join(", ") || "—"), "");
  L.push(`사람 검토용 후보 수집(\`${key}-kna-candidates.txt\`, 거래 품명 그대로): ` + (candidateNames(data).join(", ") || "—"), "");

  L.push("## 다른 그룹으로 본 거래 품명 (예상, groups.json)", "");
  for (const g of groups.order) {
    if (g === key) continue;
    const list = Object.entries(groups.trade).filter(([, v]) => v === g).map(([n]) => n);
    if (list.length) L.push(`- **${groups.groups[g]}** (${list.length}): ${list.join(", ")}`);
  }
  const extraElsewhere = Object.entries(groups.extra).filter(([, x]) => x.group !== key);
  if (extraElsewhere.length) {
    L.push("", "- 거래 밖 이름(책 · MVP · 계획) 중 다른 그룹: " +
           extraElsewhere.map(([n, x]) => `${n}(${groups.groups[x.group]}, ${SOURCE_LABEL[x.source] || x.source})`).join(", "));
  }
  L.push("");

  L.push("## 근거", "");
  for (const [k, v] of Object.entries(data.basis || {})) L.push(`- **${k}** — ${v}`);
  if (trade?.caveat) L.push(`- **거래 수치 주의** — ${trade.caveat}`);
  L.push("");
  return L.join("\n");
}

const readJson = f => JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8"));

/** 그룹 파일 목록 — `key` 를 가진 JSON. groups.json · 거래 원본은 빼고. */
export function groupFiles() {
  return fs.readdirSync(DIR).filter(f => f.endsWith(".json") && f !== "groups.json" && !f.startsWith("trade-names-"))
    .filter(f => readJson(f).key === f.replace(/\.json$/, "")).sort();
}

/**
 * 모든 그룹을 합친 조회 파일 — groups.order 순서, 이름 중복은 한 번만.
 * 키가 복구되면 명령 한 번으로 전 그룹을 조회한다.
 */
export function combined(datas, groups, pick) {
  const out = [];
  for (const key of groups.order) {
    const d = datas.find(x => x.key === key);
    if (!d) continue;
    for (const n of pick(d)) if (!out.includes(n)) out.push(n);
  }
  return out;
}

export function build() {
  const trade = readJson(TRADE_FILE);
  const groups = readJson("groups.json");
  const errors = validateGroups(groups, trade);
  const files = {};
  const datas = [];
  for (const f of groupFiles()) {
    const data = readJson(f);
    const errs = validate(data, trade, groups);
    errors.push(...errs);
    if (errs.length) continue;
    const key = data.key;
    datas.push(data);
    files[`${key}-list.md`] = renderMarkdown(data, trade, groups);
    files[`${key}-kna-batch.txt`] = batchNames(data).join("\n") + "\n";
    files[`${key}-kna-candidates.txt`] = candidateNames(data).join("\n") + "\n";
    files[`${key}-evidence.sql`] = evidenceSql(data, key);
  }
  files["all-kna-batch.txt"] = combined(datas, groups, batchNames).join("\n") + "\n";
  files["all-kna-candidates.txt"] = combined(datas, groups, candidateNames).join("\n") + "\n";
  return { errors, files: errors.length ? {} : files };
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
