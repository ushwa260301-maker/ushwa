#!/usr/bin/env node
/**
 * 수종 카드 썸네일 — 사진 고르기 · 조회 · 기억 회귀 테스트.
 *
 *   node species-catalog/tests/card-photo-source.mjs
 *
 * 네트워크를 쓰지 않는다 — Supabase client 를 주입한다. 사진 행은 운영 DB
 * `plant_images` 의 실제 값(2026-12-15 읽기 전용 조회)을 옮겼다.
 *
 * 계약
 *   ① 학명이 있으면 canonical 완전 일치만 — 품종 사진은 원종 카드에 붙지 않는다
 *   ② 학명이 있는데 일치가 없으면 국명으로 내려가지 않는다
 *   ③ 국명 일치는 학명이 빈 수종만, 분류군이 하나일 때만 — 동명이물은 고르지 않는다
 *   ④ 근거(basis)가 결과에 남는다 — 화면이 "국명 일치 · 확인 전" 을 적을 수 있게
 *   ⑤ 조회는 묶어서 — 국명은 in 묶음, 학명은 속마다 한 번
 *   ⑥ 실패·미로그인 결과는 기억하지 않는다 — 다음 그리기에서 다시 묻는다
 *   ⑦ 사진을 찾았을 때만 다시 그린다 — 그리기 ↔ 조회가 돌지 않는다
 */

import {
  choosePhoto, fetchCardPhotos, createCardPhotoCache, photoKey, PHOTO_BASIS, NAME_CHUNK
} from "../js/cardPhotoSource.js";
import { IMAGE_TABLE, IMAGE_COLUMNS } from "../js/plantDetailSource.js";

let pass = 0, fail = 0; const failed = [];
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  ok ? pass++ : (fail++, failed.push(label));
  console.log(`${ok ? "✓" : "✗"} ${label}` +
              (ok ? "" : `\n    기대: ${JSON.stringify(expected)}\n    실제: ${JSON.stringify(actual)}`));
}
function section(t) { console.log(`\n── ${t} ${"─".repeat(Math.max(0, 48 - t.length))}`); }

// ---- 실제 행 (plant_images · KNA_IMAGE_CSV) ---------------------------------
const U = f => `http://www.nature.go.kr/fileUpload/stplt/scnm/image/common/${f}`;
const row = (scientific_name, korean_name, file) =>
  ({ scientific_name, korean_name, image_type: "사진", image_url: U(file), source: "KNA_IMAGE_CSV" });

const LAVENDER   = row("Lavandula angustifolia Mill.", "라벤더", "Lavandula_angustifolia_1L.JPG");
const ROSEMARY   = row("Rosmarinus officinalis L.", "로즈마리", "Rosmarinus_officinalis_1K.JPG");
const BAEKDANG   = row("Hydrangea macrophylla var. normalis (E.H.Wilson) H.Hara", "백당수국",
                       "Hydrangea_macrophylla_var._normalis_1L.JPG");
const MUNUI      = row("Acorus calamus 'Argenteostriatus'", "무늬창포", "Acorus_calamus_-Argenteostriatus-_1K.JPG");
const HIBISCUS_C = row("Hibiscus syriacus 'Andong'", "무궁화 '안동'", "Hibiscus_syriacus_-Andong-_1L.JPG");
const HYDRANGEA_C = row("Hydrangea macrophylla 'Endless Summer'", "수국 '엔드리스 썸머'",
                        "Hydrangea_macrophylla_-Endless_Summer-_1K.JPG");

const ALL_ROWS = [LAVENDER, ROSEMARY, BAEKDANG, MUNUI, HIBISCUS_C, HYDRANGEA_C];

// ---- Supabase client 흉내 ---------------------------------------------------
/**
 * `.from(t).select(c).in(col, values)` 와 `.like(col, pattern)` 만 지원한다 —
 * 실제 코드가 쓰는 경로가 그것뿐이다. `rows` 가 Error 면 그 오류를 돌려준다.
 */
function fakeClient(rows, { session = true } = {}) {
  const calls = [];
  const answer = (filter) => {
    if (rows instanceof Error) return Promise.resolve({ data: null, error: rows });
    return Promise.resolve({ data: rows.filter(filter), error: null });
  };
  return {
    calls,
    auth: { getSession: async () => ({ data: { session: session ? { user: { id: "u" } } : null } }) },
    from(table) {
      return {
        select(columns) {
          return {
            in(column, values) {
              calls.push({ table, columns, op: "in", column, values });
              const set = new Set(values);
              return answer(r => set.has(String(r[column] ?? "")));
            },
            like(column, pattern) {
              calls.push({ table, columns, op: "like", column, pattern });
              const prefix = String(pattern).replace(/%$/, "");
              return answer(r => String(r[column] || "").startsWith(prefix));
            }
          };
        }
      };
    }
  };
}

const sp = (name, latin = "") => ({ id: `sp-${name}`, name, latin });

