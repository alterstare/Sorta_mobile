// 한글 이름 on the phone (port of desktop core/koNames.ts, over the model):
// Korean 표시 이름 for games, characters and 소속 — from the game's data site
// (Blue Archive: SchaleDB), a roster picture read by the LLM, or the LLM by
// name (game titles; games with few characters: title + characters). Only
// proposals; the checked ones go to the PC as one 'names' edit.
import type { NameChange, NamePlan, Settings } from '../shared/types'
import type { Model } from './model'
import { textJson, visionJson } from './llm'
import type { LlmImage } from './llm'
import { getJson } from './net'

const UNKNOWN_SERIES = '작품 미상'
const hangul = (s: string): boolean => /[가-힣]/.test(s)

// Names compared without case, spacing around "( )" or underscores.
export const nameKey = (s: string): string =>
  s
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/\s*\(\s*/g, ' (')
    .replace(/\s*\)/g, ')')
    .replace(/\s+/g, ' ')
    .trim()

interface Mine {
  kind: NameChange['kind']
  id: number
  name: string // shown
  translated: boolean // has a shown name already, or the name is Korean
  keys: string[] // every name it goes by
}

function mine(m: Model, series: string): Mine[] {
  const s = m.seriesByName(series, false)
  if (!s) throw new Error(`게임 "${series}"이(가) 없습니다`)
  const row = (kind: NameChange['kind'], x: { id: number; name: string; sys?: string; aliases: string[] }, extra: string[] = []): Mine => ({
    kind,
    id: x.id,
    name: x.name,
    translated: x.sys !== undefined || hangul(x.name),
    keys: [x.name, ...x.aliases, ...extra].filter(Boolean).map(nameKey)
  })
  return [
    // the Danbooru tag without its "(game)": hoshino_(swimsuit)_(blue_archive) → hoshino (swimsuit)
    ...[...m.chars.values()].filter((c) => c.sid === s.id).map((c) => row('character', c, c.tag ? [c.tag.replace(/_\([^()]*\)$/, '')] : [])),
    ...[...m.affs.values()].filter((a) => a.sid === s.id).map((a) => row('affiliation', a))
  ]
}

// ---- game data sites ----

interface Dict {
  characters: Map<string, string>
  affiliations: Map<string, string>
}

