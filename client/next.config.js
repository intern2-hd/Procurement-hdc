/** @type {import('next').NextConfig} */
const nextConfig = {
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  output: "standalone",
  experimental: {
    webpackBuildWorker: true,
    parallelServerBuildTraces: true,
    parallelServerCompiles: true,
  },
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [
          {
            type: "host",
            value:
              "ca-procure-web-uat.jollysea-e348033c.centralindia.azurecontainerapps.io",
          },
        ],
        missing: [
          {
            type: "header",
            key: "x-azure-fdid",
          },
        ],
        destination: "https://uat-internal-procure.hairdrama.in/:path*",
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
