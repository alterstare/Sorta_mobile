// 관리 › 학습 (phone): find characters on Danbooru (its safe mirror, same tag
// names) and reserve them. The reservation goes to the NAS like the other
// changes; PC Sorta learns them as soon as it runs (설정 › 학습 그대로:
// Danbooru / Safebooru reference pictures). Taken back here until the PC has
// picked it up.
import { useEffect, useState } from 'react'
import type { JSX, ReactNode } from 'react'
import { useStore } from '../store'
import { useKeptScroll } from '../keep'
import type { LearnReservation, ManagedCharacter } from '../../../shared/types'
import { CloseIcon, DownloadIcon, SearchIcon } from './icons'

export default function LearnView({ tabs }: { tabs: ReactNode }): JSX.Element {
  const pageRef = useKeptScroll<HTMLDivElement>('learn')
  const showToast = useStore((s) => s.showToast)
  const libraryVersion = useStore((s) => s.libraryVersion)
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<{ name: string; post_count: number }[]>([])
  // 'idle' | 'wait' (typing) | 'busy' (asking the site) | 'done' | error message
  const [search, setSearch] = useState<'idle' | 'wait' | 'busy' | 'done' | { error: string }>('idle')
  const [reserved, setReserved] = useState<LearnReservation[]>([])
  const [chars, setChars] = useState<ManagedCharacter[]>([])
  const reload = (): void => void window.api.learnReserved().then(setReserved)
  useEffect(reload, [libraryVersion])
  useEffect(() => void window.api.characters().then(setChars), [libraryVersion])

  useEffect(() => {
    if (!q.trim()) {
      setHits([])
      setSearch('idle')
      return
    }
    let live = true
    setSearch('wait')
    const t = setTimeout(() => {
      setSearch('busy')
      void window.api
        .booruTags(q)
        .then((h) => live && (setHits(h), setSearch('done')))
        .catch((e) => live && (setHits([]), setSearch({ error: String((e as Error).message ?? e) })))
    }, 300)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [q])

  // the typed name in tag form (hoshino blue archive → hoshino_blue_archive)
  const typed = q.trim().toLowerCase().replace(/\s+/g, '_')
  const isReserved = (tag: string): boolean => reserved.some((r) => r.tag === tag)
  const known = (tag: string): ManagedCharacter | undefined => chars.find((c) => c.tag === tag)
  const reserve = async (tag: string): Promise<void> => {
    try {
      await window.api.learnReserve([tag])
      showToast({ ok: true, message: `${tag} 학습 예약 · PC의 Sorta가 켜지면 학습합니다` })
      reload()
    } catch (e) {
      showToast({ ok: false, message: String((e as Error).message ?? e) })
    }
  }
  const cancel = async (tag: string): Promise<void> => {
    try {
      await window.api.learnCancel(tag)
      reload()
    } catch (e) {
      showToast({ ok: false, message: String((e as Error).message ?? e) })
      reload()
    }
  }

  return (
    <div ref={pageRef} className="page m-learn">
      <div className="page-head stack">
        <h1>관리</h1>
        {tabs}
      </div>
      <p className="hint">
        태거 모델이 모르는 캐릭터를 찾아 학습을 예약합니다. 예약은 NAS에 남고, PC의 Sorta가 켜지면 바로 받아서 학습합니다. PC에{' '}
        <span className="nowrap">캐릭터 학습 모델</span>과 <span className="nowrap">웹 조회 허용</span>이 있어야 합니다.
      </p>
      <div className="search-box">
        <SearchIcon />
        <input value={q} placeholder="캐릭터 이름 (영어, 예: hoshino)" enterKeyHint="search" onChange={(e) => setQ(e.target.value)} />
      </div>
      {search === 'busy' && <div className="row-desc pad">찾는 중…</div>}
      {typeof search === 'object' && (
        <div className="manage-row">
          <span className="m-learn-name">
            <span className="manage-name">{typed}</span>
            <span className="dim">이 휴대폰에서는 Danbooru 검색이 막혀 있습니다. 입력한 이름으로 예약하면 PC가 맞는 태그를 찾아 학습합니다.</span>
          </span>
          <span className="spacer" />
          <div className="flat-group">
            <button className="mini" disabled={!typed || isReserved(typed)} onClick={() => void reserve(typed)}>
              <DownloadIcon />
              예약
            </button>
          </div>
        </div>
      )}
      {search === 'done' && hits.length === 0 && <div className="row-desc pad">맞는 캐릭터가 없습니다.</div>}
      {hits.map((h) => {
        const k = known(h.name)
        const on = isReserved(h.name)
        return (
          <div key={h.name} className="manage-row">
            <span className="m-learn-name">
              <span className="manage-name">{h.name}</span>
              <span className="dim">
                그림 {h.post_count.toLocaleString()}장{k && ` · 라이브러리에 있음 (${k.name})`}
              </span>
            </span>
            <span className="spacer" />
            <div className="flat-group">
              {on ? (
                <button className="mini" onClick={() => void cancel(h.name)}>
                  예약 취소
                </button>
              ) : (
                <button className="mini" onClick={() => void reserve(h.name)}>
                  <DownloadIcon />
                  예약
                </button>
              )}
            </div>
          </div>
        )
      })}
      <div className="manage-game">
        <div className="manage-game-title">
          학습 예약 <span className="dim">{reserved.length}</span>
        </div>
        {reserved.length === 0 && <div className="row-desc pad">예약한 캐릭터가 없습니다.</div>}
        {reserved.map((r) => (
          <div key={`${r.tag}:${r.at}`} className="manage-row">
            <span className="m-learn-name">
              <span className="manage-name">{r.tag}</span>
              <span className="dim">{r.sent ? 'PC가 켜지기를 기다리는 중' : 'NAS에 저장하는 중'}</span>
            </span>
            <span className="spacer" />
            <button className="mini icon" title="예약 취소" onClick={() => void cancel(r.tag)}>
              <CloseIcon />
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}
