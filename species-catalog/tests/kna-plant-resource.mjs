#!/usr/bin/env node
/**
 * 국립수목원 식물자원 API client · normalized record 회귀 테스트 (T12-5).
 *
 *   node species-catalog/tests/kna-plant-resource.mjs
 *
 * 네트워크를 쓰지 않는다 — fetch 를 주입한다. 서비스 키도 쓰지 않는다
 * (아래 KEY 는 형태만 흉내 낸 가짜 값이다).
 *
 * ## 데이터의 출처
 *
 *   상세 원문(shpe · grwEvrntDesc)  `plant_taxa` 실측 원문 — 적재기가 받아 저장한
 *                                   산수국(2026-09-23) · 맥문동 · 금계국(2026-09-28)
 *   국명 · 학명 · 과 · 속 (국명)     같은 행의 실측 값
 *   XML/JSON 봉투                   공공데이터포털 공통 규격을 **재현**한 것 — 이 API
 *                                   의 실측 원문이 아니다
 *   도감번호 · 라틴 과/속 · 떡잎산수국 행   테스트용 (TEST-*)
 *   오류 본문(코드 30)              포털 공통 규격 모양 재현. 코드 30 과 그 문구는
 *                                   2026-09-30 브라우저 실측과 같다
 */

import * as K from "../services/knaPlantResource.js";

let pass = 0, fail = 0; const failed = [];
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  ok ? pass++ : (fail++, failed.push(label));
  console.log(`${ok ? "✓" : "✗"} ${label}` +
              (ok ? "" : `\n    기대: ${JSON.stringify(expected)}\n    실제: ${JSON.stringify(actual)}`));
}
function section(t) { console.log(`\n── ${t} ${"─".repeat(Math.max(0, 48 - t.length))}`); }

/** 가짜 키 — Encoding 키 모양(`%2B` · `%3D`). 실제 키가 아니다. */
const KEY = "FAKEkey0123%2Babc%2Fdef%3D%3D";
const KEY_DECODED = "FAKEkey0123+abc/def==";

// ------------------------------------------------------------
// 실측 원문 (plant_taxa)
// ------------------------------------------------------------
const SANSUGUK = {
  plantGnrlNm: "산수국", plantSpecsScnm: "Hydrangea serrata (Thunb.) Ser.",
  familyKorNm: "범의귀과", genusKorNm: "수국속",
  shpe: "낙엽활엽관목이며, 수형은 반구형이다. 잔뿌리와 보통 뿌리가 있다. 줄기는 높이가 1m에 달하며 밑에서 많은 줄기를 내어 번성하고 일년생가지에 잔털이 있다. 잎은 마주나기하고 타원형 또는 달걀 모양이며 끝이 꼬리처럼 긴 예첨두이고 밑부분이 원저 또는 예저이며 길이 5~15㎝, 폭 2~10㎝로서 가장자리에 날카로운 톱니가 있고, 측맥과 뒷면 맥 위에 털이 나 있다. 꽃은 7~8월에 당해에 자란 가지 끝에 큰 편평꽃차례가 달리며 털이 있고 그 둘레에 있는 무성꽃은 지름 2~3㎝이며 꽃받침 조각은 꽃잎같고 3~5개이며 백홍벽색이거나 벽색이다. 양성의 꽃은 꽃받침 조각이 작고 꽃잎과 함께 각각 5개이다.(수국은 전부 무성꽃) 수술은 5개이고 암술대와 더불어 길이 3~4㎜이다. 암술은 1개이고 암술대는 3~4개이다. 열매는 9~10월에 익으며 소형의 거꿀달걀 모양 삭과이다.",
  grwEvrntDesc: "▶산골짝이나 전석지(轉石地)에서 자란다. 그늘진 계곡에서 다수가 군집을 이루고 건조한 바위틈이나 습한 계곡에서도 잘 자란다. \r\n▶내음성과 내한성,내공해성이 강하다. 비옥하고 보습성이 충분한 사질양토를 좋아한다."
};
const MAEKMUNDONG = {
  plantGnrlNm: "맥문동", plantSpecsScnm: "Liriope muscari (Decne.) L.H.Bailey",
  familyKorNm: "백합과", genusKorNm: "맥문동속",
  shpe: "여러해살이풀. 근경은 굵고 짧으며 딱딱하고 옆으로 뻗지 않으며 백색의 굵은 뿌리가 길게 뻗고 잔뿌리가 내린다. 뿌리끝에는 백색의 덩이뿌리가 달린다. 꽃대 높이는 30~50㎝ 내외이다. 잎은 짙은 녹색이며 밑에서 모여나기하고 길이 30~50㎝, 폭 8~12㎜로서 끝이 뾰족해지다가 둔해지기도 하며 11~15개의 세로맥이 있고 밑부분이 가늘어져서 엽병 비슷하게 된다. 꽃은 5~6월에 피며 꽃대는 30~50㎝ 이고 꽃이 3~5개씩 마디마다 모여 달리며 총상꽃차례는 길이 8~12㎝이다. 꽃자루는 길이 2~5㎜이고 꽃 밑부분 또는 중앙 윗부분에 관절이 있으며 화피열편은 6개이고 길이 4㎜로서 연한 자주색이다. 수술은 6개이고 수술대는 구불구불하며 암술대는 1개이다. 열매는 얇은 껍질이 일찍 벗겨지면서 흑색종자가 노출된다."
};
const GEUMGYEGUK = {
  plantGnrlNm: "금계국", plantSpecsScnm: "Coreopsis basalis (Otto & A.Dietr.) S.F.Blake",
  familyKorNm: "국화과", genusKorNm: "기생초속",
  shpe: "줄기는 높이 30~60㎝이고 윗부분에서 가지가 갈라지며 잔털이 있거나 없다. 잎은 마주나기하며 1회우상복엽이며 밑부분의 것은 엽병이 있으나 윗부분의 것은 엽병이 없고 측열편은 타원형 또는 달걀 모양이며 정열편은 가장 크고 둥근 달걀 모양으로서 가장자리가 모두 밋밋하다. 꽃은 6~8월에 피며 지름 2.5~5㎝로서 원줄기와 가지 끝에 1개씩 달리고 총포조각은 2줄로 배열되며 외포편은 8개이고 선형으로서 녹색이며 내포편은 넓은 타원형이고 갈색이다. 혀꽃은 8개로서 황금색이며 윗가장자리가 불규칙하게 5개로 갈라지고 밑부분이 자갈색 또는 흑자색이며 통상화는 황갈색 또는 암자색이다. 수과로 가장자리는 두껍고 거꿀달걀 모양이다."
};

