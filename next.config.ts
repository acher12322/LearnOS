import path from "node:path";
import type { NextConfig } from "next";

const isCloudflareBuild = process.env.CLOUDFLARE_BUILD === "1";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  devIndicators: false,
  assetPrefix: process.env.EDGEONE_PREVIEW_ASSET_PREFIX,
  images: isCloudflareBuild ? { unoptimized: true } : undefined,
  async headers() {
    return [
      {
        source: "/manifest.json",
        headers: [
          { key: "Content-Type", value: "application/manifest+json; charset=utf-8" },
          { key: "Cache-Control", value: "public, max-age=0, must-revalidate" },
        ],
      },
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      {
        source: "/downloads/android-latest.json",
        headers: [
          { key: "Content-Type", value: "application/json; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        ],
      },
      {
        source: "/downloads/:file(.*\\.apk)",
        headers: [
          { key: "Content-Type", value: "application/vnd.android.package-archive" },
          { key: "Content-Disposition", value: "attachment" },
          { key: "Cache-Control", value: "no-cache, must-revalidate" },
        ],
      },
    ];
  },
  serverExternalPackages: isCloudflareBuild
    ? ["@electric-sql/pglite"]
    : ["@electric-sql/pglite", "postgres"],
  webpack(config) {
    if (isCloudflareBuild) {
      config.resolve = config.resolve || {};
      config.resolve.alias = {
        ...(config.resolve.alias || {}),
        [path.resolve(__dirname, "src/server/db/pglite-loader")]: path.resolve(
          __dirname,
          "src/server/db/pglite-noop.ts"
        ),
        "@electric-sql/pglite": false,
      };
    }
    return config;
  },
};

export default nextConfig;
