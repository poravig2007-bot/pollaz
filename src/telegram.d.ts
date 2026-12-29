interface TelegramUser {
  id: number
  first_name: string
  last_name?: string
  username?: string
  language_code?: string
}

interface TelegramWebApp {
  ready: () => void
  expand: () => void
  initData: string
  initDataUnsafe: {
    user?: TelegramUser
    query_id?: string
  }
  colorScheme: 'light' | 'dark'
  platform: string
  version: string
}

interface Window {
  Telegram?: {
    WebApp: TelegramWebApp
  }
}