/** @type {import('next').NextConfig} */
const nextConfig = {
  // Fly.io / Docker 部署用 standalone 输出：把 .next/standalone 整套 server 文件 + 最小 node_modules 打进镜像
  output: 'standalone',
  experimental: {
    serverComponentsExternalPackages: ['pdf-parse', 'pdfjs-dist'],
  },
}

module.exports = nextConfig
