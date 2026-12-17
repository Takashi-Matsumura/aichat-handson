import { describe, expect, it, vi } from 'vitest'
import { drainAssistantStream } from './drain'

function streamOf(chunks: string[], error?: Error): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder()
  let i = 0
  return new ReadableStream({
    pull(c) {
      if (i < chunks.length) c.enqueue(encoder.encode(chunks[i++]))
      else if (error) c.error(error)
      else c.close()
    },
  })
}
const delta = (content: string) => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`

describe('drainAssistantStream', () => {
  it('全文と使用量を集め、最初の本文で1回だけ通知する', async () => {
    const onFirst = vi.fn()
    const result = await drainAssistantStream(
      streamOf([delta(''), delta('こん'), delta('にちは'), 'data: {"choices":[],"usage":{"prompt_tokens":3,"completion_tokens":2}}\n\ndata: [DONE]\n\n']),
      onFirst,
    )
    expect(result).toEqual({ text: 'こんにちは', usage: { inputTokens: 3, outputTokens: 2 }, failed: false })
    expect(onFirst).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['data のエラー', 'data: {"error":{"message":"x"}}\n\n'],
    ['空白の無い data のエラー', 'data:{"error":{"message":"x"}}\n\n'],
    ['error フィールド', 'error: {"message":"x"}\n\n'],
  ])('%sを失敗として扱う', async (_, line) => {
    expect((await drainAssistantStream(streamOf([delta('a'), line]), () => {})).failed).toBe(true)
  })

  it('途中で切断されても例外を投げない', async () => {
    const result = await drainAssistantStream(streamOf([delta('a')], new Error('terminated')), () => {})
    expect(result).toEqual({ text: 'a', failed: true })
  })
})
