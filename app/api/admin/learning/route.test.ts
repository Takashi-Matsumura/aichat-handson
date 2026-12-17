import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/presenter/auth', () => ({
  requirePresenter: async () => Response.json({ error: 'ログインが必要です' }, { status: 401 }),
}))

describe('GET /api/admin/learning', () => {
  it('講師としてログインしていなければ拒否する', async () => {
    const { GET } = await import('./route')
    const response = await GET(new Request('http://localhost/api/admin/learning'))
    expect(response.status).toBe(401)
    expect(await response.json()).not.toHaveProperty('quiz')
  })
})
