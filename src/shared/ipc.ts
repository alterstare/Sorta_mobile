// What the screens see as `window.api` (src/backend/api.ts). The library
// part has the PC app's shape (desktop shared/ipc.ts), so its screens carry
// over; the rest is the phone's own (NAS, 올리기).
import type {
  CharacterHit,
  ImageItem,
  LibraryFilter,
  LearnReservation,
  LibraryTree,
  ManagedCharacter,
  NameChange,
  NamePlan,
  OrgChart,
  ProgressEvent,
  Rating,
  RatingPick,
  ReviewItem,
  ReviewKind,
  Settings,
  UndoResult
} from './types'

export interface UpdateStatus {
  state: 'idle' | 'checking' | 'none' | 'available' | 'error' // available = newer release on GitHub
  version?: string
  error?: string
}

export interface JobSummary {
  ok: boolean
  message: string
}

export type LibStatus =
  | { state: 'setup' } // no NAS / 정리 폴더 yet
  | { state: 'loading' }
  | { state: 'ready'; createdAt: number; app: string; files: number; roots: string[] }
  | { state: 'error'; message: string }

export interface NasConnInfo {
  id: string
  name: string
  type: 'webdav' | 'smb' | 'both' // what's entered (both = SMB when reachable)
  url: string // WebDAV
  user: string
  insecure: boolean // https with a self-signed certificate
  hasPassword?: boolean
  host: string // SMB
  port: number // 0 = 445
  share: string // "tunnel, photo"
  smbUser: string
  domain: string
  hasSmbPassword?: boolean
}

export interface UploadItem {
  path: string
  name: string
  size: number
  mtime: number
  uploaded: boolean // went up (same size on the NAS)
}

export interface Api {
  status: () => LibStatus
  onStatus: (cb: (s: LibStatus) => void) => () => void
  reload: () => Promise<void>
  onProgress: (cb: (e: ProgressEvent) => void) => () => void
  onToast: (cb: (t: JobSummary) => void) => () => void
  onLibraryChanged: (cb: () => void) => () => void
  cancelJob: (id: number) => Promise<boolean>
  getSettings: () => Promise<Settings>
  saveSettings: (patch: Partial<Settings>) => Promise<Settings>
  appVersion: () => Promise<string>

  // library (each change is one 되돌리기 step)
  tree: (ratings?: RatingPick[], groups?: number[], folders?: string[]) => Promise<LibraryTree>
  images: (f: LibraryFilter) => Promise<ImageItem[]>
  imageUrl: (path: string) => string // a picture, or "thumb\npath" (review references)
  thumbUrl: (thumb: string, path: string) => string
  setFavorite: (ids: number[], on: boolean) => Promise<void>
  setStars: (ids: number[], stars: number) => Promise<void>
  groups: () => Promise<{ id: number; name: string }[]>
  createGroup: (name: string, ids?: number[]) => Promise<number>
  renameGroup: (id: number, name: string) => Promise<void>
  deleteGroup: (id: number) => Promise<void>
  setGroupMembership: (ids: number[], groupId: number, on: boolean) => Promise<void>
  reviewQueue: (kind: ReviewKind) => Promise<ReviewItem[]>
  confirmCharacters: (imageIds: number[], characterIds: number[]) => Promise<void>
  addCharacter: (imageId: number, characterId: number) => Promise<void>
  markOther: (imageIds: number[], original?: boolean) => Promise<void> // original: 오리지널, else 기타
  markGroup: (imageIds: number[], series: string | null) => Promise<void>
  setRating: (imageIds: number[], rating: Exclude<Rating, 'unknown'>) => Promise<void>
  // One review decision as a single step: characters (+ rating).
  decide: (imageId: number, characterIds: number[], rating: Exclude<Rating, 'unknown'> | null) => Promise<void>
  createCharacter: (name: string, series: string) => Promise<number>
  searchCharacters: (q: string) => Promise<CharacterHit[]>
  characterFromTag: (tag: string) => Promise<CharacterHit>
  seriesNames: () => Promise<string[]>
  undo: () => Promise<UndoResult>
  redo: () => Promise<UndoResult>
  canUndo: () => boolean
  canRedo: () => boolean
  characters: () => Promise<ManagedCharacter[]>
  renameCharacter: (id: number, name: string) => Promise<void>
  orgChart: (series: string) => Promise<OrgChart>
  addAffiliation: (series: string, name: string, parentId: number | null) => Promise<number>
  renameAffiliation: (id: number, name: string) => Promise<void>
  placeCharacters: (ids: number[], affiliationId: number | null) => Promise<void>
  setAliases: (id: number, aliases: string[]) => Promise<void>
  setSeries: (ids: number[], series: string) => Promise<void> // to another game (소속 cleared)
  mergeCharacters: (ids: number[], into: number) => Promise<void>
  moveAffiliation: (id: number, parentId: number | null, index: number) => Promise<void>
  // 한글 이름 (관리 › 캐릭터): proposals, then applyNames sets the checked ones
  gameDataSite: (series: string) => string | null
  namesFromGameData: (series: string) => Promise<NamePlan>
  namesFromRoster: (series: string, data: string, mime: string) => Promise<NamePlan> // data = base64
  namesForTitles: () => Promise<NamePlan>
  namesForSmallGames: (maxChars: number) => Promise<NamePlan>
  applyNames: (changes: NameChange[], source: string) => Promise<number>
  // 학습 예약: searched on Danbooru here, learned by the PC when it next runs
  booruTags: (q: string) => Promise<{ name: string; post_count: number }[]>
  learnReserve: (tags: string[]) => Promise<void>
  learnReserved: () => Promise<LearnReservation[]>
  learnCancel: (tag: string) => Promise<void>
  pendingEdits: () => number // changes the PC hasn't taken yet
  // 삭제: hidden here at once; the PC moves the originals into <정리 폴더>/삭제됨
  trash: (ids: number[]) => Promise<void>
  saveToPhone: (ids: number[]) => Promise<JobSummary> // the originals → Pictures/Sorta

  // NAS (SMB / WebDAV)
  nasList: () => Promise<NasConnInfo[]>
  nasTest: (conn: Partial<NasConnInfo>, via: 'smb' | 'webdav', pw: { password?: string; smbPassword?: string }) => Promise<number>
  nasSave: (conn: Partial<NasConnInfo>, pw: { password?: string; smbPassword?: string }) => Promise<string>
  nasVia: (id: string, recheck?: boolean) => Promise<'smb' | 'webdav'> // what the connection uses now
  nasRemove: (id: string) => Promise<void>
  listDirs: (path: string) => Promise<string[]> // sub-folder names

  // 올리기
  pickFolder: () => Promise<string | null>
  uploadList: () => Promise<UploadItem[]>
  uploadAll: () => Promise<JobSummary>
  deleteUploaded: () => Promise<JobSummary>
  localThumbUrl: (path: string, mtime: number) => string

  // 자동 업데이트
  updateStatus: () => UpdateStatus
  onUpdate: (cb: (s: UpdateStatus) => void) => () => void
  checkUpdate: () => Promise<UpdateStatus>
  installUpdate: () => Promise<void> // opens the release page in the browser

  cacheInfo: () => Promise<{ bytes: number; files: number }>
  clearCache: () => Promise<void>
  exit: () => void
}

declare global {
  interface Window {
    api: Api
  }
}
