// 負荷状況の推移(load_samples)と応答時間(ai_requests)の保存・集計。
// どちらも数値だけを扱い、個人を特定できる情報は保存しない。

import { getDb } from '@/lib/analytics/db'
import { LOAD_RANGES, type LoadPeak, type LoadRange, type ResponseStat } from './types'

const RETENTION_MS = 90 * 24 * 60 * 60 * 1000

// 同じ1分の間に再起動した場合は、大きい方の値を残す。
export function savePeaks(peaks: LoadPeak[]): void {
  if (peaks.length === 0) return
  const db = getDb()
  const insert = db.prepare(
    `INSERT INTO load_samples (at, connections, active_chats, waiting_chats, slots1, slots2)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(at) DO UPDATE SET
       connections = max(connections, excluded.connections),
       active_chats = max(active_chats, excluded.active_chats),
       waiting_chats = max(waiting_chats, excluded.waiting_chats),
       slots1 = max(coalesce(slots1, excluded.slots1), coalesce(excluded.slots1, slots1)),
       slots2 = max(coalesce(slots2, excluded.slots2), coalesce(excluded.slots2, slots2))`,
  )
  for (const p of peaks) insert.run(p.at, p.connections, p.activeChats, p.waitingChats, p.slots1, p.slots2)
  db.prepare('DELETE FROM load_samples WHERE at < ?').run(Date.now() - RETENTION_MS)
}

function larger(a: number | null, b: number | null): number | null {
  if (a === null) return b
  return b === null ? a : Math.max(a, b)
}

// 1分ごとの最大値を bucketMs ごとの最大値にまとめる。グラフは点を等間隔に並べるので、
// 記録の無い時間帯(アプリの停止中)は接続0として埋める。最初の記録より前は埋めない。
export function bucketPeaks(peaks: LoadPeak[], bucketMs: number, now: number): LoadPeak[] {
  const buckets = new Map<number, LoadPeak>()
  let first = Infinity
  for (const p of peaks) {
    const at = Math.floor(p.at / bucketMs) * bucketMs
    first = Math.min(first, at)
    const b = buckets.get(at)
    buckets.set(at, {
      at,
      connections: Math.max(b?.connections ?? 0, p.connections),
      activeChats: Math.max(b?.activeChats ?? 0, p.activeChats),
      waitingChats: Math.max(b?.waitingChats ?? 0, p.waitingChats),
      slots1: larger(b?.slots1 ?? null, p.slots1),
      slots2: larger(b?.slots2 ?? null, p.slots2),
    })
  }
  const result: LoadPeak[] = []
  for (let at = first; at <= now; at += bucketMs) {
    result.push(
      buckets.get(at) ?? { at, connections: 0, activeChats: 0, waitingChats: 0, slots1: null, slots2: null },
    )
  }
  return result
}

export function getLoadHistory(range: LoadRange, unsaved: LoadPeak[], now = Date.now()): LoadPeak[] {
  const { durationMs, bucketMs } = LOAD_RANGES[range]
  const from = now - durationMs
  const rows = getDb()
    .prepare(
      `SELECT at, connections, active_chats AS activeChats, waiting_chats AS waitingChats, slots1, slots2
       FROM load_samples WHERE at >= ? ORDER BY at`,
    )
    .all(from) as LoadPeak[]
  return bucketPeaks([...rows, ...unsaved.filter((p) => p.at >= from)], bucketMs, now)
}

// 最近順位法(nearest-rank)。sorted は昇順に並んでいること。
export function percentile(sorted: number[], p: number): number | null {
  if (sorted.length === 0) return null
  return sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)]
}

export function getResponseStats(range: LoadRange, now = Date.now()): ResponseStat[] {
  const rows = getDb()
    .prepare(
      `SELECT model, status, first_token_ms AS firstTokenMs, total_ms AS totalMs
       FROM ai_requests WHERE created_at >= ? ORDER BY model`,
    )
    .all(new Date(now - LOAD_RANGES[range].durationMs).toISOString()) as {
    model: string
    status: string
    firstTokenMs: number | null
    totalMs: number | null
  }[]

  return [...Map.groupBy(rows, (r) => r.model)].map(([model, group]) => {
    const succeeded = group.filter((r) => r.status === 'success')
    const sorted = (values: (number | null)[]) => values.filter((v) => v !== null).sort((a, b) => a - b)
    const firstToken = sorted(succeeded.map((r) => r.firstTokenMs))
    const total = sorted(succeeded.map((r) => r.totalMs))
    return {
      model,
      requestCount: group.length,
      errorCount: group.length - succeeded.length,
      firstTokenP50Ms: percentile(firstToken, 50),
      firstTokenP95Ms: percentile(firstToken, 95),
      totalP50Ms: percentile(total, 50),
      totalP95Ms: percentile(total, 95),
    }
  })
}
