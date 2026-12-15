/**
 * plantImageUrl — 화면에 넣을 식물 사진 주소를 만든다.
 *
 * 국립수목원(KNA) 사진은 DB 에 원본 그대로 `http://www.nature.go.kr/fileUpload/...`
 * 로 저장돼 있다. https 페이지(GitHub Pages)에서는 이 주소를 그대로 쓰면
 * 브라우저가 막거나 https 로 올려 요청하다 실패해 사진이 뜨지 않는다.
 * 그래서 화면에서만 Supabase Edge Function `plant-image`(서울 리전)를
 * 거쳐 https 로 받는다. **DB 값은 바꾸지 않는다** — 원본 URL 이 정본이다.
 *
 * 그 밖의 주소(사용자 사진, https 외부 이미지, blob:/data:)는 그대로 둔다.
 */

import { SUPABASE_URL } from "./supabaseConfig.js";

export const RELAY_HOST = "www.nature.go.kr";
const RELAY_PREFIX = "/fileUpload/";
const RELAY_REGION = "ap-northeast-2";

/** 중계 대상인가 — Edge Function 의 허용 규칙과 같게 유지한다. */
export function needsRelay(url) {
  let u;
  try { u = new URL(String(url ?? "").trim()); } catch { return false; }
  return (u.protocol === "http:" || u.protocol === "https:")
    && u.hostname === RELAY_HOST && u.port === ""
    && u.pathname.startsWith(RELAY_PREFIX);
}

/**
 * @param {string} url   DB 에 저장된 원본 주소
 * @param {string} [base] Supabase 프로젝트 URL (테스트 주입용)
 * @returns {string} <img src> 에 넣을 주소. 빈 값이면 "".
 */
export function displayImageUrl(url, base = SUPABASE_URL) {
  const src = String(url ?? "").trim();
  if (!src) return "";
  const root = String(base ?? "").trim().replace(/\/+$/, "");
  if (!root || !needsRelay(src)) return src;
  const q = new URLSearchParams({ url: src, forceFunctionRegion: RELAY_REGION });
  return `${root}/functions/v1/plant-image?${q}`;
}
