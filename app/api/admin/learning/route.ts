// /presenter「学習状況」タブ用API。講師のみ利用できる。

import { getLearningStats } from '@/lib/learning/store'
import { parseLearningRange } from '@/lib/learning/types'
import { requirePresenter } from '@/lib/presenter/auth'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const denied = await requirePresenter(request)
  if (denied) return denied
  return Response.json(getLearningStats(parseLearningRange(new URL(request.url).searchParams.get('range'))))
}
