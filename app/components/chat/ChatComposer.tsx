'use client'

import { useSyncExternalStore } from 'react'
import type { FormEvent, ReactNode, Ref } from 'react'
import { ActiveModes, ModeMenu, type ChatMode } from './ModeMenu'

// スマホ幅（Tailwind の sm 未満）かどうか。入力欄の案内文を切り替えるのに使う。
// サーバー描画時は判定できないため広い画面扱い（長い案内文）にし、表示後に実際の幅で切り替える。
const NARROW_QUERY = '(max-width: 639.98px)'
function subscribeNarrow(onChange: () => void) {
  const mql = window.matchMedia(NARROW_QUERY)
  mql.addEventListener('change', onChange)
  return () => mql.removeEventListener('change', onChange)
}
function useIsNarrow() {
  return useSyncExternalStore(subscribeNarrow, () => window.matchMedia(NARROW_QUERY).matches, () => false)
}

type Props = {
  // 会話がまだ始まっていない(入力欄を画面中央に大きく出す)
  isEmpty: boolean
  input: string
  onInputChange: (value: string) => void
  onSubmit: (e: FormEvent) => void
  inputRef: Ref<HTMLTextAreaElement>
  loading: boolean
  onStop: () => void
  onClearChat: () => void
  // コンテキストウィンドウの使用量。ctxSize が取れないモデルでは表示しない。
  usedTokens: number
  ctxSize: number | null
  ragAvailable: boolean
  ragMode: boolean
  onToggleRag: () => void
  webAvailable: boolean
  webMode: boolean
  onToggleWeb: () => void
  // ラリーモード: AIが問いを返しながら、会話の往復で答えへ導く(lib/chat/rally.ts)
  rallyMode: boolean
  onToggleRally: () => void
  // 推論モードのトグルは推論に対応するモデル(gemma-4-12b)選択時のみ出す
  showThinkingToggle: boolean
  thinking: boolean
  onToggleThinking: () => void
}

