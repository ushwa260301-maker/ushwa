/**
 * cardPhotoSource — 수종 카드의 썸네일 사진 (Repository 계층).
 *
 * ## 왜 필요한가
 *
 * 카드는 지금까지 `metadata.photos` 만 그렸다. 그 값은 저장 후 동기화
 * (`plantSync` → Edge Function `plant-search-kna`) 가 채우는데, 그 함수가
 * 배포되지 않아 운영 카드에는 사진이 한 장도 없다. 사진 원본은 이미 Cloud 의
 * `plant_images` (국립수목원 이미지 CSV 4,763행) 에 있다 — 화면이 그 표를
 * **읽기만** 해서 카드에 붙인다. DB 에 아무것도 쓰지 않는다.
 *
 * ## 무엇을 같은 식물로 보는가 (추측 금지)
 *
 *   1. 학명 일치 — `species.latin` 의 canonical 이 사진 행의 canonical 과
 *      **완전히 같다.** 규칙은 상세 화면(`plantDetailSource.fetchDetail`)과
 *      같고, 규칙 자체는 `scientificName.js` 한 곳에만 있다.
 *   2. 국명 일치 — 학명이 비어 있는 수종만. 사진 행의 `korean_name` 이 수종
 *      이름과 **완전히 같고**, 그 행들이 **분류군 하나**를 가리킬 때만 붙인다.
 *      둘 이상이면(동명이물) 고르지 않는다.
 *
 * 국명 일치는 **학명 확정이 아니다** (T11-6.4-4 학명 승인표). 그래서 화면이
 * 근거를 함께 보여 준다 — 카드에 "국명 일치 · 확인 전" 이 붙고, 사진 행의
 * 학명은 툴팁으로 남는다. `species.latin` 은 바꾸지 않는다.
 *
 * 학명이 있는데 같은 사진이 없으면 국명으로 내려가지 않는다 — 학명과 다른
 * 분류군의 사진을 다는 일이 된다.
 *
 * ## 조회 횟수
 *
 * 카드는 필터를 바꿀 때마다 다시 그려진다. 조회는 **처음 보는 수종만**,
 * 한 번에 모아서 한다 (국명은 `in` 묶음, 학명은 속 단위 `like`). 결과는
 * 세션 동안 기억한다 — 이름이나 학명을 고치면 열쇠가 바뀌어 다시 조회한다.
 */

import { canonicalKey, genusOf } from "../services/scientificName.js";
import { IMAGE_TABLE, IMAGE_COLUMNS, isMissingTable, pickPrimaryImage } from "./plantDetailSource.js";

/** 사진을 붙인 근거. 화면은 이 값으로 "학명 일치" / "국명 일치 · 확인 전" 을 고른다. */
export const PHOTO_BASIS = Object.freeze({
  SCIENTIFIC: "scientific_name",
  KOREAN:     "korean_name"
});

/** `in` 한 번에 보내는 국명 수 — 요청 주소가 너무 길어지지 않게 자른다. */
export const NAME_CHUNK = 40;

const latinOf = sp => String(sp?.latin ?? sp?.scientificName ?? "").trim();
const nameOf  = sp => String(sp?.name ?? "").trim();

/** 수종 하나의 조회 열쇠. 이름이나 학명이 바뀌면 다른 열쇠가 된다. */
export function photoKey(sp) {
  return `${nameOf(sp)}\n${canonicalKey(latinOf(sp))}`;
}

