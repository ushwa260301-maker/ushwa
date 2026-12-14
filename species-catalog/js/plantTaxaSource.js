/**
 * plantTaxaSource — 도감 목록·검색이 읽는 `plant_taxa` (Repository 계층, T12-4).
 *
 * `plantDetailSource` 는 **한 종**의 상세를 모으고, 이 파일은 **여러 종**을
 * 찾는다. 둘 다 같은 표를 읽지만 묻는 방식이 달라 나눴다 — 상세는 학명 하나로
 * 한 행을 고르고, 목록은 정렬된 여러 행을 돌려준다.
 *
 * ## 읽기만 한다
 *
 * SELECT 뿐이다. `plant_taxa` 는 적재기(`tests/import-plant-taxa.mjs`)가
 * 국립수목원 식물자원 API(`plantPilbkSearch` → `plantPilbkInfo`)로 채운
 * **검증된 기준정보**다. 화면에서 KNA 를 실시간으로 부르지 않는다.
 *
 * ## 검색은 정확 일치만
 *
 *   국명  `korean_name` 이 정확히 같은 행
 *   학명  canonical 학명이 정확히 같은 행 (명명자 표기 차이만 무시)
 *
 * 부분 일치·유사도는 넣지 않는다. "수국" 으로 "산수국" 이 나오면 사용자는 그
 * 둘을 같은 식물로 읽을 수 있다 — 정적 도감(책) 검색은 기존대로 부분 일치를
 * 쓰고, 기준정보는 이름이 같은 것만 보여 준다.
 *
 * client 는 인자로 받는다 — 화면 없이 검사하기 위해서다(`plantDetailSource`
 * 와 같은 방식).
 */

import { TAXA_TABLE, isMissingTable } from "./plantDetailSource.js";
import { canonicalKey, genusOf } from "../services/scientificName.js";

/**
 * 목록·검색에 쓰는 컬럼. 원문 두 칸(`shpe_raw` · `grw_evrnt_raw`)은 길어서
 * 목록에서는 받지 않는다 — 상세를 열 때 `plantDetailSource` 가 받는다.
 */
export const LIST_COLUMNS =
  "scientific_name, korean_name, family, genus, growth_form, sunlight, flowering_months";

/** 한 번에 보여 주는 최대 건수. 지금은 15행이지만 적재가 늘어도 화면을 지킨다. */
export const DEFAULT_LIMIT = 50;
export const MAX_LIMIT = 200;

function clampLimit(n) {
  const v = Number.isInteger(n) && n > 0 ? n : DEFAULT_LIMIT;
  return Math.min(v, MAX_LIMIT);
}

/** 비교용 — 유니코드 NFC + 앞뒤 공백. `syncOne` 의 이름 비교와 같은 규칙이다. */
function nfcTrim(v) {
  return String(v ?? "").normalize("NFC").trim();
}

/** 로마자가 섞여 있으면 학명으로 본다. 국명에는 로마자가 없다. */
export const looksScientific = s => /[A-Za-z]/.test(String(s ?? ""));

/** 국명 가나다순, 같으면 학명순. DB 정렬 규칙(collation)에 기대지 않는다. */
export function sortTaxa(rows) {
  return (rows || []).slice().sort((a, b) =>
    String(a?.korean_name || "").localeCompare(String(b?.korean_name || ""), "ko") ||
    String(a?.scientific_name || "").localeCompare(String(b?.scientific_name || "")));
}

/**
 * 조회를 실행하고 결과를 한 모양으로 돌려준다. **던지지 않는다** — 실패는
 * `error` 로 알린다. 목록이 실패해도 정적 도감과 상세는 그대로 동작해야 한다.
 */
async function run(build) {
  let data, error;
  try {
    ({ data, error } = await build());
  } catch (err) {
    error = err;
  }
  if (error) {
    if (isMissingTable(error)) return { rows: [], error: "" };   // 미적재 — 장애가 아니다
    console.warn(`[taxa] ${TAXA_TABLE} 조회 실패:`, error.message || error);
    return { rows: [], error: String(error.message || error) };
  }
  return { rows: Array.isArray(data) ? data : [], error: "" };
}

/**
 * 전체 목록 — 국명 가나다순, `limit` 건까지.
 *
 * @returns {Promise<{rows:object[], error:string}>}
 */
export async function listTaxa(client, { limit } = {}) {
  if (!client) return { rows: [], error: "" };
  const n = clampLimit(limit);
  const res = await run(() => client
    .from(TAXA_TABLE).select(LIST_COLUMNS)
    .order("korean_name", { ascending: true })
    .limit(n));
  return { rows: sortTaxa(res.rows).slice(0, n), error: res.error };
}

/** 국명 정확 일치. */
export async function searchByKoreanName(client, koreanName, { limit } = {}) {
  const name = nfcTrim(koreanName);
  if (!client || !name) return { rows: [], error: "" };
  const n = clampLimit(limit);
  const res = await run(() => client
    .from(TAXA_TABLE).select(LIST_COLUMNS)
    .eq("korean_name", name)
    .limit(n));
  // DB 가 돌려준 것도 한 번 더 확인한다 — 조회자가 무엇을 주든 이름이 다른
  // 행은 화면에 올리지 않는다.
  const rows = res.rows.filter(r => nfcTrim(r?.korean_name) === name);
  return { rows: sortTaxa(rows).slice(0, n), error: res.error };
}

/**
 * 학명 정확 일치 — canonical 끼리 비교한다.
 *
 * DB 에는 명명자까지 붙은 원문(`Hydrangea serrata (Thunb.) Ser.`)이 있어 문자열
 * `eq` 로는 찾을 수 없다. 속명으로 후보를 좁힌 뒤(`like 'Genus%'`) canonical
 * 비교가 고른다 — `plantDetailSource.fetchDetail` 과 같은 방식이다.
 */
export async function searchByScientificName(client, scientificName, { limit } = {}) {
  const want = canonicalKey(nfcTrim(scientificName));
  const genus = genusOf(nfcTrim(scientificName));
  if (!client || !want || !genus) return { rows: [], error: "" };
  const n = clampLimit(limit);
  const res = await run(() => client
    .from(TAXA_TABLE).select(LIST_COLUMNS)
    .like("scientific_name", `${genus}%`));
  const rows = res.rows.filter(r => canonicalKey(r?.scientific_name) === want);
  return { rows: sortTaxa(rows).slice(0, n), error: res.error };
}

/** 검색어가 학명처럼 보이면 학명으로, 아니면 국명으로 찾는다. */
export function searchTaxa(client, query, opts = {}) {
  return looksScientific(query)
    ? searchByScientificName(client, query, opts)
    : searchByKoreanName(client, query, opts);
}
