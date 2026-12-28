import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Written into the build, so that no setting on a server can turn a real installation into a demo.
  env: { DEMO: process.env.DEMO ?? "" },
  reactStrictMode: true,
  devIndicators: false,
  // Without it, a refresh that loses its connection replaces the page with the browser's offline page.
  experimental: { useOffline: true },
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
