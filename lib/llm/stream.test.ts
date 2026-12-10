import { describe, expect, it, vi } from 'vitest'
import { replaceUpstreamErrors } from './stream'

const MESSAGE = 'AIサーバーでエラーが発生しました。'

// 文字列の断片を順に流すストリームを作る(断片の切れ目で行が分かれる場合を再現する)
function streamOf(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder()
  return new ReadableStream({
    start(c) {
      for (const chunk of chunks) c.enqueue(encoder.encode(chunk))
      c.close()
    },
  })
}

const read = (stream: ReadableStream<Uint8Array>) => new Response(stream).text()

describe('replaceUpstreamErrors', () => {
  it('エラー以外の行はそのまま流す', async () => {
    const src = 'data: {"choices":[{"delta":{"content":"error という語"}}]}\n\ndata: [DONE]\n\n'
    const onError = vi.fn()
    expect(await read(replaceUpstreamErrors(streamOf([src]), MESSAGE, onError))).toBe(src)
    expect(onError).not.toHaveBeenCalled()
  })

  it('上流のエラー本文を固定の案内文に差し替え、元の本文は onError に渡す', async () => {
    const raw = '{"error":{"code":500,"message":"Compute error.","type":"server_error"}}'
    const onError = vi.fn()
    const text = await read(replaceUpstreamErrors(streamOf([`data: ${raw}\n\n`]), MESSAGE, onError))
    expect(text).toBe(`data: ${JSON.stringify({ error: MESSAGE })}\n\n`)
    expect(text).not.toContain('Compute error')
    expect(onError).toHaveBeenCalledWith(raw)
  })

  it('断片の途中で行が分かれていても差し替える', async () => {
    const onError = vi.fn()
    const text = await read(
      replaceUpstreamErrors(streamOf(['data: {"choices":[]}\n\ndata: {"err', 'or":{"message":"x"}}\n\n']), MESSAGE, onError),
    )
    expect(text).toBe(`data: {"choices":[]}\n\ndata: ${JSON.stringify({ error: MESSAGE })}\n\n`)
    expect(onError).toHaveBeenCalledTimes(1)
  })

  it('末尾に改行が無いエラー行も差し替える', async () => {
    const text = await read(replaceUpstreamErrors(streamOf(['data: {"error":"secret"}']), MESSAGE, () => {}))
    expect(text).toBe(`data: ${JSON.stringify({ error: MESSAGE })}`)
  })

  it.each([
    ['data: の後に空白が無い', 'data:{"error":{"message":"secret"}}'],
    ['キー名がエスケープされている', 'data: {"\\u0065rror":{"message":"secret"}}'],
    ['error フィールドで送られる', 'error: {"message":"secret"}'],
  ])('%s場合も差し替える', async (_, line) => {
    const onError = vi.fn()
    const text = await read(replaceUpstreamErrors(streamOf([`${line}\n\n`]), MESSAGE, onError))
    expect(text).toBe(`data: ${JSON.stringify({ error: MESSAGE })}\n\n`)
    expect(onError).toHaveBeenCalledTimes(1)
  })
})
