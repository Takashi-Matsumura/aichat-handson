// チャット画面上部のお知らせ。ブラウザ側からも参照するため、ファイル操作を含む notice.ts とは分ける。
export type Notice = {
  // ×で閉じたかどうかを判定するためのID。変えると、閉じた人にももう一度表示される。
  id: string
  enabled: boolean
  text: string
  showTextButton: boolean
  showQuizButton: boolean
}

export const NOTICE_MAX_LENGTH = 300
