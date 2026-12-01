import path from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // A lockfile exists in a parent folder; pin the project root explicitly.
  outputFileTracingRoot: path.resolve(__dirname),
  images: {
    formats: ['image/avif', 'image/webp'],
    deviceSizes: [640, 828, 1080, 1280, 1600, 1920, 2560],
    imageSizes: [96, 128, 160, 200, 256, 320, 400, 480],
  },
};

export default nextConfig;
