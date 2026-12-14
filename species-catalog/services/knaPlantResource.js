/**
 * knaPlantResource — 국립수목원 식물자원 API client + normalized record (T12-5).
 *
 *     국명 → plantPilbkSearch(reqSearchWrd)   → 후보 도감번호들
 *          → plantPilbkInfo(reqPlantPilbkNo) → 상세
 *          → 국명 **정확 일치** 후보가 1건일 때만 → normalized plant record
 *
 * 공공데이터포털 `15143513` · `https://apis.data.go.kr/1400119/PlantResource`.
 * 적재기(`tests/import-plant-taxa.mjs`)가 2026-09-23 실측으로 쓴 경로다.
 * `scnmSearch` · `reqPlantGnrlNm` 은 쓰지 않는다 — 검색어를 거르지 않는다
 * (2026-09-21 실측: totalCount 39603).
 *
 * ## 브라우저에서 쓰지 않는다
 *
 * 이 모듈은 서비스 키를 **인자로** 받는다. 환경변수를 읽지 않고, 키를 저장하지도
 * 않는다. 부르는 쪽은 서버·CLI(Node 적재기, Edge Function)뿐이어야 한다 — 정적
 * 사이트에서 부르면 키가 공개된다.
 *
 * ## 실패를 정상 레코드로 바꾸지 않는다
 *
 * 모든 실패는 `status` 와 `error.type` 으로 돌아온다. 던지지 않는다.
 *
 *   HTTP        2xx 가 아닌 응답   (본문에 공통 오류 코드가 있으면 함께 싣는다)
 *   API         resultCode ≠ 00 · returnReasonCode ≠ 00 (30 = 등록되지 않은 키)
 *   TIMEOUT     제한 시간 안에 응답 없음
 *   NETWORK     연결 실패
 *   MALFORMED   해석할 수 없는 본문 (빈 본문 포함)
 *   NO_KEY      키 없이 부름 — 요청하지 않는다
 *   BAD_INPUT   빈 검색어
 *
 * 검색 결과는 따로 판정한다: FOUND · NO_MATCH · AMBIGUOUS · INCOMPLETE ·
 * DETAIL_FAILED.
 *
 * ## 키는 로그·오류에 남지 않는다
 *
 * 오류 문구와 본문 조각은 내보내기 전에 키의 세 형태(원문 · 디코딩 · 인코딩)를
 * 모두 `***` 로 바꾼다. URL 은 `maskUrl` 을 거친 것만 밖으로 나간다.
 */

import { SEARCH_OP, DETAIL_OP, mapSearchRow, mapDetailRow }
  from "./plantProviders/plantResourceProvider.js";
import { floweringMonthsFrom, growthFormFrom, sunlightFrom } from "./knaTaxonText.js";
import { canonicalScientificName } from "./scientificName.js";

export const API_BASE = "https://apis.data.go.kr/1400119/PlantResource";
export const SOURCE = "KNA_PLANT_RESOURCE";
export const DEFAULT_TIMEOUT_MS = 15_000;

/** 검색 한 번에 받는 행 수. 이보다 많으면 INCOMPLETE — 유일함을 증명할 수 없다. */
export const DEFAULT_ROWS = 10;

export const ERROR = Object.freeze({
  HTTP: "HTTP", API: "API", TIMEOUT: "TIMEOUT", NETWORK: "NETWORK",
  MALFORMED: "MALFORMED", NO_KEY: "NO_KEY", BAD_INPUT: "BAD_INPUT"
});

export const STATUS = Object.freeze({
  FOUND: "FOUND", NO_MATCH: "NO_MATCH", AMBIGUOUS: "AMBIGUOUS",
  INCOMPLETE: "INCOMPLETE", DETAIL_FAILED: "DETAIL_FAILED", ERROR: "ERROR"
});

/**
 * 공공데이터포털 공통 오류 코드 — 사람이 읽을 설명을 붙이려는 것이다.
 * 이 API 에서 실측한 것은 30 뿐이다(2026-09-30, 브라우저 호출). 나머지는
 * 포털 공통 규격이며, 코드 판정은 이 표가 아니라 "00 이 아님" 으로 한다.
 */
