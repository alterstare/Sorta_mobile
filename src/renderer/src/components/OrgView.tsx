// 관리 › 소속 (phone): one game's 조직도 as an indented tree. 소속 미지정
// stays on top; tap any character to pick its 소속 (or make a new one). Boxes
// get sub-소속 (＋) and new names (✎). Long press a character or a box, then
// drag: a character goes into the box it is dropped on (소속 미지정 = none); a
// box goes above / below another (same level) or into it (middle). Deleting
// stays on the PC.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Select } from './Combo'
import type { JSX, ReactNode } from 'react'
import { useStore } from '../store'
import { useKeptScroll } from '../keep'
import { useBack } from '../touch'
import type { OrgChart, OrgCharacter, OrgNode } from '../../../shared/types'
import { AddIcon, EditIcon } from './icons'
import { Opt, Sheet } from './Library'
import { orgRows, useAct } from './ManageView'

const LAST_GAME = 'sorta.org.game'
const HOLD_MS = 480

type Drag = { kind: 'char' | 'aff'; id: number; name: string }
// where it would land: a box (before / into / after it), 소속 미지정, or the top level
type Over = { to: 'aff'; id: number; where: 'before' | 'into' | 'after' } | { to: 'none' } | { to: 'top' }

export default function OrgView({ tabs }: { tabs: ReactNode }): JSX.Element {
  const keepScroll = useKeptScroll<HTMLDivElement>('org')
  const page = useRef<HTMLDivElement | null>(null)
  // one stable ref (a new function each render re-ran the scroll keeper: an update loop)
  const setPage = useCallback(
    (el: HTMLDivElement | null) => {
      page.current = el
      keepScroll(el)
    },
    [keepScroll]
  )
  const libraryVersion = useStore((s) => s.libraryVersion)
  const [games, setGames] = useState<{ name: string; n: number }[]>([])
  const [game, setGame] = useState<string>(() => {
    try {
      return localStorage.getItem(LAST_GAME) ?? ''
    } catch {
      return ''
    }
  })
  const [chart, setChart] = useState<OrgChart | null>(null)
  const [assign, setAssign] = useState<OrgCharacter | null>(null)
  const [name, setName] = useState<{ mode: 'add' | 'rename'; node: OrgNode | null } | null>(null)
  useBack(!!assign, () => setAssign(null))
  useBack(!!name, () => setName(null))

  useEffect(() => {
    void window.api.characters().then((cs) => {
      const m = new Map<string, number>()
      for (const c of cs) if (!c.parentId) m.set(c.series, (m.get(c.series) ?? 0) + 1)
      const list = [...m].map(([name, n]) => ({ name, n })).sort((a, b) => a.name.localeCompare(b.name))
      setGames(list)
      setGame((g) => (list.some((x) => x.name === g) ? g : (list.slice().sort((a, b) => b.n - a.n)[0]?.name ?? '')))
    })
  }, [libraryVersion])
  useEffect(() => {
    if (!game) return setChart(null)
    try {
      localStorage.setItem(LAST_GAME, game)
    } catch {
      // per-device convenience only
    }
    void window.api.orgChart(game).then(setChart)
  }, [game, libraryVersion])
  const act = useAct(() => game && void window.api.orgChart(game).then(setChart))

  const kids = useMemo(() => {
    const m = new Map<number | null, OrgNode[]>()
    for (const n of chart?.nodes ?? []) m.set(n.parentId, [...(m.get(n.parentId) ?? []), n])
    for (const l of m.values()) l.sort((a, b) => a.order - b.order || a.id - b.id)
    return m
  }, [chart])
  const members = useMemo(() => {
    const m = new Map<number | null, OrgCharacter[]>()
    for (const c of chart?.characters ?? []) m.set(c.affiliationId, [...(m.get(c.affiliationId) ?? []), c])
    return m
  }, [chart])
  const unplaced = members.get(null) ?? []

  // ---- long press + drag ----
  const [drag, setDrag] = useState<Drag | null>(null)
  const [over, setOver] = useState<Over | null>(null)
  const ghost = useRef<HTMLDivElement>(null)
  const hold = useRef<{ timer: ReturnType<typeof setTimeout> | null; x: number; y: number }>({ timer: null, x: 0, y: 0 })
  const dragged = useRef(false) // the click after a drop is not a tap
  const overRef = useRef<Over | null>(null)
  overRef.current = over
  const nodeOf = (id: number): OrgNode | undefined => chart?.nodes.find((n) => n.id === id)
  const inside = (id: number, root: number): boolean => {
    for (let p: number | null = id; p !== null; p = nodeOf(p)?.parentId ?? null) if (p === root) return true
    return false
  }
  const holdHandlers = (d: Drag): Partial<React.HTMLAttributes<HTMLElement>> => ({
    onTouchStart: (e) => {
      if (e.touches.length > 1) return
      const t = e.touches[0]
      hold.current.x = t.clientX
      hold.current.y = t.clientY
      if (hold.current.timer) clearTimeout(hold.current.timer)
      hold.current.timer = setTimeout(() => {
        hold.current.timer = null
        navigator.vibrate?.(15)
        dragged.current = true
        setDrag(d)
      }, HOLD_MS)
    },
    onTouchMove: (e) => {
      const t = e.touches[0]
      if (hold.current.timer && (Math.abs(t.clientX - hold.current.x) > 10 || Math.abs(t.clientY - hold.current.y) > 10)) {
        clearTimeout(hold.current.timer)
        hold.current.timer = null
      }
    },
    onTouchEnd: () => {
      if (hold.current.timer) clearTimeout(hold.current.timer)
      hold.current.timer = null
    },
    onContextMenu: (e) => e.preventDefault()
  })
  // While dragging: the finger moves the ghost (page scroll held, edges
  // scroll the page), lifting it drops.
  useEffect(() => {
    if (!drag) return
    let x = hold.current.x
    let y = hold.current.y
    let frame = 0
    const place = (): void => {
      if (ghost.current) ghost.current.style.transform = `translate(${x}px, ${y}px)`
      const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-drop]')
      let o: Over | null = null
      const v = el?.dataset.drop
      if (v === 'none') o = { to: drag.kind === 'char' ? 'none' : 'top' }
      else if (v === 'top') o = drag.kind === 'aff' ? { to: 'top' } : null
      else if (v?.startsWith('aff:')) {
        const id = Number(v.slice(4))
        if (drag.kind === 'char') o = { to: 'aff', id, where: 'into' }
        else if (!inside(id, drag.id)) {
          const r = el!.getBoundingClientRect()
          const k = (y - r.top) / r.height
          o = { to: 'aff', id, where: k < 0.3 ? 'before' : k > 0.7 ? 'after' : 'into' }
        }
      }
      if (JSON.stringify(o) !== JSON.stringify(overRef.current)) setOver(o)
    }
    const tick = (): void => {
      const p = page.current
      if (p) {
        const r = p.getBoundingClientRect()
        const edge = 70
        const dy = y < r.top + edge ? -(r.top + edge - y) / 4 : y > r.bottom - edge ? (y - (r.bottom - edge)) / 4 : 0
        if (dy) {
          p.scrollTop += dy
          place()
        }
      }
      frame = requestAnimationFrame(tick)
    }
    const move = (e: TouchEvent): void => {
      e.preventDefault()
      x = e.touches[0].clientX
      y = e.touches[0].clientY
      place()
    }
    const end = (): void => {
      const o = overRef.current
      setDrag(null)
      setOver(null)
      setTimeout(() => (dragged.current = false), 50)
      if (o) drop(drag, o)
    }
    const cancel = (): void => {
      setDrag(null)
      setOver(null)
      setTimeout(() => (dragged.current = false), 50)
    }
    place()
    frame = requestAnimationFrame(tick)
    document.addEventListener('touchmove', move, { passive: false })
    document.addEventListener('touchend', end)
    document.addEventListener('touchcancel', cancel)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('touchmove', move)
      document.removeEventListener('touchend', end)
      document.removeEventListener('touchcancel', cancel)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag])

  function drop(d: Drag, o: Over): void {
    if (d.kind === 'char') {
      const to = o.to === 'aff' ? o.id : null
      const cur = chart?.characters.find((c) => c.id === d.id)?.affiliationId ?? null
      if (to !== cur) void act(() => window.api.placeCharacters([d.id], to), to === null ? '소속 해제' : '소속 지정')
      return
    }
    // a box: the parent and its place among the parent's other boxes
    const sibsOf = (p: number | null): OrgNode[] => (kids.get(p) ?? []).filter((n) => n.id !== d.id)
    let parent: number | null = null
    let index = sibsOf(null).length
    if (o.to === 'aff') {
      if (o.where === 'into') {
        parent = o.id
        index = sibsOf(o.id).length
      } else {
        parent = nodeOf(o.id)?.parentId ?? null
        const i = sibsOf(parent).findIndex((n) => n.id === o.id)
        index = o.where === 'before' ? i : i + 1
      }
    }
    const cur = nodeOf(d.id)
    if (cur && cur.parentId === parent && (kids.get(parent) ?? []).findIndex((n) => n.id === d.id) === index) return
    void act(() => window.api.moveAffiliation(d.id, parent, index), '소속 위치 변경')
  }

  const dropCls = (id: number): string =>
    over?.to === 'aff' && over.id === id ? (drag?.kind === 'char' || over.where === 'into' ? ' drop-into' : ` drop-${over.where}`) : ''
  const chip = (c: OrgCharacter): JSX.Element => (
    <button
      key={c.id}
      className={`tag-chip org-char ${drag?.kind === 'char' && drag.id === c.id ? 'm-dragging' : ''}`}
      {...holdHandlers({ kind: 'char', id: c.id, name: c.name })}
      onClick={() => !dragged.current && setAssign(c)}
    >
      {c.name}
    </button>
  )
  const branch = (parent: number | null, depth: number): JSX.Element[] =>
    (kids.get(parent) ?? []).map((n) => {
      const chars = members.get(n.id) ?? []
      return (
        <div key={n.id} className={`m-org-node ${drag?.kind === 'aff' && drag.id === n.id ? 'm-dragging' : ''}`} style={{ '--depth': depth } as React.CSSProperties}>
          <div className={`m-org-box${dropCls(n.id)}`} data-drop={`aff:${n.id}`}>
            <div className="org-head" {...holdHandlers({ kind: 'aff', id: n.id, name: n.name })}>
              <span className="org-name" title={n.aliases.length ? `이전 이름: ${n.aliases.join(', ')}` : undefined}>
                {n.name}
              </span>
              <span className="org-tools flat-group">
                <button className="mini icon" title="하위 소속 추가" onClick={() => setName({ mode: 'add', node: n })}>
                  <AddIcon />
                </button>
                <button className="mini icon" title="이름 변경" onClick={() => setName({ mode: 'rename', node: n })}>
                  <EditIcon />
                </button>
              </span>
            </div>
            {chars.length > 0 && <div className="chip-row">{chars.map(chip)}</div>}
          </div>
          {branch(n.id, depth + 1)}
        </div>
      )
    })

  return (
    <div
      ref={setPage}
      className={`page org ${drag ? 'm-org-dragging' : ''}`}
    >
      <div className="page-head stack">
        <h1>관리</h1>
        {tabs}
      </div>
      <div className="org-bar">
        <Select className="org-game" value={game} options={games.map((g) => [g.name, `${g.name} (${g.n}명)`] as const)} onChange={setGame} />
        <div className="flat-group">
          <button className="mini" disabled={!chart} onClick={() => setName({ mode: 'add', node: null })}>
            <AddIcon />
            소속 추가
          </button>
        </div>
      </div>
      {chart && (
        <div className={`org-unplaced card ${over && over.to !== 'aff' ? 'drop-into' : ''}`} data-drop="none">
          <div className="row-title">
            소속 미지정 · {unplaced.length}명<span className="dim"> · 눌러서 소속 지정 · 길게 눌러 옮기기</span>
          </div>
          <div className="chip-row">
            {unplaced.map(chip)}
            {unplaced.length === 0 && <span className="row-desc">모든 캐릭터에 소속이 있습니다.</span>}
          </div>
        </div>
      )}
      {chart && (
        <div className="m-org" data-drop="top">
          {branch(null, 0)}
          {!chart.nodes.length && <div className="row-desc pad">아직 소속이 없습니다. 소속 추가를 누르세요.</div>}
        </div>
      )}
      {drag && (
        <div ref={ghost} className="m-drag-ghost">
          {drag.name}
          {over && (
            <span className="dim">
              {' · '}
              {drag.kind === 'char'
                ? over.to === 'aff'
                  ? `${nodeOf(over.id)?.name ?? ''}에 지정`
                  : '소속 해제'
                : over.to === 'aff'
                  ? over.where === 'into'
                    ? `${nodeOf(over.id)?.name ?? ''} 아래로`
                    : over.where === 'before'
                      ? '위로'
                      : '아래로'
                  : '맨 위 단계로'}
            </span>
          )}
        </div>
      )}
      {assign && chart && <AssignSheet c={assign} chart={chart} act={act} onClose={() => setAssign(null)} />}
      {name && chart && (
        <NameSheet
          title={name.mode === 'add' ? (name.node ? `${name.node.name} 아래 소속 추가` : '소속 추가') : '소속 이름 변경'}
          initial={name.mode === 'rename' ? (name.node?.name ?? '') : ''}
          onClose={() => setName(null)}
          onDone={(v) => {
            const n = name
            setName(null)
            if (n.mode === 'add') void act(() => window.api.addAffiliation(chart.series, v, n.node?.id ?? null), '소속 추가')
            else if (n.node && v !== n.node.name) void act(() => window.api.renameAffiliation(n.node!.id, v), '소속 이름 변경')
          }}
        />
      )}
    </div>
  )
}

