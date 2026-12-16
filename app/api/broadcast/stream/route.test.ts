import { describe, expect, it } from 'vitest'
import { getSubscriberCount } from '@/lib/presenter/broadcast'
import { GET, HEAD } from './route'

describe('GET /api/broadcast/stream', () => {
  it('接続中だけ購読枠を使い、切断すると解放する', async () => {
    const before = getSubscriberCount()
    const response = await GET()
    expect(getSubscriberCount()).toBe(before + 1)
    await response.body!.cancel()
    expect(getSubscriberCount()).toBe(before)
  })
})

describe('HEAD /api/broadcast/stream', () => {
  it('本文を返さず、購読枠も使わない', () => {
    const before = getSubscriberCount()
    const response = HEAD()
    expect(response.status).toBe(200)
    expect(response.headers.get('Content-Type')).toBe('text/event-stream')
    expect(response.body).toBeNull()
    expect(getSubscriberCount()).toBe(before)
  })
})
