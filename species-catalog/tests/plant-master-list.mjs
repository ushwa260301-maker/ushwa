#!/usr/bin/env node
/**
 * Plant Master 그룹 리스트 회귀 테스트 — 생성기 검증 규칙과 실제 그룹 데이터.
 *
 *   node species-catalog/tests/plant-master-list.mjs
 *
 * 네트워크 · DB 를 쓰지 않는다.
 *
 *   ① 실제 그룹 파일(초화 · 지피·그라스)과 groups.json 이 검증을 통과하고, 생성물이 일치한다
 *   ② 거래 품명이 분류에서 빠지거나, 그룹 파일이 분류와 어긋나면 잡는다
 *   ③ 거래 수치를 잘못 옮기면 잡는다
 *   ④ 사람이 정하기 전의 이름(HUMAN · HOLD)은 조회 파일에 들어가지 않는다
 */

import fs from "node:fs";
import path from "node:path";
import * as B from "./build-plant-master-list.mjs";

let pass = 0, fail = 0; const failed = [];
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  ok ? pass++ : (fail++, failed.push(label));
  console.log(`${ok ? "✓" : "✗"} ${label}` +
              (ok ? "" : `\n    기대: ${JSON.stringify(expected)}\n    실제: ${JSON.stringify(actual)}`));
}
function section(t) { console.log(`\n── ${t} ${"─".repeat(Math.max(0, 48 - t.length))}`); }

const read = f => JSON.parse(fs.readFileSync(path.join(B.DIR, f), "utf8"));
const DATA = read("chohwa.json");
const JIPI = read("jipi-grass.json");
const GWANMOK = read("gwanmok.json");
const GROUPS = read("groups.json");
const TRADE = read(B.TRADE_FILE);
const clone = o => JSON.parse(JSON.stringify(o));
const errs = (d, g = GROUPS) => B.validate(d, TRADE, g);

