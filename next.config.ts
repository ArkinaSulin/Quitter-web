import type { NextConfig } from 'next';

const commit = process.env.VERCEL_GIT_COMMIT_SHA || '';
const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_BUILD_SHA: commit || 'dev',
    NEXT_PUBLIC_BUILD_ID: commit ? commit.slice(0, 7) : 'dev',
    NEXT_PUBLIC_BUILD_TIME: new Date().toISOString(),
  },
  webpack: (config) => {
    config.resolve.fallback = { fs: false };
    return config;
  },
  turbopack: {},
};

export default nextConfig;