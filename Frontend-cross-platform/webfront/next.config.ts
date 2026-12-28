import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",

  allowedDevOrigins: [
    "127.0.0.1",
    "19x55th5-3001.eun1.devtunnels.ms",
  ],

  images: {
    qualities: [40, 75],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.unsplash.com",
        pathname: "/**",
      },
    ],
  },

  async rewrites() {
    const apiOrigin = (
      process.env.LUNETTY_API_PROXY_TARGET ??
      process.env.API_URL ??
      "http://localhost:3000"
    ).replace(/\/+$/, "");

    return [
      {
        source: "/api/v1/:path*",
        destination: `${apiOrigin}/api/v1/:path*`,
      },
      {
        source: "/backend/:path*",
        destination: `${apiOrigin}/api/v1/:path*`,
      },
    ];
  },

  experimental: {
    agentFeedback: true,
    agentUpgrade: "security",
    proxyClientMaxBodySize: "40mb",
  },

  cacheComponents: true,
  partialPrefetching: true,

  turbopack: {
    root: process.cwd(),
    rules: {
      "**/globals.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;