function chunk(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** 조회 하나. 없는 표는 "빈 결과"(정상), 그 밖의 오류는 실패로 돌려준다. */
async function run(request) {
  const { data, error } = await request;
  if (error) {
    if (isMissingTable(error)) return { ok: true, rows: [] };
    console.warn(`[card-photo] ${IMAGE_TABLE} 조회 실패:`, error.message || error);
    return { ok: false, rows: [] };
  }
  return { ok: true, rows: Array.isArray(data) ? data : [] };
}

/**
 * 로그인 전에는 RLS 가 **오류 없이 빈 배열**을 준다. 그 빈 결과를 "사진 없음"
 * 으로 기억하면 로그인 뒤에도 사진이 안 뜬다 — 세션이 없으면 조회하지 않는다.
 */
async function hasSession(client) {
  if (typeof client?.auth?.getSession !== "function") return true;
  try {
    const { data } = await client.auth.getSession();
    return !!data?.session;
  } catch {
    return false;
  }
}

function toPhoto(row, basis) {
  return {
    url:            String(row.image_url || "").trim(),
    scientificName: String(row.scientific_name || "").trim(),
    koreanName:     String(row.korean_name || "").trim(),
    source:         String(row.source || "").trim(),
    basis
  };
}

/**
 * 수종 하나의 사진을 고른다. **순수 함수** — 조회 결과만 보고 정한다.
 *
 * @param {object} sp           Species (name, latin)
 * @param {object[]} genusRows  학명의 속으로 받은 plant_images 행
 * @param {object[]} nameRows   국명으로 받은 plant_images 행
 * @returns {object|null}
 */
export function choosePhoto(sp, genusRows, nameRows) {
  const sci = canonicalKey(latinOf(sp));

  if (sci) {
    const exact = (genusRows || []).filter(r => canonicalKey(r?.scientific_name) === sci);
    const hit = pickPrimaryImage(exact);
    return hit ? toPhoto(hit, PHOTO_BASIS.SCIENTIFIC) : null;
  }

  const name = nameOf(sp);
  if (!name) return null;
  const same = (nameRows || []).filter(r => String(r?.korean_name ?? "").trim() === name);
  const taxa = new Set(same.map(r => canonicalKey(r?.scientific_name)).filter(Boolean));
  if (taxa.size !== 1) return null;           // 없음, 또는 동명이물 — 고르지 않는다
  const hit = pickPrimaryImage(same);
  return hit ? toPhoto(hit, PHOTO_BASIS.KOREAN) : null;
}

/**
 * 여러 수종의 사진을 한 번에 조회한다.
 *
 * @param {object|null} client  Supabase client
 * @param {object[]} speciesList
 * @returns {Promise<{ok:boolean, photos:Map<string, object|null>}>}
 *   `ok` 가 false 면 조회가 끝나지 않은 것이다 — 결과를 기억하지 말고 다음에
 *   다시 묻는다. true 면 요청한 모든 열쇠에 값(사진 또는 null)이 있다.
 */
export async function fetchCardPhotos(client, speciesList) {
  const photos = new Map();
  const list = (speciesList || []).filter(sp => nameOf(sp) || latinOf(sp));
  if (!client || !list.length) return { ok: false, photos };
  if (!(await hasSession(client))) return { ok: false, photos };

  // 학명이 없는 수종만 국명으로 찾는다 (choosePhoto 와 같은 규칙).
  const names = [...new Set(list.filter(sp => !canonicalKey(latinOf(sp))).map(nameOf).filter(Boolean))];
  const genera = [...new Set(list.map(sp => genusOf(latinOf(sp))).filter(Boolean))];

  const select = () => client.from(IMAGE_TABLE).select(IMAGE_COLUMNS);
  const results = await Promise.all([
    ...chunk(names, NAME_CHUNK).map(c => run(select().in("korean_name", c))),
    ...genera.map(g => run(select().like("scientific_name", `${g}%`)))
  ]);
  if (results.some(r => !r.ok)) return { ok: false, photos };

  const nameChunks = Math.ceil(names.length / NAME_CHUNK);
  const nameRows = results.slice(0, nameChunks).flatMap(r => r.rows);
  const genusRows = results.slice(nameChunks).flatMap(r => r.rows);

  for (const sp of list) photos.set(photoKey(sp), choosePhoto(sp, genusRows, nameRows));
  return { ok: true, photos };
}

/**
 * 세션 동안의 기억 + 조회 한 줄 세우기.
 *
 * `get` 은 동기다 — 카드를 그리는 중에 기다리지 않는다. 화면은 먼저 그리고,
 * `request` 가 새 사진을 찾으면 `onFound` 로 한 번 더 그리게 한다.
 *
 * @param {{getClient:()=>Promise<object|null>, fetchPhotos?:Function}} deps
 */
export function createCardPhotoCache({ getClient, fetchPhotos = fetchCardPhotos }) {
  const known = new Map();      // photoKey → photo | null
  let inflight = null;
  let disabled = false;         // Cloud 미설정 — 다시 묻지 않는다

  return {
    get(sp) {
      return known.get(photoKey(sp)) || null;
    },

    /**
     * 처음 보는 수종만 조회한다. 조회 중이면 그 조회를 돌려준다 — 그 사이에
     * 생긴 수종은 다음 그리기에서 묻는다.
     */
    request(speciesList, onFound) {
      if (disabled || inflight) return inflight || Promise.resolve();
      const missing = (speciesList || []).filter(sp => !known.has(photoKey(sp)));
      if (!missing.length) return Promise.resolve();

      inflight = (async () => {
        const client = await getClient();
        if (!client) { disabled = true; return; }
        const res = await fetchPhotos(client, missing);
        if (!res?.ok) return;
        let found = false;
        for (const sp of missing) {
          const photo = res.photos.get(photoKey(sp)) || null;
          known.set(photoKey(sp), photo);
          if (photo) found = true;
        }
        if (found) onFound?.();
      })()
        .catch(err => console.warn("[card-photo] 사진 조회 실패:", err?.message || err))
        .finally(() => { inflight = null; });
      return inflight;
    }
  };
}
