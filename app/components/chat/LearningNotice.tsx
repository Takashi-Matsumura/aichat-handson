'use client'

import Link from 'next/link'
import { useState } from 'react'
import type { Notice } from '@/lib/presenter/notice-types'

const STORAGE_KEY = 'learning-notice-dismissed'

// 保存領域が使えない環境では、開くたびにお知らせを出す。
function isDismissed(id: string): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === id
  } catch {
    return false
  }
}

// 文章の長さによらず同じくらいの速さで流れるよう、1周の秒数を文字数から決める。
function marqueeSeconds(text: string): number {
  return Math.round(8 + text.length * 0.12)
}

// 管理者が設定したお知らせを流す帯。×で閉じるまで出し続け、閉じたことはそのブラウザにだけ記録する。
// お知らせが変わったら閉じた状態を見直せるよう、呼び出し側で key に notice.id を渡すこと。
export function LearningNotice({ notice, onOpenText }: { notice: Notice; onOpenText: () => void }) {
  const [closed, setClosed] = useState(() => isDismissed(notice.id))
  if (closed) return null

  function close() {
    setClosed(true)
    try {
      localStorage.setItem(STORAGE_KEY, notice.id)
    } catch {
      /* 保存できなくても、この画面では閉じる */
    }
  }

  return <NoticeBar notice={notice} onOpenText={onOpenText} onClose={close} />
}

// 帯の見た目。管理画面のプレビューでも使う。
export function NoticeBar({ notice, onOpenText, onClose }: { notice: Omit<Notice, 'id'>; onOpenText?: () => void; onClose?: () => void }) {
  return (
    <section
      aria-label="お知らせ"
      className="flex-none flex items-start sm:items-center gap-2 border-b border-ocean-200 dark:border-ocean-800 bg-ocean-50 dark:bg-ocean-900/40 px-3 sm:px-4 py-2"
    >
      <div className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
        {/* 文章だけを右から左へ流す(動きは globals.css の .notice-marquee)。ボタンは押しやすいよう動かさない */}
        <div className="notice-marquee sm:flex-1 min-w-0 text-sm leading-relaxed text-gray-700 dark:text-zinc-200">
          <p key={notice.text} className="notice-marquee-text" style={{ animationDuration: `${marqueeSeconds(notice.text)}s` }}>
            {notice.text}
          </p>
        </div>
        {(notice.showTextButton || notice.showQuizButton) && (
          <div className="flex-none flex gap-2">
            {notice.showTextButton && (
              <button type="button" onClick={onOpenText} className="aqua aqua-blue whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium">
                テキストを読む
              </button>
            )}
            {notice.showQuizButton && (
              <Link href="/quiz" className="aqua whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium">
                確認テストを受ける
              </Link>
            )}
          </div>
        )}
      </div>
      <button type="button" onClick={onClose} aria-label="お知らせを閉じる" title="お知らせを閉じる" className="aqua-close flex-none w-7 h-7">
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
