import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

async function load() {
  vi.resetModules()
  delete (globalThis as { __loadTracker?: unknown }).__loadTracker
  return import('./tracker')
}

const START = new Date('2026-12-17T00:00:00Z').getTime()

describe('tracker', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(START)
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('処理中と応答待ちを数え、finish を重ねて呼んでも1回だけ減らす', async () => {
    const { trackChat, getLiveLoad } = await load()
    const a = trackChat()
    const b = trackChat()
    expect(getLiveLoad()).toMatchObject({ activeChats: 2, waitingChats: 2 })
    a.firstToken()
    a.firstToken()
    expect(getLiveLoad()).toMatchObject({ activeChats: 2, waitingChats: 1 })
    a.finish()
    a.finish()
    b.finish() // 最初の文字が届かないまま失敗
    b.firstToken()
    expect(getLiveLoad()).toMatchObject({ activeChats: 0, waitingChats: 0 })
  })

  it('1分の中の最大値を残し、分が変わると書き込み待ちに回す', async () => {
    const { trackChat, recordSample, getPendingPeaks, discardPendingPeaks, getUnsavedPeaks } = await load()
    const a = trackChat()
    trackChat().finish()
    recordSample(5, { 1: { busy: 3, total: 4 }, 2: null })
    recordSample(2, { 1: { busy: 1, total: 4 }, 2: null })
    expect(getPendingPeaks()).toEqual([])

    vi.advanceTimersByTime(60_000)
    a.finish()
    const pending = getPendingPeaks()
    expect(pending).toEqual([
      { at: START, connections: 5, activeChats: 2, waitingChats: 2, slots1: 3, slots2: null },
    ])
    // 分をまたいで続いた処理は、新しい1分にも数える
    expect(getUnsavedPeaks()[1]).toMatchObject({ at: START + 60_000, activeChats: 1 })
    discardPendingPeaks(pending)
    expect(getPendingPeaks()).toEqual([])
  })

  it('古いスロット情報は返さない', async () => {
    const { recordSample, getLiveLoad } = await load()
    recordSample(0, { 1: { busy: 1, total: 4 }, 2: null })
    expect(getLiveLoad().slots[1]).toEqual({ busy: 1, total: 4 })
    vi.advanceTimersByTime(16_000)
    expect(getLiveLoad().slots[1]).toBeNull()
  })

  it('書き込めない状態が続いても、書き込み待ちは60件で頭打ちになる', async () => {
    const { recordSample, getPendingPeaks } = await load()
    for (let i = 0; i < 100; i++) {
      recordSample(1, { 1: null, 2: null })
      vi.advanceTimersByTime(60_000)
    }
    expect(getPendingPeaks()).toHaveLength(60)
  })
})
