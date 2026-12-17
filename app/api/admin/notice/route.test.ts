import { describe, expect, it, vi } from 'vitest'

const saveNotice = vi.fn()
vi.mock('@/lib/presenter/auth', () => ({
  requirePresenter: async () => Response.json({ error: 'ログインが必要です' }, { status: 401 }),
}))
vi.mock('@/lib/presenter/notice', () => ({ getNotice: vi.fn(), parseNoticeInput: vi.fn(), saveNotice }))

describe('/api/admin/notice', () => {
  it('講師としてログインしていなければ、取得も変更も拒否する', async () => {
    const { GET, POST } = await import('./route')
    const url = 'http://localhost/api/admin/notice'
    expect((await GET(new Request(url))).status).toBe(401)
    expect((await POST(new Request(url, { method: 'POST', body: '{}' }))).status).toBe(401)
    expect(saveNotice).not.toHaveBeenCalled()
  })
})