// ============================================================
section("1. 실제 그룹 데이터");
// ============================================================
{
  check("groups.json 검증 통과", B.validateGroups(GROUPS, TRADE), []);
  check("초화 검증 통과", errs(DATA), []);
  check("지피·그라스 검증 통과", errs(JIPI), []);
  check("거래 품명 80개", TRADE.rows.length, 80);
  check("groups.json 이 80개 모두 분류", Object.keys(GROUPS.trade).length, 80);
  check("그룹 파일 목록", B.groupFiles(),
        ["chohwa.json", "deonggul.json", "gwanmok.json", "gyomok.json", "jipi-grass.json", "silnae.json", "unknown.json"]);
  const listed = B.groupFiles().flatMap(f => read(f).entries.flatMap(e => (e.trade || []).map(t => t.name)));
  check("거래 품명 80개가 리스트 전체에서 정확히 한 번씩", [listed.length, new Set(listed).size], [80, 80]);
  const GYOMOK = read("gyomok.json");
  check("교목은 모두 PHASE2", GYOMOK.entries.every(e => e.status === "PHASE2"), true);
  check("PHASE2 는 조회 파일 밖 (조회명이 있어도)", B.batchNames(GYOMOK), []);
  check("PHASE2 는 조회명을 가질 수 있다", errs(GYOMOK), []);
  const { errors, files } = B.build();
  check("build 오류 없음", errors, []);
  check("그룹마다 생성물 4개 + 합친 조회 파일 2개", Object.keys(files).length, B.groupFiles().length * 4 + 2);
  const all = files["all-kna-batch.txt"].trim().split("\n");
  const perGroup = GROUPS.order.flatMap(k => B.groupFiles().includes(`${k}.json`) ? B.batchNames(read(`${k}.json`)) : []);
  check("합친 조회 파일 = 그룹 조회 파일을 groups.order 순으로 이은 것", all, perGroup);
  check("합친 조회 파일에 중복 없음", all.length, new Set(all).size);
  check("합친 조회 24종", all.length, 24);
  for (const [name, body] of Object.entries(files)) {
    check(`${name} 가 JSON 과 일치 (생성 후 손대지 않음)`, fs.readFileSync(path.join(B.DIR, name), "utf8"), body);
  }
  check("관목 검증 통과", errs(GWANMOK), []);
  for (const [label, d] of [["초화", DATA], ["지피·그라스", JIPI], ["관목", GWANMOK]]) {
    const batch = B.batchNames(d);
    check(`${label} 조회 파일 — QUERY · RETRY 만`, d.entries.filter(e => batch.includes(e.knaQuery))
      .every(e => e.status === "QUERY" || e.status === "RETRY"), true);
    check(`${label} 조회 파일에 등록된 종은 없다`,
          d.entries.filter(e => e.status === "REGISTERED").some(e => batch.includes(e.knaQuery)), false);
  }
  check("초화 조회 파일에 사람 검토 이름은 없다", B.batchNames(DATA).some(n => ["숙근코스모스", "흰부처꽃"].includes(n)), false);
  check("지피·그라스 조회 파일에 품종명은 없다",
        B.batchNames(JIPI).some(n => ["스크령하멜른", "파니쿰 헤비메탈", "모닝라이트"].includes(n)), false);
  check("후보 수집 — 거래 품명 그대로", B.candidateNames(JIPI).includes("스크령하멜른"), true);
  check("후보 수집 — 거래가 없는 HUMAN 은 이름으로", B.candidateNames(JIPI).includes("핑크뮬리"), true);
  check("관목 조회 파일 — 수국·불두화·백당수국·갯버들", B.batchNames(GWANMOK), ["수국", "불두화", "백당수국", "갯버들"]);
  // 2026-12-14 근거 SQL: plant_images 국명 정확 일치가 확인된 이름만 HUMAN/HOLD → QUERY 로 옮겼다.
  const entryOf = (d, n) => d.entries.find(e => e.name === n);
  check("무늬창포 — plant_images 일치로 QUERY (조회명 = 거래 품명)",
        [entryOf(DATA, "무늬창포").status, entryOf(DATA, "무늬창포").knaQuery], ["QUERY", "무늬창포"]);
  check("백당수국 — plant_images 일치로 QUERY (조회명 = 거래 품명)",
        [entryOf(GWANMOK, "백당수국").status, entryOf(GWANMOK, "백당수국").knaQuery], ["QUERY", "백당수국"]);
  check("무늬창포는 사람 검토 후보에서 빠진다", B.candidateNames(DATA).includes("무늬창포"), false);
  check("관목 줄임 이름(사철·눈향)은 조회 파일 밖", B.batchNames(GWANMOK).some(n => ["사철", "눈향", "사철나무", "눈향나무"].includes(n)), false);
  check("산수국은 거래 밖 MVP 로 관목", GROUPS.extra["산수국"], { group: "gwanmok", source: "mvp" });
  check("원문 없는 Batch 1 행은 rawText false",
        GWANMOK.entries.filter(e => ["무궁화", "진달래", "회양목", "영춘화", "개나리"].includes(e.name)).every(e => e.taxa.rawText === false), true);
  // plant_taxa 2026-09-30 SELECT 의 15행 — REGISTERED 는 이 목록과 정확히 같아야 한다.
  // DB 가 바뀌면(적재 · 삭제) 이 목록과 그룹 파일을 함께 고친다.
  const TAXA_2026_09_30 = ["감둥사초", "개나리", "구절초", "금계국", "남천", "능소화", "띠", "맥문동",
                           "무궁화", "산수국", "수호초", "영춘화", "진달래", "철쭉", "회양목"];
  const registered = B.groupFiles().flatMap(f => read(f).entries.filter(e => e.status === "REGISTERED").map(e => e.name));
  check("REGISTERED = plant_taxa 15행 (빠짐도 남음도 없음)",
        registered.slice().sort((a, b) => a.localeCompare(b, "ko")), TAXA_2026_09_30);
  check("교목은 초화 항목에 없다",
        DATA.entries.some(e => (e.trade || []).some(t => GROUPS.trade[t.name] === "gyomok")), false);
}

