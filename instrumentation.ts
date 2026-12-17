// サーバー起動時に1回だけ呼ばれる(Next.js の instrumentation)。
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { startLoadSampler } = await import('./lib/load/sampler')
    startLoadSampler()
  }
}
