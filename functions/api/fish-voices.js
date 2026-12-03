// Cloudflare Pages Function —— Fish Audio 音色列表代理（静态导出部署使用）。
// Key：环境变量 FISH_API_KEY > 请求头 x-fish-api-key。映射到 /api/fish-voices。
// 只导出 onRequest 统一分发，避免方法映射导致的 405。

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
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
  if (request.method !== "GET") {
    return json({ error: "Method Not Allowed" }, 405);
  }

  const auth = request.headers.get("authorization") || "";
  const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  const apiKey = env.FISH_API_KEY || request.headers.get("x-fish-api-key") || bearer;
  if (!apiKey) {
    return json({ error: "未配置 Fish Audio API Key（服务端 FISH_API_KEY 或界面填写）", needsKey: true }, 400);
  }

  const base = (env.FISH_API_BASE_URL || "https://api.fish.audio").replace(/\/+$/, "");
  const url = new URL(request.url);
  const self = url.searchParams.get("self") === "true";
  const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get("page_size")) || 50));
  const target = `${base}/model?page_size=${pageSize}&sort_by=task_count${self ? "&self=true" : ""}`;

  let upstream;
  try {
    upstream = await fetch(target, { headers: { Authorization: `Bearer ${apiKey}` } });
  } catch (err) {
    return json({ error: "请求 Fish Audio 失败: " + (err && err.message ? err.message : err) }, 502);
  }

  if (!upstream.ok) {
    const detail = await upstream.text().catch(() => "");
    return json(
      { error: `获取 Fish 音色失败: ${upstream.status}${detail ? " - " + detail.slice(0, 300) : ""}` },
      upstream.status === 401 ? 401 : 502
    );
  }

  const data = await upstream.json().catch(() => ({ items: [] }));
  const items = Array.isArray(data.items)
    ? data.items
        .map((it) => {
          if (!it || typeof it !== "object") return null;
          const id = it._id ?? it.id;
          if (!id) return null;
          return { id: String(id), title: String(it.title ?? it.name ?? id) };
        })
        .filter(Boolean)
    : [];

  return json({ items, total: data.total }, 200);
}