// ============================================================
section("2. 분류 누락 · 그룹 파일과 분류의 어긋남");
// ============================================================
{
  const g = clone(GROUPS); delete g.trade["난"];
  check("groups.json 에서 빠진 품명을 잡는다",
        B.validateGroups(g, TRADE).some(e => e.includes("'난' 이 groups.json 에 없다")), true);

  const g2 = clone(GROUPS); g2.trade["라벤더"] = "gwanmok";
  check("분류가 바뀌면 초화 파일의 항목을 잡는다",
        errs(DATA, g2).some(e => e.includes("'라벤더' 은 groups.json 에서 gwanmok")), true);

  const g3 = clone(GROUPS); g3.trade["철쭉"] = "chohwa";
  check("초화로 분류됐는데 항목이 없으면 잡는다",
        errs(DATA, g3).some(e => e.includes("'철쭉' 이 항목에 없다")), true);

  const g4 = clone(GROUPS); g4.trade["없는품명"] = "chohwa";
  check("원본에 없는 품명을 잡는다",
        B.validateGroups(g4, TRADE).some(e => e.includes("거래 원본에 없는 품명 '없는품명'")), true);

  const g5 = clone(GROUPS); g5.trade["맥문동"] = "모르는그룹";
  check("모르는 그룹을 잡는다", B.validateGroups(g5, TRADE).some(e => e.includes("모르는 그룹 모르는그룹")), true);

  const d = clone(DATA);
  d.entries.find(e => e.name === "로즈마리").trade.push({ name: "라벤더", cases: 9, qty: 9 });
  check("한 품명이 두 항목에 있으면 잡는다", errs(d).some(e => e.includes("'라벤더' 이 두 항목에")), true);

  const d2 = clone(DATA);
  d2.entries.push({ name: "TEST-책", knaQuery: "TEST-책", status: "QUERY", sources: ["book"], trade: [] });
  check("거래 없는 항목이 groups.extra 에 없으면 잡는다",
        errs(d2).some(e => e.includes("groups.extra 에 있어야 한다")), true);

  const g6 = clone(GROUPS); g6.extra["갈대"].group = "chohwa";
  check("extra 분류가 다른 그룹이면 잡는다", errs(JIPI, g6).some(e => e.includes("'갈대'") && e.includes("chohwa")), true);
  check("extra 에 있는데 항목이 없으면 잡는다", errs(DATA, g6).some(e => e.includes("groups.extra 의 '갈대' 이 항목에 없다")), true);

  const g7 = clone(GROUPS); g7.extra["맥문동"] = { group: "jipi-grass", source: "book" };
  check("거래 품명을 extra 에 두면 잡는다", B.validateGroups(g7, TRADE).some(e => e.includes("groups.trade 에 둔다")), true);
}

// ============================================================
section("3. 거래 수치");
// ============================================================
{
  const d = clone(DATA);
  d.entries.find(e => e.name === "라벤더").trade[0].qty = 90;
  check("옮겨 적다 틀린 수량을 잡는다", errs(d).some(e => e.includes("'라벤더' 수치가 원본과 다르다")), true);
  const d2 = clone(DATA);
  d2.entries.find(e => e.name === "라벤더").sources = ["mvp"];
  check("거래가 있는데 출처에 거래가 없으면 잡는다", errs(d2).some(e => e.includes("sources 에 trade 가 없다")), true);
}

// ============================================================
section("4. 조회명 규칙");
// ============================================================
{
  const d = clone(DATA);
  d.entries.find(e => e.name === "숙근코스모스").knaQuery = "숙근코스모스";
  check("HUMAN 에 조회명이 있으면 잡는다", errs(d).some(e => e.includes("HUMAN 인데 knaQuery 가 있다")), true);
  const d2 = clone(DATA);
  d2.entries.find(e => e.name === "금꿩의다리").knaQuery = null;
  check("QUERY 에 조회명이 없으면 잡는다", errs(d2).some(e => e.includes("QUERY 인데 knaQuery 가 없다")), true);
  const d3 = clone(JIPI);
  delete d3.entries.find(e => e.name === "맥문동").taxa;
  check("REGISTERED 에 taxa 가 없으면 잡는다", errs(d3).some(e => e.includes("REGISTERED 인데 taxa 가 없다")), true);
  const d4 = clone(DATA);
  d4.entries.push(clone(d4.entries[0]));
  check("항목 이름 중복을 잡는다", errs(d4).some(e => e.includes("항목 이름 중복: 구절초")), true);
  const d5 = clone(DATA);
  d5.entries[0].status = "DONE";
  check("모르는 상태를 잡는다", errs(d5).some(e => e.includes("모르는 status DONE")), true);
}

