'use client'

import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'

export type ChatMode = {
  id: string
  name: string
  description: string
  // 使えないときは、説明の代わりに理由を出して押せなくする
  unavailableReason?: string
  // ON の間、札の横に出す注意書き
  note?: string
  on: boolean
  onToggle: () => void
  icon: ReactNode
  // ON のときの色（スイッチと札）
  switchClass: string
  chipClass: string
}

const MENU_WIDTH = 320
const GAP = 8
const EDGE = 12

type Place = { left: number; width: number; maxHeight: number; top?: number; bottom?: number }

// ボタンの上下のうち、広く空いている側に開く。side を渡すと、その側のまま位置だけを求め直す。
function placeNear(button: HTMLElement, side?: 'above' | 'below'): Place {
  const r = button.getBoundingClientRect()
  const width = Math.min(MENU_WIDTH, window.innerWidth - EDGE * 2)
  const left = Math.max(EDGE, Math.min(r.left, window.innerWidth - width - EDGE))
  const below = window.innerHeight - r.bottom - GAP - EDGE
  const above = r.top - GAP - EDGE
  return (side ? side === 'below' : below >= above)
    ? { left, width, maxHeight: below, top: r.bottom + GAP }
    : { left, width, maxHeight: above, bottom: window.innerHeight - r.top + GAP }
}

// 入力欄の左の「＋」ボタン。押すと、回答のしかたを変える機能のスイッチを一覧で出す。
export function ModeMenu({ modes }: { modes: ChatMode[] }) {
  const [place, setPlace] = useState<Place | null>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const menuId = useId()
  const open = place !== null

  useEffect(() => {
    if (!open) return
    menuRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true })
    const close = () => setPlace(null)
    // ON/OFF で札の行が増減するとボタンの位置が動くので、メニューも付いていく
    const button = buttonRef.current
    const form = button?.closest('form')
    const observer = new ResizeObserver(() => {
      if (button) setPlace((p) => p && placeNear(button, p.top === undefined ? 'above' : 'below'))
    })
    if (form) observer.observe(form)
    const isInside = (target: EventTarget | null) =>
      target instanceof Node && (menuRef.current?.contains(target) || buttonRef.current?.contains(target))
    const onOutside = (e: Event) => {
      if (!isInside(e.target)) close()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      close()
      buttonRef.current?.focus()
    }
    document.addEventListener('pointerdown', onOutside)
    document.addEventListener('focusin', onOutside)
    document.addEventListener('keydown', onKey)
    window.addEventListener('resize', close)
    return () => {
      observer.disconnect()
      document.removeEventListener('pointerdown', onOutside)
      document.removeEventListener('focusin', onOutside)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', close)
    }
  }, [open])

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={(e) => setPlace(open ? null : placeNear(e.currentTarget))}
        title="機能を選ぶ"
        aria-label="機能を選ぶ"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        className="aqua flex-none w-9 h-9 flex items-center justify-center rounded-full"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <line x1="12" y1="5" x2="12" y2="19" />
          <line x1="5" y1="12" x2="19" y2="12" />
        </svg>
      </button>
      {/* 会話欄のスクロールや重なりに切られないよう、body の直下に出す */}
      {place &&
        createPortal(
          <div
            ref={menuRef}
            id={menuId}
            role="dialog"
            aria-label="機能を選ぶ"
            style={place}
            className="fixed z-40 overflow-y-auto rounded-2xl border border-gray-200 dark:border-zinc-600 bg-white dark:bg-zinc-800 p-1.5 shadow-xl"
          >
            {modes.map((m) => (
              <button
                key={m.id}
                type="button"
                role="switch"
                aria-checked={m.on}
                aria-label={m.name}
                aria-describedby={`${menuId}-${m.id}`}
                disabled={m.unavailableReason !== undefined}
                onClick={m.onToggle}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-gray-700 dark:text-zinc-200 enabled:hover:bg-gray-100 dark:enabled:hover:bg-zinc-700 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ocean-400 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span className="flex-none">{m.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{m.name}</span>
                  <span id={`${menuId}-${m.id}`} className="block text-xs text-gray-500 dark:text-zinc-400">
                    {m.unavailableReason ?? m.description}
                  </span>
                </span>
                <span
                  aria-hidden
                  className={`relative h-5 w-9 flex-none rounded-full transition-colors ${m.on ? m.switchClass : 'bg-gray-300 dark:bg-zinc-600'}`}
                >
                  <span
                    className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${m.on ? 'translate-x-4' : ''}`}
                  />
                </span>
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  )
}

// ON になっている機能の札。メニューを開かなくても今の状態が分かり、押すとその場で OFF にできる。
export function ActiveModes({ modes }: { modes: ChatMode[] }) {
  const active = modes.filter((m) => m.on)
  if (active.length === 0) return null
  return (
    <div className="mb-2 flex flex-wrap gap-x-3 gap-y-1.5">
      {active.map((m) => (
        <div key={m.id} className={`flex items-center gap-2 ${m.note ? 'w-full' : ''}`}>
          <button
            type="button"
            onClick={m.onToggle}
            title={`${m.name}をOFFにする`}
            aria-label={`${m.name}をOFFにする`}
            className={`flex flex-none items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${m.chipClass}`}
          >
            {m.name}
            <span aria-hidden>×</span>
          </button>
          {m.note && <span className="text-xs text-gray-600 dark:text-zinc-300">{m.note}</span>}
        </div>
      ))}
    </div>
  )
}
