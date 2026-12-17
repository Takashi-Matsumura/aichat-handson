import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { addRunQuestion, discardQuizRun, startQuizRun, takeQuizRun } from './runs'
import { parseLearningRange } from './types'

const DAY = 86_400_000
const NOW = new Date('2026-12-17T03:00:00Z').getTime()

describe('出題の控え', () => {
  const start = () => {
    const id = startQuizRun()
    for (const pageId of [1, 1, 2]) addRunQuestion(id, pageId)
    return id
  }
  const valid = [{ pageId: 1, correct: 1, total: 2 }, { pageId: 2, correct: 0, total: 1 }]

  it('出題した内容と合う結果を1回だけ受け付ける', () => {
    const id = start()
    expect(takeQuizRun(id, valid)).toEqual(valid)
    expect(takeQuizRun(id, valid)).toBeNull()
  })

  it.each([
    ['空', []],
    ['配列でない', { pageId: 1 }],
    ['要素が null', [null]],
    ['出題数を超える', [{ pageId: 1, correct: 1, total: 3 }]],
    ['正解数が問題数を超える', [{ pageId: 1, correct: 3, total: 2 }]],
    ['負の数', [{ pageId: 1, correct: -1, total: 1 }]],
    ['小数', [{ pageId: 1, correct: 0.5, total: 1 }]],
    ['文字列', [{ pageId: 1, correct: '1', total: 1 }]],
    ['0問', [{ pageId: 1, correct: 0, total: 0 }]],
    ['出題していないテキスト', [{ pageId: 3, correct: 0, total: 1 }]],
    ['同じテキストの重複', [{ pageId: 1, correct: 1, total: 1 }, { pageId: 1, correct: 1, total: 1 }]],
  ])('%sの結果は受け付けず、控えも消費しない', (_, pages) => {
    const id = start()
    expect(takeQuizRun(id, pages)).toBeNull()
    expect(takeQuizRun(id, valid)).toEqual(valid)
  })

  it('知らないID・破棄した回・上限を超えて古くなった回は受け付けない', () => {
    expect(takeQuizRun('unknown', valid)).toBeNull()
    expect(takeQuizRun(undefined, valid)).toBeNull()
    const discarded = start()
    discardQuizRun(discarded)
    expect(takeQuizRun(discarded, valid)).toBeNull()
    const old = start()
    for (let i = 0; i < 1000; i++) startQuizRun()
    expect(takeQuizRun(old, valid)).toBeNull()
  })
})

describe('集計', () => {
  let dir: string
  let store: typeof import('./store')

  beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'learning-'))
    vi.stubEnv('ANALYTICS_DB_PATH', path.join(dir, 'analytics.db'))
    store = await import('./store')
  })
  afterAll(() => {
    const g = globalThis as { __analyticsDb?: DatabaseSync }
    g.__analyticsDb?.close()
    delete g.__analyticsDb
    vi.unstubAllEnvs()
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('記録が無ければ0件で返す', () => {
    const stats = store.getLearningStats('today', NOW)
    expect(stats.quiz).toMatchObject({ started: 0, completed: 0, failed: 0, averageRate: null })
    expect(stats.texts.every((t) => t.views === 0 && t.total === 0)).toBe(true)
  })

  it('期間ごとに合計し、得点を区分に分ける', () => {
    store.countTextEvent('view', 1, NOW)
    store.countTextEvent('view', 1, NOW)
    store.countTextEvent('prompt', 1, NOW)
    store.countTextEvent('view', 1, NOW - 3 * DAY)
    for (let i = 0; i < 3; i++) store.countQuizEvent('started', NOW)
    store.countQuizEvent('failed', NOW)
    store.countQuizResult([{ pageId: 1, correct: 2, total: 2 }], NOW)
    store.countQuizResult([{ pageId: 1, correct: 1, total: 2 }, { pageId: 2, correct: 0, total: 2 }], NOW)

    const today = store.getLearningStats('today', NOW)
    expect(today.texts[0]).toMatchObject({ pageId: 1, views: 2, promptUses: 1, correct: 3, total: 4 })
    expect(today.texts[1]).toMatchObject({ pageId: 2, views: 0, correct: 0, total: 2 })
    expect(today.quiz).toMatchObject({ started: 3, completed: 2, failed: 1, averageRate: 0.5 })
    expect(today.quiz.scoreBands.map((b) => b.count)).toEqual([1, 0, 0, 0, 1])

    const week = store.getLearningStats('7d', NOW)
    expect(week.texts[0].views).toBe(3)
    expect(week.daily.map((d) => d.views)).toEqual([0, 0, 0, 1, 0, 0, 2])
    expect(week.daily.at(-1)).toEqual({ day: '2026-12-17', views: 2, completed: 2 })
  })

  it('日付は日本時間で区切る', () => {
    expect(store.toDay(Date.parse('2026-12-16T14:59:59Z'))).toBe('2026-12-16')
    expect(store.toDay(Date.parse('2026-12-16T15:00:00Z'))).toBe('2026-12-17')
  })

  it('許可していない期間・種類を拒否する', () => {
    expect(parseLearningRange('30d')).toBe('30d')
    expect(parseLearningRange('constructor')).toBe('today')
    expect(store.isTextEvent('view')).toBe(true)
    expect(store.isTextEvent('toString')).toBe(false)
  })
})
