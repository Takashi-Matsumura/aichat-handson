// /presenter「利用統計」タブの「負荷状況」用API。講師のみ利用できる。
// LLMの使用枠はサンプラー(lib/load/sampler.ts)が測った値を返すだけで、ここから問い合わせはしない。

import { ANALYTICS_MODEL_NAMES } from '@/lib/llama/models'
import { getLoadHistory, getResponseStats } from '@/lib/load/history'
import { getLiveLoad, getUnsavedPeaks } from '@/lib/load/tracker'
import { parseLoadRange, type LoadResponse } from '@/lib/load/types'
import { requirePresenter } from '@/lib/presenter/auth'
import { getSubscriberCount } from '@/lib/presenter/broadcast'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const denied = await requirePresenter(request)
  if (denied) return denied
  const range = parseLoadRange(new URL(request.url).searchParams.get('range'))
  const { slots, ...chats } = getLiveLoad()
  const body: LoadResponse = {
    live: {
      connections: getSubscriberCount(),
      ...chats,
      slots: ([1, 2] as const).map((n) => ({ model: ANALYTICS_MODEL_NAMES[n], usage: slots[n] })),
    },
    history: getLoadHistory(range, getUnsavedPeaks()),
    responses: getResponseStats(range),
  }
  return Response.json(body)
}
