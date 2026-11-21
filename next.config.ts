import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: { root: __dirname },
  devIndicators: false,
  // Only nudge about Next.js releases that fix a published security advisory.
  experimental: {
    agentUpgrade: "security",
    // Admin panel: product photos are uploaded through Server Actions (resized in the browser first).
    serverActions: { bodySizeLimit: "12mb" },
  },
  // Let phones on the same Wi-Fi (and ngrok tunnels) load the dev server's scripts.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "*.ngrok-free.app"],
  images: {
    formats: ["image/avif", "image/webp"],
    deviceSizes: [360, 414, 640, 750, 828, 1080, 1200, 1600, 2048],
  },
};

export default nextConfig;
