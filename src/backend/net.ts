// Requests to sites outside the NAS (Danbooru tag search, game data sites,
// the LLM) go through Capacitor's native HTTP: no CORS in the way, the same
// as the PC app's main process.
import { CapacitorHttp } from '@capacitor/core'

export interface HttpResult {
  status: number
  text: string
}

export async function http(
  url: string,
  o: { method?: 'GET' | 'POST'; headers?: Record<string, string>; body?: unknown; timeout?: number } = {}
): Promise<HttpResult> {
  const r = await CapacitorHttp.request({
    url,
    method: o.method ?? 'GET',
    headers: { 'User-Agent': 'Sorta-mobile', ...(o.body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...o.headers },
    data: o.body,
    responseType: 'text',
    connectTimeout: o.timeout ?? 20000,
    readTimeout: o.timeout ?? 120000
  })
  return { status: r.status, text: typeof r.data === 'string' ? r.data : JSON.stringify(r.data) }
}

export async function getJson<T>(url: string): Promise<T> {
  const r = await http(url)
  if (r.status < 200 || r.status >= 300) throw new Error(`HTTP ${r.status}: ${new URL(url).hostname}`)
  return JSON.parse(r.text) as T
}

// Character tags on Danbooru's safe mirror (the same tag names as Danbooru,
// which is blocked here), most pictures first.
export async function booruTags(text: string): Promise<{ name: string; post_count: number }[]> {
  const t = text.trim().toLowerCase().replace(/\s+/g, '_')
  if (!t) return []
  const q = encodeURIComponent(`*${t}*`)
  return getJson(
    `https://safebooru.donmai.us/tags.json?search[name_matches]=${q}&search[category]=4&search[order]=count&limit=20&only=name,post_count`
  )
}
