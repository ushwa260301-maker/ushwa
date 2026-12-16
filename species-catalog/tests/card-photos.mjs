// 메인 카드 ↔ 도감 검색 1:1 — 사진 규칙(resolvePlantImage), 조회 캐시,
// 도감 전용 카드(guideCards), 도감 검색의 메인 수종(searchSpecies).
// 실행: node species-catalog/tests/card-photos.mjs  (네트워크 불필요)

globalThis.document = { addEventListener() {}, getElementById() { return null; }, querySelectorAll() { return []; } };
globalThis.location = { search: "" };

const { fetchPrimaryImage, resolvePlantImage, PHOTO_BASIS } = await import("../js/plantDetailSource.js");
const { photoBasisNote } = await import("../js/components.js");
const { createPhotoLookup, photoKey } = await import("../js/cardPhotos.js");
const { guideOnlyCards, bloomRange, toGuideCard } = await import("../js/guideCards.js");
const { searchSpecies } = await import("../js/plantGuideModal.js");
const { matches } = await import("../js/filter.js");

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) { pass++; console.log(`  ✓ ${name}`); }
  else    { fail++; console.log(`  ✗ ${name} ${detail}`); }
};

const IMAGES = [
  { scientific_name: "Lavandula angustifolia Mill.", korean_name: "라벤더", image_type: "사진",
    image_url: "http://www.nature.go.kr/fileUpload/x/Lavandula_angustifolia_1L.JPG", source: "KNA_IMAGE_CSV" },
  { scientific_name: "Lavandula stoechas L.", korean_name: "프렌치라벤더", image_type: "사진",
    image_url: "http://www.nature.go.kr/fileUpload/x/Lavandula_stoechas_1C.JPG", source: "KNA_IMAGE_CSV" },
  { scientific_name: "Gaura lindheimeri 'Siskiyou Pink'", korean_name: "", image_type: "사진",
    image_url: "http://www.nature.go.kr/fileUpload/x/Gaura_SP.JPG", source: "KNA_IMAGE_CSV" },
  { scientific_name: "Gaura lindheimeri Engelm. & A.Gray", korean_name: "가우라", image_type: "사진",
    image_url: "http://www.nature.go.kr/fileUpload/x/Gaura_lindheimeri_1C.JPG", source: "KNA_IMAGE_CSV" },
  { scientific_name: "Nandina domestica Thunb.", korean_name: "남천", image_type: "사진",
    image_url: "http://www.nature.go.kr/fileUpload/x/Nandina_domestica_1C.JPG", source: "KNA_IMAGE_CSV" },
  { scientific_name: "Liriope muscari (Decne.) L.H.Bailey", korean_name: "맥문동", image_type: "사진",
    image_url: "http://www.nature.go.kr/fileUpload/x/Liriope_muscari_1C.JPG", source: "KNA_IMAGE_CSV" },
];
const TABLES = { plant_images: IMAGES, plant_taxa: [] };

function fakeClient() {
  const calls = [];
  return {
    calls,
    from(table) {
      const f = [];
      const b = {
        select() { return b; }, limit() { return b; },
        like(col, pat) { calls.push(`${table}:like:${pat}`); f.push(r => String(r[col]).startsWith(pat.replace(/%$/, ""))); return b; },
        eq(col, v) { calls.push(`${table}:eq:${v}`); f.push(r => r[col] === v); return b; },
        then(res, rej) { return Promise.resolve({ data: (TABLES[table] || []).filter(r => f.every(fn => fn(r))), error: null }).then(res, rej); }
      };
      return b;
    }
  };
}
const file = r => String(r?.image?.image_url || r?.image_url || "").split("/").pop();

// 1. fetchPrimaryImage — 학명 완전 일치, 품종 제외
{
  const c = fakeClient();
  check("라벤더 학명 → 원종 사진", file(await fetchPrimaryImage(c, "Lavandula angustifolia")) === "Lavandula_angustifolia_1L.JPG");
  check("client 없음 → null", (await fetchPrimaryImage(null, "Lavandula angustifolia")) === null);
}

// 2. resolvePlantImage — 카드·상세 공통 규칙
{
  const c = fakeClient();
  let r = await resolvePlantImage(c, { name: "라벤더", scientificName: "Lavandula angustifolia" });
  check("① 학명 우선", file(r) === "Lavandula_angustifolia_1L.JPG" && r.scientificName === "Lavandula angustifolia");
  r = await resolvePlantImage(c, { name: "가우라(분홍)", scientificName: "Gaura lindheimeri" });
  check("가우라 → 원종 사진 (품종 'Siskiyou Pink' 아님)", file(r) === "Gaura_lindheimeri_1C.JPG", file(r));
  r = await resolvePlantImage(c, { name: "남천", scientificName: "" });
  check("② 학명 없으면 국명 완전 일치", file(r) === "Nandina_domestica_1C.JPG" && r.scientificName.startsWith("Nandina"));
  r = await resolvePlantImage(c, { name: "맥문동", scientificName: "Liriope platyphylla" });
  check("② 학명에 사진 없으면 국명으로", file(r) === "Liriope_muscari_1C.JPG", file(r));
  r = await resolvePlantImage(c, { name: "남천나무", scientificName: "" });
  check("국명 부분일치는 안 붙인다", r.image === null);
  r = await resolvePlantImage(null, { name: "남천" });
  check("client 없음 → 사진 없음", r.image === null);
}

