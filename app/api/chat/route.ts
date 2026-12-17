import { NextRequest, after } from 'next/server'
import { recordAndClassify } from '@/lib/analytics/record'
import { registerActiveSession } from '@/lib/analytics/active-sessions'
import { estimateCost } from '@/lib/analytics/pricing'
import { isModel1Enabled } from '@/lib/settings/store'
import { buildRagContext } from '@/lib/rag/context'
import type { SourceRef } from '@/lib/rag/prompt'
import { searchWeb } from '@/lib/web/search'
import { generateSearchQuery } from '@/lib/web/query'
import { buildWebContextBlock, formatToday, type WebSearchInfo } from '@/lib/web/prompt'
import { isWebSearchConfigured } from '@/lib/web/config'
import { LLAMA_MODEL, LLAMA_URLS, NO_BUILTIN_REASONING, type ModelIndex } from '@/lib/llama/config'
import { MAX_MESSAGES, MAX_TOTAL_CHARS, parseMessages } from '@/lib/chat/limits'
import { readJsonObject } from '@/lib/http/json'
import { ANALYTICS_MODEL_NAMES } from '@/lib/llama/models'
import { THINK_PREFILL, THINKING_SYSTEM_PROMPT, prependThinkPrefill, withThinkPrefill } from '@/lib/llm/think'
import { RALLY_SYSTEM_PROMPT, resolveMaxTokens } from '@/lib/chat/rally'
import { STREAM_ERROR_MESSAGE } from '@/lib/chat/messages'
import { parseSSELine, replaceUpstreamErrors } from '@/lib/llm/stream'
import { drainAssistantStream } from '@/lib/chat/drain'
import { trackChat, type ChatTracker } from '@/lib/load/tracker'

// 1リクエストあたりの生成トークン数の上限。モデルが reasoning_content を延々と吐き続けるなど
// 万一ストップトークンに到達しない場合でも、応答時間を必ず有限にするための安全弁。
const MAX_TOKENS = Number(process.env.LLAMA_MAX_TOKENS ?? 2048)

// 受講者を「ログインユーザー」の代わりに識別するための擬似セッションID。
// 認証は行わず、ブラウザに保存されるこのCookieの値をそのまま利用状況分析のキーにする。
const SESSION_COOKIE = 'handson_sid'
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

// このリクエストの擬似セッションIDを取得(無ければ新規発行)する。
// 新規発行時は呼び出し側でレスポンスに Set-Cookie ヘッダを付与すること。
// 自分で発行した形式(UUID)以外の値は信用せず、発行し直す。
function getOrCreateSessionId(request: NextRequest): { sid: string; setCookieHeader?: string } {
  const existing = request.cookies.get(SESSION_COOKIE)?.value
  if (existing && UUID_PATTERN.test(existing)) return { sid: existing }
  const sid = crypto.randomUUID()
  return { sid, setCookieHeader: `${SESSION_COOKIE}=${sid}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800` }
}

// messages配列の中から直近のユーザー発話(分類対象のプロンプト)を取り出す。
function lastUserMessageContent(messages: { role: string; content: string }[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i]?.role === 'user') return messages[i].content ?? ''
  }
  return ''
}

export async function POST(request: NextRequest) {
  // 受講者の体感に合わせ、応答時間は検索や順番待ちも含めてリクエストの受信時点から測る
  const receivedAt = Date.now()
  const payload = await readJsonObject(request)
  const messages = parseMessages(payload?.messages)
  if (!messages) {
    return Response.json(
      { error: `会話が長すぎるか、形式が正しくありません(最大${MAX_MESSAGES}件・合計${MAX_TOTAL_CHARS}文字)。新しい会話を始めてください。` },
      { status: 400 }
    )
  }
  const n = payload!.modelIndex === 2 ? 2 : 1
  // フロント側の制御をすり抜けて直接APIが叩かれた場合の保険。
  if (n === 1 && !isModel1Enabled()) {
    return Response.json(
      { error: 'このモデルは現在管理者により利用停止中です。もう一方のモデルをご利用ください。' },
      { status: 403 }
    )
  }
  // 処理中の件数として数える。応答を返せた場合は、ストリームを読み切った時点で終了になる。
  const chat = trackChat()
  try {
    return await respond(request, payload!, messages, n, chat, receivedAt)
  } catch (err) {
    chat.finish()
    throw err
  }
}