export const COMMON_CODES = Object.freeze({
  "01": "APPLICATION_ERROR", "02": "DB_ERROR", "03": "NODATA_ERROR", "04": "HTTP_ERROR",
  "05": "SERVICETIME_OUT", "10": "INVALID_REQUEST_PARAMETER_ERROR",
  "11": "NO_MANDATORY_REQUEST_PARAMETERS_ERROR", "12": "NO_OPENAPI_SERVICE_ERROR",
  "20": "SERVICE_ACCESS_DENIED_ERROR", "21": "TEMPORARILY_DISABLE_THE_SERVICEKEY_ERROR",
  "22": "LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR",
  "30": "SERVICE_KEY_IS_NOT_REGISTERED_ERROR", "31": "DEADLINE_HAS_EXPIRED_ERROR",
  "32": "UNREGISTERED_IP_ERROR", "33": "UNSIGNED_CALL_ERROR", "99": "UNKNOWN_ERROR"
});

// ------------------------------------------------------------
// 키
// ------------------------------------------------------------

/**
 * 서비스 키를 **한 번만** 인코딩되게 맞춘다 (적재기 `normalizeServiceKey` 와 같은 규칙).
 *
 * 포털은 Encoding 키(`…%2B…%3D%3D`)와 Decoding 키(`…+…==`)를 함께 준다.
 * Encoding 키를 그대로 `URLSearchParams` 에 넣으면 `%` 가 `%25` 로 한 번 더
 * 인코딩돼 다른 문자열이 되고, 서버는 30(등록되지 않은 키)으로 답한다.
 * `%XX` 가 있으면 먼저 풀어 Decoding 키로 만든다 — 어느 쪽을 받아도 같은 요청이 된다.
 */
export function normalizeServiceKey(key) {
  const s = String(key ?? "").trim();
  if (!/%[0-9A-Fa-f]{2}/.test(s)) return s;
  try { return decodeURIComponent(s); } catch { return s; }
}

/** 키의 세 형태를 가리는 함수를 만든다. 키가 없으면 그대로 돌려준다. */
export function redactor(key) {
  const raw = String(key ?? "").trim();
  if (!raw) return s => String(s ?? "");
  const decoded = normalizeServiceKey(raw);
  const forms = [...new Set([raw, decoded, encodeURIComponent(decoded),
                             new URLSearchParams({ k: decoded }).toString().slice(2)])]
    .filter(f => f.length >= 4)
    .sort((a, b) => b.length - a.length);
  return s => forms.reduce((t, f) => t.split(f).join("***"), String(s ?? ""));
}

/** 로그에 실을 주소. **키는 절대 남기지 않는다.** */
export function maskUrl(url) {
  return String(url ?? "").replace(/([?&]serviceKey=)[^&]*/i, "$1***");
}

/** 요청 URL. 키가 들어 있으므로 이 문자열을 로그에 남기지 않는다 — `maskUrl` 을 거칠 것. */
export function buildUrl(op, params, key, base = API_BASE) {
  const qs = new URLSearchParams({ serviceKey: normalizeServiceKey(key), ...params });
  return `${String(base).replace(/\/+$/, "")}/${op}?${qs}`;
}

// ------------------------------------------------------------
// 응답 해석
// ------------------------------------------------------------

const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/**
 * XML 문자 참조를 되돌린다 — 이름 참조와 **숫자 참조**(`&#xD;` · `&#13;`) 모두.
 *
 * 적재기의 `decodeXml` 은 숫자 참조를 풀지 않아 `grw_evrnt_raw` 에 `&#xD;` 가
 * 글자 그대로 저장돼 있다(2026-09-30 DB 확인). 새 경로는 푼다.
 */
export function decodeXml(s) {
  return String(s ?? "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&(#[xX][0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (whole, body) => {
      if (body[0] === "#") {
        const hex = body[1] === "x" || body[1] === "X";
        const code = parseInt(hex ? body.slice(2) : body.slice(1), hex ? 16 : 10);
        if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return whole;
        try { return String.fromCodePoint(code); } catch { return whole; }
      }
      return NAMED[body] ?? whole;
    })
    .trim();
}

