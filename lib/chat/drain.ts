// チャット応答のストリームを集計用に読み切る。クライアントへの配信には使わない。

import { parseSSELine } from '@/lib/llm/stream'

export type DrainResult = {
  text: string
  usage?: { inputTokens?: number; outputTokens?: number }
  /** 生成途中のエラーや切断で、応答が最後まで届かなかった。 */
  failed: boolean
}

// 応答全文とトークン使用量を回収し、最初の本文が届いたときに onFirstToken を1回呼ぶ。
// 応答と並行して動かすため、上流が途中で切れても例外は投げず failed で知らせる。
export async function drainAssistantStream(
  stream: ReadableStream<Uint8Array>,
  onFirstToken: () => void,
): Promise<DrainResult> {
  const result: DrainResult = { text: '', failed: false }
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  const readLine = (line: string) => {
    // llama.cpp の版によっては、エラーを `error:` フィールドで送る(lib/llm/stream.ts)
    if (line.startsWith('error:')) result.failed = true
    const parsed = parseSSELine(line)
    if (!parsed) return
    if (parsed.error !== undefined) result.failed = true
    const delta = parsed.choices?.[0]?.delta?.content
    if (delta) {
      if (!result.text) onFirstToken()
      result.text += delta
    }
    if (parsed.usage) {
      result.usage = { inputTokens: parsed.usage.prompt_tokens, outputTokens: parsed.usage.completion_tokens }
    }
  }

  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''
      lines.forEach(readLine)
    }
    if (buffer) readLine(buffer)
  } catch {
    result.failed = true
  }
  return result
}
