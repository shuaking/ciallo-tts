// Fish Audio TTS 代理：浏览器直连 Fish /v1/tts 会被 CORS 拦截（预检 OPTIONS 返回 404），
// 因此由本站服务端转发。Key 解析顺序：环境变量 FISH_API_KEY > 请求头 x-fish-api-key > 请求体 apiKey。
// 仅使用 Web 标准 API（fetch / Request / Response），可迁移到边缘运行时。
import { corsHeaders, errorResponse, preflightResponse } from "@/lib/api";
import { isRequestAuthorized } from "@/lib/auth";
import { buildFishTtsRequest } from "@/lib/fishAudio";
import { getTextLength } from "@/lib/segmentation";
import type { NextRequest } from "next/server";

export const runtime = "edge";
export const dynamic = "force-dynamic";

/** 单次请求文本上限（单位数，中文算 2），挡住超长投递 */
const MAX_TEXT_UNITS = 10000;

function resolveKey(req: NextRequest, body: Record<string, unknown>): string | undefined {
  const fromEnv = process.env.FISH_API_KEY;
  const fromHeader = req.headers.get("x-fish-api-key") || undefined;
  const fromBody = typeof body.apiKey === "string" ? body.apiKey : undefined;
  return fromEnv || fromHeader || fromBody || undefined;
}

export async function OPTIONS(req: NextRequest) {
  return preflightResponse(req);
}

export async function POST(req: NextRequest) {
  try {
    if (!(await isRequestAuthorized(req))) {
      return errorResponse(req, "需要访问密码", 401);
    }
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const text = String(body.text ?? "");
    if (!text.trim()) {
      return errorResponse(req, "文本不能为空", 400);
    }
    if (getTextLength(text) > MAX_TEXT_UNITS) {
      return errorResponse(req, `文本超出单次请求上限 ${MAX_TEXT_UNITS} 单位，请分段发送`, 413);
    }

    const apiKey = resolveKey(req, body);
    if (!apiKey) {
      return errorResponse(req, "未配置 Fish Audio API Key（服务端 FISH_API_KEY 或界面填写）", 400);
    }

    const { url, init } = buildFishTtsRequest({
      text,
      model: typeof body.model === "string" ? body.model : undefined,
      voice: typeof body.voice === "string" ? body.voice : undefined,
      format: typeof body.format === "string" ? body.format : undefined,
      apiKey,
      baseUrl: process.env.FISH_API_BASE_URL,
    });

    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(120000) });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      const status = response.status === 401 ? 401 : 502;
      return errorResponse(
        req,
        `Fish Audio 合成失败: ${response.status}${detail ? " - " + detail.slice(0, 300) : ""}`,
        status
      );
    }

    return new Response(response.body, {
      headers: {
        ...corsHeaders(req),
        "Content-Type": response.headers.get("content-type") || "audio/mpeg",
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Fish TTS Error:", error);
    return errorResponse(req, error instanceof Error ? error.message : "Fish TTS 请求失败");
  }
}
