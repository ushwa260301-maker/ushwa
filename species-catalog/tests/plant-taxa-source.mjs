#!/usr/bin/env node
/**
 * 기준정보 목록·검색 회귀 테스트 (T12-4).
 *
 *   node species-catalog/tests/plant-taxa-source.mjs
 *
 * 네트워크를 쓰지 않는다 — Supabase client 를 주입한다.
 *
 * 계약
 *   ① 목록은 `plant_taxa` 를 국명순으로 읽고 limit 을 지킨다
 *   ② 국명 검색은 **정확 일치**만 — "수국" 으로 "산수국" 이 나오지 않는다
 *   ③ 학명 검색은 canonical 정확 일치 — 명명자 차이만 무시, 품종은 다른 이름
 *   ④ 읽기만 한다 — select 외의 호출이 없다
 *   ⑤ 목록 행이 그대로 상세 입력이 되고, 상세 조회가 같은 행·이미지를 찾는다
 *
 * 행의 출처
 *   산수국  DB 실측 행의 값(T12-2A)에서 원문 두 칸만 뺐다.
 *   맥문동  학명은 적재 실측(2026-09-28), 나머지 칸은 비워 둔다 — 모르는 값을
 *           채우지 않는다.
 *   TEST-*  이 테스트에서만 쓰는 행. 실측이 아니다.
 */

// plantGuideModal 은 모듈 최상위에서 DOMContentLoaded 를 건다. 순수 함수만
// 검사하므로 최소한의 document 만 세워 둔다 (plant-detail-source.mjs 와 같다).
globalThis.document = {
  addEventListener() {},
  getElementById() { return null; },
  querySelectorAll() { return []; }
};
globalThis.location = { search: "" };

const T = await import("../js/plantTaxaSource.js");
const { taxaMeta, toDetailView } = await import("../js/plantGuideModal.js");
const { fetchDetail, mergeDetail, TAXA_TABLE } = await import("../js/plantDetailSource.js");

let pass = 0, fail = 0; const failed = [];
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  ok ? pass++ : (fail++, failed.push(label));
  console.log(`${ok ? "✓" : "✗"} ${label}` +
              (ok ? "" : `\n    기대: ${JSON.stringify(expected)}\n    실제: ${JSON.stringify(actual)}`));
}
function section(t) { console.log(`\n── ${t} ${"─".repeat(Math.max(0, 48 - t.length))}`); }

/**
 * Supabase client 흉내 — 코드가 쓰는 경로만 지원한다.
 *   select → order → limit · select → eq → limit · select → like
 * 부른 순서를 `calls` 에 남긴다. 쓰기 메서드는 없다 — 부르면 TypeError 로 드러난다.
 */
function fakeClient(tables) {
  const calls = [];
  return {
    calls,
    from(table) {
      return {
        select(columns) {
          const rows = () => tables[table];
          const answer = (filter, { sortBy, limit } = {}) => {
            const v = rows();
            if (v instanceof Error) return Promise.resolve({ data: null, error: v });
            let out = (v || []).filter(filter);
            if (sortBy) out = out.slice().sort((a, b) => String(a[sortBy]).localeCompare(String(b[sortBy])));
            if (Number.isInteger(limit)) out = out.slice(0, limit);
            return Promise.resolve({ data: out, error: null });
          };
          const log = x => calls.push({ table, columns, ...x });
          return {
            order(column, opts) {
              log({ op: "order", column, ascending: opts?.ascending });
              return { limit(n) { log({ op: "limit", n }); return answer(() => true, { sortBy: column, limit: n }); } };
            },
            eq(column, value) {
              log({ op: "eq", column, value });
              return { limit(n) { log({ op: "limit", n });
                                  return answer(r => String(r[column] ?? "") === String(value), { limit: n }); } };
            },
            like(column, pattern) {
              log({ op: "like", column, pattern });
              const prefix = String(pattern).replace(/%$/, "");
              return answer(r => String(r[column] || "").startsWith(prefix));
            }
          };
        }
      };
    }
  };
}

const SANSUGUK = {
  scientific_name: "Hydrangea serrata (Thunb.) Ser.", korean_name: "산수국",
  family: "범의귀과", genus: "수국속", growth_form: "낙엽 활엽 관목",
  sunlight: null, flowering_months: [7, 8]
};
const MAEKMUNDONG = {
  scientific_name: "Liriope muscari (Decne.) L.H.Bailey", korean_name: "맥문동",
  family: null, genus: null, growth_form: null, sunlight: null, flowering_months: null
};
// 테스트 전용 — 같은 속의 품종, 이름만 비슷한 행
const TEST_CULTIVAR = {
  scientific_name: "Hydrangea serrata 'TEST-Cultivar'", korean_name: "TEST-산수국품종",
  family: null, genus: null, growth_form: null, sunlight: null, flowering_months: null
};
const TEST_SUGUK = {
  scientific_name: "Hydrangea test-macrophylla", korean_name: "수국",
  family: null, genus: null, growth_form: null, sunlight: null, flowering_months: null
};

const ROWS = [MAEKMUNDONG, TEST_CULTIVAR, SANSUGUK, TEST_SUGUK];