async function respond(
  request: NextRequest,
  payload: Record<string, unknown>,
  messages: NonNullable<ReturnType<typeof parseMessages>>,
  n: ModelIndex,
  chat: ChatTracker,
  receivedAt: number,
): Promise<Response> {
  const { thinking, rag, web } = payload
  // 真偽値以外(文字列の "false" など)は OFF として扱う
  const rally = payload.rally === true
  const LLAMA_URL = LLAMA_URLS[n]
  const analyticsModel = ANALYTICS_MODEL_NAMES[n]
  const { sid, setCookieHeader } = getOrCreateSessionId(request)
  registerActiveSession(sid)
  const promptText = lastUserMessageContent(messages)

  // RAG: 資料が小さいうちは全文を渡し、大きくなったらAIが作った検索文でチャンクを探す(lib/rag/context.ts)。
  // 例外を投げない設計なので、埋め込みサーバーが落ちていてもチャット自体は通常どおり動く。
  let sources: SourceRef[] = []
  let ragContext = ''
  if (rag === true) {
    const result = await buildRagContext(LLAMA_URL, LLAMA_MODEL, messages)
    sources = result.sources
    ragContext = result.context
  }

  // Web検索: 会話から検索クエリを作り、SearXNG で検索する。RAGと同じく例外を投げない設計で、
  // 検索に失敗してもチャット自体は通常どおり動く(失敗したことは画面に表示する)。
  // クエリ生成には、いま稼働を確認できている選択中のモデルを使う。
  let webInfo: WebSearchInfo | null = null
  let webContext = ''
  if (web === true && isWebSearchConfigured()) {
    const today = formatToday()
    const query = await generateSearchQuery(LLAMA_URL, LLAMA_MODEL, messages, today)
    const { sources: webSources, failed } = await searchWeb(query)
    webInfo = failed ? { query, sources: [], failed: true } : { query, sources: webSources }
    webContext = buildWebContextBlock(webInfo, today)
  }

  // systemメッセージは必ず1個に連結する。Gemmaのチャットテンプレートにはsystemロールが
  // 無く、llama.cpp側で先頭userメッセージへ畳み込まれる。system を複数個並べると
  // テンプレート実装によっては2個目以降が無視される等、環境依存の事故になりうるため。
  // 順序は「振る舞いの指示(思考プロセス・ラリーモード) → データ(検索した資料・検索結果)」。
  // 検索結果が0件のときはcontextを足さない。「資料はありませんでした」と書くと
  // モデルがそれに引きずられて回答自体を拒否しがちになるため、素のLLMとして答えさせる。
  const systemParts: string[] = []
  if (thinking) systemParts.push(THINKING_SYSTEM_PROMPT)
  if (rally) systemParts.push(RALLY_SYSTEM_PROMPT)
  if (ragContext) systemParts.push(ragContext)
  if (webContext) systemParts.push(webContext)
  const baseMessages = systemParts.length > 0
    ? [{ role: 'system', content: systemParts.join('\n\n---\n\n') }, ...messages]
    : messages
  // 推論モードでは思考を日本語の <think> から必ず書き始めさせる(lib/llm/think.ts)
  const allMessages = thinking ? withThinkPrefill(baseMessages) : baseMessages
  // 失敗も利用統計のエラー率に含める。上流のエラー本文は保存せず、種類だけを残す。
  const recordFailure = (errorMessage: string) => {
    chat.finish()
    after(() => recordAndClassify({ llamaUrl: LLAMA_URL, model: analyticsModel, promptText, status: 'error', errorMessage }))
  }
  let upstream: Response
  try {
    upstream = await fetch(`${LLAMA_URL}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: LLAMA_MODEL,
        messages: allMessages,
        stream: true,
        stream_options: { include_usage: true },
        max_tokens: resolveMaxTokens(MAX_TOKENS, { rally, thinking: Boolean(thinking) }),
        // 内蔵の思考は英語で書かれるため、推論モードでも常に無効にする(lib/llm/think.ts)
        ...NO_BUILTIN_REASONING,
      }),
    })
  } catch {
    recordFailure('connect_failed')
    return Response.json(
      { error: 'AIサーバーに接続できませんでした。llama.cpp サーバーが起動しているか確認してください。' },
      { status: 503 }
    )
  }
  if (!upstream.ok) {
    recordFailure(`upstream_${upstream.status}`)
    // 上流のエラー本文には内部構成(モデルのパス等)が含まれうるため、サーバーログにだけ残す。
    const text = await upstream.text().catch(() => '')
    console.error(`[chat] llama.cpp returned ${upstream.status}: ${text.slice(0, 1000)}`)
    return Response.json(
      { error: `AIサーバーでエラーが発生しました(${upstream.status})。しばらくしてから再度お試しください。` },
      { status: 502 }
    )
  }

  // 利用状況分析のため、クライアントへ流すストリームとは別にもう1本複製(tee)して
  // 応答全文とトークン使用量を回収する。tee は同期的な複製で消費順に影響しないため、
  // クライアント側のストリーミング体感は変わらない。
  // after() は応答の完了後に実行されるので、最初の文字までの時間を測れるよう読み取りは今から始める。
  const [upstreamForClient, toSniff] = upstream.body!.tee()
  const toClient = thinking ? prependThinkPrefill(upstreamForClient) : upstreamForClient
  const startedAt = Date.now()
  let firstTokenMs: number | undefined
  const drained = drainAssistantStream(toSniff, () => {
    firstTokenMs = Date.now() - receivedAt
    chat.firstToken()
  }).then((result) => {
    chat.finish()
    return { ...result, finishedAt: Date.now() }
  })
  after(async () => {
    const { text, usage, failed, finishedAt } = await drained
    if (failed) {
      await recordAndClassify({
        llamaUrl: LLAMA_URL,
        model: analyticsModel,
        promptText,
        usage,
        status: 'error',
        errorMessage: 'stream_error',
      })
      return
    }
    await recordAndClassify({
      llamaUrl: LLAMA_URL,
      model: analyticsModel,
      promptText,
      responseText: thinking ? THINK_PREFILL + text : text,
      latencyMs: finishedAt - startedAt,
      firstTokenMs,
      totalMs: finishedAt - receivedAt,
      usage,
    })
  })

  const headers: Record<string, string> = {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'X-Accel-Buffering': 'no',
  }
  if (setCookieHeader) headers['Set-Cookie'] = setCookieHeader
  // 生成途中で上流が流すエラーの本文は内部構成を含みうるため、ログにだけ残してクライアントには案内文を送る
  const sanitized = replaceUpstreamErrors(toClient, STREAM_ERROR_MESSAGE, (raw) => {
    console.error(`[chat] llama.cpp stream error: ${raw.slice(0, 1000)}`)
  })
  let body = rag === true ? prependEvent(sanitized, { handson_sources: sources }) : sanitized
  if (webInfo) body = prependEvent(body, { handson_web: webInfo })
  body = appendStatsEvent(body, { model: analyticsModel, startedAt })
  return new Response(body, { headers })
}

// ---------------------------------------------------------------------------

// llama.cpp のSSEをそのまま流す方針は維持したまま、ストリーム先頭に参照資料(RAG)や
// Web検索の実施内容を1件のdata行として差し込む。既存のクライアント側パーサ(app/page.tsx)は
// `data: ` で始まりJSONとして解析でき、`error`も`choices[0].delta.content`も
// 存在しないイベントとして無視できる形なので、クライアント側の変更なしに
// 混ぜても既存動作を壊さない。
function prependEvent(stream: ReadableStream<Uint8Array>, event: Record<string, unknown>): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder()
  return stream.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`))
      },
    })
  )
}

