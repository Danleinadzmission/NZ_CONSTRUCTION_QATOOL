import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