// ============================================================
section("① 학명 일치 — canonical 완전 일치만");
{
  const p = choosePhoto(sp("라벤더", "Lavandula angustifolia"), [LAVENDER], []);
  check("명명자 없는 학명 ↔ 'Mill.' 붙은 행 → 붙는다", p?.url, LAVENDER.image_url);
  check("근거는 학명", p?.basis, PHOTO_BASIS.SCIENTIFIC);
  check("사진 행의 학명·출처가 남는다",
        [p?.scientificName, p?.source], ["Lavandula angustifolia Mill.", "KNA_IMAGE_CSV"]);

  check("무궁화: 품종 사진만 있으면 원종 카드에 붙지 않는다",
        choosePhoto(sp("무궁화", "Hibiscus syriacus"), [HIBISCUS_C], []), null);
  check("수국: 품종 사진만 있으면 붙지 않는다",
        choosePhoto(sp("수국", "Hydrangea macrophylla"), [HYDRANGEA_C, BAEKDANG], []), null);
  check("변종 학명이면 변종 사진만 — 백당수국 학명으로는 변종 행이 붙는다",
        choosePhoto(sp("백당수국", "Hydrangea macrophylla var. normalis"), [HYDRANGEA_C, BAEKDANG], [])?.url,
        BAEKDANG.image_url);
}

section("② 학명이 있으면 국명으로 내려가지 않는다");
{
  // 학명이 다른 분류군을 가리키는데 국명 행이 있다 — 붙이면 다른 식물 사진이 된다.
  check("학명 불일치 + 국명 일치 → 사진 없음",
        choosePhoto(sp("로즈마리", "Salvia rosmarinus"), [], [ROSEMARY]), null);
}

section("③ 국명 일치 — 학명이 빈 수종, 분류군 하나일 때만");
{
  const p = choosePhoto(sp("로즈마리"), [], [ROSEMARY]);
  check("국명 완전 일치 → 붙는다", p?.url, ROSEMARY.image_url);
  check("④ 근거는 국명 (확인 전)", p?.basis, PHOTO_BASIS.KOREAN);
  check("품종명이 붙은 사진도 국명이 같으면 붙는다 (무늬창포)",
        choosePhoto(sp("무늬창포"), [], [MUNUI])?.scientificName, "Acorus calamus 'Argenteostriatus'");
  check("앞뒤 공백은 같은 이름", choosePhoto(sp(" 로즈마리 "), [], [ROSEMARY])?.url, ROSEMARY.image_url);
  check("부분 일치는 붙지 않는다 ('클리핑 로즈마리')",
        choosePhoto(sp("클리핑 로즈마리"), [], [ROSEMARY]), null);
  check("국명이 '무궁화 '안동''인 행은 '무궁화' 카드에 붙지 않는다",
        choosePhoto(sp("무궁화"), [], [HIBISCUS_C]), null);

  const twin = row("Other plant L.", "로즈마리", "Other_plant_1L.JPG");
  check("동명이물(분류군 둘) → 고르지 않는다",
        choosePhoto(sp("로즈마리"), [], [ROSEMARY, twin]), null);
  const sameTaxonTwo = { ...ROSEMARY, image_url: U("Rosmarinus_officinalis_2K.JPG") };
  check("같은 분류군 사진 여러 장 → 결정적 순서로 한 장",
        choosePhoto(sp("로즈마리"), [], [sameTaxonTwo, ROSEMARY])?.url, ROSEMARY.image_url);
  check("URL 빈 행은 쓰지 않는다",
        choosePhoto(sp("로즈마리"), [], [{ ...ROSEMARY, image_url: " " }]), null);
}

// ============================================================
section("⑤ 묶음 조회");
{
  const client = fakeClient(ALL_ROWS);
  const list = [sp("라벤더", "Lavandula angustifolia"), sp("무궁화", "Hibiscus syriacus"),
                sp("로즈마리"), sp("백당수국"), sp("무늬창포"), sp("소나무"), sp("수국", "Hydrangea macrophylla")];
  const res = await fetchCardPhotos(client, list);

  check("ok", res.ok, true);
  check("요청한 모든 수종에 값이 있다", res.photos.size, list.length);
  check("사진이 붙은 수종",
        list.filter(s => res.photos.get(photoKey(s))).map(s => s.name),
        ["라벤더", "로즈마리", "백당수국", "무늬창포"]);
  check("근거",
        list.map(s => res.photos.get(photoKey(s))?.basis || null),
        ["scientific_name", null, "korean_name", "korean_name", "korean_name", null, null]);

  const ins = client.calls.filter(c => c.op === "in");
  const likes = client.calls.filter(c => c.op === "like");
  check("국명 조회는 학명 빈 수종만, 한 번에", ins.map(c => c.values), [["로즈마리", "백당수국", "무늬창포", "소나무"]]);
  check("학명 조회는 속마다 한 번", likes.map(c => c.pattern), ["Lavandula%", "Hibiscus%", "Hydrangea%"]);
  check("plant_images 의 정본 컬럼만 읽는다",
        [...new Set(client.calls.map(c => `${c.table}|${c.columns}`))], [`${IMAGE_TABLE}|${IMAGE_COLUMNS}`]);

  const many = Array.from({ length: NAME_CHUNK + 5 }, (_, i) => sp(`수종${i}`));
  const c2 = fakeClient([]);
  await fetchCardPhotos(c2, many);
  check(`국명 ${NAME_CHUNK}개씩 나눠 보낸다`, c2.calls.map(c => c.values.length), [NAME_CHUNK, 5]);

  const c3 = fakeClient(ALL_ROWS);
  await fetchCardPhotos(c3, [sp("라벤더", "Lavandula angustifolia"), sp("라벤더 히드코트", "Lavandula angustifolia 'Hidcote'")]);
  check("같은 속은 한 번만 묻는다", c3.calls.map(c => c.pattern), ["Lavandula%"]);
}

