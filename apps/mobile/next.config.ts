import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  ...(process.env.NODE_ENV === "development" && process.env.EDUPULSE_E2E_BUILD === "true"
    ? { distDir: ".next-e2e" } : {}),
  output: "export",
  trailingSlash: true,
  cacheComponents: false,
  images: { unoptimized: true },
  turbopack: {
    rules: {
      "globals.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
  transpilePackages: ["@edupulse/ui", "@edupulse/types", "@edupulse/validation", "@edupulse/api-client"],
};

export default nextConfig;
