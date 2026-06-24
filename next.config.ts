import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    // Permite imagens do Vercel Blob
    remotePatterns: [
      { protocol: "https", hostname: "*.public.blob.vercel-storage.com" },
    ],
  },
};

export default nextConfig;