section("⑥ 실패·미로그인은 기억하지 않는다");
{
  const err = Object.assign(new Error("permission denied"), { code: "42501" });
  const r1 = await fetchCardPhotos(fakeClient(err), [sp("로즈마리")]);
  check("조회 오류 → ok:false · 빈 결과", [r1.ok, r1.photos.size], [false, 0]);

  const missing = Object.assign(new Error('relation "plant_images" does not exist'), { code: "42P01" });
  const r2 = await fetchCardPhotos(fakeClient(missing), [sp("로즈마리")]);
  check("표 미적재 → 오류 아님 · 사진 없음으로 확정", [r2.ok, r2.photos.get(photoKey(sp("로즈마리")))], [true, null]);

  const anon = fakeClient(ALL_ROWS, { session: false });
  const r3 = await fetchCardPhotos(anon, [sp("로즈마리")]);
  check("로그인 전 → 조회하지 않는다 (RLS 빈 배열을 '사진 없음'으로 기억하지 않게)",
        [r3.ok, anon.calls.length], [false, 0]);

  check("client 없음 → ok:false", (await fetchCardPhotos(null, [sp("로즈마리")])).ok, false);
  check("빈 목록 → 조회하지 않는다", (await fetchCardPhotos(fakeClient(ALL_ROWS), [])).ok, false);
}

// ============================================================
section("⑦ 기억 — 처음 보는 수종만, 찾았을 때만 다시 그린다");
{
  let fetches = 0, redraws = 0, result = { ok: true };
  const cache = createCardPhotoCache({
    getClient: async () => ({}),
    fetchPhotos: async (_c, list) => {
      fetches++;
      if (!result.ok) return { ok: false, photos: new Map() };
      const photos = new Map(list.map(s => [photoKey(s), s.name === "로즈마리" ? { url: "u", basis: "korean_name" } : null]));
      return { ok: true, photos };
    }
  });
  const rose = sp("로즈마리"), pine = sp("소나무");

  check("조회 전에는 사진 없음 (동기)", cache.get(rose), null);
  await cache.request([rose, pine], () => redraws++);
  check("조회 뒤 사진", cache.get(rose)?.url, "u");
  check("사진을 찾았으니 한 번 다시 그린다", redraws, 1);

  await cache.request([rose, pine], () => redraws++);
  check("이미 아는 수종은 다시 묻지 않는다", fetches, 1);

  await cache.request([pine], () => redraws++);
  check("사진 없는 수종도 기억한다 (재조회 없음)", fetches, 1);

  const pine2 = sp("소나무", "Pinus densiflora");
  await cache.request([pine2], () => redraws++);
  check("학명을 고치면 열쇠가 바뀌어 다시 묻는다", fetches, 2);
  check("못 찾았으면 다시 그리지 않는다", redraws, 1);

  result = { ok: false };
  const juniper = sp("눈향");
  await cache.request([juniper], () => redraws++);
  await cache.request([juniper], () => redraws++);
  check("실패한 조회는 기억하지 않고 다음에 다시 묻는다", fetches, 4);

  // 동시에 두 번 불러도 조회는 하나
  result = { ok: true };
  let gate; const slow = new Promise(r => (gate = r));
  let n = 0;
  const c2 = createCardPhotoCache({
    getClient: async () => ({}),
    fetchPhotos: async (_c, list) => { n++; await slow; return { ok: true, photos: new Map(list.map(s => [photoKey(s), null])) }; }
  });
  const a = c2.request([rose]); const b = c2.request([rose, pine]);
  gate(); await Promise.all([a, b]);
  check("조회 중 다시 부르면 같은 조회를 기다린다", n, 1);

  let asked = 0;
  const off = createCardPhotoCache({ getClient: async () => { asked++; return null; } });
  await off.request([rose]); await off.request([rose]);
  check("Cloud 미설정이면 한 번 확인하고 더 묻지 않는다", asked, 1);

  const boom = createCardPhotoCache({
    getClient: async () => ({}), fetchPhotos: async () => { throw new Error("network"); }
  });
  let threw = false;
  try { await boom.request([rose]); } catch { threw = true; }
  check("조회가 던져도 화면 쪽으로 오류가 새지 않는다", threw, false);
}

console.log(`\n${pass}/${pass + fail} 통과`);
if (fail) {
  console.log("실패:\n  - " + failed.join("\n  - "));
  process.exit(1);
}
