import type { NextConfig } from "next";

/** Sent with every page and file: basic browser protections (no framing, no MIME sniffing, private referrers). */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // The admin scanner uses the camera on this site only; nothing else needs camera, microphone or location.
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(self)" },
  // Browsers only honour this over https (the live site); keeps visitors on https for 180 days.
  { key: "Strict-Transport-Security", value: "max-age=15552000" },
];

const nextConfig: NextConfig = {
  turbopack: { root: __dirname },
  devIndicators: false,
  poweredByHeader: false,
  // Only nudge about Next.js releases that fix a published security advisory.
  experimental: {
    agentUpgrade: "security",
    // Admin panel: product and site photos are uploaded through Server Actions (resized in the browser first).
    serverActions: { bodySizeLimit: "12mb" },
  },
  // Let phones on the same Wi-Fi (and ngrok tunnels) load the dev server's scripts.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "*.ngrok-free.app"],
  images: {
    formats: ["image/avif", "image/webp"],
    deviceSizes: [360, 414, 640, 750, 828, 1080, 1200, 1600, 2048],
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