// ============================================================
section("1. 목록 — 국명순 · limit · 읽기만");
// ============================================================
{
  const c = fakeClient({ [TAXA_TABLE]: ROWS });
  const r = await T.listTaxa(c);
  check("plant_taxa 를 읽는다", c.calls[0].table, "plant_taxa");
  check("목록 컬럼 — 원문 두 칸은 받지 않는다", c.calls[0].columns, T.LIST_COLUMNS);
  check("국명으로 정렬을 요청한다", c.calls.find(x => x.op === "order"),
        { table: "plant_taxa", columns: T.LIST_COLUMNS, op: "order", column: "korean_name", ascending: true });
  check("기본 limit", c.calls.find(x => x.op === "limit").n, T.DEFAULT_LIMIT);
  check("전체 4건, 가나다순", r.rows.map(x => x.korean_name),
        ["맥문동", "산수국", "수국", "TEST-산수국품종"].sort((a, b) => a.localeCompare(b, "ko")));
  check("오류 없음", r.error, "");
  check("select 계열 호출만 한다", c.calls.every(x => ["order", "limit"].includes(x.op)), true);

  const c2 = fakeClient({ [TAXA_TABLE]: ROWS });
  const r2 = await T.listTaxa(c2, { limit: 2 });
  check("limit 2 → 2건", r2.rows.length, 2);
  const c3 = fakeClient({ [TAXA_TABLE]: ROWS });
  await T.listTaxa(c3, { limit: 100000 });
  check("limit 상한", c3.calls.find(x => x.op === "limit").n, T.MAX_LIMIT);

  check("client 가 없으면 빈 목록", await T.listTaxa(null), { rows: [], error: "" });

  const missing = Object.assign(new Error('relation "plant_taxa" does not exist'), { code: "42P01" });
  check("표가 없으면 오류가 아니라 빈 목록",
        await T.listTaxa(fakeClient({ [TAXA_TABLE]: missing })), { rows: [], error: "" });
  const denied = Object.assign(new Error("permission denied"), { code: "42501" });
  const rDenied = await T.listTaxa(fakeClient({ [TAXA_TABLE]: denied }));
  check("다른 오류는 알린다", [rDenied.rows.length, rDenied.error], [0, "permission denied"]);

  // 조회자가 예외를 던져도 목록 함수는 던지지 않는다 — 화면이 멈추면 안 된다.
  const throwing = { from() { throw new Error("network down"); } };
  check("listTaxa — 예외를 오류로 돌려준다", await T.listTaxa(throwing), { rows: [], error: "network down" });
  check("searchTaxa(국명) — 예외를 오류로", await T.searchTaxa(throwing, "산수국"), { rows: [], error: "network down" });
  check("searchTaxa(학명) — 예외를 오류로", await T.searchTaxa(throwing, "Hydrangea serrata"),
        { rows: [], error: "network down" });
}

// ============================================================
section("2. 국명 검색 — 정확 일치만");
// ============================================================
{
  const c = fakeClient({ [TAXA_TABLE]: ROWS });
  const r = await T.searchTaxa(c, "산수국");
  check("산수국 → 1건", r.rows.map(x => x.korean_name), ["산수국"]);
  check("eq 로 묻는다", c.calls.find(x => x.op === "eq"),
        { table: "plant_taxa", columns: T.LIST_COLUMNS, op: "eq", column: "korean_name", value: "산수국" });

  const partial = await T.searchTaxa(fakeClient({ [TAXA_TABLE]: ROWS }), "수국");
  check("수국 → 수국만 (산수국은 부분 일치라 안 나온다)", partial.rows.map(x => x.korean_name), ["수국"]);

  const none = await T.searchTaxa(fakeClient({ [TAXA_TABLE]: ROWS }), "없는식물");
  check("없는 식물 → 0건", none.rows, []);

  const spaced = await T.searchTaxa(fakeClient({ [TAXA_TABLE]: ROWS }), "  산수국  ");
  check("앞뒤 공백은 무시", spaced.rows.map(x => x.korean_name), ["산수국"]);
  const nfd = await T.searchTaxa(fakeClient({ [TAXA_TABLE]: ROWS }), "산수국".normalize("NFD"));
  check("NFD 입력도 NFC 로 맞춰 묻는다", nfd.rows.map(x => x.korean_name), ["산수국"]);

  // 조회자가 이름이 다른 행을 섞어 줘도 화면에 올리지 않는다.
  const leaky = { from: () => ({ select: () => ({ eq: () => ({ limit: async () => ({
    data: [SANSUGUK, TEST_SUGUK], error: null }) }) }) }) };
  const guarded = await T.searchByKoreanName(leaky, "산수국");
  check("이름이 다른 행은 걸러 낸다", guarded.rows.map(x => x.korean_name), ["산수국"]);

  check("빈 검색어 → 조회하지 않는다", await T.searchByKoreanName(fakeClient({}), "  "), { rows: [], error: "" });
}

