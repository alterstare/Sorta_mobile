// 관리 › 캐릭터 (phone, after the PC's 관리): every character by game. Tap =
// its editor (이름 · 별칭 · 게임 · 소속); long press / the check = select
// several → 게임 · 소속 for all and 합치기. 한글 이름 (game data / 명부
// 이미지 / LLM) from the tools row. Changes go to the PC with the other edits;
// organized pictures follow there.
import { useEffect, useMemo, useState } from 'react'
import type { JSX, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useStore } from '../store'
import { useKept, useKeptScroll } from '../keep'
import type { ManagedCharacter, OrgChart } from '../../../shared/types'
import { CheckIcon, CloseIcon, EditIcon, ImageIcon, MergeIcon, SearchIcon, SelectAllIcon, TranslateIcon } from './icons'
import { Opt, Sheet } from './Library'
import { ComboInput } from './Combo'
import { longPress, useBack } from '../touch'
import KoNames from './KoNames'
import type { KoMode } from './KoNames'

type Act = (fn: () => Promise<unknown>, done?: string) => Promise<boolean>

export function useAct(reload?: () => void): Act {
  const { showToast, refreshLibrary } = useStore()
  return async (fn, done) => {
    try {
      await fn()
      if (done) showToast({ ok: true, message: done })
      reload?.()
      void refreshLibrary()
      return true
    } catch (e) {
      showToast({ ok: false, message: String((e as Error).message ?? e) })
      return false
    }
  }
}

const KO_MODES: [KoMode, string, typeof TranslateIcon][] = [
  ['data', '게임 데이터로 한글 이름', TranslateIcon],
  ['roster', '명부 이미지로 번역', ImageIcon],
  ['titles', '게임 이름 번역', TranslateIcon],
  ['small', '캐릭터 적은 게임 번역', TranslateIcon]
]

