'use client'

import { useEffect, useState } from 'react'
import { LEARNING_RANGES, type LearningRange, type LearningResponse } from '@/lib/learning/types'
import { BarChart } from './BarChart'
import { StatTile } from './StatTile'
import { TrendChart } from './TrendChart'

const REFRESH_MS = 30_000

const cardClass =
  'w-full bg-white dark:bg-zinc-800 border border-gray-200 dark:border-zinc-700 rounded-xl px-4 py-3 shadow-sm flex flex-col gap-2'
const headingClass = 'text-sm font-semibold text-gray-800 dark:text-zinc-100'

const formatRate = (rate: number | null) => (rate === null ? '-' : `${Math.round(rate * 100)}%`)

// ハンズオンテキストの閲覧と確認テストの、会場全体の匿名集計。
export function LearningPanel() {
  const [range, setRange] = useState<LearningRange>('today')
  const [data, setData] = useState<LearningResponse | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const abort = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    async function refresh() {
      // 裏に回っているタブからは問い合わせない
      if (!document.hidden) {
        try {
          const res = await fetch(`/api/admin/learning?range=${range}`, { signal: abort.signal })
          if (!res.ok) throw new Error('取得に失敗しました')
          const next: LearningResponse = await res.json()
          if (abort.signal.aborted) return
          setData(next)
          setFailed(false)
        } catch {
          if (abort.signal.aborted) return
          setFailed(true)
        }
      }
      timer = setTimeout(refresh, REFRESH_MS)
    }
    refresh()
    return () => {
      abort.abort()
      clearTimeout(timer)
    }
  }, [range])

  return (
    <div className="w-full flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-gray-400 dark:text-zinc-500">会場全体の匿名集計です。個人ごとの記録は保存していません</p>
        <div className="flex gap-1" role="group" aria-label="学習状況の期間">
          {(Object.keys(LEARNING_RANGES) as LearningRange[]).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={range === key}
              onClick={() => {
                // 前の期間の数値を、選んだ期間のものとして見せない
                if (key !== range) setData(null)
                setRange(key)
              }}
              className={`rounded-full border px-3 py-1 text-xs cursor-pointer ${
                range === key
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-gray-300 text-gray-600 hover:bg-gray-100 dark:border-zinc-600 dark:text-zinc-300 dark:hover:bg-zinc-700'
              }`}
            >
              {LEARNING_RANGES[key].label}
            </button>
          ))}
        </div>
      </div>

      {failed && (
        <p role="alert" className="text-sm text-red-500">
          学習状況を取得できませんでした。{data && '最後に取得できた値を表示しています。'}
        </p>
      )}
      {!data && !failed && <span className="text-gray-300 dark:text-zinc-600 text-sm animate-pulse">取得中...</span>}
      {data && <LearningDetails data={data} />}
    </div>
  )
}

function LearningDetails({ data: { texts, quiz, daily } }: { data: LearningResponse }) {
  const trend = (value: (d: LearningResponse['daily'][number]) => number) =>
    daily.map((d) => ({ label: d.day.slice(5).replace('-', '/'), value: value(d) }))

  return (
    <>
      <section className="flex flex-col gap-4">
        <h2 className="text-base font-semibold text-gray-800 dark:text-zinc-100">ハンズオンテキスト</h2>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className={cardClass}>
            <h3 className={headingClass}>読まれた回数</h3>
            <BarChart items={texts.map((t) => ({ label: t.title, value: t.views }))} />
            <p className="text-xs text-foreground/50">10秒以上表示した回数。同じブラウザは1日1回だけ数えます</p>
          </div>
          <div className={cardClass}>
            <h3 className={headingClass}>例文が使われた回数</h3>
            <BarChart items={texts.map((t) => ({ label: t.title, value: t.promptUses }))} />
            <p className="text-xs text-foreground/50">テキストの例文をチャットの入力欄に入れた回数です</p>
          </div>
        </div>
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="text-base font-semibold text-gray-800 dark:text-zinc-100">確認テスト</h2>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatTile label="開始" value={`${quiz.started}回`} hint="同じ人の再挑戦も数えます" />
          <StatTile label="完了" value={`${quiz.completed}回`} hint="結果画面まで進んだ回数です" />
          <StatTile label="平均得点率" value={formatRate(quiz.averageRate)} hint="完了した回の平均です" />
          <StatTile label="出題できなかった回" value={`${quiz.failed}回`} hint="混雑やAIの生成失敗によるものです" />
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className={cardClass}>
            <h3 className={headingClass}>得点の分布</h3>
            {quiz.completed > 0 ? (
              <BarChart items={quiz.scoreBands.map((b) => ({ label: b.label, value: b.count }))} />
            ) : (
              <p className="text-xs text-foreground/50">この期間に完了したテストはありません</p>
            )}
          </div>
          <div className={cardClass}>
            <h3 className={headingClass}>テキスト別の正答率</h3>
            {quiz.completed > 0 ? (
              <ul className="flex flex-col gap-2">
                {texts.map((t) => {
                  const rate = t.total > 0 ? t.correct / t.total : null
                  return (
                    <li key={t.pageId} className="flex items-center gap-3 px-1 py-0.5 text-xs text-foreground/70">
                      <span className="w-28 shrink-0 truncate" title={t.title}>{t.title}</span>
                      <div className="aqua-track h-3 flex-1 overflow-hidden rounded-full">
                        {rate !== null && rate > 0 && (
                          <div className="aqua-bar h-full rounded-full" style={{ width: `${rate * 100}%` }} />
                        )}
                      </div>
                      <span className="w-24 shrink-0 text-right tabular-nums">
                        {formatRate(rate)}（{t.correct}/{t.total}問）
                      </span>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <p className="text-xs text-foreground/50">この期間に完了したテストはありません</p>
            )}
          </div>
        </div>
      </section>

      {daily.length > 1 && (
        <section className="grid gap-4 lg:grid-cols-2">
          <div className={cardClass}>
            <h3 className={headingClass}>テキストが読まれた回数の推移</h3>
            <TrendChart data={trend((d) => d.views)} />
          </div>
          <div className={cardClass}>
            <h3 className={headingClass}>確認テストの完了数の推移</h3>
            <TrendChart data={trend((d) => d.completed)} />
          </div>
        </section>
      )}
    </>
  )
}
