import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// OpenNext Cloudflare 配置。
// 如需 Next 的增量缓存（ISR/默认 fetch 缓存），在 wrangler.jsonc 里加 R2 绑定后启用：
//   import r2IncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache";
//   export default defineCloudflareConfig({ incrementalCache: r2IncrementalCache });
export default defineCloudflareConfig();
