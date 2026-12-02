// 한글 이름 (관리 › 캐릭터, phone port of the PC's KoNames): Korean 표시
// 이름 for games, characters and 소속 — from the game's data site (Blue
// Archive: SchaleDB), a roster picture read by the LLM, or the LLM by name.
// A checklist of the proposed names → 적용 (system names stay); the PC gets
// them with the other changes.
import { useEffect, useRef, useState } from 'react'
import type { JSX } from 'react'
import type { NameChange, NamePlan } from '../../../shared/types'
import { ComboInput } from './Combo'
import { Opt, Sheet } from './Library'
import Stepper from './Stepper'
import { ImageIcon, TranslateIcon } from './icons'
import { arrowText } from '../arrowText'

export type KoMode = 'data' | 'roster' | 'titles' | 'small'

const keyOf = (c: NameChange): string => `${c.kind}:${c.id}`
const KIND_LABEL: Record<NameChange['kind'], string> = { character: '캐릭터', affiliation: '소속', series: '게임' }
const KEEP = (
  <>
    내부명(영어)은 그대로 남아 태그 인식과 위키 조회는 그대로 되고, 화면과 정리 폴더에는 <span className="nowrap">한글 이름이 쓰입니다.</span>
  </>
)

// A picked picture → JPEG ≤ 2048px (what the PC sends the LLM), base64.
async function toJpeg(file: File): Promise<string> {
  const bmp = await createImageBitmap(file)
  const k = Math.min(1, 2048 / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * k)
  c.height = Math.round(bmp.height * k)
  const g = c.getContext('2d')!
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, c.width, c.height)
  g.drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close()
  return c.toDataURL('image/jpeg', 0.9).split(',')[1]
}

