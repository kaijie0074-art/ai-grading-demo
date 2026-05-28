import { defineConfig } from 'vitest/config'
import path from 'path'

/**
 * vitest 配置。
 * - resolve.alias 复刻 tsconfig 的 `@/* -> src/*`，让测试能用与应用一致的导入路径。
 * - 只收 src 下的 *.test.ts；测试默认跑在 node 环境（本项目单测均为服务端纯逻辑）。
 */
export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve('src'),
    },
  },
  test: {
    include: ['src/**/*.test.ts'],
  },
})
