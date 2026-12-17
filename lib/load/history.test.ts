import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { parseSlots } from './slots'
import { parseLoadRange, type LoadPeak } from './types'

const MINUTE = 60_000
const NOW = Math.floor(Date.now() / (10 * MINUTE)) * 10 * MINUTE
const peak = (at: number, over: Partial<LoadPeak> = {}): LoadPeak => ({
  at, connections: 0, activeChats: 0, waitingChats: 0, slots1: null, slots2: null, ...over,
})

let dir: string
let history: typeof import('./history')
let store: typeof import('@/lib/analytics/store')

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'load-history-'))
  const file = path.join(dir, 'analytics.db')
  // 列を追加する前の版が作ったDBを再現する
  const old = new DatabaseSync(file)
  old.exec(`CREATE TABLE ai_requests (
    id TEXT PRIMARY KEY, provider TEXT NOT NULL, model TEXT NOT NULL, input_tokens INTEGER, output_tokens INTEGER,
    estimated_cost REAL, latency_ms INTEGER, status TEXT NOT NULL, error_message TEXT, created_at TEXT NOT NULL,
    business_category TEXT, usage_purpose TEXT, task_type TEXT, improvement_type TEXT, automation_potential TEXT,
    sensitivity_level TEXT)`)
  old
    .prepare(`INSERT INTO ai_requests (id, provider, model, latency_ms, status, created_at) VALUES ('old', 'p', 'm', 10, 'success', ?)`)
    .run(new Date(NOW - MINUTE).toISOString())
  old.close()
  vi.stubEnv('ANALYTICS_DB_PATH', file)
  history = await import('./history')
  store = await import('@/lib/analytics/store')
})

afterAll(() => {
  const g = globalThis as { __analyticsDb?: DatabaseSync }
  g.__analyticsDb?.close()
  delete g.__analyticsDb
  vi.unstubAllEnvs()
  fs.rmSync(dir, { recursive: true, force: true })
})

describe('history', () => {
  it('既存のDBに列を追加し、成功だけの応答時間とエラー件数を集計する', () => {
    const base = { provider: 'p', model: 'm', createdAt: new Date(NOW - MINUTE) }
    store.addRequest({ ...base, id: 'a', status: 'success', firstTokenMs: 100, totalMs: 1000 })
    store.addRequest({ ...base, id: 'b', status: 'success', firstTokenMs: 300, totalMs: 3000 })
    store.addRequest({ ...base, id: 'c', status: 'error', errorMessage: 'connect_failed' })
    expect(history.getResponseStats('1h', NOW)).toEqual([
      { model: 'm', requestCount: 4, errorCount: 1, firstTokenP50Ms: 100, firstTokenP95Ms: 300, totalP50Ms: 1000, totalP95Ms: 3000 },
    ])
  })

  it('同じ1分を再度保存すると大きい方を残し、90日より前は消す', () => {
    history.savePeaks([peak(NOW - 91 * 24 * 60 * MINUTE), peak(NOW - 2 * MINUTE, { connections: 5, slots1: 2 })])
    history.savePeaks([peak(NOW - 2 * MINUTE, { connections: 3, activeChats: 1, slots2: 1 })])
    const result = history.getLoadHistory('1h', [peak(NOW, { connections: 7 })], NOW)
    expect(result).toEqual([
      peak(NOW - 2 * MINUTE, { connections: 5, activeChats: 1, slots1: 2, slots2: 1 }),
      peak(NOW - MINUTE), // 記録の無い1分
      peak(NOW, { connections: 7 }),
    ])
  })

  it('時間幅ごとの最大値にまとめる', () => {
    const result = history.bucketPeaks(
      [peak(NOW, { activeChats: 1, slots1: 4 }), peak(NOW + MINUTE, { activeChats: 3 })], 10 * MINUTE, NOW + MINUTE,
    )
    expect(result).toEqual([peak(NOW, { activeChats: 3, slots1: 4 })])
    expect(history.bucketPeaks([], MINUTE, NOW)).toEqual([])
  })

  it('百分位数は最近順位法で求める', () => {
    const values = Array.from({ length: 100 }, (_, i) => i + 1)
    expect(history.percentile(values, 50)).toBe(50)
    expect(history.percentile(values, 95)).toBe(95)
    expect(history.percentile([7], 95)).toBe(7)
    expect(history.percentile([], 50)).toBeNull()
  })
})

describe('入力の検証', () => {
  it('許可していない期間は1時間に丸める', () => {
    expect(parseLoadRange('7d')).toBe('7d')
    expect(parseLoadRange('toString')).toBe('1h')
    expect(parseLoadRange(null)).toBe('1h')
  })

  it('スロットの使用数だけを取り出し、想定外の応答は null にする', () => {
    expect(parseSlots([{ is_processing: true }, { is_processing: false }, null])).toEqual({ busy: 1, total: 3 })
    expect(parseSlots({ error: 'x' })).toBeNull()
  })
})
