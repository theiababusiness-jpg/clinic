import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Hostinger's build sandbox blocks loopback TCP, so Turbopack's CSS
    // loader child processes cannot connect (ECONNREFUSED). Worker threads
    // keep loader evaluation inside the Next.js process instead.
    turbopackPluginRuntimeStrategy: "workerThreads",
  },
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