/** 평평한 태그 하나의 값. 없으면 null. */
function tag(xml, name) {
  const m = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(xml);
  return m ? decodeXml(m[1]) : null;
}

function xmlItems(xml) {
  const items = [];
  const itemRe = /<item>([\s\S]*?)<\/item>/g;
  let m;
  while ((m = itemRe.exec(xml))) {
    const row = {};
    const tagRe = /<([A-Za-z_][\w.-]*)>([\s\S]*?)<\/\1>/g;
    let t;
    while ((t = tagRe.exec(m[1]))) row[t[1]] = decodeXml(t[2]);
    items.push(row);
  }
  return items;
}

const asArray = v => v == null || v === "" ? [] : Array.isArray(v) ? v : [v];
const num = v => { const n = Number(String(v ?? "").trim()); return Number.isFinite(n) && String(v).trim() !== "" ? n : null; };

/**
 * 본문 → `{ kind, … }`. 던지지 않는다.
 *
 *   ok         { items, totalCount, resultCode, resultMsg }
 *   api_error  { code, message }       포털 공통 오류 · resultCode ≠ 00
 *   malformed  { message }
 *
 * 형식은 기본이 XML 이다 — 적재기가 `_type` 없이 받아 온 형식이 XML 이었다.
 * JSON 이 오면 JSON 으로 읽는다(`_type=json` 이 이 API 에서 동작하는지는 [확인 필요]
 * 이라 요청에 넣지 않는다).
 */
export function parseResponse(body) {
  const text = String(body ?? "").trim();
  if (!text) return { kind: "malformed", message: "빈 본문" };

  if (text.startsWith("{")) {
    let j;
    try { j = JSON.parse(text); } catch { return { kind: "malformed", message: "JSON 해석 실패" }; }
    const header = j?.response?.header;
    const bodyObj = j?.response?.body;
    if (!header && !bodyObj) return { kind: "malformed", message: "response.header/body 없음" };
    const code = String(header?.resultCode ?? "").trim();
    if (code && code !== "00") {
      return { kind: "api_error", code, message: String(header?.resultMsg ?? COMMON_CODES[code] ?? "") };
    }
    return { kind: "ok", resultCode: code || null,
             resultMsg: String(header?.resultMsg ?? "").trim() || null,
             items: asArray(bodyObj?.items?.item ?? bodyObj?.items),
             totalCount: num(bodyObj?.totalCount) };
  }

  if (!text.startsWith("<")) return { kind: "malformed", message: "XML·JSON 이 아님" };

  // 포털 게이트웨이 오류 — <OpenAPI_ServiceResponse><cmmMsgHeader>…
  const reason = tag(text, "returnReasonCode");
  if (reason !== null && reason !== "00") {
    return { kind: "api_error", code: reason,
             message: tag(text, "returnAuthMsg") || tag(text, "errMsg") || COMMON_CODES[reason] || "" };
  }

  if (!/<response[\s>]/.test(text)) return { kind: "malformed", message: "<response> 없음" };

  const code = tag(text, "resultCode");
  if (code !== null && code !== "00") {
    return { kind: "api_error", code, message: tag(text, "resultMsg") || COMMON_CODES[code] || "" };
  }
  return { kind: "ok", resultCode: code, resultMsg: tag(text, "resultMsg"),
           items: xmlItems(text), totalCount: num(tag(text, "totalCount")) };
}

// ------------------------------------------------------------
// 호출
// ------------------------------------------------------------

function fail(type, message, extra = {}) {
  return { ok: false, error: { type, message, ...extra } };
}

/**
 * 오퍼레이션 한 번. `{ ok:true, items, totalCount }` 또는 `{ ok:false, error }`.
 *
 * 2xx 가 아니어도 **본문을 읽는다** — 게이트웨이가 403 에 `returnReasonCode` 를
 * 실어 보내는 경우 원인이 본문에만 있다. 적재기는 이 본문을 버려서 Batch 2 의
 * 403 원인을 로그로 알 수 없었다. 본문 조각은 키를 가린 뒤에만 싣는다.
 *
 * @param {{serviceKey:string, fetchImpl?:Function, timeoutMs?:number, base?:string}} ctx
 */