// ============================================================
section("3. 학명 검색 — canonical 정확 일치");
// ============================================================
{
  const c = fakeClient({ [TAXA_TABLE]: ROWS });
  const r = await T.searchTaxa(c, "Hydrangea serrata");
  check("명명자 없는 학명으로 찾는다", r.rows.map(x => x.korean_name), ["산수국"]);
  check("속명으로 후보를 좁힌다", c.calls.find(x => x.op === "like").pattern, "Hydrangea%");

  const withAuthor = await T.searchTaxa(fakeClient({ [TAXA_TABLE]: ROWS }), "Hydrangea serrata (Thunb.) Ser.");
  check("DB 원문 그대로도 찾는다", withAuthor.rows.map(x => x.korean_name), ["산수국"]);

  const liriope = await T.searchTaxa(fakeClient({ [TAXA_TABLE]: ROWS }), "Liriope muscari");
  check("맥문동 학명", liriope.rows.map(x => x.korean_name), ["맥문동"]);

  const cultivar = await T.searchTaxa(fakeClient({ [TAXA_TABLE]: ROWS }), "Hydrangea serrata 'TEST-Cultivar'");
  check("품종은 품종만 — 원종이 섞이지 않는다", cultivar.rows.map(x => x.korean_name), ["TEST-산수국품종"]);

  const genusOnly = await T.searchTaxa(fakeClient({ [TAXA_TABLE]: ROWS }), "Hydrangea");
  check("속명만으로는 종이 나오지 않는다", genusOnly.rows, []);

  const none = await T.searchTaxa(fakeClient({ [TAXA_TABLE]: ROWS }), "Pinus densiflora");
  check("없는 학명 → 0건", none.rows, []);
}

// ============================================================
section("4. 카드 요약 한 줄");
// ============================================================
check("산수국 — 있는 값만", taxaMeta(SANSUGUK), "범의귀과 · 수국속 · 낙엽 활엽 관목 · 개화 7~8월");
check("광조건이 있으면 붙는다", taxaMeta({ ...SANSUGUK, sunlight: "반음지" }),
      "범의귀과 · 수국속 · 낙엽 활엽 관목 · 개화 7~8월 · 광조건 반음지");
check("값이 하나도 없으면 —", taxaMeta(MAEKMUNDONG), "—");

// ============================================================
section("5. 목록 행 → 상세");
// ============================================================
{
  // 카드를 누르면 openTaxa 가 `{ ...row, name: korean_name }` 으로 상세를 연다.
  const guide = { ...SANSUGUK, name: SANSUGUK.korean_name };
  const v = toDetailView(guide);
  check("상세 국명", v.name, "산수국");
  check("상세 학명은 canonical", v.scientificName, "Hydrangea serrata");
  check("과 · 속 · 생육형", [v.family, v.genus, v.form], ["범의귀과", "수국속", "낙엽 활엽 관목"]);
  check("개화시기", v.bloom, "7~8월");
  check("광조건 없음은 빈 값", v.light, "");

  // 상세 조회는 같은 학명으로 같은 행을 찾는다 (원문 두 칸은 여기서 온다).
  const full = { ...SANSUGUK, shpe_raw: "형태 원문", grw_evrnt_raw: "생육환경 원문",
                 synced_at: "2026-09-23T07:00:00Z" };
  const imgHit = { scientific_name: "Liriope muscari", korean_name: "", image_type: "꽃",
                   image_url: "TEST-image-url", source: "KNA_IMAGE_CSV" };
  const imgCultivar = { scientific_name: "Hydrangea serrata 'Miranda'", korean_name: "",
                        image_type: "꽃", image_url: "TEST-cultivar-url", source: "KNA_IMAGE_CSV" };
  const client = fakeClient({ plant_taxa: [full, MAEKMUNDONG], plant_images: [imgHit, imgCultivar] });

  const d1 = await fetchDetail(client, guide.scientific_name);
  check("상세 조회가 같은 행을 찾는다", d1.taxa?.korean_name, "산수국");
  check("원문이 상세에서 채워진다", toDetailView(mergeDetail(guide, d1)).shapeRaw, "형태 원문");
  check("이미지 부재 — 품종 사진을 원종에 달지 않는다", d1.image, null);
  check("이미지 부재 → 화면 이미지 URL 비어 있음", toDetailView(mergeDetail(guide, d1)).imageUrl, "");

  const g2 = { ...MAEKMUNDONG, name: MAEKMUNDONG.korean_name };
  const d2 = await fetchDetail(client, g2.scientific_name);
  check("이미지 존재 — 학명 canonical 이 같은 사진", d2.image?.image_url, "TEST-image-url");
  check("이미지 존재 → 화면 이미지 URL", toDetailView(mergeDetail(g2, d2)).imageUrl, "TEST-image-url");
  check("상세 국명은 목록의 국명 그대로", toDetailView(mergeDetail(g2, d2)).name, "맥문동");
}

// ============================================================
console.log("\n" + "=".repeat(52));
console.log(`통과 ${pass} · 실패 ${fail}`);
if (fail) { console.log("\n실패 항목:"); for (const l of failed) console.log("  ✗ " + l); }
console.log("=".repeat(52));
process.exit(fail ? 1 : 0);
