// plant-image — 국립수목원 식물 사진 중계 (읽기 전용)
//
// 왜 필요한가
//   plant_images.image_url 은 KNA 원본 그대로 `http://www.nature.go.kr/...` 다.
//   GitHub Pages(https)에서 http 이미지를 넣으면 브라우저가 https 로 올려
//   요청하거나 차단하는데, 그 요청이 실패해 상세 화면에 사진이 뜨지 않았다.
//   이 함수가 서버에서 원본을 받아 https 로 그대로 돌려준다.
//
// 안전 장치 (SSRF 방지)
//   · 호스트는 www.nature.go.kr 하나, 경로는 /fileUpload/ 아래만.
//   · 이미지 확장자만, GET/HEAD 만, 응답 Content-Type 이 image/* 일 때만 전달.
//   · 크기 상한 8MB. 원본 URL 은 바꾸지 않는다(DB 값 그대로 받는다).
//
// <img src> 는 헤더를 못 보내므로 verify_jwt=false 로 배포한다.
// 원본이 해외 IP 를 끊는 경우가 있어 호출 쪽에서 forceFunctionRegion=ap-northeast-2 를 붙인다.

const ALLOWED_HOST = "www.nature.go.kr";
const ALLOWED_PREFIX = "/fileUpload/";
const IMAGE_EXT = /\.(jpe?g|png|gif|webp)$/i;
const MAX_BYTES = 8 * 1024 * 1024;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
};

function fail(status: number, msg: string): Response {
  return new Response(msg, {
    status,
    headers: { ...CORS, "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}

/** 허용된 원본이면 정규화된 경로(+쿼리 없음)를 돌려준다. 아니면 null. */
export function allowedPath(raw: string | null): string | null {
  if (!raw) return null;
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  if (u.hostname !== ALLOWED_HOST || u.port !== "") return null;
  if (u.username || u.password || u.search || u.hash) return null;
  if (!u.pathname.startsWith(ALLOWED_PREFIX)) return null;
  if (u.pathname.includes("..")) return null;
  if (!IMAGE_EXT.test(u.pathname)) return null;
  return u.pathname;
}

async function fetchUpstream(path: string): Promise<Response | null> {
  // https 를 먼저, 안 되면 원본 표기인 http 로.
  for (const scheme of ["https", "http"]) {
    try {
      const r = await fetch(`${scheme}://${ALLOWED_HOST}${path}`, {
        redirect: "manual",
        headers: { "Referer": `https://${ALLOWED_HOST}/`, "User-Agent": "Mozilla/5.0" },
        signal: AbortSignal.timeout(10_000),
      });
      if (r.ok) return r;
      await r.body?.cancel();
    } catch { /* 다음 scheme 시도 */ }
  }
  return null;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "GET" && req.method !== "HEAD") return fail(405, "method not allowed");

  const path = allowedPath(new URL(req.url).searchParams.get("url"));
  if (!path) return fail(400, "url not allowed");

  const up = await fetchUpstream(path);
  if (!up) return fail(502, "upstream unavailable");

  const type = up.headers.get("content-type") || "";
  if (!type.toLowerCase().startsWith("image/")) {
    await up.body?.cancel();
    return fail(502, "upstream not an image");
  }
  const buf = new Uint8Array(await up.arrayBuffer());
  if (buf.byteLength > MAX_BYTES) return fail(502, "upstream too large");

  return new Response(req.method === "HEAD" ? null : buf, {
    status: 200,
    headers: {
      ...CORS,
      "Content-Type": type,
      "Content-Length": String(buf.byteLength),
      // 원본 사진은 거의 바뀌지 않는다. 브라우저·CDN 이 하루 캐시.
      "Cache-Control": "public, max-age=86400, s-maxage=604800",
      "X-Content-Type-Options": "nosniff",
    },
  });
});
