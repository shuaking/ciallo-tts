import type { NextConfig } from "next";

// 构建目标区分：
// - Docker / Node 自托管依赖 standalone 输出（Dockerfile 会拷贝 .next/standalone）
// - Cloudflare Pages（next-on-pages）要求标准输出，standalone 与之不兼容（官方文档明确说明）
// Cloudflare Pages 构建时会自动注入 CF_PAGES=1；本地手动跑 next-on-pages 可用 NEXT_OUTPUT=standard 覆盖。
const isStandardOutput = !!process.env.CF_PAGES || process.env.NEXT_OUTPUT === "standard";

const nextConfig: NextConfig = {
  output: isStandardOutput ? undefined : "standalone",
};

export default nextConfig;