export default function KoNames({
  mode,
  games,
  game: first,
  onClose,
  onApply
}: {
  mode: KoMode
  games: string[]
  game: string
  onClose: () => void
  onApply: (changes: NameChange[], source: string) => Promise<boolean>
}): JSX.Element {
  const perGame = mode === 'data' || mode === 'roster'
  const [game, setGame] = useState(first)
  const known = games.includes(game.trim())
  const [image, setImage] = useState<{ name: string; data: string } | null>(null)
  const [maxChars, setMaxChars] = useState(2)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [plan, setPlan] = useState<NamePlan | null>(null)
  const [off, setOff] = useState<Set<string>>(new Set()) // unchecked rows
  const fileRef = useRef<HTMLInputElement>(null)
  const site = mode === 'data' && known ? window.api.gameDataSite(game.trim()) : null

  useEffect(() => {
    setPlan(null)
    setErr('')
  }, [game, mode])

  const read = async (): Promise<void> => {
    setBusy(true)
    setErr('')
    setPlan(null)
    setOff(new Set())
    try {
      setPlan(
        mode === 'data'
          ? await window.api.namesFromGameData(game.trim())
          : mode === 'roster'
            ? await window.api.namesFromRoster(game.trim(), image!.data, 'image/jpeg')
            : mode === 'titles'
              ? await window.api.namesForTitles()
              : await window.api.namesForSmallGames(maxChars)
      )
    } catch (e) {
      setErr(String((e as Error).message ?? e))
    } finally {
      setBusy(false)
    }
  }
  const chosen = plan ? plan.changes.filter((c) => !off.has(keyOf(c))) : []
  const apply = async (): Promise<void> => {
    if (!plan || !chosen.length) return
    setBusy(true)
    if (await onApply(chosen, plan.source)) onClose()
    setBusy(false)
  }
  const toggle = (c: NameChange): void =>
    setOff((s) => {
      const n = new Set(s)
      if (n.has(keyOf(c))) n.delete(keyOf(c))
      else n.add(keyOf(c))
      return n
    })
  const count = (k: NameChange['kind']): number => plan?.changes.filter((c) => c.kind === k).length ?? 0
  const counts = (['series', 'character', 'affiliation'] as const)
    .filter((k) => count(k))
    .map((k) => `${KIND_LABEL[k]} ${count(k)}`)
    .join(' · ')

  const title = { data: '게임 데이터', roster: '명부 이미지', titles: '게임 이름', small: '캐릭터 적은 게임' }[mode]
  // 설정 → LLM never split around its arrow icon
  const llm = <span className="nowrap">{arrowText('설정 → LLM')}</span>
  const desc = {
    data: <>게임 데이터 사이트의 공식 한글 이름으로 캐릭터(의상 포함)와 <span className="nowrap">소속(학교·동아리)</span> 이름을 번역합니다. {KEEP}</>,
    roster: <>캐릭터 명부나 소속 목록처럼 한글 이름이 적힌 그림을 고르세요. {llm}의 모델이 그림의 이름을 내 캐릭터 · 소속과 맞춥니다. {KEEP}</>,
    titles: <>번역하지 않은 게임 · 애니메이션 이름을 모두 {llm}의 모델로 번역합니다. {KEEP}</>,
    small: <>캐릭터가 몇 명 없는 게임은 게임 이름과 캐릭터 이름을 한 번에 {llm}의 모델로 번역합니다. {KEEP}</>
  }[mode]
  const canRead = !busy && (!perGame || known) && (mode !== 'roster' || !!image) && (mode !== 'data' || !!site)

  return (
    <Sheet title={`한글 이름 · ${title}`} onClose={onClose}>
      <div className="m-editor">
      <div className="hint m-manage-hint">{desc}</div>
      {perGame && (
        <div className="manage-field">
          <div className="row-title">게임</div>
          <ComboInput className="me-combo" value={game} options={games} placeholder="게임 이름" onChange={setGame} />
          {mode === 'data' && known && (
            <div className="hint m-manage-hint">{site ? `${site}에서 가져옵니다.` : '이 게임은 아직 게임 데이터가 없습니다. 명부 이미지로 번역을 쓰세요.'}</div>
          )}
        </div>
      )}
      {mode === 'roster' && (
        <div className="manage-field">
          <div className="row-title">그림</div>
          <div className="learn-row">
            <span className="grow m-ko-file">{image?.name ?? '고른 그림 없음'}</span>
            <div className="flat-group">
              <button className="mini" onClick={() => fileRef.current?.click()}>
                <ImageIcon />
                그림 고르기
              </button>
            </div>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) void toJpeg(f).then((data) => setImage({ name: f.name, data }), (x) => setErr(String((x as Error).message ?? x)))
            }}
          />
        </div>
      )}
      {mode === 'small' && (
        <div className="manage-field">
          <div className="row-title">캐릭터 수</div>
          <div className="learn-row m-ko-small">
            <Stepper value={maxChars} min={1} max={10} onChange={setMaxChars} /> 명 이하인 게임
          </div>
        </div>
      )}
      <div className="sheet-foot">
        <span className="spacer" />
        <div className="flat-group">
          <button className="mini" disabled={!canRead} onClick={() => void read()}>
            <TranslateIcon />
            {busy && !plan ? '가져오는 중…' : '가져오기'}
          </button>
        </div>
      </div>
      {err && <div className="sheet-err">{err}</div>}
      {plan && (
        <>
          <div className="sheet-sec">
            {plan.changes.length ? `${counts}${plan.unmatched ? ` · 못 찾음 ${plan.unmatched}` : ''}` : '바꿀 이름이 없습니다.'}
          </div>
          {plan.changes.map((c) => (
            <Opt key={keyOf(c)} box on={!off.has(keyOf(c))} onClick={() => toggle(c)}>
              <span className="m-ko-row">
                <span className="dim">{KIND_LABEL[c.kind]}</span> {arrowText(`${c.from} → ${c.to}`)}
                {c.series && c.kind !== 'series' && <span className="dim"> · {c.series}</span>}
              </span>
            </Opt>
          ))}
          {plan.changes.length > 0 && (
            <div className="sheet-foot">
              <span className="spacer" />
              <div className="flat-group">
                <button className="mini primary-text" disabled={busy || !chosen.length} onClick={() => void apply()}>
                  {chosen.length}개 적용
                </button>
              </div>
            </div>
          )}
        </>
      )}
      </div>
    </Sheet>
  )
}
