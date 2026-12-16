const rawApiUrl =
  (import.meta.env.VITE_API_URL as string | undefined)?.trim() ||
  'http://localhost:3333'

const normalizedRoot = rawApiUrl.replace(/\/+$/, '').replace(/\/api$/, '')

export const BACKEND_URL = normalizedRoot
export const API_BASE = `${normalizedRoot}/api`
export const HEALTH_URL = `${normalizedRoot}/health`
