import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  devIndicators: false,
  // Without it, a refresh that loses its connection replaces the page with the browser's offline page.
  experimental: { useOffline: true },
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