// ============================================================
section("4-1. 근거 SQL — 읽기만");
// ============================================================
{
  const sql = B.evidenceSql(DATA, "chohwa");
  const body = sql.replace(/--[^\n]*/g, "");
  check("쓰기 문장이 없다",
        /\b(insert|update|delete|upsert|merge|create|alter|drop|truncate|grant|revoke)\b/i.test(body), false);
  check("select 로 끝나는 한 문장", (body.match(/;/g) || []).length, 1);
  const names = B.evidenceNames(DATA);
  check("조회명·이름·거래 품명이 모두 들어간다",
        ["라벤더", "숙근코스모스", "클리핑 로즈마리", "거미줄바위솔(연화바위솔)", "구절초"].every(n => names.includes(n)), true);
  check("이름은 한 번씩만", names.length, new Set(names).size);
  check("작은따옴표는 SQL 안에서 겹쳐 쓴다", B.evidenceSql({ group: "t", entries: [
    { name: "a'b", knaQuery: "a'b", status: "QUERY", sources: ["mvp"], trade: [] }] }, "t").includes("'a''b'"), true);
}

// ============================================================
section("5. 정렬");
// ============================================================
{
  const order = B.sortEntries(DATA.entries).map(e => e.status);
  const firstIdx = s => order.indexOf(s);
  check("상태 순서: REGISTERED → RETRY → QUERY → HUMAN → HOLD",
        ["REGISTERED", "RETRY", "QUERY", "HUMAN", "HOLD"].map(firstIdx).every((v, i, a) => i === 0 || v > a[i - 1]), true);
  const retry = B.sortEntries(DATA.entries).filter(e => e.status === "RETRY").map(e => e.name);
  check("같은 상태 안에서는 거래 건수 순", retry, ["라벤더", "로즈마리", "솔잎금계국", "붓꽃"]);
}

// ============================================================
section("6. 검토 시트 · 승인 · SQL");
// ============================================================
{
  const R = await import("./kna-batch-review.mjs");
  const K = await import("../services/knaPlantResource.js");
  // 테스트용 상세 행 — 도감번호·학명 명명자·문장은 테스트 값이다(실측 아님).
  const rec = (no, name, sci, shpe, env) =>
    K.toNormalizedPlant({ plantPilbkNo: no, plantGnrlNm: name, plantSpecsScnm: sci,
                          familyKorNm: "TEST과", genusKorNm: "TEST속", shpe, grwEvrntDesc: env },
                        { fetchedAt: "2026-12-14T00:00:00.000Z" });
  const report = {
    generatedAt: "2026-12-14T00:00:00.000Z", api: "x", summary: { FOUND: 2, NO_MATCH: 1, AMBIGUOUS: 1 },
    results: [
      { query: "가우라", status: "FOUND", record: rec("TEST-1", "가우라", "Gaura lindheimeri Engelm. & A.Gray",
                                                    "꽃은 5~10월에 핀다. (테스트 문장)", "▶양지에서 잘 자란다 (테스트 문장)") },
      { query: "감국", status: "FOUND", record: rec("TEST-2", "감국", "Chrysanthemum TESTicum Makino",
                                                  "여러해살이풀. 꽃은 9~10월에 핀다.", null) },
      { query: "곰취", status: "NO_MATCH", reason: "NO_EXACT_NAME", candidates: [{ sourceId: "TEST-3", koreanName: "TEST곰취" }] },
      { query: "붓꽃", status: "AMBIGUOUS", matches: [{ sourceId: "TEST-4", koreanName: "붓꽃", scientificName: "Iris A" },
                                                     { sourceId: "TEST-5", koreanName: "붓꽃", scientificName: "Iris B" }] }
    ]
  };

  const row = R.toTaxaRow(report.results[0].record);
  check("plant_taxa 행 — 적재기와 같은 10칸", Object.keys(row), R.TAXA_COLUMNS);
  check("개화월 · 광조건 · 원문", [row.flowering_months, row.sunlight, row.shpe_raw.startsWith("꽃은 5~10월")],
        [[5, 6, 7, 8, 9, 10], "양지", true]);
  check("개화월이 없으면 null (빈 배열 아님)", R.toTaxaRow({ ...report.results[0].record, bloomMonths: [] }).flowering_months, null);

  const noApprove = R.review(report, DATA, null);
  check("승인 목록 없음 → SQL 없음", noApprove.sql, null);
  check("행 후보는 FOUND 만", noApprove.rows.map(r => r.query), ["가우라", "감국"]);
  check("행 후보는 승인 전", noApprove.rows.every(r => !r.approved), true);
  check("행 후보에 도감번호는 남긴다", noApprove.rows[0].sourceId, "TEST-1");

  const ok = R.review(report, DATA, ["가우라"]);
  check("승인 1건 → 오류 없음", ok.errors, []);
  check("SQL 에는 승인한 것만", [ok.sql.includes("'가우라'"), ok.sql.includes("'감국'")], [true, false]);
  check("upsert 모양", ok.sql.includes("on conflict (scientific_name) do update set"), true);
  check("SQL 에 도감번호 칸은 없다 (스키마 그대로)", /sourceId|plantPilbkNo|TEST-1/.test(ok.sql), false);

  const bad = R.review(report, DATA, ["가우라", "붓꽃", "없는이름"]);
  check("AMBIGUOUS 승인은 거절", bad.errors.some(e => e.includes("'붓꽃' — AMBIGUOUS")), true);
  check("조회 결과에 없는 이름 승인은 거절", bad.errors.some(e => e.includes("'없는이름' — 조회 결과에 없다")), true);
  check("오류가 있으면 SQL 을 만들지 않는다", bad.sql, null);

  const agreeGaura = R.bookAgreement(DATA.entries.find(e => e.name === "가우라"), report.results[0].record);
  check("책 학명과 같음 (명명자만 다름)", agreeGaura.same, true);
  const agreeGamguk = R.bookAgreement(DATA.entries.find(e => e.name === "감국"), report.results[1].record);
  check("책 학명과 다름 → 확인 신호", agreeGamguk.same, false);
  check("검토표에 '책 학명과 다름' 표시", noApprove.markdown.includes("책 학명과 다름 (책: Chrysanthemum boreale makinoi)"), true);
  check("검토표에 AMBIGUOUS 두 학명", noApprove.markdown.includes("같은 국명 2건: Iris A / Iris B"), true);
  check("검토표에 NO_MATCH 후보", noApprove.markdown.includes("후보: TEST곰취"), true);

  const stopped = R.review({ ...report, stoppedBy: "code 30" }, DATA, null);
  check("인증 중단이면 검토표 첫머리에 알린다", stopped.markdown.includes("인증·승인·사용량 오류로 중단** (code 30)"), true);

  check("작은따옴표는 SQL 안에서 겹쳐 쓴다",
        R.toSql([{ ...row, korean_name: "a'b" }]).includes("'a''b'"), true);
}