// チャットの入力フォーム。コンテキスト使用量・新規チャット・機能メニュー(RAG/Web検索/ラリー/推論モード)・入力欄・送信/停止ボタン。
export function ChatComposer({
  isEmpty,
  input,
  onInputChange,
  onSubmit,
  inputRef,
  loading,
  onStop,
  onClearChat,
  usedTokens,
  ctxSize,
  ragAvailable,
  ragMode,
  onToggleRag,
  webAvailable,
  webMode,
  onToggleWeb,
  rallyMode,
  onToggleRally,
  showThinkingToggle,
  thinking,
  onToggleThinking,
}: Props) {
  const isNarrow = useIsNarrow()

  const modes: ChatMode[] = [
    {
      id: 'rag',
      name: 'RAG（社内資料）',
      description: '登録された社内資料を調べて答える',
      unavailableReason: ragAvailable ? undefined : '資料が未登録か、準備中です',
      on: ragAvailable && ragMode,
      onToggle: onToggleRag,
      icon: (
        <ModeIcon>
          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
          <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
          <line x1="9" y1="7" x2="15" y2="7" />
          <line x1="9" y1="11" x2="14" y2="11" />
        </ModeIcon>
      ),
      switchClass: 'bg-emerald-600',
      chipClass: 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-200',
    },
    {
      id: 'web',
      name: 'Web検索',
      description: 'インターネットを調べて答える',
      unavailableReason: webAvailable ? undefined : '検索サーバーが停止中です',
      // 入力内容をもとにした検索キーワードが外部へ送られることを明示する
      note: '検索キーワードが外部に送られます。個人情報・社外秘は入力しないでください。',
      on: webAvailable && webMode,
      onToggle: onToggleWeb,
      icon: (
        <ModeIcon>
          <circle cx="12" cy="12" r="10" />
          <line x1="2" y1="12" x2="22" y2="12" />
          <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
        </ModeIcon>
      ),
      switchClass: 'bg-sky-600',
      chipClass: 'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-700 dark:bg-sky-950 dark:text-sky-200',
    },
    {
      id: 'rally',
      name: 'ラリーモード',
      description: '問いを返しながら、一緒に考える',
      // すぐに答えを出さない理由を明示する(故障と思われないように)
      note: 'AIは短く答えて問いを返します。自分の考えを返してみましょう。',
      on: rallyMode,
      onToggle: onToggleRally,
      icon: <RallyIcon size={18} />,
      switchClass: 'bg-violet-600',
      chipClass: 'border-violet-300 bg-violet-50 text-violet-800 dark:border-violet-700 dark:bg-violet-950 dark:text-violet-200',
    },
  ]
  // 推論に対応するモデルを選んでいるときだけ出す
  if (showThinkingToggle) {
    modes.push({
      id: 'thinking',
      name: '推論モード',
      description: 'じっくり考えてから答える',
      on: thinking,
      onToggle: onToggleThinking,
      icon: (
        <ModeIcon>
          <path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/>
          <path d="M9 18h6"/>
          <path d="M10 22h4"/>
        </ModeIcon>
      ),
      switchClass: 'bg-amber-600',
      chipClass: 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200',
    })
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      onSubmit(e as unknown as FormEvent)
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className={`bg-white dark:bg-zinc-800 border-gray-200 dark:border-zinc-700 px-3 pt-2 pb-3 ${
        isEmpty
          ? 'w-full max-w-2xl mx-auto rounded-2xl border shadow-sm'
          : 'flex-none border-t'
      }`}
    >
      {/* コンテキストウィンドウ使用量（会話が始まってから表示） */}
      {!isEmpty && ctxSize ? (() => {
        const pct = Math.min((usedTokens / ctxSize) * 100, 100)
        return (
          <div className="mb-2 flex items-center gap-2 text-xs text-gray-400 dark:text-zinc-500">
            <span className="flex-none">コンテキスト</span>
            <div className="aqua-track flex-1 h-2.5 rounded-full overflow-hidden">
              <div
                className={`aqua-bar h-full rounded-full transition-all duration-300 ${
                  pct > 90 ? 'aqua-red' : pct > 70 ? 'aqua-amber' : ''
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>
            <span className="flex-none tabular-nums">
              {usedTokens.toLocaleString()} / {ctxSize.toLocaleString()}
            </span>
          </div>
        )
      })() : null}
      <ActiveModes modes={modes} />
      <div className="flex items-end gap-2">
        {!isEmpty && (
          <button
            type="button"
            onClick={onClearChat}
            title="新規チャット"
            className="aqua flex-none w-9 h-9 flex items-center justify-center rounded-full"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="3 6 5 6 21 6" />
              <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
              <path d="M10 11v6" />
              <path d="M14 11v6" />
              <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
            </svg>
          </button>
        )}
        <ModeMenu modes={modes} />
        <textarea
          ref={inputRef}
          value={input}
          onChange={(e) => onInputChange(e.target.value)}
          onKeyDown={handleKeyDown}
          // スマホ幅では入力欄が狭く、長い案内文が何行にも折り返して欄の背が高くなる
          // （ハンズオンパネルを開くと下がパネルに隠れる）ため、1行に収まる短い文にする
          placeholder={isNarrow ? 'ここに入力' : 'メッセージを入力（Enterで送信、Shift+Enterで改行）'}
          rows={1}
          disabled={loading}
          className="flex-1 resize-none rounded-xl border border-gray-200 dark:border-zinc-600 bg-gray-50 dark:bg-zinc-700 px-4 py-2.5 text-base md:text-sm text-gray-800 dark:text-zinc-100 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-ocean-400 disabled:opacity-50 max-h-32 overflow-y-auto"
          style={{ fieldSizing: 'content' } as React.CSSProperties}
        />
        {loading ? (
          <button
            type="button"
            onClick={onStop}
            aria-label="生成を停止"
            title="生成を停止"
            className="aqua aqua-red flex-none w-9 h-9 flex items-center justify-center rounded-full"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
              <rect x="5" y="5" width="14" height="14" rx="2" />
            </svg>
          </button>
        ) : (
          <button
            type="submit"
            disabled={!input.trim()}
            aria-label="送信"
            title="送信"
            className="aqua aqua-blue flex-none w-9 h-9 flex items-center justify-center rounded-full"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="22" y1="2" x2="11" y2="13" />
              <polygon points="22 2 15 22 11 13 2 9 22 2" />
            </svg>
          </button>
        )}
      </div>
    </form>
  )
}

function ModeIcon({ children }: { children: ReactNode }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  )
}

// ラリーモードのアイコン（左右に往復する矢印）。メニューと案内文などで共用する。
export function RallyIcon({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className="flex-none">
      <path d="M4 8h14" />
      <polyline points="14 4 18 8 14 12" />
      <path d="M20 16H6" />
      <polyline points="10 12 6 16 10 20" />
    </svg>
  )
}
