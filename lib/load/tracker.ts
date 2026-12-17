// 処理中のチャット件数と、1分ごとの最大値をプロセス内メモリで数える。
//
// 件数だけを扱い、セッションIDや会話の内容は持たない。instrumentation.ts と各ルートは別々に
// バンドルされてモジュールが複数回評価されうるため、状態は globalThis に固定して共有する。

import type { ModelIndex } from '@/lib/llama/config'
import type { LoadPeak, SlotUsage } from './types'

const MINUTE_MS = 60_000
// サンプラーが止まっていても、書き込み待ちが増え続けないようにする上限(分)。
const MAX_PENDING = 60
// これより古いスロット情報は「取得できていない」とみなす。
const SLOT_STALE_MS = 15_000

type State = {
  activeChats: number
  waitingChats: number
  connections: number
  slots: Record<ModelIndex, { usage: SlotUsage | null; at: number }>
  current: LoadPeak | null
  pending: LoadPeak[]
}

const globalForLoad = globalThis as unknown as { __loadTracker?: State }

const state: State =
  globalForLoad.__loadTracker ??
  (globalForLoad.__loadTracker = {
    activeChats: 0,
    waitingChats: 0,
    connections: 0,
    slots: { 1: { usage: null, at: 0 }, 2: { usage: null, at: 0 } },
    current: null,
    pending: [],
  })

function slotUsage(model: ModelIndex): SlotUsage | null {
  const { usage, at } = state.slots[model]
  return Date.now() - at <= SLOT_STALE_MS ? usage : null
}

function maxOrNull(a: number | null, b: number | null): number | null {
  if (a === null) return b
  return b === null ? a : Math.max(a, b)
}

// いまの値を、現在の1分間の最大値に反映する。分が変わっていたら前の1分を書き込み待ちに回す。
function observe(): void {
  const at = Math.floor(Date.now() / MINUTE_MS) * MINUTE_MS
  if (state.current && state.current.at !== at) {
    state.pending.push(state.current)
    if (state.pending.length > MAX_PENDING) state.pending.shift()
    state.current = null
  }
  const prev = state.current
  state.current = {
    at,
    connections: Math.max(prev?.connections ?? 0, state.connections),
    activeChats: Math.max(prev?.activeChats ?? 0, state.activeChats),
    waitingChats: Math.max(prev?.waitingChats ?? 0, state.waitingChats),
    slots1: maxOrNull(prev?.slots1 ?? null, slotUsage(1)?.busy ?? null),
    slots2: maxOrNull(prev?.slots2 ?? null, slotUsage(2)?.busy ?? null),
  }
}

export type ChatTracker = {
  /** 最初の文字が届いた(応答待ち → 生成中)。 */
  firstToken(): void
  /** 成功・失敗を問わず処理が終わった。何度呼んでも1回だけ数える。 */
  finish(): void
}

export function trackChat(): ChatTracker {
  let phase: 'waiting' | 'generating' | 'done' = 'waiting'
  state.activeChats++
  state.waitingChats++
  observe()
  return {
    firstToken() {
      if (phase !== 'waiting') return
      phase = 'generating'
      observe()
      state.waitingChats--
    },
    finish() {
      if (phase === 'done') return
      // 減らす前に記録し、分をまたいで続いていた処理を新しい1分の最大値にも含める。
      observe()
      if (phase === 'waiting') state.waitingChats--
      phase = 'done'
      state.activeChats--
    },
  }
}

/** サンプラー(lib/load/sampler.ts)が定期的に測った値を反映する。 */
export function recordSample(connections: number, slots: Record<ModelIndex, SlotUsage | null>): void {
  const at = Date.now()
  state.connections = connections
  state.slots = { 1: { usage: slots[1], at }, 2: { usage: slots[2], at } }
  observe()
}

/** 書き込み待ちの(すでに終わった)1分ごとの最大値。 */
export function getPendingPeaks(): LoadPeak[] {
  return [...state.pending]
}

export function discardPendingPeaks(saved: LoadPeak[]): void {
  state.pending = state.pending.filter((p) => !saved.includes(p))
}

/** まだSQLiteに書いていない分も含めた、直近の最大値。 */
export function getUnsavedPeaks(): LoadPeak[] {
  return state.current ? [...state.pending, state.current] : [...state.pending]
}

export function getLiveLoad() {
  return {
    activeChats: state.activeChats,
    waitingChats: state.waitingChats,
    slots: { 1: slotUsage(1), 2: slotUsage(2) } as Record<ModelIndex, SlotUsage | null>,
  }
}
