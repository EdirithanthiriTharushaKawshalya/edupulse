import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "globals.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
  transpilePackages: ["@edupulse/ui", "@edupulse/types", "@edupulse/validation", "@edupulse/api-client"],
};

export default nextConfig;