function AssignSheet({ c, chart, act, onClose }: { c: OrgCharacter; chart: OrgChart; act: ReturnType<typeof useAct>; onClose: () => void }): JSX.Element {
  const [q, setQ] = useState('')
  const rows = useMemo(() => orgRows(chart), [chart])
  const t = q.trim().toLowerCase()
  const shown = t ? rows.filter((r) => [r.name, ...r.aliases].some((x) => x.toLowerCase().includes(t))) : rows
  const exact = rows.some((r) => r.name.toLowerCase() === t)
  const place = (id: number | null): void => {
    onClose()
    void act(() => window.api.placeCharacters([c.id], id), id === null ? '소속 해제' : '소속 지정')
  }
  return (
    <Sheet title={`${c.name} · 소속 지정`} onClose={onClose}>
      <input className="tag-input sheet-search" value={q} placeholder="소속 찾기 · 새 소속 이름" onChange={(e) => setQ(e.target.value)} />
      {!t && (
        <Opt on={c.affiliationId === null} onClick={() => place(null)}>
          소속 미지정
        </Opt>
      )}
      {shown.map((r) => (
        <Opt key={r.id} on={c.affiliationId === r.id} onClick={() => place(r.id)}>
          <span style={{ paddingLeft: t ? 0 : r.depth * 14 }}>{r.name}</span>
        </Opt>
      ))}
      {t && !exact && (
        <button
          className="sheet-opt new"
          onClick={() => {
            onClose()
            void act(async () => window.api.placeCharacters([c.id], await window.api.addAffiliation(chart.series, q.trim(), null)), '소속 추가 · 지정')
          }}
        >
          <AddIcon />"{q.trim()}" 새 소속으로 지정
        </button>
      )}
    </Sheet>
  )
}

function NameSheet({ title, initial, onClose, onDone }: { title: string; initial: string; onClose: () => void; onDone: (v: string) => void }): JSX.Element {
  const [v, setV] = useState(initial)
  return (
    <Sheet title={title} onClose={onClose}>
      <div className="learn-row sheet-new">
        <input
          className="tag-input"
          autoFocus
          value={v}
          placeholder="소속 이름"
          enterKeyHint="done"
          onChange={(e) => setV(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && v.trim() && onDone(v.trim())}
        />
        <div className="flat-group">
          <button className="mini" disabled={!v.trim()} onClick={() => onDone(v.trim())}>
            {initial ? '바꾸기' : '추가'}
          </button>
        </div>
      </div>
    </Sheet>
  )
}
