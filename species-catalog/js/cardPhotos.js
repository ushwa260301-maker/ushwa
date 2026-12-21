/**
 * cardPhotos — 메인 카드에 국립수목원 대표 사진을 붙인다 (조회 전용).
 *
 * 왜 필요한가
 *   카드는 `species.metadata.photos` 만 보여 준다. 그런데 Cloud `species`
 *   테이블에는 metadata 칸이 없어 Cloud 에서 읽은 수종은 사진이 늘 비어 있다.
 *
 * 무엇을 하는가
 *   · 저장된 사진이 없는 카드(`data-photo-name` / `data-photo-lookup`)가 대상.
 *   · 사진은 `resolvePlantImage` 로 정한다 — **도감 상세와 같은 함수**라
 *     메인 카드와 도감 검색 상세에 같은 식물은 같은 사진이 뜬다(1:1).
 *   · **아무것도 저장하지 않는다.** species·LocalStorage·Sync 를 건드리지 않는다.
 *   · 필터를 바꿀 때마다 카드가 다시 그려지므로 (학명, 국명)별 결과를 메모리에 둔다.
 *   · 동시에 보내는 조회 수를 제한한다 — 카드가 수십 장이라 한꺼번에 쏘지 않는다.
 *   · 실패(미로그인·오프라인·사진 없음)는 조용히 넘어간다 — 카드 모양은 그대로.
 *   · 국명 완전 일치로 붙은 사진에는 "국명 일치 · 확인 전" 을 함께 적는다 —
 *     국명이 같다고 학명이 확정된 것은 아니다(T11-6.4-4 학명 승인표).
 */

import { canonicalKey } from "../services/scientificName.js";
import { resolvePlantImage, sourceLabel } from "./plantDetailSource.js";
import { showCardPhoto, photoBasisNote } from "./components.js";

const MAX_CONCURRENT = 4;

/** 조회 키 — 같은 (학명, 국명) 이면 같은 결과다. */
export function photoKey(name, scientificName) {
  const sci = canonicalKey(scientificName);
  const nm = String(name ?? "").trim();
  return sci || nm ? `${sci}|${nm}` : "";
}

/**
 * (국명, 학명) → 대표 사진 조회기. 같은 키는 한 번만 묻는다.
 * client 가 없거나(미로그인) 조회가 예외로 실패하면 캐시하지 않는다 —
 * 다음 render 때 다시 묻는다. 로그인 상태에서 "사진 없음"은 캐시한다.
 *
 * @param {() => Promise<object|null>} getClient
 * @param {{maxConcurrent?: number}} [opts]
 */
export function createPhotoLookup(getClient, opts = {}) {
  const cache = new Map();
  const limit = Math.max(1, opts.maxConcurrent ?? MAX_CONCURRENT);
  let active = 0;
  const queue = [];
  const run = task => new Promise((resolve, reject) => {
    queue.push(() => task().then(resolve, reject));
    pump();
  });
  function pump() {
    while (active < limit && queue.length) {
      active++;
      queue.shift()().finally(() => { active--; pump(); });
    }
  }

  return async function lookup(name, scientificName) {
    const key = photoKey(name, scientificName);
    if (!key) return null;
    if (cache.has(key)) return cache.get(key);
    const p = run(async () => {
      const client = await getClient();
      if (!client) { cache.delete(key); return null; }
      try {
        const res = await resolvePlantImage(client, { name, scientificName });
        // 근거(basis)를 사진 행에 함께 싣는다 — 국명으로 붙은 사진은 카드가
        // "확인 전" 을 적어야 한다.
        return res.image ? { ...res.image, basis: res.basis } : null;
      } catch (err) {
        cache.delete(key);
        console.info("[card-photo] 조회 실패:", err?.message || err);
        return null;
      }
    });
    cache.set(key, p);
    return p;
  };
}

/**
 * 로그인 세션이 있을 때만 client 를 준다. plant_images 는 authenticated 만
 * 읽을 수 있어, 로그인 전에 물으면 빈 결과가 "사진 없음"으로 캐시돼 버린다.
 */
async function defaultClient() {
  try {
    const mod = await import("./supabaseClient.js");
    if (!mod.isCloudConfigured?.()) return null;
    const client = await mod.getSupabase();
    const { data } = await client.auth.getSession();
    return data?.session ? client : null;
  } catch {
    return null;
  }
}

const lookup = createPhotoLookup(defaultClient);

/**
 * 그려진 카드들 중 사진 조회 대상에 사진을 채운다. render 직후 호출한다.
 * @param {HTMLElement|null} container  #cardGrid
 */
export function hydrateCardPhotos(container) {
  if (!container) return;
  for (const card of container.querySelectorAll(".card[data-photo-name]")) {
    const name = card.dataset.photoName || "";
    const sci = card.dataset.photoLookup || "";
    lookup(name, sci).then(image => {
      // 그 사이 다시 그려져 카드가 문서에서 빠졌으면 손대지 않는다.
      if (!image?.image_url || !card.isConnected) return;
      showCardPhoto(card, image.image_url, {
        alt: name ? `${name} 사진` : "",
        source: sourceLabel(image.source),
        note: photoBasisNote(image.basis, { name, scientificName: image.scientific_name })
      });
    });
  }
}