export async function callOperation(op, params, ctx = {}) {
  const key = String(ctx.serviceKey ?? "").trim();
  if (!key) return fail(ERROR.NO_KEY, "서비스 키가 없습니다 — 요청하지 않았습니다");
  const hide = redactor(key);
  const doFetch = ctx.fetchImpl ?? globalThis.fetch;
  const timeoutMs = Number.isInteger(ctx.timeoutMs) && ctx.timeoutMs > 0 ? ctx.timeoutMs : DEFAULT_TIMEOUT_MS;
  const url = buildUrl(op, params, key, ctx.base);

  let res;
  try {
    res = await doFetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    if (err?.name === "TimeoutError" || err?.name === "AbortError") {
      return fail(ERROR.TIMEOUT, `${op}: ${timeoutMs / 1000}초 안에 응답 없음`);
    }
    return fail(ERROR.NETWORK, hide(`${op}: ${err?.cause?.code || err?.message || "연결 실패"}`));
  }

  let body = "";
  try { body = await res.text(); } catch { body = ""; }
  const parsed = parseResponse(body);

  if (!res.ok) {
    return fail(ERROR.HTTP, hide(`${op}: HTTP ${res.status}`), {
      httpStatus: res.status,
      ...(parsed.kind === "api_error" ? { code: parsed.code, codeName: COMMON_CODES[parsed.code] || "",
                                          apiMessage: hide(parsed.message) } : {}),
      bodySnippet: hide(body.slice(0, 200))
    });
  }
  if (parsed.kind === "api_error") {
    return fail(ERROR.API, hide(`${op}: ${parsed.code} ${parsed.message}`.trim()), {
      code: parsed.code, codeName: COMMON_CODES[parsed.code] || ""
    });
  }
  if (parsed.kind === "malformed") return fail(ERROR.MALFORMED, `${op}: ${parsed.message}`);
  return { ok: true, items: parsed.items, totalCount: parsed.totalCount };
}

// ------------------------------------------------------------
// normalized record
// ------------------------------------------------------------

/** 비교용 — 유니코드 NFC + 앞뒤 공백. `syncOne` · `plantTaxaSource` 와 같은 규칙. */
export function nfcTrim(v) {
  return String(v ?? "").normalize("NFC").trim();
}

const textOrNull = v => { const s = String(v ?? "").trim(); return s === "" ? null : s; };

/** 뽑기 하나가 실패해도 레코드 전체를 버리지 않는다 — 그 칸만 비우고 경고를 남긴다. */
function safely(fn, input, field, warnings) {
  try { return fn(input); }
  catch (err) { warnings.push(`${field}: ${err?.message || err}`); return null; }
}

/**
 * `plantPilbkInfo` 상세 1행 → normalized plant record. 만들 수 없으면 null.
 *
 * UI·DB 코드는 이 모양만 본다 — KNA 필드명(`plantGnrlNm` 등)을 알 필요가 없다.
 * 필드명 매핑은 `plantResourceProvider.mapDetailRow` 가 정본이고, 여기서는 그
 * 결과를 받아 정리만 한다. 문장에서 값을 뽑는 규칙은 `knaTaxonText` 가 정본이다.
 *
 *   koreanName / scientificName        원문 그대로
 *   scientificNameCanonical            명명자를 뗀 학명 (품종·계급은 남는다)
 *   family / genus                     국명 (plant_taxa 와 같은 칸)
 *   familyLatin / genusLatin           학명
 *   growthForm                         형태 원문에서 그대로 인용한 생육형
 *   category                           = growthForm. 초화·관목 같은 묶음으로 바꾸지
 *                                      않는다 — 그건 추론이다
 *   bloomMonths                        형태 원문의 꽃 문장에서 읽은 달. 없으면 []
 *   lightCondition                     생육환경 원문의 광조건 낱말. 없으면 null
 *   sourceId / source                  도감번호 / "KNA_PLANT_RESOURCE"
 *   sourceUpdatedAt                    null — 이 API 는 갱신 시각을 주지 않는다
 *   rawSourceText                      뽑기의 근거가 된 원문 전부
 *
 * 국명·학명·도감번호 중 하나라도 없으면 레코드를 만들지 않는다 — 되짚을 수 없거나
 * 무엇인지 알 수 없는 레코드는 없는 것보다 나쁘다.
 */
