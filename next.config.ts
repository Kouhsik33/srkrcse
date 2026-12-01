import path from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Build to plain files in out/ (for Cloudflare Pages). Photos are already resized at build time.
  output: 'export',
  // A lockfile exists in a parent folder; pin the project root explicitly.
  outputFileTracingRoot: path.resolve(__dirname),
  // Photos are pre-resized by `npm run photos`, so no image server is needed.
  images: { unoptimized: true },
};

export default nextConfig;
