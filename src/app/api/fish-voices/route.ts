// Fish Audio 音色列表代理：/model 本身支持跨域，但走本站代理可统一使用服务端 Key，
// 避免把 Key 暴露给第三方域名。Key 解析顺序：FISH_API_KEY > x-fish-api-key。
import { errorResponse, jsonResponse, preflightResponse } from "@/lib/api";
import { isRequestAuthorized } from "@/lib/auth";
import { buildFishVoiceUrl, buildFishVoicesUrl, parseFishVoice, parseFishVoices } from "@/lib/fishAudio";
import type { NextRequest } from "next/server";

export const runtime = "edge";
export const dynamic = "force-dynamic";

function bearerKey(req: NextRequest): string | undefined {
  const auth = req.headers.get("authorization");
  if (auth && auth.toLowerCase().startsWith("bearer ")) return auth.slice(7).trim() || undefined;
  return undefined;
}

function resolveKey(req: NextRequest): string | undefined {
  // 兼容“获取模型”按钮（Authorization: Bearer）与内置 Fish（x-fish-api-key），环境变量优先
  return process.env.FISH_API_KEY || req.headers.get("x-fish-api-key") || bearerKey(req);
}

export async function OPTIONS(req: NextRequest) {
  return preflightResponse(req);
}

export async function GET(req: NextRequest) {
  try {
    if (!(await isRequestAuthorized(req))) {
      return errorResponse(req, "需要访问密码", 401);
    }
    const apiKey = resolveKey(req);
    if (!apiKey) {
      return jsonResponse(
        req,
        { error: "未配置 Fish Audio API Key（服务端 FISH_API_KEY 或界面填写）", needsKey: true },
        { status: 400 }
      );
    }

    const q = req.nextUrl.searchParams;
    // 按 ID 查单个音色：GET /model/{id}（用于“输入音色 ID 找到对应角色/标题”）
    const id = (q.get("id") || "").trim();
    if (id) {
      const one = await fetch(buildFishVoiceUrl(id, process.env.FISH_API_BASE_URL), {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(20000),
      });
      if (!one.ok) {
        return errorResponse(
          req,
          one.status === 404 ? "未找到该音色" : `查询音色失败: ${one.status}`,
          one.status === 404 ? 404 : 502
        );
      }
      const voice = parseFishVoice(await one.json());
      if (!voice) return errorResponse(req, "未找到该音色", 404);
      return jsonResponse(req, voice);
    }

    const url = buildFishVoicesUrl({
      baseUrl: process.env.FISH_API_BASE_URL,
      self: q.get("self") === "true",
      pageSize: Number(q.get("page_size")) || 50,
    });

    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      const status = response.status === 401 ? 401 : 502;
      return errorResponse(
        req,
        `获取 Fish 音色失败: ${response.status}${detail ? " - " + detail.slice(0, 300) : ""}`,
        status
      );
    }

    const data = (await response.json()) as { total?: number };
    return jsonResponse(req, { items: parseFishVoices(data), total: data.total });
  } catch (error) {
    console.error("Fish voices Error:", error);
    return errorResponse(req, error instanceof Error ? error.message : "获取音色失败");
  }
}
