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
    const destination = process.env.CANONICAL_FRONTEND_URL;
    const azureHostname = process.env.AZURE_FRONTEND_HOSTNAME;
    if (!destination && !azureHostname) return [];
    if (!destination || !azureHostname) {
      throw new Error("Both frontend redirect settings are required.");
    }
    const canonical = new URL(destination);
    if (
      canonical.protocol !== "https:" ||
      canonical.hostname === azureHostname ||
      canonical.pathname !== "/" ||
      canonical.search ||
      canonical.hash ||
      canonical.username ||
      canonical.password
    ) {
      throw new Error("Invalid canonical frontend URL.");
    }
    return [
      {
        source: "/:path*",
        has: [
          {
            type: "host",
            value: azureHostname.replace(/\./g, "\\."),
          },
        ],
        missing: [
          {
            type: "header",
            key: "x-azure-fdid",
          },
        ],
        destination: `${canonical.origin}/:path*`,
        permanent: false,
      },
    ];
  },
};

export default nextConfig;