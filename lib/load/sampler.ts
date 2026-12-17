// 接続数とLLMの使用枠を定期的に測り、1分ごとの最大値をSQLiteへ書き込む。
// 管理画面を開いていない間も推移を残すため、サーバー起動時(instrumentation.ts)に開始する。

import { LLAMA_URLS } from '@/lib/llama/config'
import { getSubscriberCount } from '@/lib/presenter/broadcast'
import { savePeaks } from './history'
import { fetchSlotUsage } from './slots'
import { discardPendingPeaks, getPendingPeaks, recordSample } from './tracker'

const INTERVAL_MS = 5000

const globalForSampler = globalThis as unknown as { __loadSampler?: ReturnType<typeof setInterval> }

async function sample(): Promise<void> {
  const [slots1, slots2] = await Promise.all([fetchSlotUsage(LLAMA_URLS[1]), fetchSlotUsage(LLAMA_URLS[2])])
  recordSample(getSubscriberCount(), { 1: slots1, 2: slots2 })
  const pending = getPendingPeaks()
  savePeaks(pending)
  discardPendingPeaks(pending)
}

export function startLoadSampler(): void {
  if (globalForSampler.__loadSampler) return
  // 計測の失敗でアプリを止めない。書き込めなかった分は次回に再試行する。
  const tick = () => void sample().catch((err) => console.error('[load] sampling failed:', err))
  globalForSampler.__loadSampler = setInterval(tick, INTERVAL_MS)
  globalForSampler.__loadSampler.unref()
  tick()
}
