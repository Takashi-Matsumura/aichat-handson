import { defineConfig } from 'vitest/config'

// サーバー側の処理(lib/ 配下と app/api/ のルートハンドラ)の単体テスト用。画面コンポーネントのテストは含まない。
export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    environment: 'node',
    include: ['lib/**/*.test.ts', 'app/api/**/*.test.ts'],
  },
})
