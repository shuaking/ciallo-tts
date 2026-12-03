// Cloudflare Pages Function —— Fish Audio TTS 代理（静态导出部署使用）。
// 用途：纯静态站没有 Next API 路由，浏览器又无法直连 Fish /v1/tts（CORS 拦截），
// 故由本 Pages Function 转发。Key：环境变量 FISH_API_KEY > 请求头 x-fish-api-key > 请求体 apiKey。
// 部署：项目根 functions/api/fish-tts.js，Cloudflare Pages 会自动映射到 /api/fish-tts。
//
// 注意：这里只导出 onRequest（统一分发），不导出 onRequestPost/onRequestGet。
// 原因是 Pages Functions 若某个 verb 没有对应的 onRequestVerb、且没有 onRequest 兜底，会直接返回
// “405 Method Not Allowed”且不执行代码；统一用 onRequest 可避免方法映射导致的 405。

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, x-fish-api-key",
};

function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" },
  });
}

export async function onRequest({ request, env }) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS });
  }
  if (request.method !== "POST") {
    return json({ error: "Method Not Allowed" }, 405);
  }

  let body = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const text = String(body.text || "");
  if (!text.trim()) return json({ error: "文本不能为空" }, 400);

  const apiKey = env.FISH_API_KEY || request.headers.get("x-fish-api-key") || body.apiKey;
  if (!apiKey) return json({ error: "未配置 Fish Audio API Key（服务端 FISH_API_KEY 或界面填写）" }, 400);

  const base = (env.FISH_API_BASE_URL || "https://api.fish.audio").replace(/\/+$/, "");
  const format = ["mp3", "wav", "opus"].includes(body.format) ? body.format : "mp3";
  const payload = { text, format, normalize: true, latency: "normal" };
  if (body.voice) payload.reference_id = body.voice;
  if (format === "mp3") payload.mp3_bitrate = 128;

  let upstream;
  try {
    upstream = await fetch(`${base}/v1/tts`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        model: body.model || "s3-pro-free",
      },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    return json({ error: "请求 Fish Audio 失败: " + (err && err.message ? err.message : err) }, 502);
  }

  if (!upstream.ok) {
    const detail = await upstream.text().catch(() => "");
    return json(
      { error: `Fish Audio 合成失败: ${upstream.status}${detail ? " - " + detail.slice(0, 300) : ""}` },
      upstream.status === 401 ? 401 : 502
    );
  }

  return new Response(upstream.body, {
    headers: {
      ...CORS,
      "Content-Type": upstream.headers.get("content-type") || "audio/mpeg",
      "Cache-Control": "no-store",
    },
  });
}
