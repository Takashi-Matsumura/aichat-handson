// llama.cpp (OpenAI互換API) のストリーミング応答を読む共通処理。

// SSE("data: {...}" 行)から本文の差分(delta.content)を取り出し、届くたびに onContent に渡す。
// 最後まで読んだら finish_reason("stop" / "length" など。無ければ null)を返す。
export async function readChatContentStream(res: Response, onContent: (content: string) => void): Promise<string | null> {
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader()
  let pending = ''
  let finishReason: string | null = null
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    pending += value
    const lines = pending.split('\n')
    pending = lines.pop() ?? ''
    for (const line of lines) {
      if (!line.startsWith('data: ') || line === 'data: [DONE]') continue
      let event: { choices?: { delta?: { content?: string }; finish_reason?: string | null }[] }
      try {
        event = JSON.parse(line.slice(6))
      } catch {
        continue
      }
      const choice = event.choices?.[0]
      if (choice?.finish_reason) finishReason = choice.finish_reason
      const content = choice?.delta?.content
      if (content) onContent(content)
    }
  }
  return finishReason
}

// llama.cpp は生成の途中で失敗すると、HTTP 200 のまま SSE に
// `data: {"error":{"code":500,"message":"Compute error.",...}}` を流す。この本文には内部構成
// (モデルのパス等)が含まれうるため、クライアントへは固定の案内文に差し替え、元の本文は
// onError に渡してサーバーログにだけ残す。エラー以外の行はそのまま流す。
// 行単位で判定するため、改行が届くまで送出を保留する(SSEのイベントは改行で終わるので体感は変わらない)。
export function replaceUpstreamErrors(
  stream: ReadableStream<Uint8Array>,
  message: string,
  onError: (raw: string) => void,
): ReadableStream<Uint8Array> {
  const decoder = new TextDecoder()
  const encoder = new TextEncoder()
  const replacement = `data: ${JSON.stringify({ error: message })}`
  let pending = ''

  // SSE の仕様に合わせて判定する(field 名の後の空白は省略可)。文字列の部分一致で絞り込むと
  // "\u0065rror" のようなエスケープを見逃すため、data 行は毎回 JSON として解析する。
  // llama.cpp の版によってはエラーを `error:` フィールドで送るので、その行も差し替える。
  const rewrite = (line: string): string => {
    const field = /^(data|error):/.exec(line)?.[1]
    if (!field) return line
    const value = line.slice(field.length + 1).replace(/^ /, '')
    if (field === 'error') {
      onError(value)
      return replacement
    }
    let event: unknown
    try {
      event = JSON.parse(value)
    } catch {
      return line
    }
    if (typeof event !== 'object' || event === null || !('error' in event)) return line
    onError(value)
    return replacement
  }

  return stream.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        pending += decoder.decode(chunk, { stream: true })
        const lastNewline = pending.lastIndexOf('\n')
        if (lastNewline === -1) return
        const complete = pending.slice(0, lastNewline + 1)
        pending = pending.slice(lastNewline + 1)
        controller.enqueue(encoder.encode(complete.split('\n').map(rewrite).join('\n')))
      },
      flush(controller) {
        pending += decoder.decode()
        if (pending) controller.enqueue(encoder.encode(rewrite(pending)))
      },
    }),
  )
}

export type OpenAIStreamChunk = {
  choices?: { delta?: { content?: string } }[]
  usage?: { prompt_tokens?: number; completion_tokens?: number }
  error?: unknown
}

// llama.cpp の OpenAI互換SSEの1行("data: {...}")をパースする。[DONE]や不正なJSONはnullを返す。
export function parseSSELine(line: string): OpenAIStreamChunk | null {
  if (!line.startsWith('data:')) return null
  const payload = line.slice(5).trim()
  if (payload === '[DONE]') return null
  try {
    return JSON.parse(payload)
  } catch {
    return null
  }
}
