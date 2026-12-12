// next.config.mjs
/** @type {import('next').NextConfig} */
const commit = process.env.VERCEL_GIT_COMMIT_SHA || '';
const nextConfig = {
  // Build identity for the lobby badge: Vercel provides the commit SHA at build
  // time; locally the badge reads "dev". Inlined into the client bundle by Next.
  env: {
    NEXT_PUBLIC_BUILD_SHA: commit || 'dev',
    NEXT_PUBLIC_BUILD_ID: commit ? commit.slice(0, 7) : 'dev',
    NEXT_PUBLIC_BUILD_TIME: new Date().toISOString(),
  },
  webpack: (config) => {
    config.ignoreWarnings = [
      ...(config.ignoreWarnings || []),
      (warning) => {
        return (
          warning.message &&
          warning.message.includes('multiple modules with names that only differ in casing')
        );
      },
    ];
    return config;
  },
};

export default nextConfig;