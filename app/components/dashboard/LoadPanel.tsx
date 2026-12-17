'use client'

import { useEffect, useState } from 'react'
import { LOAD_RANGES, type LoadPeak, type LoadRange, type LoadResponse } from '@/lib/load/types'
import { StatTile } from './StatTile'
import { TrendChart } from './TrendChart'

const REFRESH_MS = 5000

const cardClass =
  'w-full bg-white dark:bg-zinc-800 border border-gray-200 dark:border-zinc-700 rounded-xl px-4 py-3 shadow-sm flex flex-col gap-2'

function formatSeconds(ms: number | null): string {
  return ms === null ? '-' : `${(ms / 1000).toFixed(1)}秒`
}

function formatTime(at: number, range: LoadRange): string {
  return new Date(at).toLocaleString('ja-JP', {
    ...(range === '1h' ? {} : { month: 'numeric', day: 'numeric' }),
    hour: '2-digit',
    minute: '2-digit',
  })
}

// 会場全体の負荷(同時接続・処理中のチャット・LLMの使用枠)。タブを開いている間、定期的に更新する。
export function LoadPanel() {
  const [range, setRange] = useState<LoadRange>('1h')
  // 期間を切り替えた直後に、前の期間のデータを新しい期間のものとして表示しないよう組で持つ。
  const [loaded, setLoaded] = useState<{ range: LoadRange; data: LoadResponse } | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const abort = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    async function refresh() {
      // 裏に回っているタブからは問い合わせない
      if (!document.hidden) {
        try {
          const res = await fetch(`/api/admin/load?range=${range}`, { signal: abort.signal })
          if (!res.ok) throw new Error('取得に失敗しました')
          const data: LoadResponse = await res.json()
          if (abort.signal.aborted) return
          setLoaded({ range, data })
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

  const data = loaded?.data

  return (
    <section className="w-full flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-gray-800 dark:text-zinc-100">負荷状況</h2>
        <div className="flex gap-1" role="group" aria-label="負荷状況の期間">
          {(Object.keys(LOAD_RANGES) as LoadRange[]).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={range === key}
              onClick={() => setRange(key)}
              className={`rounded-full border px-3 py-1 text-xs cursor-pointer ${
                range === key
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-gray-300 text-gray-600 hover:bg-gray-100 dark:border-zinc-600 dark:text-zinc-300 dark:hover:bg-zinc-700'
              }`}
            >
              {LOAD_RANGES[key].label}
            </button>
          ))}
        </div>
      </div>

      {failed && (
        <p role="alert" className="text-sm text-red-500">
          負荷状況を取得できませんでした。{data && '最後に取得できた値を表示しています。'}
        </p>
      )}
      {!data && !failed && <span className="text-gray-300 dark:text-zinc-600 text-sm animate-pulse">取得中...</span>}
      {data && <LoadDetails data={data} range={loaded.range} />}
    </section>
  )
}

function LoadDetails({ data, range }: { data: LoadResponse; range: LoadRange }) {
  const { live, history, responses } = data
  const charts: { title: string; value: (p: LoadPeak) => number | null }[] = [
    { title: '接続中の画面', value: (p) => p.connections },
    { title: '処理中のチャット', value: (p) => p.activeChats },
    { title: `LLMの使用枠（${live.slots[0].model}）`, value: (p) => p.slots1 },
    { title: `LLMの使用枠（${live.slots[1].model}）`, value: (p) => p.slots2 },
  ]

  return (
    <>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatTile label="接続中の画面" value={String(live.connections)} hint="開いているタブの数です" />
        <StatTile
          label="処理中のチャット"
          value={String(live.activeChats)}
          hint={`うち応答待ち ${live.waitingChats}件`}
        />
        {live.slots.map(({ model, usage }) => (
          <StatTile
            key={model}
            label={`LLMの使用枠（${model}）`}
            value={usage ? `${usage.busy} / ${usage.total}` : '-'}
            hint={usage ? undefined : '取得できません'}
          />
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {charts.map(({ title, value }) => {
          const values = history.map(value)
          const measured = values.filter((v) => v !== null)
          return (
            <div key={title} className={cardClass}>
              <h3 className="text-sm font-semibold text-gray-800 dark:text-zinc-100">
                {title}
                {measured.length > 0 && (
                  <span className="ml-2 text-xs font-normal text-foreground/60">期間内の最大 {Math.max(...measured)}</span>
                )}
              </h3>
              <TrendChart
                data={
                  measured.length > 0
                    ? history.map((p, i) => ({ label: formatTime(p.at, range), value: values[i] ?? 0 }))
                    : []
                }
              />
            </div>
          )
        })}
      </div>

      <div className={cardClass}>
        <h3 className="text-sm font-semibold text-gray-800 dark:text-zinc-100">応答時間とエラー</h3>
        {responses.length === 0 ? (
          <p className="text-xs text-foreground/50">この期間の利用はありません</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full whitespace-nowrap text-left text-sm">
              <thead>
                <tr className="border-b border-black/10 text-xs text-foreground/50 dark:border-white/15">
                  <th className="py-2 pr-4">モデル</th>
                  <th className="py-2 pr-4 text-right">件数</th>
                  <th className="py-2 pr-4 text-right">最初の文字まで（中央値 / 95%値）</th>
                  <th className="py-2 pr-4 text-right">回答完了まで（中央値 / 95%値）</th>
                  <th className="py-2 pr-4 text-right">エラー</th>
                </tr>
              </thead>
              <tbody>
                {responses.map((r) => (
                  <tr key={r.model} className="border-b border-black/5 tabular-nums dark:border-white/10">
                    <td className="py-2 pr-4">{r.model}</td>
                    <td className="py-2 pr-4 text-right">{r.requestCount}</td>
                    <td className="py-2 pr-4 text-right">
                      {formatSeconds(r.firstTokenP50Ms)} / {formatSeconds(r.firstTokenP95Ms)}
                    </td>
                    <td className="py-2 pr-4 text-right">
                      {formatSeconds(r.totalP50Ms)} / {formatSeconds(r.totalP95Ms)}
                    </td>
                    <td className="py-2 pr-4 text-right">{r.errorCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  )
}
