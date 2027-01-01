import type { NextConfig } from "next";

const config: NextConfig = {
  output: "standalone",
  devIndicators: false,
  poweredByHeader: false,
  serverExternalPackages: ["sharp", "pg"],
  outputFileTracingExcludes: { "*": [".data/**", "demo/**", "tests/**", "reports/**", ".env*"] },
  // Photos never pass a shared optimizer or cache; the media route serves ready-made sizes.
  images: { unoptimized: true },
  // The list of trips had its own address in 0.15.0.
  redirects: async () => [{ source: "/reisen", destination: "/spaeter", permanent: false }],
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Permissions-Policy", value: "camera=(self), geolocation=(), microphone=()" },
        ...(process.env.NODE_ENV === "production" ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }] : []),
      ],
    },
    // The folder name carries the version, see themes/fonts.ts.
    { source: "/fonts/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
    { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }, { key: "Content-Type", value: "application/javascript; charset=utf-8" }] },
  ],
};
export default config;
