// チャット画面上部に流すお知らせの保存と、開いている画面への通知。
//
// 再起動しても残るよう、配信用プロンプト(lib/presenter/prompts.ts)と同じくJSONファイルに保存する。
// 受講者が接続するたびに読むため、内容はメモリにも持つ(dev の HMR で消えないよう globalThis に固定)。

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { HANDSON_PAGES } from '@/lib/handson/pages'
import { NOTICE_MAX_LENGTH, type Notice } from './notice-types'

const NOTICE_PATH = process.env.NOTICE_PATH ?? path.join(process.cwd(), 'data', 'notice.json')

// 管理者がまだ一度も保存していないときのお知らせ。
export const DEFAULT_NOTICE: Notice = {
  id: '2026-12-17',
  enabled: true,
  text: `AIの基本を学べます：「ハンズオンテキスト」（全${HANDSON_PAGES.length}テーマ）と、理解度を試せる「確認テスト」をご用意しています。閲覧数やテスト結果は匿名で集計し、個人の成績はサーバーに記録しません。`,
  showTextButton: true,
  showQuizButton: true,
}

type Listener = (notice: Notice | null) => void
type NoticeState = { current: Notice | null; listeners: Set<Listener> }

const globalForNotice = globalThis as unknown as { __presenterNotice?: NoticeState }
const state: NoticeState =
  globalForNotice.__presenterNotice ?? (globalForNotice.__presenterNotice = { current: null, listeners: new Set() })

function isNotice(value: unknown): value is Notice {
  if (typeof value !== 'object' || value === null) return false
  const n = value as Record<string, unknown>
  return (
    typeof n.id === 'string' &&
    typeof n.text === 'string' &&
    [n.enabled, n.showTextButton, n.showQuizButton].every((v) => typeof v === 'boolean')
  )
}

function load(): Notice {
  try {
    // パスは環境変数で実行時に決まるため、ビルド時のファイル追跡から除外する(prompts.ts と同じ)。
    const parsed: unknown = JSON.parse(readFileSync(/* turbopackIgnore: true */ NOTICE_PATH, 'utf-8'))
    if (isNotice(parsed)) return parsed
    throw new Error('形式が正しくありません')
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return DEFAULT_NOTICE
    // 読めないときに、取り下げたはずの初期文を出してしまわないよう、非表示にする。
    console.error('[notice] failed to load:', err)
    return { ...DEFAULT_NOTICE, enabled: false }
  }
}

export function getNotice(): Notice {
  return (state.current ??= load())
}

// 受講者に見せてよいお知らせ。表示しない設定のときは、下書きの文面も渡さない。
export function getVisibleNotice(): Notice | null {
  const notice = getNotice()
  return notice.enabled ? notice : null
}

// 管理画面から届いた値を検証する。不正ならエラー内容(文字列)を返す。
export function parseNoticeInput(body: Record<string, unknown>): (Omit<Notice, 'id'> & { reshow: boolean }) | string {
  const { enabled, text, showTextButton, showQuizButton, reshow } = body
  if (
    typeof text !== 'string' ||
    typeof enabled !== 'boolean' ||
    typeof showTextButton !== 'boolean' ||
    typeof showQuizButton !== 'boolean' ||
    typeof reshow !== 'boolean'
  ) {
    return 'リクエストの形式が正しくありません'
  }
  // 1行で流すので、改行や連続した空白は1つの空白にまとめる
  const line = text.replace(/\s+/g, ' ').trim()
  if (enabled && !line) return 'お知らせの文章を入力してください'
  if (line.length > NOTICE_MAX_LENGTH) return `お知らせは${NOTICE_MAX_LENGTH}文字以内にしてください`
  return { enabled, text: line, showTextButton, showQuizButton, reshow }
}

// reshow: ×で閉じた人にも、もう一度表示するか。
export function saveNotice({ reshow, ...input }: Omit<Notice, 'id'> & { reshow: boolean }): Notice {
  const notice: Notice = { id: reshow ? crypto.randomUUID() : getNotice().id, ...input }
  // 書き込み中のクラッシュでファイルが壊れないよう、一時ファイルに書いてからrenameする。
  mkdirSync(path.dirname(NOTICE_PATH), { recursive: true })
  const tmpPath = `${NOTICE_PATH}.tmp-${process.pid}`
  writeFileSync(tmpPath, JSON.stringify(notice, null, 2), 'utf-8')
  renameSync(tmpPath, NOTICE_PATH)
  state.current = notice
  for (const listener of state.listeners) listener(getVisibleNotice())
  return notice
}

// 呼び出し元(app/api/broadcast/stream)が、上限のある購読枠を取れた接続でだけ呼ぶ。
export function subscribeNotice(listener: Listener): () => void {
  state.listeners.add(listener)
  return () => {
    state.listeners.delete(listener)
  }
}