// Blue Archive: SchaleDB (the game's own Korean names).
const schale = {
  site: 'SchaleDB',
  async load(): Promise<Dict> {
    const url = (lang: string, f: string): string => `https://schaledb.com/data/${lang}/${f}.min.json`
    type Student = { Name: string; FamilyName?: string; PersonalName?: string }
    type Loc = Record<'School' | 'SchoolLong' | 'Club', Record<string, string>>
    const [enS, krS, enL, krL] = (await Promise.all([
      getJson(url('en', 'students')),
      getJson(url('kr', 'students')),
      getJson(url('en', 'localization')),
      getJson(url('kr', 'localization'))
    ])) as [Record<string, Student>, Record<string, Student>, Loc, Loc]
    const characters = new Map<string, string>()
    for (const [id, en] of Object.entries(enS)) {
      const kr = krS[id]
      if (!kr?.Name) continue
      characters.set(nameKey(en.Name), kr.Name)
      if (en.FamilyName && en.PersonalName && !/\(/.test(en.Name)) {
        characters.set(nameKey(`${en.FamilyName} ${en.PersonalName}`), kr.Name)
        characters.set(nameKey(`${en.PersonalName} ${en.FamilyName}`), kr.Name)
      }
    }
    const affiliations = new Map<string, string>()
    for (const group of ['SchoolLong', 'School', 'Club'] as const)
      for (const [k, en] of Object.entries(enL[group] ?? {})) {
        const kr = krL[group]?.[k] ?? (group === 'School' ? krL.SchoolLong?.[k] : undefined)
        if (kr && !affiliations.has(nameKey(en))) affiliations.set(nameKey(en), kr)
      }
    return { characters, affiliations }
  }
}

const SOURCES = [{ series: /^(blue ?archive|블루 ?아카이브|ブルーアーカイブ)$/i, data: schale }]

const sourceOf = (m: Model, series: string): (typeof SOURCES)[number] | undefined => {
  const s = m.seriesByName(series, false)
  return SOURCES.find((x) => [series, s?.sys ?? '', ...(s?.aliases ?? [])].some((n) => x.series.test(n.trim())))
}

export const gameDataSite = (m: Model, series: string): string | null => sourceOf(m, series)?.data.site ?? null

export async function planFromGameData(m: Model, series: string): Promise<NamePlan> {
  const src = sourceOf(m, series)
  if (!src) throw new Error(`"${series}"은(는) 아직 게임 데이터가 없습니다. 명부 이미지로 번역을 쓰세요`)
  const dict = await src.data.load()
  const plan: NamePlan = { source: src.data.site, changes: [], unmatched: 0 }
  for (const x of mine(m, series)) {
    if (x.translated) continue
    const map = x.kind === 'character' ? dict.characters : dict.affiliations
    const to = x.keys.map((k) => map.get(k)).find(Boolean)
    if (!to) {
      plan.unmatched++
      continue
    }
    if (nameKey(to) !== nameKey(x.name)) plan.changes.push({ kind: x.kind, id: x.id, from: x.name, to })
  }
  return plan
}

// ---- roster picture (LLM) ----

export async function planFromRoster(m: Model, s: Settings, series: string, image: LlmImage): Promise<NamePlan> {
  const list = mine(m, series)
  if (!list.length) throw new Error('이 게임에 캐릭터나 소속이 없습니다')
  const show = (kind: NameChange['kind']): string =>
    JSON.stringify(
      list
        .filter((x) => x.kind === kind)
        .slice(0, 800)
        .map((x) => x.name)
    )
  const prompt = `This picture is a roster / list from the game "${series}" with names written in Korean (maybe beside pictures or names in other languages).
These are the characters and groups (schools, clubs, units …) I have, by their current names:
characters: ${show('character')}
groups: ${show('affiliation')}
For each one of mine that is in the picture, give its Korean name exactly as written in the picture.
Return only JSON, no explanation:
{"characters":[{"match":"my name, exactly as listed","name":"Korean name from the picture"}],"groups":[{"match":"…","name":"…"}]}
Leave out what you can't find in the picture; never make up a name that isn't written there.`
  const j = (await visionJson(s, image, prompt)) as { characters?: unknown; groups?: unknown }
  const plan: NamePlan = { source: '명부 이미지', changes: [], unmatched: 0 }
  const take = (rows: unknown, kind: NameChange['kind']): void => {
    for (const r of Array.isArray(rows) ? (rows as { match?: unknown; name?: unknown }[]) : []) {
      const match = typeof r?.match === 'string' ? nameKey(r.match) : ''
      const to = typeof r?.name === 'string' ? r.name.trim() : ''
      const x = list.find((y) => y.kind === kind && y.keys.includes(match))
      if (!x || !to || nameKey(to) === nameKey(x.name) || plan.changes.some((c) => c.kind === kind && c.id === x.id)) continue
      plan.changes.push({ kind, id: x.id, from: x.name, to })
    }
  }
  take(j.characters, 'character')
  take(j.groups, 'affiliation')
  plan.unmatched = list.length - plan.changes.length
  return plan
}

// ---- game titles / small games (LLM, text only) ----

const TITLE_RULES = `Use the official Korean title when the work was released in Korea; otherwise the name Korean fans commonly use; otherwise a natural Korean transliteration. Keep it short (no subtitle the original doesn't have).`
const NAME_RULES = `Character names: the official Korean name when there is one, else the usual Korean transliteration (Japanese names in hangul by their reading; a version / outfit stays in parentheses, translated: "Hoshino (Swimsuit)" → "호시노(수영복)").`
const CHUNK = 80
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

export async function planSeriesTitles(m: Model, s: Settings): Promise<NamePlan> {
  const list = [...m.series.values()]
    .filter((x) => x.sys === undefined && x.name !== UNKNOWN_SERIES && !hangul(x.name))
    .sort((a, b) => a.name.localeCompare(b.name))
  const plan: NamePlan = { source: 'LLM', changes: [], unmatched: 0 }
  for (let i = 0; i < list.length; i += CHUNK) {
    const part = list.slice(i, i + CHUNK)
    const prompt = `These are titles of games / anime / manga / other works (as tagged on Danbooru). Give each one's Korean title.
${TITLE_RULES}
Titles: ${JSON.stringify(part.map((r) => r.name))}
Return only JSON, no explanation: {"titles":[{"match":"the title exactly as listed","name":"Korean title"}]}
Leave out a title you don't know.`
    const j = (await textJson(s, prompt)) as { titles?: { match?: unknown; name?: unknown }[] }
    for (const r of Array.isArray(j.titles) ? j.titles : []) {
      const x = part.find((y) => nameKey(y.name) === nameKey(str(r?.match)))
      const to = str(r?.name)
      if (!x || !to || nameKey(to) === nameKey(x.name) || plan.changes.some((c) => c.kind === 'series' && c.id === x.id)) continue
      plan.changes.push({ kind: 'series', id: x.id, from: x.name, to, series: to })
    }
  }
  plan.unmatched = list.length - plan.changes.length
  return plan
}

export async function planSmallGames(m: Model, s: Settings, maxChars: number): Promise<NamePlan> {
  type Game = { id: number; name: string; label: string; title: boolean; chars: { id: number; name: string }[] }
  const todo: Game[] = []
  for (const g of [...m.series.values()].sort((a, b) => a.name.localeCompare(b.name))) {
    if (g.name === UNKNOWN_SERIES) continue
    const all = [...m.chars.values()].filter((c) => c.sid === g.id && c.parent === null)
    if (!all.length || all.length > maxChars) continue
    const chars = [...m.chars.values()].filter((c) => c.sid === g.id && c.sys === undefined && !hangul(c.name))
    const title = g.sys === undefined && !hangul(g.name)
    if (title || chars.length) todo.push({ id: g.id, name: g.name, label: g.name, title, chars: chars.map((c) => ({ id: c.id, name: c.name })) })
  }
  const plan: NamePlan = { source: 'LLM', changes: [], unmatched: 0 }
  let asked = 0
  for (let i = 0; i < todo.length; i += CHUNK) {
    const part = todo.slice(i, i + CHUNK)
    asked += part.reduce((n, g) => n + (g.title ? 1 : 0) + g.chars.length, 0)
    const prompt = `These are works (games / anime / manga …, as tagged on Danbooru) with some of their characters. Give the Korean title of each work and the Korean name of each character listed.
${TITLE_RULES}
${NAME_RULES}
Works: ${JSON.stringify(part.map((g) => ({ title: g.name, characters: g.chars.map((c) => c.name) })))}
Return only JSON, no explanation:
{"works":[{"match":"the title exactly as listed","name":"Korean title","characters":[{"match":"the character exactly as listed","name":"Korean name"}]}]}
Leave out what you don't know.`
    const j = (await textJson(s, prompt)) as { works?: { match?: unknown; name?: unknown; characters?: { match?: unknown; name?: unknown }[] }[] }
    for (const w of Array.isArray(j.works) ? j.works : []) {
      const g = part.find((x) => nameKey(x.name) === nameKey(str(w?.match)))
      if (!g) continue
      const title = str(w?.name)
      const label = g.title && title ? title : g.label
      if (g.title && title && nameKey(title) !== nameKey(g.name)) plan.changes.push({ kind: 'series', id: g.id, from: g.name, to: title, series: label })
      for (const r of Array.isArray(w?.characters) ? w.characters : []) {
        const c = g.chars.find((x) => nameKey(x.name) === nameKey(str(r?.match)))
        const to = str(r?.name)
        if (!c || !to || nameKey(to) === nameKey(c.name) || plan.changes.some((x) => x.kind === 'character' && x.id === c.id)) continue
        plan.changes.push({ kind: 'character', id: c.id, from: c.name, to, series: label })
      }
    }
  }
  plan.unmatched = asked - plan.changes.length
  return plan
}
