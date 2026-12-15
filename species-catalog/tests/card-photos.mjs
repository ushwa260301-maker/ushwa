// 메인 카드 사진 조회 규칙 — fetchPrimaryImage + createPhotoLookup.
// 실행: node species-catalog/tests/card-photos.mjs  (네트워크·DOM 불필요)
import { fetchPrimaryImage } from "../js/plantDetailSource.js";
import { createPhotoLookup } from "../js/cardPhotos.js";

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) { pass++; console.log(`  ✓ ${name}`); }
  else    { fail++; console.log(`  ✗ ${name} ${detail}`); }
};

const ROWS = [
  { scientific_name: "Lavandula angustifolia Mill.", korean_name: "라벤더", image_type: "사진",
    image_url: "http://www.nature.go.kr/fileUpload/x/Lavandula_angustifolia_1L.JPG", source: "KNA_IMAGE_CSV" },
  { scientific_name: "Lavandula stoechas L.", korean_name: "프렌치라벤더", image_type: "사진",
    image_url: "http://www.nature.go.kr/fileUpload/x/Lavandula_stoechas_1C.JPG", source: "KNA_IMAGE_CSV" },
  { scientific_name: "Gaura lindheimeri 'Siskiyou Pink'", korean_name: "", image_type: "사진",
    image_url: "http://www.nature.go.kr/fileUpload/x/Gaura_SP.JPG", source: "KNA_IMAGE_CSV" },
];

function fakeClient() {
  const calls = [];
  return {
    calls,
    from(table) {
      const f = [];
      const b = {
        select() { return b; },
        like(col, pat) { calls.push(`${table}:${pat}`); f.push(r => r[col].startsWith(pat.replace(/%$/, ""))); return b; },
        then(res, rej) { return Promise.resolve({ data: ROWS.filter(r => f.every(fn => fn(r))), error: null }).then(res, rej); }
      };
      return b;
    }
  };
}

// 1. 완전 일치만 — 저자명 차이는 무시, 다른 종·품종은 붙지 않는다
{
  const c = fakeClient();
  const hit = await fetchPrimaryImage(c, "Lavandula angustifolia");
  check("라벤더 → 원종 사진", hit?.image_url?.endsWith("Lavandula_angustifolia_1L.JPG"), hit?.image_url);
  check("plant_images 만 조회", c.calls.length === 1 && c.calls[0] === "plant_images:Lavandula%", c.calls.join(","));
  check("원종 없는 가우라 → 품종 사진 안 붙음", (await fetchPrimaryImage(c, "Gaura lindheimeri")) === null);
  check("학명 없음 → null", (await fetchPrimaryImage(c, "")) === null);
  check("client 없음 → null", (await fetchPrimaryImage(null, "Lavandula angustifolia")) === null);
}

// 2. 같은 학명은 한 번만 묻는다 (표기 차이 포함)
{
  const c = fakeClient();
  const lookup = createPhotoLookup(async () => c);
  const [a, b] = await Promise.all([lookup("Lavandula angustifolia"), lookup("Lavandula angustifolia Mill.")]);
  await lookup("Lavandula angustifolia");
  check("캐시: 조회 1회", c.calls.length === 1, String(c.calls.length));
  check("캐시: 같은 결과", a === b && a?.korean_name === "라벤더");
  await lookup("Gaura lindheimeri"); await lookup("Gaura lindheimeri");
  check("'사진 없음'도 캐시", c.calls.length === 2, String(c.calls.length));
}

// 3. 로그인 전(client 없음)은 캐시하지 않는다 — 로그인 후 다시 묻는다
{
  const c = fakeClient();
  let signedIn = false;
  const lookup = createPhotoLookup(async () => (signedIn ? c : null));
  check("미로그인 → null", (await lookup("Lavandula angustifolia")) === null);
  signedIn = true;
  const hit = await lookup("Lavandula angustifolia");
  check("로그인 후 다시 조회해 사진 받음", hit?.korean_name === "라벤더" && c.calls.length === 1);
}

console.log(`\ncard-photos: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
