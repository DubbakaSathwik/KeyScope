import type { NextConfig } from "next";

const config: NextConfig = {
  output: "export",
  reactStrictMode: true,
  // Local work only: `next dev` passes API calls to the back end. Ignored by the static export.
  ...(process.env.NODE_ENV === "development" && {
    output: undefined,
    experimental: { proxyTimeout: 150_000 }, // Slow models can need over 30 seconds.
    rewrites: async () => [
      { source: "/api/:path*", destination: "http://127.0.0.1:8000/api/:path*" },
      { source: "/health", destination: "http://127.0.0.1:8000/health" },
    ],
  }),
};

export default config;