export function toNormalizedPlant(detailRow, { fetchedAt = new Date().toISOString() } = {}) {
  const d = mapDetailRow(detailRow);
  if (!d) return null;
  const sourceId = textOrNull(d.recordId);
  const koreanName = textOrNull(d.koreanName) && nfcTrim(d.koreanName);
  const scientificName = textOrNull(d.scientificName);
  if (!sourceId || !koreanName || !scientificName) return null;

  const warnings = [];
  const shpe = textOrNull(d.formRaw);
  const env = textOrNull(d.growthEnvironmentRaw);
  const growthForm = shpe ? safely(growthFormFrom, shpe, "growthForm", warnings) : null;
  const months = shpe ? safely(floweringMonthsFrom, shpe, "bloomMonths", warnings) : null;
  const light = env ? safely(sunlightFrom, env, "lightCondition", warnings) : null;

  return {
    koreanName,
    scientificName,
    scientificNameCanonical: canonicalScientificName(scientificName),
    family: textOrNull(d.familyNameKo),
    genus: textOrNull(d.genusNameKo),
    familyLatin: textOrNull(d.familyNameLatin),
    genusLatin: textOrNull(d.genusNameLatin),
    growthForm: growthForm || null,
    category: growthForm || null,
    bloomMonths: Array.isArray(months) ? months : [],
    lightCondition: light || null,
    sourceId,
    source: SOURCE,
    sourceUpdatedAt: null,
    fetchedAt,
    rawSourceText: {
      shpe, grwEvrntDesc: env,
      dstrb: textOrNull(d.distributionRaw), orplcNm: textOrNull(d.originRaw),
      brdMthdDesc: textOrNull(d.propagationRaw), farmSpftDesc: textOrNull(d.cultivationRaw),
      notRcmmGnrlNm: textOrNull(d.notRecommendedNameRaw), note: textOrNull(d.sourceNoteRaw)
    },
    parseWarnings: warnings
  };
}

// ------------------------------------------------------------
// 국명 정확 일치
// ------------------------------------------------------------

/**
 * 국명 하나 → 정확히 같은 국명의 식물 **1건**의 normalized record.
 *
 * `plantPilbkSearch` 는 부분 일치로 거른다(산수국 → 떡잎산수국이 먼저 온다,
 * 2026-09-23 실측). 그래서 검색 결과는 후보일 뿐이고, 국명이 NFC+trim 후
 * **정확히** 같은 것만 센다.
 *
 *   0건  → NO_MATCH   (reason: EMPTY_RESULT · NO_EXACT_NAME)
 *   1건  → FOUND      (상세를 한 번 더 확인한 뒤)
 *   2건+ → AMBIGUOUS  (임의로 고르지 않는다)
 *
 * 적재기와 다른 점 — 적재기는 첫 정확 일치에서 **멈춰서** 같은 국명의 다른
 * 분류군을 볼 수 없었다. 여기서는 받은 후보를 **모두** 확인한다.
 *
 * INCOMPLETE — 받은 행보다 totalCount 가 크면 나머지 페이지에 같은 국명이 있을 수
 * 있다. 유일함을 증명할 수 없으므로 FOUND 로 올리지 않는다. (다음 페이지를 받는
 * 파라미터는 이 API 에서 확인되지 않아 쓰지 않는다.)
 *
 * 검색 행에 국명(`plantGnrlNm`)이 실려 오면 상세 조회를 줄이는 데 쓴다. 실려
 * 오는지는 [확인 필요] 라, 없으면 후보마다 상세를 받아 상세의 국명으로 비교한다.
 * 어느 쪽이든 채택 전에 상세의 국명을 다시 확인한다.
 *
 * @returns {Promise<{status, query, record?, matches?, candidates, reason?, error?}>}
 */
