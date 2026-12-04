// ブラウザでテキストをクリップボードにコピーする。成功したら true を返す。
//
// navigator.clipboard は https か localhost で開いたページ(セキュアコンテキスト)でしか使えない。
// ハンズオン会場では受講者が http://<サーバーのIP>:8061 で開くため undefined になり、
// そのまま呼ぶと例外で何も起きない。その場合は、画面外に置いた textarea を選択して
// document.execCommand('copy') でコピーする(非推奨だが、主要ブラウザで今も動く唯一の代替手段)。
export async function copyText(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard && globalThis.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // 権限が拒否された等。下の方法を試す
    }
  }
  return copyWithTextarea(text)
}

function copyWithTextarea(text: string): boolean {
  if (typeof document === 'undefined' || !document.body) return false
  const previousFocus = document.activeElement as HTMLElement | null
  const textarea = document.createElement('textarea')
  textarea.value = text
  // readonly にしてスマホでキーボードが出ないようにし、画面外に置いて見えないようにする
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.top = '0'
  textarea.style.left = '-9999px'
  textarea.style.opacity = '0'
  document.body.appendChild(textarea)
  try {
    textarea.select()
    // iOS Safari は select() だけでは選択されないため、範囲も指定する
    textarea.setSelectionRange(0, text.length)
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    document.body.removeChild(textarea)
    previousFocus?.focus?.()
  }
}