// ============================================================
section("7. 검토 맥락 — 그룹 하나 · 모든 그룹");
// ============================================================
{
  const R = await import("./kna-batch-review.mjs");
  const allCtx = R.loadGroupContext();
  const total = B.groupFiles().reduce((n, f) => n + read(f).entries.length, 0);
  check("모든 그룹 항목을 합친다", allCtx.entries.length, total);
  check("그룹 하나만", R.loadGroupContext("jipi-grass").entries.length, JIPI.entries.length);
  check("없는 그룹이면 맥락 없음", R.loadGroupContext("없는그룹"), null);
  // 합친 결과를 검토할 때도 책 학명 대조가 된다 (갈대는 지피·그라스 파일에 있다)
  const K = await import("../services/knaPlantResource.js");
  const rec = K.toNormalizedPlant({ plantPilbkNo: "TEST-9", plantGnrlNm: "갈대", plantSpecsScnm: "Phragmites TESTalis Trin.",
                                    shpe: "꽃은 8~9월에 핀다. (테스트 문장)" }, { fetchedAt: "2026-12-14T00:00:00.000Z" });
  const rv = R.review({ results: [{ query: "갈대", status: "FOUND", record: rec }], summary: { FOUND: 1 } }, allCtx, null);
  check("모든 그룹 맥락에서 책 학명 대조", rv.markdown.includes("책 학명과 다름 (책: Phragmites communis)"), true);
}

// ============================================================
console.log("\n" + "=".repeat(52));
console.log(`통과 ${pass} · 실패 ${fail}`);
if (fail) { console.log("\n실패 항목:"); for (const l of failed) console.log("  ✗ " + l); }
console.log("=".repeat(52));
process.exit(fail ? 1 : 0);
