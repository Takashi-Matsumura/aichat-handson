'use client'

import { useEffect, useState } from 'react'
import { NoticeBar } from '@/app/components/chat/LearningNotice'
import { NOTICE_MAX_LENGTH, type Notice } from '@/lib/presenter/notice-types'

type Form = Omit<Notice, 'id'>

const CHECKS: { key: 'enabled' | 'showTextButton' | 'showQuizButton'; label: string }[] = [
  { key: 'enabled', label: 'お知らせを表示する' },
  { key: 'showTextButton', label: '「テキストを読む」ボタンを付ける' },
  { key: 'showQuizButton', label: '「確認テストを受ける」ボタンを付ける' },
]

// チャット画面上部に流すお知らせの設定。保存すると、開いている受講者の画面にもすぐ届く。
export function NoticePanel() {
  const [form, setForm] = useState<Form | null>(null)
  const [reshow, setReshow] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    let cancelled = false
    fetch('/api/admin/notice')
      .then(async (res) => {
        const data = await res.json()
        if (!res.ok) throw new Error()
        if (!cancelled) setForm(data.notice)
      })
      .catch(() => {
        if (!cancelled) setMessage({ ok: false, text: 'お知らせの設定を取得できませんでした。ページを再読み込みしてください' })
      })
    return () => {
      cancelled = true
    }
  }, [])

  function change(patch: Partial<Form>) {
    setForm((prev) => prev && { ...prev, ...patch })
    setMessage(null)
  }

  async function save() {
    if (!form || saving) return
    setSaving(true)
    setMessage(null)
    try {
      const { enabled, text, showTextButton, showQuizButton } = form
      const res = await fetch('/api/admin/notice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled, text, showTextButton, showQuizButton, reshow }),
      })
      const data = await res.json()
      if (!res.ok) {
        setMessage({ ok: false, text: data.error ?? '保存に失敗しました' })
        return
      }
      setForm(data.notice)
      setMessage({ ok: true, text: data.notice.enabled ? '保存しました。チャット画面に表示しています' : '保存しました。お知らせは表示していません' })
    } catch {
      setMessage({ ok: false, text: '保存に失敗しました' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <section aria-label="お知らせの設定" className="w-full flex flex-col gap-3">
      <span className="text-xs text-gray-400 dark:text-zinc-500">お知らせ（チャット画面の上部に流れる文章）</span>
      <div className="w-full bg-white dark:bg-zinc-800 border border-gray-200 dark:border-zinc-700 rounded-xl overflow-hidden shadow-sm">
        {form && (
          <>
            {/* プレビュー。中のボタンは押せないようにする */}
            {form.enabled && form.text.trim() && (
              <div inert>
                <NoticeBar notice={form} />
              </div>
            )}
            <div className="px-4 py-3 flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <textarea
                  value={form.text}
                  onChange={(e) => change({ text: e.target.value })}
                  aria-label="お知らせの文章"
                  rows={3}
                  maxLength={NOTICE_MAX_LENGTH}
                  // iPhone の Safari は 16px 未満の入力欄にフォーカスすると画面を拡大するため、スマホ幅では 16px にする
                  className="w-full rounded-lg border border-gray-200 dark:border-zinc-600 bg-gray-50 dark:bg-zinc-700 px-3 py-2 text-base md:text-sm text-gray-800 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-ocean-400 resize-y"
                />
                <span className="self-end text-xs text-gray-400 dark:text-zinc-500">{form.text.length} / {NOTICE_MAX_LENGTH}文字</span>
              </div>
              <div className="flex flex-col gap-2 text-sm text-gray-700 dark:text-zinc-200">
                {CHECKS.map(({ key, label }) => (
                  <label key={key} className="flex items-center gap-2">
                    <input type="checkbox" checked={form[key]} onChange={(e) => change({ [key]: e.target.checked })} className="w-4 h-4 accent-ocean-600" />
                    {label}
                  </label>
                ))}
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={reshow} onChange={(e) => setReshow(e.target.checked)} className="w-4 h-4 accent-ocean-600" />
                  ×で閉じた人にも、もう一度表示する
                </label>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-3">
                <button type="button" onClick={save} disabled={saving} className="aqua aqua-blue whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-medium">
                  {saving ? '保存中...' : 'お知らせを保存'}
                </button>
              </div>
            </div>
          </>
        )}
        {!form && !message && <p className="px-4 py-3 text-sm text-gray-300 dark:text-zinc-600 animate-pulse">取得中...</p>}
        {message && (
          <p role="status" className={`px-4 pb-3 text-xs ${form ? '' : 'pt-3'} ${message.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500 dark:text-red-400'}`}>
            {message.text}
          </p>
        )}
      </div>
    </section>
  )
}
