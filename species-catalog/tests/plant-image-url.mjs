// plantImageUrl — KNA http 사진을 https 중계 주소로 바꾸는 규칙 검증.
// 실행: node species-catalog/tests/plant-image-url.mjs
import { displayImageUrl, needsRelay } from "../js/plantImageUrl.js";
import { SUPABASE_URL } from "../js/supabaseConfig.js";

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  if (ok) { pass++; console.log(`  ✓ ${name}`); }
  else    { fail++; console.log(`  ✗ ${name} ${detail}`); }
};

const BASE = "https://example.supabase.co";
const KNA = "http://www.nature.go.kr/fileUpload/stplt/scnm/image/common/Lavandula_angustifolia_1L.JPG";

// 1. KNA http 원본 → 중계 주소 (원본 URL 은 쿼리로 그대로 실린다)
const out = displayImageUrl(KNA, BASE);
const u = new URL(out);
check("중계 주소는 https", u.protocol === "https:", out);
check("중계 경로", u.origin + u.pathname === `${BASE}/functions/v1/plant-image`, out);
check("원본 URL 보존", u.searchParams.get("url") === KNA, u.searchParams.get("url"));
check("서울 리전 고정", u.searchParams.get("forceFunctionRegion") === "ap-northeast-2");

// 2. https KNA 도 같은 규칙, base 끝 슬래시 허용
check("https KNA 도 중계", displayImageUrl(KNA.replace("http:", "https:"), BASE + "/").startsWith(`${BASE}/functions/v1/plant-image?`));

// 3. 중계하지 않는 주소는 그대로
for (const s of [
  "https://upload.wikimedia.org/a.jpg",
  "blob:https://x/1", "data:image/png;base64,AAA",
  "http://www.nature.go.kr/main/Main.do",
  "http://www.nature.go.kr:8080/fileUpload/a.jpg",
  "http://nature.go.kr.evil.com/fileUpload/a.jpg",
]) check(`그대로: ${s}`, displayImageUrl(s, BASE) === s);

// 4. 빈 값·base 없음
check("빈 값 → ''", displayImageUrl("", BASE) === "" && displayImageUrl(null, BASE) === "");
check("base 없으면 원본", displayImageUrl(KNA, "") === KNA);
check("needsRelay 잘못된 URL", needsRelay("not a url") === false);

// 5. 기본 base 는 배포 설정의 Supabase URL
check("기본 base = supabaseConfig", displayImageUrl(KNA).startsWith(`${SUPABASE_URL}/functions/v1/plant-image?`));

console.log(`\nplant-image-url: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
