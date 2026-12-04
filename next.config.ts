import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

// 构建目标：
// - 默认「标准输出」：OpenNext(@opennextjs/cloudflare) / next dev / next start 都基于它
// - Docker 自托管依赖 `.next/standalone`，由 Dockerfile 设置 BUILD_STANDALONE=1 开启
const isStandalone = process.env.BUILD_STANDALONE === "1";

const nextConfig: NextConfig = {
  output: isStandalone ? "standalone" : undefined,
};

// OpenNext Cloudflare：让 `next dev` 能对接 Cloudflare 绑定（仅本地开发需要）
if (process.env.NODE_ENV !== "production") {
  initOpenNextCloudflareForDev();
}

export default nextConfig;
