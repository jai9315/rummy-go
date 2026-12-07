/**
 * CSP note (2026-11): no Content-Security-Policy is currently emitted by this app
 * (helmet sets contentSecurityPolicy: false and this config sets no CSP header),
 * so LiveKit Cloud websocket and https origins are not blocked today.
 * If a CSP is added later it MUST allow at minimum:
 *   default-src 'self';
 *   script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://cdn.jsdelivr.net;
 *   style-src 'self' 'unsafe-inline';
 *   img-src 'self' data: blob: https://api.dicebear.com;
 *   media-src 'self' blob: mediastream:;
 *   worker-src 'self' blob:;
 *   connect-src 'self' http://localhost:4000 ws://localhost:4000
 *               https://*.e2b.app wss://*.e2b.app
 *               https://*.livekit.cloud wss://*.livekit.cloud
 *               https://cdn.jsdelivr.net https://storage.googleapis.com;
 *   font-src 'self' data:;
 *   frame-ancestors 'self';
 * (MediaPipe poker-face WASM loads from jsdelivr + storage.googleapis.com.)
 */
/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: false, // Prevents duplicate socket connections in dev mode
  images: {
    dangerouslyAllowSVG: true,
    contentDispositionType: "attachment",
    contentSecurityPolicy: "default-src 'self'; script-src 'none'; sandbox;",
    remotePatterns: [
      {
        protocol: "https",
        hostname: "api.dicebear.com",
        pathname: "/**",
      },
    ],
  },
  env: {
    NEXT_PUBLIC_SERVER_URL: process.env.NEXT_PUBLIC_SERVER_URL || "http://localhost:4000",
  },
  async rewrites() {
    const backendOrigin = (
      process.env.INTERNAL_SERVER_URL || "http://127.0.0.1:4000"
    ).replace(/\/+$/, "");
    return [
      {
        source: "/api/:path*",
        destination: `${backendOrigin}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