// クライアント向けストリームの末尾に、個人統計(ブラウザ側で集計・保持)用の
// 1件分の利用実績(トークン数・推定コスト・レイテンシ)を data 行として追加する。
// サーバー側はこの値を保存しない。クライアントが受け取って localStorage に積み上げる。
function appendStatsEvent(
  stream: ReadableStream<Uint8Array>,
  meta: { model: string; startedAt: number },
): ReadableStream<Uint8Array> {
  const decoder = new TextDecoder()
  const encoder = new TextEncoder()
  let buffer = ''
  let usage: { inputTokens?: number; outputTokens?: number } | undefined

  return stream.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        controller.enqueue(chunk)
        buffer += decoder.decode(chunk, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() ?? ''
        for (const line of lines) {
          const parsed = parseSSELine(line)
          if (parsed?.usage) {
            usage = { inputTokens: parsed.usage.prompt_tokens, outputTokens: parsed.usage.completion_tokens }
          }
        }
      },
      flush(controller) {
        const stats = {
          model: meta.model,
          inputTokens: usage?.inputTokens ?? 0,
          outputTokens: usage?.outputTokens ?? 0,
          estimatedCost: estimateCost(meta.model, usage?.inputTokens, usage?.outputTokens),
          latencyMs: Date.now() - meta.startedAt,
        }
        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ handson_stats: stats })}\n\n`))
      },
    }),
  )
}
