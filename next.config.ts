import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Lets phones on the local network use the dev server (npm run dev:lan).
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.*.*.*"],
  // Cache Components is off on purpose. Almost every page in this app reads the
  // logged-in user's cookies, so pages render per request. That keeps the code
  // simple (no Suspense wrappers around every session read).
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
