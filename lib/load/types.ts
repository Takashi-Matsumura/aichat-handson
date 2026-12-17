// 負荷状況(/presenter「利用統計」)の型と期間の定義。画面側からも import するため、
// node:sqlite に依存する lib/load/history.ts とは分けておく(lib/analytics/types.ts と同じ理由)。

const MINUTE = 60_000

// 期間ごとの、グラフ1点分の幅。点数が60〜170程度に収まるようにしている。
export const LOAD_RANGES = {
  '1h': { label: '1時間', durationMs: 60 * MINUTE, bucketMs: MINUTE },
  '24h': { label: '24時間', durationMs: 24 * 60 * MINUTE, bucketMs: 10 * MINUTE },
  '7d': { label: '7日間', durationMs: 7 * 24 * 60 * MINUTE, bucketMs: 60 * MINUTE },
} as const

export type LoadRange = keyof typeof LOAD_RANGES

export function parseLoadRange(value: string | null): LoadRange {
  return value !== null && Object.hasOwn(LOAD_RANGES, value) ? (value as LoadRange) : '1h'
}

export type SlotUsage = { busy: number; total: number }

/** ある時間幅の中での最大値。slots はモデル1・2の使用枠で、取得できなかった場合は null。 */
export type LoadPeak = {
  at: number
  connections: number
  activeChats: number
  waitingChats: number
  slots1: number | null
  slots2: number | null
}

export type ResponseStat = {
  model: string
  requestCount: number
  errorCount: number
  firstTokenP50Ms: number | null
  firstTokenP95Ms: number | null
  totalP50Ms: number | null
  totalP95Ms: number | null
}

export type LoadResponse = {
  live: {
    connections: number
    activeChats: number
    waitingChats: number
    slots: { model: string; usage: SlotUsage | null }[]
  }
  history: LoadPeak[]
  responses: ResponseStat[]
}
