/**
 * guideCards — 도감(책)에만 있는 식물을 메인 목록에 **조회 전용 카드**로 보인다.
 *
 * 왜 필요한가
 *   도감 검색에는 가우라 등 12종이 나오는데 메인(수종 목록)에는 없었다.
 *   메인과 도감 검색이 같은 식물 목록을 1:1 로 보여 주도록 맞춘다.
 *
 * 원칙
 *   · **화면에서만 합친다.** state.data.species 에 넣지 않으므로 저장·동기화·
 *     Cloud 에 절대 들어가지 않는다(운영 데이터 변경 0).
 *   · 이미 메인에 같은 국명의 수종이 있으면 도감 카드를 만들지 않는다 — 1:1.
 *   · 값은 도감에 있는 것만 옮긴다. 가격·공급처·구매 이력은 없다(지어내지 않는다).
 */

import { canonicalScientificName } from "../services/scientificName.js";

/**
 * 메인 수종과 도감 항목이 같은 식물인지 — 국명 완전 일치(앞뒤 공백만 무시).
 * 괄호를 지우는 정규화는 쓰지 않는다 — 가우라(분홍)·가우라(흰색)는 다른 항목이다.
 * 도감 검색(plantGuideModal)의 중복 제거도 같은 규칙이다.
 */
export function nameKey(name) {
  return String(name ?? "").trim();
}

/** 개화 시작~끝 → 월 배열. 해를 넘기는 구간(11~2월)도 처리한다. */
export function bloomRange(start, end) {
  const s = Number(start), e = Number(end ?? start);
  if (!Number.isInteger(s) || s < 1 || s > 12) return [];
  if (!Number.isInteger(e) || e < 1 || e > 12) return [s];
  const out = [];
  for (let m = s, n = 0; n < 12; n++) {
    out.push(m);
    if (m === e) break;
    m = m === 12 ? 1 : m + 1;
  }
  return out;
}

/** 도감 항목 하나 → 카드가 읽는 모양. */
export function toGuideCard(entry) {
  const sci = String(entry?.scientific_name ?? "").trim();
  return {
    id: `guide:${entry.id}`,
    guideId: entry.id,
    readOnly: true,
    source: "guide",
    page: entry.page || null,
    name: entry.name || "",
    latin: sci,
    scientificName: canonicalScientificName(sci) || sci,
    category: "",
    bloomMonths: bloomRange(entry.flowering_start, entry.flowering_end),
    colors: [],
    prices: [],
    suppliers: [],
    purchaseCounts: [],
    notes: ""
  };
}

/**
 * 메인에 없는 도감 항목만 카드로 만든다.
 * @param {object[]} guideEntries  plantGuideStore.listLoaded()
 * @param {object[]} species       state.data.species
 */
export function guideOnlyCards(guideEntries, species) {
  const have = new Set((species || []).map(sp => nameKey(sp?.name)).filter(Boolean));
  return (guideEntries || [])
    .filter(e => e?.name && !have.has(nameKey(e.name)))
    .map(toGuideCard);
}
