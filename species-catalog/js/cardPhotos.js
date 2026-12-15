/**
 * cardPhotos — 메인 카드에 국립수목원 대표 사진을 붙인다 (조회 전용).
 *
 * 왜 필요한가
 *   카드는 `species.metadata.photos` 만 보여 준다. 그런데 Cloud `species`
 *   테이블에는 metadata 칸이 없어 Cloud 에서 읽은 수종은 사진이 늘 비어 있다.
 *   그래서 상세 화면(plantGuideModal)은 사진이 뜨고 카드는 안 떴다.
 *
 * 무엇을 하는가
 *   · 학명이 있고 저장된 사진이 없는 카드(`data-photo-lookup`)만 대상.
 *   · `plant_images` 를 학명 canonical **완전 일치**로 읽는다(fetchPrimaryImage).
 *     품종이 원종 사진을 달지 않는다 — 상세 화면과 같은 규칙.
 *   · **아무것도 저장하지 않는다.** species·LocalStorage·Sync 를 건드리지 않는다.
 *   · 필터를 바꿀 때마다 카드가 다시 그려지므로 학명별 결과를 메모리에 둔다.
 *   · 실패(미로그인·오프라인·사진 없음)는 조용히 넘어간다 — 카드 모양은 그대로.
 */

import { canonicalKey } from "../services/scientificName.js";
import { fetchPrimaryImage, sourceLabel } from "./plantDetailSource.js";
import { showCardPhoto } from "./components.js";

/**
 * 학명 → 대표 사진 조회기. 같은 학명은 한 번만 묻는다.
 * client 가 없거나(미로그인) 조회가 예외로 실패하면 캐시하지 않는다 —
 * 다음 render 때 다시 묻는다. 로그인 상태에서 "사진 없음"은 캐시한다.
 *
 * @param {() => Promise<object|null>} getClient
 */
export function createPhotoLookup(getClient) {
  const cache = new Map();
  return async function lookup(scientificName) {
    const key = canonicalKey(scientificName);
    if (!key) return null;
    if (cache.has(key)) return cache.get(key);
    const p = (async () => {
      const client = await getClient();
      if (!client) { cache.delete(key); return null; }
      try {
        return await fetchPrimaryImage(client, scientificName);
      } catch (err) {
        cache.delete(key);
        console.info("[card-photo] 조회 실패:", err?.message || err);
        return null;
      }
    })();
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
  for (const card of container.querySelectorAll(".card[data-photo-lookup]")) {
    const name = card.dataset.photoLookup;
    lookup(name).then(image => {
      // 그 사이 다시 그려져 카드가 문서에서 빠졌으면 손대지 않는다.
      if (!image?.image_url || !card.isConnected) return;
      const title = card.querySelector(".card-title")?.textContent || "";
      showCardPhoto(card, image.image_url, {
        alt: title ? `${title} 사진` : "",
        source: sourceLabel(image.source)
      });
    });
  }
}