export default function ManageView({ tabs }: { tabs: ReactNode }): JSX.Element {
  const pageRef = useKeptScroll<HTMLDivElement>('manage')
  const libraryVersion = useStore((s) => s.libraryVersion)
  const [list, setList] = useKept<ManagedCharacter[]>('manage.list', [])
  const [q, setQ] = useKept('manage.q', '')
  const [sel, setSel] = useKept<number[]>('manage.sel', [])
  const [selecting, setSelecting] = useState(false)
  const [open, setOpen] = useState<number[] | null>(null) // the editor's characters
  const [koPick, setKoPick] = useState(false)
  const [koMode, setKoMode] = useState<KoMode | null>(null)
  useBack(selecting, () => (setSelecting(false), setSel([])))
  useBack(open !== null, () => setOpen(null))
  useBack(koPick, () => setKoPick(false))

  const reload = (): void => void window.api.characters().then(setList)
  useEffect(reload, [libraryVersion])
  const act = useAct(reload)

  const byId = useMemo(() => new Map(list.map((c) => [c.id, c])), [list])
  const groups = useMemo(() => {
    const t = q.trim().toLowerCase()
    const hit = (c: ManagedCharacter): boolean =>
      !t || [c.name, c.series, c.affiliation ?? '', c.tag ?? '', ...c.aliases].some((s) => s.toLowerCase().includes(t))
    // Bases first, each followed by its outfit versions.
    const kids = new Map<number, ManagedCharacter[]>()
    for (const c of list) if (c.parentId) kids.set(c.parentId, [...(kids.get(c.parentId) ?? []), c])
    const m = new Map<string, ManagedCharacter[]>()
    for (const c of list) {
      if (c.parentId && byId.has(c.parentId)) continue
      const fam = [c, ...(kids.get(c.id) ?? [])]
      if (!fam.some(hit)) continue
      m.set(c.series, [...(m.get(c.series) ?? []), ...fam])
    }
    return [...m]
  }, [list, q, byId])
  const shownIds = useMemo(() => groups.flatMap(([, cs]) => cs.map((c) => c.id)), [groups])

  const toggle = (id: number): void => {
    setSelecting(true)
    setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))
  }
  const editing = (open ?? []).map((id) => byId.get(id)).filter((c): c is ManagedCharacter => !!c)

  return (
    <div ref={pageRef} className="page m-manage">
      <div className="page-head stack">
        <h1>관리</h1>
        {tabs}
      </div>
      <div className="flat-group m-manage-tools">
        <button className="mini" disabled={!list.length} onClick={() => setKoPick(true)}>
          <TranslateIcon />
          한글 이름
        </button>
      </div>
      <p className="hint">
        이름 · 별칭 · 게임 · 소속을 고치고, 같은 캐릭터가 둘로 나뉘었으면 합칩니다. 길게 눌러 여러 명을 고르면 게임이나 소속을 한 번에 바꿀 수 있습니다.
        바꾼 내용은 PC의 Sorta가 켜질 때 반영되고, 정리한 그림은 바뀐 폴더로 옮겨집니다.
      </p>
      <div className="search-box">
        <SearchIcon />
        <input value={q} placeholder="이름 · 별칭 · 게임 · 소속으로 찾기" onChange={(e) => setQ(e.target.value)} />
      </div>
      {groups.length === 0 && <div className="row-desc pad">캐릭터가 없습니다.</div>}
      {groups.map(([series, chars]) => (
        <div key={series} className="manage-game">
          <div className="manage-game-title">
            {series} <span className="dim">{chars.length}</span>
          </div>
          {chars.map((c) => (
            <div
              key={c.id}
              className={`manage-row ${sel.includes(c.id) ? 'sel' : ''} ${c.parentId ? 'variant' : ''}`}
              {...longPress(() => toggle(c.id))}
              onClick={() => (selecting ? toggle(c.id) : setOpen([c.id]))}
            >
              {selecting && (
                <span className="manage-check" onClick={(e) => (e.stopPropagation(), toggle(c.id))}>
                  {sel.includes(c.id) && <CheckIcon />}
                </span>
              )}
              <span className="manage-name">{c.name}</span>
              {c.affiliation && !c.parentId && <span className="tag-chip static">{c.affiliation}</span>}
              <span className="spacer" />
              <span className="dim">{c.images.toLocaleString()}장</span>
            </div>
          ))}
        </div>
      ))}
      {selecting &&
        createPortal(
          <div className="sel-bar">
            <span className="sel-count">{sel.length}명</span>
            <div className="flat-group">
              <button className="mini icon" title="편집 (게임 · 소속 · 합치기)" disabled={!sel.length} onClick={() => setOpen(sel)}>
                <EditIcon />
              </button>
              <button className="mini icon" title="보이는 캐릭터 모두 선택" onClick={() => setSel(shownIds)}>
                <SelectAllIcon />
              </button>
              <button className="mini icon" title="선택 끝내기" onClick={() => (setSelecting(false), setSel([]))}>
                <CloseIcon />
              </button>
            </div>
          </div>,
          document.body
        )}
      {editing.length > 0 && (
        <Editor
          key={editing.map((c) => c.id).join(',')}
          chars={editing}
          act={act}
          onDeselect={(id) => setSel((s) => s.filter((x) => x !== id))}
          onClose={() => setOpen(null)}
          onMerged={(into) => {
            setSel([])
            setSelecting(false)
            setOpen([into])
          }}
        />
      )}
      {koPick && (
        <Sheet title="한글 이름" onClose={() => setKoPick(false)}>
          {KO_MODES.map(([m, label, Icon]) => (
            <button
              key={m}
              className="sheet-opt"
              onClick={() => {
                setKoPick(false)
                setKoMode(m)
              }}
            >
              <Icon />
              {label}
            </button>
          ))}
        </Sheet>
      )}
      {koMode && (
        <KoNames
          mode={koMode}
          games={[...new Set(list.map((c) => c.series))]}
          game={editing[0]?.series ?? groups[0]?.[0] ?? list[0]?.series ?? ''}
          onClose={() => setKoMode(null)}
          onApply={(changes, source) => act(() => window.api.applyNames(changes, source), `한글 이름 ${changes.length}개 적용`)}
        />
      )}
    </div>
  )
}