// 2-1. 근거(basis) — 국명으로 붙은 사진은 "확인 전" 표시
{
  const c = fakeClient();
  let r = await resolvePlantImage(c, { name: "라벤더", scientificName: "Lavandula angustifolia" });
  check("학명으로 붙으면 basis=학명", r.basis === PHOTO_BASIS.SCIENTIFIC, r.basis);
  r = await resolvePlantImage(c, { name: "남천", scientificName: "" });
  check("학명 없이 국명으로 붙으면 basis=국명", r.basis === PHOTO_BASIS.KOREAN, r.basis);
  r = await resolvePlantImage(c, { name: "맥문동", scientificName: "Liriope platyphylla" });
  check("학명에 사진이 없어 국명으로 붙어도 basis=국명", r.basis === PHOTO_BASIS.KOREAN, r.basis);
  r = await resolvePlantImage(c, { name: "남천나무", scientificName: "" });
  check("사진 없으면 basis 없음", r.image === null && r.basis === "", r.basis);
  check("client 없음 → basis 없음", (await resolvePlantImage(null, { name: "남천" })).basis === "");

  const lookup = createPhotoLookup(async () => c);
  check("카드 조회 결과에 basis 가 실린다(국명)", (await lookup("남천", ""))?.basis === PHOTO_BASIS.KOREAN);
  check("카드 조회 결과에 basis 가 실린다(학명)",
        (await lookup("라벤더", "Lavandula angustifolia"))?.basis === PHOTO_BASIS.SCIENTIFIC);

  const note = photoBasisNote(PHOTO_BASIS.KOREAN, { name: "남천", scientificName: "Nandina domestica Thunb." });
  check("국명 일치 표시 문구", note?.text === "국명 일치 · 확인 전", note?.text);
  check("툴팁에 국명과 사진 학명", /'남천'/.test(note?.title) && /Nandina domestica Thunb\./.test(note?.title), note?.title);
  check("학명 일치는 표시 없음", photoBasisNote(PHOTO_BASIS.SCIENTIFIC, { name: "라벤더" }) === null);
  check("근거 없음은 표시 없음", photoBasisNote("", {}) === null && photoBasisNote(undefined) === null);
}

// 3. createPhotoLookup — 캐시·미로그인
{
  const c = fakeClient();
  const lookup = createPhotoLookup(async () => c);
  const [a, b] = await Promise.all([lookup("라벤더", "Lavandula angustifolia"), lookup("라벤더", "Lavandula angustifolia Mill.")]);
  const n = c.calls.length;
  await lookup("라벤더", "Lavandula angustifolia");
  check("캐시: 같은 키는 한 번만", c.calls.length === n && a === b && file(a) === "Lavandula_angustifolia_1L.JPG");
  check("키: 학명 표기 차이 무시", photoKey("라벤더", "Lavandula angustifolia") === photoKey("라벤더", "Lavandula angustifolia Mill."));
  let signedIn = false;
  const c2 = fakeClient();
  const lookup2 = createPhotoLookup(async () => (signedIn ? c2 : null));
  check("미로그인 → null", (await lookup2("남천", "")) === null);
  signedIn = true;
  check("로그인 후 다시 조회", file(await lookup2("남천", "")) === "Nandina_domestica_1C.JPG");
  // 동시 조회 제한
  let active = 0, peak = 0;
  const slow = { from(t) { const b = fakeClient().from(t); const then = b.then; b.then = (res, rej) => { active++; peak = Math.max(peak, active); return new Promise(r => setTimeout(r, 5)).then(() => { active--; return then(res, rej); }); }; return b; } };
  const lookup3 = createPhotoLookup(async () => slow, { maxConcurrent: 2 });
  await Promise.all(["a", "b", "c", "d", "e"].map(n => lookup3(n, "")));
  check("동시 조회 상한(2) 지킴", peak <= 2, `peak=${peak}`);
}

// 4. 도감 전용 카드 — 메인에 없는 항목만, 화면용
{
  const guide = [
    { id: "pg-110-01", name: "가우라(분홍)", scientific_name: "Gaura lindheimeri", flowering_start: 4, flowering_end: 11, page: 110 },
    { id: "pg-110-02", name: "가우라(흰색)", scientific_name: "Gaura lindheimeri", flowering_start: 4, flowering_end: 11, page: 110 },
    { id: "pg-110-03", name: "라벤더", scientific_name: "Lavandula angustifolia", page: 110 },
  ];
  const species = [{ id: "sp-008", name: "라벤더", latin: "Lavandula angustifolia" }];
  const cards = guideOnlyCards(guide, species);
  check("메인에 있는 이름은 카드 안 만듦 (1:1)", cards.length === 2 && cards.every(c => c.name.startsWith("가우라")));
  check("조회 전용 표시", cards.every(c => c.readOnly && c.source === "guide" && c.id.startsWith("guide:")));
  check("가격·공급처 지어내지 않음", cards.every(c => !c.prices.length && !c.suppliers.length));
  check("개화 4~11월", JSON.stringify(cards[0].bloomMonths) === JSON.stringify([4,5,6,7,8,9,10,11]));
  check("해 넘김 개화 11~2월", JSON.stringify(bloomRange(11, 2)) === JSON.stringify([11,12,1,2]));
  check("개화 없음 → []", bloomRange(null, null).length === 0);
  check("입력 원본 불변", species.length === 1 && guide.length === 3);
  const f = { search: "가우라", months: new Set(), categories: new Set(), colors: new Set(), supplier: "", minPrice: null, maxPrice: null };
  check("메인 검색창으로 도감 카드 검색됨", matches(toGuideCard(guide[0]), f));
}

