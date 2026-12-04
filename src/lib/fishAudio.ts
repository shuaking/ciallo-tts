// Fish Audio 接入的共享定义与纯函数。
// 说明：Fish Audio 的 /v1/tts 不允许浏览器跨域直连（预检 OPTIONS 返回 404、无 CORS 头），
// 所以合成请求必须经本站代理（Next route / Cloudflare Pages Function）转发；/model 音色列表则可跨域。
// 本文件仅使用 Web 标准 API，浏览器与服务端通用。

/** Fish Audio 官方 API 基址（可用环境变量 FISH_API_BASE_URL 覆盖，便于测试或代理） */
export const FISH_DEFAULT_BASE_URL = "https://api.fish.audio";

/** 默认模型：优先用免费的 s3-pro-free */
export const DEFAULT_FISH_MODEL = "s3-pro-free";

export interface FishModelOption {
  value: string;
  label: string;
  free?: boolean;
}

/** Fish Audio 的 TTS 模型（通过 model 请求头选择）；free 标记为免费模型 */
export const FISH_TTS_MODELS: FishModelOption[] = [
  { value: "s3-pro-free", label: "s3-pro-free（免费）", free: true },
  { value: "s2.1-pro-free", label: "s2.1-pro-free（免费）", free: true },
  { value: "s3-pro", label: "s3-pro（推荐，付费）" },
  { value: "s2.1-pro", label: "s2.1-pro（付费）" },
  { value: "s2-pro", label: "s2-pro（付费）" },
  { value: "drama-3", label: "drama-3（多角色，付费）" },
  { value: "s1", label: "s1（已弃用，2026-12-31 退役）" },
];

/** Fish Audio 支持的输出格式（不含 aac/flac；pcm 裸流浏览器无法直接解码，暂不开放） */
export const FISH_AUDIO_FORMATS = ["mp3", "wav", "opus"];

export interface FishVoice {
  id: string;
  title: string;
}

export interface FishTtsRequestInput {
  text: string;
  /** TTS 模型（model 请求头） */
  model?: string;
  /** 音色 ID（reference_id）；留空则用 Fish 默认音色 */
  voice?: string;
  /** 输出格式 mp3 / wav / opus */
  format?: string;
  apiKey: string;
  baseUrl?: string;
  mp3Bitrate?: number;
  latency?: "low" | "normal" | "balanced";
}

export interface FishBuiltRequest {
  url: string;
  init: RequestInit;
}

function trimBase(baseUrl?: string): string {
  return (baseUrl || FISH_DEFAULT_BASE_URL).replace(/\/+$/, "");
}

/** 构造发往 Fish Audio /v1/tts 的请求（纯函数，便于单测） */
export function buildFishTtsRequest(input: FishTtsRequestInput): FishBuiltRequest {
  const format = (input.format && FISH_AUDIO_FORMATS.includes(input.format) ? input.format : "mp3") as string;
  const body: Record<string, unknown> = {
    text: input.text,
    format,
    normalize: true,
    latency: input.latency ?? "normal",
  };
  if (input.voice) body.reference_id = input.voice;
  if (format === "mp3") body.mp3_bitrate = input.mp3Bitrate ?? 128;

  return {
    url: `${trimBase(input.baseUrl)}/v1/tts`,
    init: {
      method: "POST",
      headers: {
        Authorization: `Bearer ${input.apiKey}`,
        "Content-Type": "application/json",
        model: input.model || DEFAULT_FISH_MODEL,
      },
      body: JSON.stringify(body),
    },
  };
}

/** 构造音色列表请求地址：/model（page_size 上限 100） */
export function buildFishVoicesUrl(
  opts: { baseUrl?: string; self?: boolean; pageSize?: number; sortBy?: string } = {}
): string {
  const pageSize = Math.min(100, Math.max(1, Math.floor(opts.pageSize ?? 50)));
  const params = new URLSearchParams();
  params.set("page_size", String(pageSize));
  params.set("sort_by", opts.sortBy || "task_count");
  if (opts.self) params.set("self", "true");
  return `${trimBase(opts.baseUrl)}/model?${params.toString()}`;
}

/** 把 Fish Audio /model 响应解析为 { id, title } 列表（兼容我们代理返回的简化结构） */
export function parseFishVoices(data: unknown): FishVoice[] {
  const items =
    data && typeof data === "object" && Array.isArray((data as { items?: unknown }).items)
      ? ((data as { items: unknown[] }).items)
      : [];
  const out: FishVoice[] = [];
  for (const item of items) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const id = o._id ?? o.id;
    if (!id) continue;
    const title = o.title ?? o.name ?? String(id);
    out.push({ id: String(id), title: String(title) });
  }
  return out;
}

/** 客户端：从本站代理拉取 Fish 音色列表（自动带上本机保存的 Key，服务器已配则忽略） */
export async function fetchFishVoices(opts: { apiKey?: string; self?: boolean } = {}): Promise<FishVoice[]> {
  const headers: Record<string, string> = {};
  if (opts.apiKey) headers["x-fish-api-key"] = opts.apiKey;
  const query = opts.self ? "?self=true" : "";
  const res = await fetch(`/api/fish-voices${query}`, {
    headers,
    signal: AbortSignal.timeout(20000),
  });
  const data = (await res.json().catch(() => ({}))) as { items?: FishVoice[]; error?: string };
  if (!res.ok) {
    throw new Error(data.error || `获取音色失败: ${res.status}`);
  }
  return Array.isArray(data.items) ? data.items : [];
}

/** 构造按 ID 查询单个音色的地址：/model/{id} */
export function buildFishVoiceUrl(id: string, baseUrl?: string): string {
  return `${trimBase(baseUrl)}/model/${encodeURIComponent(id.trim())}`;
}

/** 解析单个音色（GET /model/{id} 的响应） */
export function parseFishVoice(data: unknown): FishVoice | null {
  if (!data || typeof data !== "object") return null;
  const o = data as Record<string, unknown>;
  const id = o._id ?? o.id;
  if (!id) return null;
  const title = o.title ?? o.name ?? String(id);
  return { id: String(id), title: String(title) };
}

/** 客户端：按 ID 查单个音色（经本站代理）。找不到时抛错。 */
export async function fetchFishVoice(id: string, apiKey?: string): Promise<FishVoice> {
  const headers: Record<string, string> = {};
  if (apiKey) headers["x-fish-api-key"] = apiKey;
  const res = await fetch(`/api/fish-voices?id=${encodeURIComponent(id)}`, {
    headers,
    signal: AbortSignal.timeout(15000),
  });
  const data = (await res.json().catch(() => ({}))) as { id?: string; title?: string; error?: string };
  if (!res.ok || !data.id) {
    throw new Error(data.error || "未找到该音色 ID");
  }
  return { id: data.id, title: data.title || data.id };
}
