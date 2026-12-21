import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: [
    "puppeteer",
    "puppeteer-extra",
    "puppeteer-extra-plugin-stealth",
    "pdf-parse",
    "@napi-rs/canvas",
    "pdfjs-dist"
  ]
};

export default nextConfig;