// 5. 도감 검색에 메인 수종 — 메인 검색창과 같은 규칙
{
  const species = [
    { id: "sp-008", name: "라벤더", latin: "Lavandula angustifolia" },
    { id: "sp-013", name: "남천", latin: "" },
    { id: "sp-029", name: "로즈마리", latin: "" },
  ];
  check("국명 부분일치", searchSpecies("라벤", species).map(s => s.id).join() === "sp-008");
  check("학명 대소문자 무시", searchSpecies("lavandula", species).map(s => s.id).join() === "sp-008");
  check("빈 검색어 → []", searchSpecies("  ", species).length === 0);
  const f = q => ({ search: q, months: new Set(), categories: new Set(), colors: new Set(), supplier: "", minPrice: null, maxPrice: null });
  for (const q of ["라", "남천", "angust", "로즈"]) {
    const main = species.filter(sp => matches({ ...sp, scientificName: sp.latin }, f(q.toLowerCase()))).map(s => s.id).sort().join();
    const guideSide = searchSpecies(q, species).map(s => s.id).sort().join();
    check(`메인 검색 = 도감 검색 ("${q}")`, main === guideSide, `${main} vs ${guideSide}`);
  }
}

// 6. 정식 등록 뒤 — 같은 국명이면 도감 카드 없음, 괄호는 다른 이름
{
  const guide = [
    { id: "pg-110-01", name: "가우라(분홍)", scientific_name: "Gaura lindheimeri" },
    { id: "pg-110-02", name: "가우라(흰색)", scientific_name: "Gaura lindheimeri" },
  ];
  check("메인에 '가우라'만 있으면 (분홍)·(흰색) 카드는 남음",
    guideOnlyCards(guide, [{ id: "x", name: "가우라" }]).length === 2);
  check("정식 등록 뒤 도감 카드 0",
    guideOnlyCards(guide, [{ id: "sp-078", name: "가우라(분홍)" }, { id: "sp-079", name: " 가우라(흰색) " }]).length === 0);
}

// 7. 국립수목원 사진 자료 전체 검색 — 부분일치, 한 종 한 줄
{
  const { searchPlantImages, escapeLike } = await import("../js/plantDetailSource.js");
  const { searchExtras } = await import("../js/plantGuideModal.js");
  const calls = [];
  const c = { from(table) { const f = []; let lim = Infinity; const b = {
    select() { return b; }, limit(n) { lim = n; return b; },
    ilike(col, pat) { calls.push(`${col}:${pat}`); const needle = pat.slice(1, -1).replace(/\\(.)/g, "$1").toLowerCase();
      f.push(r => String(r[col] ?? "").toLowerCase().includes(needle)); return b; },
    then(res, rej) { return Promise.resolve({ data: IMAGES.filter(r => f.every(fn => fn(r))).slice(0, lim), error: null }).then(res, rej); } }; return b; } };
  let r = await searchPlantImages(c, "라벤더");
  check("국명 부분일치: 라벤더·프렌치라벤더", r.rows.map(x => x.korean_name).join() === "라벤더,프렌치라벤더", r.rows.map(x => x.korean_name).join());
  check("완전 일치가 맨 위", r.rows[0].korean_name === "라벤더");
  r = await searchPlantImages(c, "gaura");
  check("학명 부분일치(대소문자 무시)·품종도 후보로", r.rows.length === 2, String(r.rows.length));
  check("국명·학명 두 번 묻는다", calls.some(x => x.startsWith("korean_name:")) && calls.some(x => x.startsWith("scientific_name:")));
  check("빈 검색어 → 조회 안 함", (await searchPlantImages(c, " ")).rows.length === 0);
  check("client 없음 → []", (await searchPlantImages(null, "라벤더")).rows.length === 0);
  check("ilike 특수문자 이스케이프", escapeLike("50%_a\\b") === "50\\%\\_a\\\\b");
  const extras = [{ name: "붓꽃", scientific_name: "" }, { name: "산수국", scientific_name: "Hydrangea serrata (Thunb.) Ser." }];
  check("목록 검색: 국명", searchExtras("붓", extras).map(e => e.name).join() === "붓꽃");
  check("목록 검색: 학명", searchExtras("hydrangea", extras).map(e => e.name).join() === "산수국");
}

console.log(`\ncard-photos: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
