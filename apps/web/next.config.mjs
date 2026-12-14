/** @type {import('next').NextConfig} */
const nextConfig = {
  ...(process.env.STEMWORKS_DEMO_NEXT === "true" ? { distDir: ".next-pricing-demo" } : {}),
  experimental: {
    serverComponentsExternalPackages: ["@prisma/client", "prisma"],
  },
};

export default nextConfig;