// ------------------------------------------------------------
// 봉투 재현 (실측 아님)
// ------------------------------------------------------------
const xmlEscape = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const itemXml = o => `<item>${Object.entries(o).map(([k, v]) => `<${k}>${xmlEscape(v)}</${k}>`).join("")}</item>`;
const okXml = (items, totalCount = items.length) =>
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><response><header><resultCode>00</resultCode>` +
  `<resultMsg>NORMAL SERVICE.</resultMsg></header><body><items>${items.map(itemXml).join("")}</items>` +
  `<numOfRows>10</numOfRows><pageNo>1</pageNo><totalCount>${totalCount}</totalCount></body></response>`;
const gatewayError = (code, auth) =>
  `<OpenAPI_ServiceResponse><cmmMsgHeader><errMsg>SERVICE ERROR</errMsg>` +
  `<returnAuthMsg>${auth}</returnAuthMsg><returnReasonCode>${code}</returnReasonCode></cmmMsgHeader></OpenAPI_ServiceResponse>`;

const detailOf = (no, p) => ({ plantPilbkNo: no, ...p });

/**
 * fetch 흉내. 주소로 오퍼레이션을 가려 응답한다. 부른 URL 을 남긴다.
 * routes: { search: (params) => [status, body], detail: (params) => [status, body] }
 */
function fakeFetch(routes) {
  const calls = [];
  const fetchImpl = async (url) => {
    const u = new URL(url);
    calls.push(u);
    const op = u.pathname.split("/").pop();
    const route = op === "plantPilbkSearch" ? routes.search : routes.detail;
    const [status, body] = route(Object.fromEntries(u.searchParams));
    return { ok: status >= 200 && status < 300, status, async text() { return body; } };
  };
  return { calls, fetchImpl };
}
const detailRoute = map => params => {
  const d = map[params.reqPlantPilbkNo];
  return d ? [200, okXml([d])] : [200, okXml([])];
};
const ctxWith = f => ({ serviceKey: KEY, fetchImpl: f.fetchImpl, now: "2026-09-30T00:00:00.000Z" });

// ============================================================
section("1. 요청 모양 · 키 처리");
// ============================================================
{
  const f = fakeFetch({
    search: () => [200, okXml([{ plantPilbkNo: "TEST-1", plantGnrlNm: "산수국" }])],
    detail: detailRoute({ "TEST-1": detailOf("TEST-1", SANSUGUK) })
  });
  await K.findExactPlant("산수국", ctxWith(f));
  const [s, d] = f.calls;
  check("검색 주소", `${s.origin}${s.pathname}`, "https://apis.data.go.kr/1400119/PlantResource/plantPilbkSearch");
  check("검색 파라미터 — 세 개뿐, _type 없음", [...s.searchParams.keys()], ["serviceKey", "reqSearchWrd", "numOfRows"]);
  check("검색어", s.searchParams.get("reqSearchWrd"), "산수국");
  check("상세 주소", d.pathname, "/1400119/PlantResource/plantPilbkInfo");
  check("상세 파라미터", [...d.searchParams.keys()], ["serviceKey", "reqPlantPilbkNo"]);
  check("Encoding 키는 한 번만 인코딩된다 — 서버가 받는 키는 Decoding 키",
        s.searchParams.get("serviceKey"), KEY_DECODED);
  check("URL 에 %25 (이중 인코딩) 가 없다", s.href.includes("%25"), false);
  check("Decoding 키도 같은 요청", K.buildUrl("x", {}, KEY_DECODED), K.buildUrl("x", {}, KEY));
  check("maskUrl 은 키를 가린다", K.maskUrl(s.href).includes("FAKEkey"), false);
  const hide = K.redactor(KEY);
  check("redactor — 원문·디코딩·인코딩 세 형태 모두 가린다",
        [hide(KEY), hide(KEY_DECODED), hide(encodeURIComponent(KEY_DECODED))], ["***", "***", "***"]);

  const nf = fakeFetch({ search: () => [200, okXml([])], detail: () => [200, okXml([])] });
  const noKey = await K.findExactPlant("산수국", { fetchImpl: nf.fetchImpl });
  check("키가 없으면 요청하지 않는다", [noKey.status, noKey.error.type, nf.calls.length], ["ERROR", "NO_KEY", 0]);
  const blank = await K.findExactPlant("  ", ctxWith(nf));
  check("빈 검색어 → BAD_INPUT, 요청 없음", [blank.error.type, nf.calls.length], ["BAD_INPUT", 0]);
}

// ============================================================
section("2. 국명 정확 일치 — 검색 행에 국명이 있을 때");
// ============================================================
{
  // 산수국을 찾으면 떡잎산수국이 먼저 온다 (2026-09-23 실측 순서). 행은 테스트용.
  const search = [{ plantPilbkNo: "TEST-2", plantGnrlNm: "떡잎산수국" },
                  { plantPilbkNo: "TEST-1", plantGnrlNm: "산수국" }];
  const f = fakeFetch({ search: () => [200, okXml(search)],
                        detail: detailRoute({ "TEST-1": detailOf("TEST-1", SANSUGUK) }) });
  const r = await K.findExactPlant("산수국", ctxWith(f));
  check("정확 일치 1건 → FOUND", r.status, "FOUND");
  check("첫 행(떡잎산수국)을 채택하지 않는다", r.record.sourceId, "TEST-1");
  check("상세는 일치한 후보만 부른다", f.calls.filter(u => u.pathname.endsWith("plantPilbkInfo")).length, 1);
  check("후보 목록은 모두 남긴다", r.candidates.map(c => c.koreanName), ["떡잎산수국", "산수국"]);

  const partial = fakeFetch({ search: () => [200, okXml([search[0]])], detail: detailRoute({}) });
  const p = await K.findExactPlant("산수국", ctxWith(partial));
  check("부분 일치만 → NO_MATCH", [p.status, p.reason], ["NO_MATCH", "NO_EXACT_NAME"]);
  check("NO_MATCH 에는 record 가 없다", "record" in p, false);

  const two = fakeFetch({
    search: () => [200, okXml([{ plantPilbkNo: "TEST-1", plantGnrlNm: "산수국" },
                               { plantPilbkNo: "TEST-3", plantGnrlNm: "산수국" }])],
    detail: detailRoute({ "TEST-1": detailOf("TEST-1", SANSUGUK),
                          "TEST-3": detailOf("TEST-3", { ...SANSUGUK, plantSpecsScnm: "Hydrangea serrata f. TESTforma" }) })
  });
  const a = await K.findExactPlant("산수국", ctxWith(two));
  check("정확 일치 2건 → AMBIGUOUS", a.status, "AMBIGUOUS");
  check("AMBIGUOUS 는 두 학명을 모두 알려 준다", a.matches.map(m => m.scientificName),
        ["Hydrangea serrata (Thunb.) Ser.", "Hydrangea serrata f. TESTforma"]);
  check("AMBIGUOUS 에는 record 가 없다", "record" in a, false);

  const empty = await K.findExactPlant("산수국", ctxWith(fakeFetch({ search: () => [200, okXml([])], detail: detailRoute({}) })));
  check("검색 0건 → NO_MATCH (EMPTY_RESULT)", [empty.status, empty.reason], ["NO_MATCH", "EMPTY_RESULT"]);

  const nfd = await K.findExactPlant("산수국".normalize("NFD"), ctxWith(fakeFetch({
    search: () => [200, okXml(search)], detail: detailRoute({ "TEST-1": detailOf("TEST-1", SANSUGUK) }) })));
  check("NFD 검색어도 NFC 로 맞춰 비교", [nfd.status, nfd.query], ["FOUND", "산수국"]);
}

// ============================================================
section("3. 국명 정확 일치 — 검색 행에 국명이 없을 때");
// ============================================================
{
  // 검색 응답이 도감번호만 준다면(실측으로 확인된 것은 plantPilbkNo 뿐) 후보마다
  // 상세를 받아 상세의 국명으로 비교한다. 적재기와 달리 첫 일치에서 멈추지 않는다.
  const search = [{ plantPilbkNo: "TEST-2" }, { plantPilbkNo: "TEST-1" }, { plantPilbkNo: "TEST-3" }];
  const f = fakeFetch({ search: () => [200, okXml(search)], detail: detailRoute({
    "TEST-2": detailOf("TEST-2", { ...SANSUGUK, plantGnrlNm: "떡잎산수국", plantSpecsScnm: "Hydrangea serrata f. coreana" }),
    "TEST-1": detailOf("TEST-1", SANSUGUK),
    "TEST-3": detailOf("TEST-3", { ...SANSUGUK, plantGnrlNm: "TEST-다른국명" }) }) });
  const r = await K.findExactPlant("산수국", ctxWith(f));
  check("모든 후보의 상세를 받는다 (멈추지 않는다)", f.calls.filter(u => u.pathname.endsWith("plantPilbkInfo")).length, 3);
  check("정확 일치 1건 → FOUND", [r.status, r.record?.sourceId], ["FOUND", "TEST-1"]);
  check("후보는 상세의 국명으로 남긴다", r.candidates.map(c => c.koreanName), ["떡잎산수국", "산수국", "TEST-다른국명"]);

  const f2 = fakeFetch({ search: () => [200, okXml([{ plantPilbkNo: "TEST-1" }, { plantPilbkNo: "TEST-4" }])],
    detail: detailRoute({ "TEST-1": detailOf("TEST-1", SANSUGUK), "TEST-4": detailOf("TEST-4", SANSUGUK) }) });
  check("상세로 확인한 정확 일치 2건 → AMBIGUOUS (적재기는 여기서 첫 건을 채택했다)",
        (await K.findExactPlant("산수국", ctxWith(f2))).status, "AMBIGUOUS");
}

// ============================================================
section("4. 잘린 검색 결과 → INCOMPLETE");
// ============================================================
{
  const f = fakeFetch({ search: () => [200, okXml([{ plantPilbkNo: "TEST-1", plantGnrlNm: "산수국" }], 37)],
                        detail: detailRoute({ "TEST-1": detailOf("TEST-1", SANSUGUK) }) });
  const r = await K.findExactPlant("산수국", ctxWith(f));
  check("totalCount 37 > 받은 1건 → FOUND 로 올리지 않는다", r.status, "INCOMPLETE");
  check("INCOMPLETE 에는 record 가 없다", "record" in r, false);
  const f2 = fakeFetch({ search: () => [200, okXml([{ plantPilbkNo: "TEST-2", plantGnrlNm: "떡잎산수국" }], 37)],
                         detail: detailRoute({}) });
  check("일치 0건이어도 잘렸으면 NO_MATCH 가 아니라 INCOMPLETE",
        (await K.findExactPlant("산수국", ctxWith(f2))).status, "INCOMPLETE");
}

// ============================================================
section("5. 상세 → normalized record (실측 원문)");
// ============================================================
{
  const rec = K.toNormalizedPlant(detailOf("TEST-1", SANSUGUK), { fetchedAt: "2026-09-30T00:00:00.000Z" });
  check("국명", rec.koreanName, "산수국");
  check("학명 원문은 그대로", rec.scientificName, "Hydrangea serrata (Thunb.) Ser.");
  check("학명 canonical 은 따로", rec.scientificNameCanonical, "Hydrangea serrata");
  check("과 · 속 (국명)", [rec.family, rec.genus], ["범의귀과", "수국속"]);
  check("라틴 과 · 속 — 없으면 null (지어내지 않는다)", [rec.familyLatin, rec.genusLatin], [null, null]);
  check("생육형 — 형태 원문에서 인용", rec.growthForm, "낙엽 활엽 관목");
  check("category = growthForm (묶음으로 바꾸지 않는다)", rec.category, "낙엽 활엽 관목");
  check("개화월 — 꽃 문장만 (열매 9~10월은 빼고)", rec.bloomMonths, [7, 8]);
  check("광조건 — 원문에 광조건 낱말이 없으면 null", rec.lightCondition, null);
  check("sourceId = 도감번호", rec.sourceId, "TEST-1");
  check("source", rec.source, "KNA_PLANT_RESOURCE");
  check("sourceUpdatedAt — API 가 주지 않으므로 null", rec.sourceUpdatedAt, null);
  check("fetchedAt", rec.fetchedAt, "2026-09-30T00:00:00.000Z");
  check("원문 보존 — 형태", rec.rawSourceText.shpe, SANSUGUK.shpe);
  check("원문 보존 — 생육환경", rec.rawSourceText.grwEvrntDesc, SANSUGUK.grwEvrntDesc);
  check("경고 없음", rec.parseWarnings, []);

  const withLatin = K.toNormalizedPlant(detailOf("TEST-9", { ...SANSUGUK, familyNm: "TEST-Familyaceae", genusNm: "TEST-Genus" }));
  check("라틴 과 · 속 매핑 (테스트 값)", [withLatin.familyLatin, withLatin.genusLatin], ["TEST-Familyaceae", "TEST-Genus"]);

  const mm = K.toNormalizedPlant(detailOf("TEST-5", MAEKMUNDONG));
  check("맥문동 — 생육형 '여러해살이풀'", mm.growthForm, "여러해살이풀");
  check("맥문동 — 개화 5~6월", mm.bloomMonths, [5, 6]);
  check("맥문동 — canonical", mm.scientificNameCanonical, "Liriope muscari");
  check("생육환경 원문이 없으면 광조건 null", mm.lightCondition, null);

  const gg = K.toNormalizedPlant(detailOf("TEST-6", GEUMGYEGUK));
  check("금계국 — 개화 6~8월", gg.bloomMonths, [6, 7, 8]);
  check("금계국 — 생육형 낱말이 없으면 null", gg.growthForm, null);

  const light = K.toNormalizedPlant(detailOf("TEST-7", { ...MAEKMUNDONG, grwEvrntDesc: "▶반음지에서 잘 자란다 (테스트 문장)" }));
  check("광조건 — 원문 낱말을 그대로 (테스트 문장)", light.lightCondition, "반음지");

  const bare = K.toNormalizedPlant(detailOf("TEST-8", { plantGnrlNm: "TEST-원문없음", plantSpecsScnm: "Testus plantus" }));
  check("원문이 없어도 레코드는 만든다 — 뽑은 칸만 빈다",
        [bare.growthForm, bare.bloomMonths, bare.lightCondition], [null, [], null]);

  check("도감번호가 없으면 레코드를 만들지 않는다", K.toNormalizedPlant({ ...SANSUGUK }), null);
  check("국명이 없으면 만들지 않는다", K.toNormalizedPlant(detailOf("TEST-1", { ...SANSUGUK, plantGnrlNm: " " })), null);
  check("학명이 없으면 만들지 않는다", K.toNormalizedPlant(detailOf("TEST-1", { ...SANSUGUK, plantSpecsScnm: "" })), null);
  check("품종은 canonical 에 남는다",
        K.toNormalizedPlant(detailOf("TEST-1", { ...SANSUGUK, plantSpecsScnm: "Hydrangea serrata 'Miranda'" })).scientificNameCanonical,
        "Hydrangea serrata 'Miranda'");
}

// ============================================================
section("6. 응답 해석");
// ============================================================
{
  check("숫자 참조 &#xD; 를 푼다 (적재기는 글자 그대로 저장했다)", K.decodeXml("가&#xD;\n나"), "가\r\n나");
  check("십진 숫자 참조", K.decodeXml("&#54616;"), "하");
  check("이름 참조 · &amp; 는 마지막 한 번만", K.decodeXml("A &amp;lt; B &lt; C"), "A &lt; B < C");
  check("CDATA", K.decodeXml("<![CDATA[x < y]]>"), "x < y");

  const ok = K.parseResponse(okXml([{ plantPilbkNo: "TEST-1", plantGnrlNm: "산수국" }], 5));
  check("정상 XML", [ok.kind, ok.items.length, ok.totalCount, ok.resultCode], ["ok", 1, 5, "00"]);

  const json = K.parseResponse(JSON.stringify({ response: {
    header: { resultCode: "00", resultMsg: "NORMAL SERVICE." },
    body: { items: { item: { plantPilbkNo: "TEST-1", plantGnrlNm: "산수국" } }, totalCount: 1 } } }));
  check("JSON — item 이 객체 하나여도 배열로", [json.kind, json.items.length, json.totalCount], ["ok", 1, 1]);
  const jsonEmpty = K.parseResponse(JSON.stringify({ response: { header: { resultCode: "00" }, body: { items: "", totalCount: 0 } } }));
  check("JSON — items 가 빈 문자열이면 0건", [jsonEmpty.kind, jsonEmpty.items], ["ok", []]);

  check("빈 본문 → malformed", K.parseResponse("").kind, "malformed");
  check("HTML → malformed", K.parseResponse("<html><body>Bad Gateway</body></html>").kind, "malformed");
  check("깨진 JSON → malformed", K.parseResponse("{not json").kind, "malformed");
  check("평문 → malformed", K.parseResponse("Unauthorized").kind, "malformed");
  const g = K.parseResponse(gatewayError("30", "SERVICE_KEY_IS_NOT_REGISTERED_ERROR"));
  check("게이트웨이 오류 코드 30", [g.kind, g.code, g.message], ["api_error", "30", "SERVICE_KEY_IS_NOT_REGISTERED_ERROR"]);
  const rc = K.parseResponse(`<response><header><resultCode>99</resultCode><resultMsg>UNKNOWN_ERROR</resultMsg></header><body></body></response>`);
  check("resultCode 99", [rc.kind, rc.code], ["api_error", "99"]);
}

// ============================================================
section("7. 오류 구분 — 실패를 레코드로 바꾸지 않는다");
// ============================================================
{
  const run = async (routes, name = "산수국") => K.findExactPlant(name, ctxWith(fakeFetch(routes)));

  const c30 = await run({ search: () => [200, gatewayError("30", "SERVICE_KEY_IS_NOT_REGISTERED_ERROR")] });
  check("HTTP 200 + 코드 30 → API 오류", [c30.status, c30.error.type, c30.error.code, c30.error.codeName],
        ["ERROR", "API", "30", "SERVICE_KEY_IS_NOT_REGISTERED_ERROR"]);

  const h403 = await run({ search: () => [403, gatewayError("30", "SERVICE_KEY_IS_NOT_REGISTERED_ERROR")] });
  check("HTTP 403 + 본문 코드 30 → HTTP 오류이되 원인 코드를 싣는다",
        [h403.error.type, h403.error.httpStatus, h403.error.code], ["HTTP", 403, "30"]);

  const h500 = await run({ search: () => [500, "<html>Internal Server Error</html>"] });
  check("HTTP 500 · 코드 없는 본문", [h500.error.type, h500.error.httpStatus, "code" in h500.error], ["HTTP", 500, false]);

  const rc = await run({ search: () => [200, `<response><header><resultCode>22</resultCode><resultMsg>LIMITED</resultMsg></header></response>`] });
  check("resultCode ≠ 00 → API 오류", [rc.status, rc.error.type, rc.error.code], ["ERROR", "API", "22"]);

  const mal = await run({ search: () => [200, "Unauthorized"] });
  check("malformed 본문 → MALFORMED", [mal.status, mal.error.type], ["ERROR", "MALFORMED"]);
  const blank = await run({ search: () => [200, ""] });
  check("빈 본문 → MALFORMED", blank.error.type, "MALFORMED");

  const noNo = await run({ search: () => [200, okXml([{ plantGnrlNm: "산수국" }])] });
  check("검색 행에 도감번호가 없으면 MALFORMED", [noNo.status, noNo.error.type], ["ERROR", "MALFORMED"]);

  const timeout = await K.findExactPlant("산수국", { serviceKey: KEY,
    fetchImpl: async () => { throw Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" }); } });
  check("timeout → TIMEOUT", [timeout.status, timeout.error.type], ["ERROR", "TIMEOUT"]);

  const net = await K.findExactPlant("산수국", { serviceKey: KEY,
    fetchImpl: async (url) => { throw new Error(`fetch failed ${url}`); } });
  check("네트워크 오류 → NETWORK", net.error.type, "NETWORK");
  check("오류 문구에 키가 없다 (URL 이 섞여도)", /FAKEkey|abc%2Fdef|abc\/def/.test(net.error.message), false);

  const leak = await run({ search: () => [403, `echo ${KEY_DECODED} ${KEY} ${encodeURIComponent(KEY_DECODED)}`] });
  check("본문 조각에 키가 섞여도 가린다", /FAKEkey/.test(JSON.stringify(leak.error)), false);

  const dFail = await run({ search: () => [200, okXml([{ plantPilbkNo: "TEST-1", plantGnrlNm: "산수국" }])],
                            detail: () => [200, gatewayError("22", "LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR")] });
  check("상세 실패 → DETAIL_FAILED, 레코드 없음", [dFail.status, dFail.error.code, "record" in dFail], ["DETAIL_FAILED", "22", false]);

  const dEmpty = await run({ search: () => [200, okXml([{ plantPilbkNo: "TEST-1", plantGnrlNm: "산수국" }])],
                             detail: () => [200, okXml([])] });
  check("상세 0행 → DETAIL_FAILED", [dEmpty.status, dEmpty.error.type], ["DETAIL_FAILED", "MALFORMED"]);

  const dWrong = await run({ search: () => [200, okXml([{ plantPilbkNo: "TEST-1", plantGnrlNm: "산수국" }])],
                             detail: () => [200, okXml([detailOf("TEST-999", SANSUGUK)])] });
  check("상세 번호가 요청과 다르면 DETAIL_FAILED", dWrong.status, "DETAIL_FAILED");

  const dName = await run({ search: () => [200, okXml([{ plantPilbkNo: "TEST-1", plantGnrlNm: "산수국" }])],
                            detail: detailRoute({ "TEST-1": detailOf("TEST-1", { ...SANSUGUK, plantGnrlNm: "TEST-다른국명" }) }) });
  check("검색 행은 산수국인데 상세 국명이 다르면 채택하지 않는다", [dName.status, dName.reason], ["NO_MATCH", "NO_EXACT_NAME"]);
}

// ============================================================
section("8. JSON 응답으로도 같은 판정");
// ============================================================
{
  const j = (items, totalCount = items.length) => JSON.stringify({ response: {
    header: { resultCode: "00", resultMsg: "NORMAL SERVICE." }, body: { items: { item: items }, totalCount } } });
  const f = fakeFetch({ search: () => [200, j([{ plantPilbkNo: "TEST-1", plantGnrlNm: "산수국" }])],
                        detail: () => [200, j([detailOf("TEST-1", SANSUGUK)])] });
  const r = await K.findExactPlant("산수국", ctxWith(f));
  check("JSON → FOUND", [r.status, r.record?.bloomMonths], ["FOUND", [7, 8]]);
}

// ============================================================
section("9. probe 출력 — 키가 한 조각도 없다");
// ============================================================
{
  const { runProbe } = await import("./probe-kna-plant-resource.mjs");
  /** 출력에 키의 어떤 형태라도 남았는가. 짧은 조각(앞 8자)까지 본다. */
  const leaks = out => [KEY, KEY_DECODED, encodeURIComponent(KEY_DECODED),
                        new URLSearchParams({ k: KEY_DECODED }).toString().slice(2), "FAKEkey0"]
    .filter(f => out.includes(f));
  const probe = async (routes, fetchOverride) => {
    const lines = [];
    const f = fakeFetch(routes);
    const r = await runProbe({ serviceKey: KEY, name: "산수국", fetchImpl: fetchOverride ?? f.fetchImpl,
                               log: l => lines.push(String(l)) });
    return { r, out: lines.join("\n") };
  };

  const found = await probe({ search: () => [200, okXml([{ plantPilbkNo: "TEST-2", plantGnrlNm: "떡잎산수국" },
                                                        { plantPilbkNo: "TEST-1", plantGnrlNm: "산수국" }], 2)],
                              detail: detailRoute({ "TEST-1": detailOf("TEST-1", SANSUGUK) }) });
  check("FOUND 경로 — 키 없음", leaks(found.out), []);
  check("URL 의 serviceKey 는 [REDACTED]", found.out.includes("serviceKey=[REDACTED]"), true);
  check("HTTP · resultCode · resultMsg · totalCount · item 수를 적는다",
        found.out.includes("HTTP 200 · resultCode 00 · resultMsg NORMAL SERVICE. · totalCount 2 · item 2건"), true);
  check("후보 국명·번호", found.out.includes("떡잎산수국(TEST-2) · 산수국(TEST-1)"), true);
  check("상세 필드명", /필드\s+: plantPilbkNo, plantGnrlNm/.test(found.out), true);
  check("상세 호출 횟수", found.out.includes("상세 호출 : 1회"), true);
  check("최종 status", found.out.includes("최종 status : FOUND"), true);
  check("normalized record 를 적는다", found.out.includes('"sourceId": "TEST-1"'), true);
  check("원문은 글자 수만", found.out.includes("rawSourceText (글자 수)") && !found.out.includes("낙엽활엽관목이며"), true);

  const c30 = await probe({ search: () => [200, gatewayError("30", "SERVICE_KEY_IS_NOT_REGISTERED_ERROR")] });
  check("code 30 경로 — 키 없음", leaks(c30.out), []);
  check("code 30 을 적는다", c30.out.includes("resultCode 30 · resultMsg SERVICE_KEY_IS_NOT_REGISTERED_ERROR"), true);
  check("상세를 부르지 않았다고 적는다", c30.out.includes("상세 호출 : 하지 않음"), true);
  check("최종 status ERROR", c30.out.includes("최종 status : ERROR"), true);

  const echo = await probe({ search: () => [403, `echo ${KEY} ${KEY_DECODED} ${encodeURIComponent(KEY_DECODED)}`] });
  check("본문이 키를 되돌려 줘도 — 키 없음", leaks(echo.out), []);
  check("HTTP 403 을 적는다", echo.out.includes("HTTP 403"), true);

  const net = await probe({}, async url => { throw new Error(`fetch failed ${url}`); });
  check("네트워크 오류 문구에 URL 이 섞여도 — 키 없음", leaks(net.out), []);
  check("네트워크 오류를 적는다", net.out.includes("NETWORK"), true);
}

// ============================================================
section("10. 일괄 조회 — 판정 · 인증 오류 중단 · 키 없음");
// ============================================================
{
  const { runBatch, readNames, isAuthFailure } = await import("./kna-batch-normalize.mjs");
  const leaks = out => [KEY, KEY_DECODED, encodeURIComponent(KEY_DECODED), "FAKEkey0"].filter(f => out.includes(f));

  check("이름 파일 — 빈 줄·주석·중복 제거, NFC",
        readNames("산수국\n\n# 주석\n맥문동  # 뒤 주석\n산수국\n" + "금계국".normalize("NFD")), ["산수국", "맥문동", "금계국"]);

  // 산수국 FOUND · 맥문동(검색 0건) NO_MATCH · 금계국(정확 일치 2건) AMBIGUOUS
  const f = fakeFetch({
    search: p => {
      if (p.reqSearchWrd === "산수국") return [200, okXml([{ plantPilbkNo: "TEST-1", plantGnrlNm: "산수국" }])];
      if (p.reqSearchWrd === "금계국") return [200, okXml([{ plantPilbkNo: "TEST-6", plantGnrlNm: "금계국" },
                                                          { plantPilbkNo: "TEST-7", plantGnrlNm: "금계국" }])];
      return [200, okXml([])];
    },
    detail: detailRoute({ "TEST-1": detailOf("TEST-1", SANSUGUK),
                          "TEST-6": detailOf("TEST-6", GEUMGYEGUK),
                          "TEST-7": detailOf("TEST-7", { ...GEUMGYEGUK, plantSpecsScnm: "Coreopsis TESTsp." }) })
  });
  const lines = [];
  const rep = await runBatch({ names: ["산수국", "맥문동", "금계국"], serviceKey: KEY, fetchImpl: f.fetchImpl,
                               log: l => lines.push(l), delayMs: 0, now: () => "2026-12-14T00:00:00.000Z" });
  check("판정", rep.results.map(r => r.status), ["FOUND", "NO_MATCH", "AMBIGUOUS"]);
  check("요약", rep.summary, { FOUND: 1, NO_MATCH: 1, AMBIGUOUS: 1 });
  check("FOUND 만 record 를 갖는다", rep.results.map(r => "record" in r), [true, false, false]);
  check("AMBIGUOUS 는 두 학명을 남긴다", rep.results[2].matches.map(m => m.sourceId), ["TEST-6", "TEST-7"]);
  check("FOUND record 에 원문이 있다 (검토 재료)", rep.results[0].record.rawSourceText.shpe, SANSUGUK.shpe);
  check("인증 중단 없음", rep.stoppedBy, null);
  check("출력·결과에 키 없음", leaks(lines.join("\n") + JSON.stringify(rep)), []);

  // 첫 응답이 코드 30 이면 나머지를 부르지 않는다
  const f30 = fakeFetch({ search: () => [200, gatewayError("30", "SERVICE_KEY_IS_NOT_REGISTERED_ERROR")] });
  const l30 = [];
  const r30 = await runBatch({ names: ["산수국", "맥문동", "금계국"], serviceKey: KEY, fetchImpl: f30.fetchImpl,
                               log: l => l30.push(l), delayMs: 0 });
  check("코드 30 → 나머지는 SKIPPED", r30.results.map(r => r.status), ["ERROR", "SKIPPED", "SKIPPED"]);
  check("부른 횟수는 1회", f30.calls.length, 1);
  check("중단 사유", r30.stoppedBy, "code 30");
  check("코드 30 경로 — 키 없음", leaks(l30.join("\n") + JSON.stringify(r30)), []);

  const f403 = fakeFetch({ search: () => [403, `Forbidden ${KEY_DECODED}`] });
  const r403 = await runBatch({ names: ["산수국", "맥문동"], serviceKey: KEY, fetchImpl: f403.fetchImpl,
                                log: () => {}, delayMs: 0 });
  check("HTTP 403 → 중단", [r403.results.map(r => r.status), r403.stoppedBy], [["ERROR", "SKIPPED"], "HTTP 403"]);
  check("HTTP 403 결과에 키 없음", leaks(JSON.stringify(r403)), []);

  const f500 = fakeFetch({ search: () => [500, "<html>err</html>"] });
  const r500 = await runBatch({ names: ["산수국", "맥문동"], serviceKey: KEY, fetchImpl: f500.fetchImpl,
                                log: () => {}, delayMs: 0 });
  check("HTTP 500 은 인증 오류가 아니다 — 계속 부른다", r500.results.map(r => r.status), ["ERROR", "ERROR"]);

  check("isAuthFailure — 22(사용량)", isAuthFailure({ type: "API", code: "22" }), true);
  check("isAuthFailure — 99", isAuthFailure({ type: "API", code: "99" }), false);
  check("isAuthFailure — TIMEOUT", isAuthFailure({ type: "TIMEOUT" }), false);
}

// ============================================================
console.log("\n" + "=".repeat(52));
console.log(`통과 ${pass} · 실패 ${fail}`);
if (fail) { console.log("\n실패 항목:"); for (const l of failed) console.log("  ✗ " + l); }
console.log("=".repeat(52));
process.exit(fail ? 1 : 0);
