import type { NextConfig } from "next";

const NO_STORE_HEADERS = [
  {
    key: "Cache-Control",
    value: "no-store, no-cache, must-revalidate",
  },
];

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/admin/:path*",
        headers: [
          {
            key: "X-Robots-Tag",
            value: "noindex, nofollow",
          },
        ],
      },
      {
        source: "/api/admin/:path*",
        headers: [
          {
            key: "X-Robots-Tag",
            value: "noindex, nofollow",
          },
        ],
      },
      { source: "/", headers: NO_STORE_HEADERS },
      { source: "/consent", headers: NO_STORE_HEADERS },
      { source: "/eligibility", headers: NO_STORE_HEADERS },
      { source: "/about-you", headers: NO_STORE_HEADERS },
      { source: "/pair/:path*", headers: NO_STORE_HEADERS },
      { source: "/final", headers: NO_STORE_HEADERS },
      { source: "/thanks", headers: NO_STORE_HEADERS },
    ];
  },
};

export default nextConfig;
