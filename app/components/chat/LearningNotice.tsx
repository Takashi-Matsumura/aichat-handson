'use client'

import Link from 'next/link'
import { useState, useSyncExternalStore } from 'react'
import { HANDSON_PAGES } from '@/lib/handson/pages'

// 案内の内容を変えてもう一度全員に見せたいときは、この値を変える。
const NOTICE_ID = '2026-12-17'
const STORAGE_KEY = 'learning-notice-dismissed'

const subscribeNothing = () => () => {}

// 保存領域が使えない環境では、開くたびに案内を出す。
function isDismissed(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === NOTICE_ID
  } catch {
    return false
  }
}

// チャットだけを使っている人に、ハンズオンテキストと確認テストがあることを知らせる帯。
// ×で閉じるまで出し続け、閉じたことはそのブラウザにだけ記録する。
export function LearningNotice({ onOpenText }: { onOpenText: () => void }) {
  // サーバー側の描画では出さない(閉じた人の画面に一瞬表示されるのを防ぐ)
  const dismissed = useSyncExternalStore(subscribeNothing, isDismissed, () => true)
  const [closed, setClosed] = useState(false)
  if (dismissed || closed) return null

  function close() {
    setClosed(true)
    try {
      localStorage.setItem(STORAGE_KEY, NOTICE_ID)
    } catch {
      /* 保存できなくても、この画面では閉じる */
    }
  }

  return (
    <section
      aria-label="お知らせ"
      className="flex-none flex items-start sm:items-center gap-2 border-b border-ocean-200 dark:border-ocean-800 bg-ocean-50 dark:bg-ocean-900/40 px-3 sm:px-4 py-2"
    >
      <div className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
        {/* 文章だけを右から左へ流す(動きは globals.css の .notice-marquee)。ボタンは押しやすいよう動かさない */}
        <div className="notice-marquee sm:flex-1 min-w-0 text-sm leading-relaxed text-gray-700 dark:text-zinc-200">
          <p className="notice-marquee-text">
            <span className="font-semibold">AIの基本を学べます：</span>
            「ハンズオンテキスト」（全{HANDSON_PAGES.length}テーマ）と、理解度を試せる「確認テスト」をご用意しています。
            <span className="text-gray-500 dark:text-zinc-400">閲覧数やテスト結果は匿名で集計し、個人の成績はサーバーに記録しません。</span>
          </p>
        </div>
        <div className="flex-none flex gap-2">
          <button type="button" onClick={onOpenText} className="aqua aqua-blue whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium">
            テキストを読む
          </button>
          <Link href="/quiz" className="aqua whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium">
            確認テストを受ける
          </Link>
        </div>
      </div>
      <button type="button" onClick={close} aria-label="お知らせを閉じる" title="お知らせを閉じる" className="aqua-close flex-none w-7 h-7">
        <span className="aqua-close-dot">
          <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </span>
      </button>
    </section>
  )
}
