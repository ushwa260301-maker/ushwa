#!/usr/bin/env node
/**
 * Plant Master 그룹 리스트 회귀 테스트 — 생성기 검증 규칙과 실제 초화 데이터.
 *
 *   node species-catalog/tests/plant-master-list.mjs
 *
 * 네트워크 · DB 를 쓰지 않는다.
 *
 *   ① 실제 chohwa.json 이 검증을 통과하고, 생성물이 JSON 과 일치한다
 *   ② 거래 품명이 빠지거나 두 번 들어가면 잡는다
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
const TRADE = read("trade-names-2026-09-30.json");
const clone = o => JSON.parse(JSON.stringify(o));

// ============================================================
section("1. 실제 초화 데이터");
// ============================================================
{
  check("검증 통과", B.validate(DATA, TRADE), []);
  check("거래 품명 80개", TRADE.rows.length, 80);
  const { errors, files } = B.build();
  check("build 오류 없음", errors, []);
  for (const [name, body] of Object.entries(files)) {
    check(`${name} 가 JSON 과 일치 (생성 후 손대지 않음)`, fs.readFileSync(path.join(B.DIR, name), "utf8"), body);
  }
  const batch = B.batchNames(DATA);
  check("조회 파일 — QUERY · RETRY 만", DATA.entries.filter(e => batch.includes(e.knaQuery))
    .every(e => e.status === "QUERY" || e.status === "RETRY"), true);
  check("조회 파일에 등록된 종(구절초·금계국)은 없다", batch.some(n => n === "구절초" || n === "금계국"), false);
  check("조회 파일에 사람 검토 이름은 없다", batch.includes("숙근코스모스") || batch.includes("흰부처꽃"), false);
  check("후보 수집 파일은 HUMAN 의 거래 품명", B.candidateNames(DATA).includes("숙근코스모스"), true);
  check("교목은 초화 항목에 없다",
        DATA.entries.some(e => (DATA.other_groups["교목 (Phase 2)"] || []).includes(e.name)), false);
}

// ============================================================
section("2. 거래 품명 누락 · 중복");
// ============================================================
{
  const d = clone(DATA);
  d.other_groups["불명"] = d.other_groups["불명"].filter(n => n !== "난");
  check("빠진 품명을 잡는다", B.validate(d, TRADE).some(e => e.includes("'난' 이 어디에도 없다")), true);

  const d2 = clone(DATA);
  d2.other_groups["관목"].push("라벤더");
  check("두 곳에 들어간 품명을 잡는다", B.validate(d2, TRADE).some(e => e.includes("'라벤더' 이 두 곳에")), true);

  const d3 = clone(DATA);
  d3.other_groups["관목"].push("없는품명");
  check("원본에 없는 품명을 잡는다", B.validate(d3, TRADE).some(e => e.includes("거래 원본에 없는 품명 '없는품명'")), true);
}

// ============================================================
section("3. 거래 수치");
// ============================================================
{
  const d = clone(DATA);
  d.entries.find(e => e.name === "라벤더").trade[0].qty = 90;
  check("옮겨 적다 틀린 수량을 잡는다", B.validate(d, TRADE).some(e => e.includes("'라벤더' 수치가 원본과 다르다")), true);
  const d2 = clone(DATA);
  d2.entries.find(e => e.name === "라벤더").sources = ["mvp"];
  check("거래가 있는데 출처에 거래가 없으면 잡는다",
        B.validate(d2, TRADE).some(e => e.includes("sources 에 trade 가 없다")), true);
}

// ============================================================
section("4. 조회명 규칙");
// ============================================================
{
  const d = clone(DATA);
  d.entries.find(e => e.name === "숙근코스모스").knaQuery = "숙근코스모스";
  check("HUMAN 에 조회명이 있으면 잡는다", B.validate(d, TRADE).some(e => e.includes("HUMAN 인데 knaQuery 가 있다")), true);
  const d2 = clone(DATA);
  d2.entries.find(e => e.name === "금꿩의다리").knaQuery = null;
  check("QUERY 에 조회명이 없으면 잡는다", B.validate(d2, TRADE).some(e => e.includes("QUERY 인데 knaQuery 가 없다")), true);
  const d3 = clone(DATA);
  delete d3.entries.find(e => e.name === "구절초").taxa;
  check("REGISTERED 에 taxa 가 없으면 잡는다", B.validate(d3, TRADE).some(e => e.includes("REGISTERED 인데 taxa 가 없다")), true);
  const d4 = clone(DATA);
  d4.entries.push(clone(d4.entries[0]));
  check("항목 이름 중복을 잡는다", B.validate(d4, TRADE).some(e => e.includes("항목 이름 중복: 구절초")), true);
  const d5 = clone(DATA);
  d5.entries[0].status = "DONE";
  check("모르는 상태를 잡는다", B.validate(d5, TRADE).some(e => e.includes("모르는 status DONE")), true);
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
console.log("\n" + "=".repeat(52));
console.log(`통과 ${pass} · 실패 ${fail}`);
if (fail) { console.log("\n실패 항목:"); for (const l of failed) console.log("  ✗ " + l); }
console.log("=".repeat(52));
process.exit(fail ? 1 : 0);