// One character: 이름, 별칭, 게임, 소속. Several: who (✕ takes one out), then
// 게임 / 소속 for all and 합치기 (pick the one to keep).
function Editor({
  chars,
  act,
  onDeselect,
  onClose,
  onMerged
}: {
  chars: ManagedCharacter[]
  act: Act
  onDeselect: (id: number) => void
  onClose: () => void
  onMerged: (into: number) => void
}): JSX.Element {
  const one = chars.length === 1 ? chars[0] : null
  const ids = chars.map((c) => c.id)
  const oneGame = new Set(chars.map((c) => c.series)).size === 1 ? chars[0].series : ''
  const [name, setName] = useState(one?.name ?? '')
  const [alias, setAlias] = useState('')
  const [series, setSeries] = useState(oneGame)
  const [allSeries, setAllSeries] = useState<string[]>([])
  const [chart, setChart] = useState<OrgChart | null>(null)
  const [newAff, setNewAff] = useState('')
  const [into, setInto] = useState(chars[0].id)
  useEffect(() => void window.api.seriesNames().then(setAllSeries), [])
  useEffect(() => {
    if (oneGame) void window.api.orgChart(oneGame).then(setChart)
    else setChart(null)
  }, [oneGame, chars])
  const rows = useMemo(() => orgRows(chart), [chart])
  const bases = chars.filter((c) => !c.parentId)
  const owns = new Set(bases.map((c) => chart?.characters.find((x) => x.id === c.id)?.affiliationId ?? null))
  const own = owns.size === 1 ? [...owns][0] : undefined

  const rename = (): void => {
    if (one && name.trim() && name !== one.name) void act(() => window.api.renameCharacter(one.id, name), '이름 변경')
  }
  const addAlias = (): void => {
    const a = alias.trim()
    if (one && a && !one.aliases.includes(a)) void act(() => window.api.setAliases(one.id, [...one.aliases, a])).then((ok) => ok && setAlias(''))
  }
  const place = (id: number | null): void =>
    void act(() => window.api.placeCharacters(bases.map((c) => c.id), id), id === null ? '소속 해제' : '소속 지정')
  const addAndPlace = async (): Promise<void> => {
    const n = newAff.trim()
    if (!n || !oneGame) return
    const ok = await act(async () => window.api.placeCharacters(bases.map((c) => c.id), await window.api.addAffiliation(oneGame, n, null)), '소속 추가 · 지정')
    if (ok) setNewAff('')
  }
  const target = chars.find((c) => c.id === into)

  return (
    <Sheet title={one ? one.name : `${chars.length}명`} onClose={onClose}>
      <div className="m-editor">
      {one ? (
        <div className="sheet-sec">
          {one.series}
          {one.affiliation && ` · ${one.affiliation}`}
          {one.tag && ` · ${one.tag}`}
        </div>
      ) : (
        <div className="chip-row m-manage-chips">
          {chars.map((c) => (
            <span key={c.id} className="tag-chip">
              {c.name}
              <button title="선택에서 빼기" onClick={() => onDeselect(c.id)}>
                <CloseIcon />
              </button>
            </span>
          ))}
        </div>
      )}
      {one && (
        <>
          <div className="manage-field">
            <div className="row-title">이름</div>
            <div className="learn-row">
              <input className="tag-input" value={name} enterKeyHint="done" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && rename()} />
              <div className="flat-group">
                <button className="mini" disabled={!name.trim() || name === one.name} onClick={rename}>
                  저장
                </button>
              </div>
            </div>
          </div>
          <div className="manage-field">
            <div className="row-title">별칭</div>
            <div className="learn-row">
              <input
                className="tag-input"
                value={alias}
                placeholder="별칭 추가"
                enterKeyHint="done"
                onChange={(e) => setAlias(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addAlias()}
              />
              <div className="flat-group">
                <button className="mini" disabled={!alias.trim()} onClick={addAlias}>
                  추가
                </button>
              </div>
            </div>
            {one.aliases.length > 0 && (
              <div className="chip-row m-manage-chips">
                {one.aliases.map((a) => (
                  <span key={a} className="tag-chip">
                    {a}
                    <button title="빼기" onClick={() => void act(() => window.api.setAliases(one.id, one.aliases.filter((x) => x !== a)))}>
                      <CloseIcon />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </>
      )}
      <div className="manage-field">
        <div className="row-title">게임</div>
        <div className="learn-row">
          <ComboInput className="me-combo" value={series} options={allSeries} placeholder="게임 이름" onChange={setSeries} />
          <div className="flat-group">
            <button
              className="mini"
              disabled={!series.trim() || series === oneGame}
              onClick={() => void act(() => window.api.setSeries(ids, series), '게임 변경')}
            >
              이동
            </button>
          </div>
        </div>
        <div className="hint m-manage-hint">소속은 해제되고 복장 버전도 함께 옮겨집니다.</div>
      </div>
      {bases.length > 0 && (
        <>
          <div className="sheet-sec">소속</div>
          {!oneGame ? (
            <div className="hint m-manage-hint">같은 게임의 캐릭터만 함께 지정할 수 있습니다.</div>
          ) : (
            <>
              <Opt on={own === null} onClick={() => place(null)}>
                소속 미지정
              </Opt>
              {rows.map(({ id, name: n, depth }) => (
                <Opt key={id} on={own === id} onClick={() => place(id)}>
                  <span style={{ paddingLeft: depth * 14 }}>{n}</span>
                </Opt>
              ))}
              <div className="learn-row sheet-new">
                <input
                  className="tag-input"
                  value={newAff}
                  placeholder="새 소속 이름"
                  enterKeyHint="done"
                  onChange={(e) => setNewAff(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && void addAndPlace()}
                />
                <div className="flat-group">
                  <button className="mini" disabled={!newAff.trim()} onClick={() => void addAndPlace()}>
                    만들고 지정
                  </button>
                </div>
              </div>
            </>
          )}
        </>
      )}
      {chars.length >= 2 && (
        <>
          <div className="sheet-sec">합치기</div>
          <div className="hint m-manage-hint">같은 캐릭터가 나뉘었을 때 하나로 합칩니다. 남길 캐릭터를 고르세요. 그림 · 복장 버전이 옮겨지고, 나머지 이름은 별칭이 됩니다.</div>
          <div className="manage-merge" role="radiogroup">
            {chars.map((c) => (
              <button key={c.id} className={`cand ${into === c.id ? 'on' : ''}`} role="radio" aria-checked={into === c.id} onClick={() => setInto(c.id)}>
                <span className="cand-main">
                  <span className="cand-name">{c.name}</span>
                  <span className="cand-meta">
                    {c.series} · {c.images.toLocaleString()}장
                  </span>
                </span>
                <span className="cand-check">{into === c.id && <CheckIcon />}</span>
              </button>
            ))}
          </div>
          <div className="sheet-foot">
            <span className="spacer" />
            <div className="flat-group">
              <button className="mini" onClick={() => void act(() => window.api.mergeCharacters(ids, into), '캐릭터 합치기').then((ok) => ok && onMerged(into))}>
                <MergeIcon />
                {target?.name}(으)로 합치기
              </button>
            </div>
          </div>
        </>
      )}
      </div>
    </Sheet>
  )
}

// The chart's 소속 in tree order with their depth.
export function orgRows(chart: OrgChart | null): { id: number; name: string; aliases: string[]; depth: number }[] {
  if (!chart) return []
  const kids = new Map<number | null, OrgChart['nodes']>()
  for (const n of chart.nodes) kids.set(n.parentId, [...(kids.get(n.parentId) ?? []), n])
  for (const l of kids.values()) l.sort((a, b) => a.order - b.order || a.id - b.id)
  const out: { id: number; name: string; aliases: string[]; depth: number }[] = []
  const walk = (p: number | null, depth: number): void => {
    for (const n of kids.get(p) ?? []) {
      out.push({ id: n.id, name: n.name, aliases: n.aliases, depth })
      walk(n.id, depth + 1)
    }
  }
  walk(null, 0)
  return out
}