export async function findExactPlant(koreanName, ctx = {}) {
  const query = nfcTrim(koreanName);
  if (!query) return { status: STATUS.ERROR, query, candidates: [],
                       error: { type: ERROR.BAD_INPUT, message: "빈 검색어" } };
  const rows = Number.isInteger(ctx.rows) && ctx.rows > 0 ? ctx.rows : DEFAULT_ROWS;
  const fetchedAt = ctx.now ?? new Date().toISOString();

  const found = await callOperation(SEARCH_OP, { reqSearchWrd: query, numOfRows: String(rows) }, ctx);
  if (!found.ok) return { status: STATUS.ERROR, query, candidates: [], error: found.error };

  const searchRows = found.items;
  if (!searchRows.length) return { status: STATUS.NO_MATCH, query, candidates: [], reason: "EMPTY_RESULT" };

  const numbers = searchRows.map(mapSearchRow);
  if (numbers.some(n => !n)) {
    return { status: STATUS.ERROR, query, candidates: [],
             error: { type: ERROR.MALFORMED, message: "검색 행에 plantPilbkNo 가 없음" } };
  }

  // 검색 행이 국명을 모두 갖고 있으면 그것으로 먼저 거른다.
  const namesInSearch = searchRows.every(r => nfcTrim(r?.plantGnrlNm) !== "");
  const toCheck = namesInSearch
    ? numbers.filter((_, i) => nfcTrim(searchRows[i].plantGnrlNm) === query)
    : numbers;

  const candidates = namesInSearch
    ? numbers.map((no, i) => ({ sourceId: no, koreanName: nfcTrim(searchRows[i].plantGnrlNm) }))
    : [];
  const matches = [];
  for (const no of toCheck) {
    const detail = await callOperation(DETAIL_OP, { reqPlantPilbkNo: no }, ctx);
    if (!detail.ok) {
      return { status: STATUS.DETAIL_FAILED, query, candidates, error: detail.error, failedSourceId: no };
    }
    if (detail.items.length !== 1) {
      return { status: STATUS.DETAIL_FAILED, query, candidates, failedSourceId: no,
               error: { type: ERROR.MALFORMED, message: `상세 행이 ${detail.items.length}건 (1건이어야 함)` } };
    }
    const record = toNormalizedPlant(detail.items[0], { fetchedAt });
    if (!record || record.sourceId !== String(no)) {
      return { status: STATUS.DETAIL_FAILED, query, candidates, failedSourceId: no,
               error: { type: ERROR.MALFORMED, message: "상세에 국명·학명·도감번호가 없거나 번호가 다름" } };
    }
    if (!namesInSearch) candidates.push({ sourceId: record.sourceId, koreanName: record.koreanName });
    if (record.koreanName === query) matches.push(record);
  }

  const brief = matches.map(r => ({ sourceId: r.sourceId, koreanName: r.koreanName,
                                    scientificName: r.scientificName }));
  const truncated = found.totalCount != null && found.totalCount > searchRows.length;

  if (matches.length === 0) {
    return truncated
      ? { status: STATUS.INCOMPLETE, query, candidates, matches: brief,
          reason: `검색 ${found.totalCount}건 중 ${searchRows.length}건만 받음 — 정확 일치가 뒤에 있을 수 있음` }
      : { status: STATUS.NO_MATCH, query, candidates, reason: "NO_EXACT_NAME" };
  }
  if (matches.length > 1) return { status: STATUS.AMBIGUOUS, query, candidates, matches: brief };
  if (truncated) {
    return { status: STATUS.INCOMPLETE, query, candidates, matches: brief,
             reason: `검색 ${found.totalCount}건 중 ${searchRows.length}건만 받음 — 같은 국명이 더 있을 수 있음` };
  }
  return { status: STATUS.FOUND, query, candidates, matches: brief, record: matches[0] };
}
