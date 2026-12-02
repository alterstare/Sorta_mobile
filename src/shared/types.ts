// Types shared by core, main and renderer. Plain data only (crosses IPC).

export type Rating = 'general' | 'sensitive' | 'r18' | 'unknown'
export type MatchStatus = 'auto' | 'confirmed' | 'pending' | 'unknown'
export type ImageKind = 'character' | 'original' | 'other' | 'unknown' | 'group' // group: 단체 사진으로만 분류 (shown; stored as group_only)
export type SafeMode = 'show' | 'blur' | 'hide'
export type AssistMode = 'none' | 'pixai' | 'pixai+camie'
export type ModelId = 'wd' | 'pixai' | 'camie' | 'series' | 'ccip'

// Tunable numbers (CLAUDE.md §5, §6, §9: never hard-coded in the pipeline).
export interface Thresholds {
  autoAccept: number // a character tag ≥ this → in the picture, auto-confirmed
  reviewMin: number // candidates below this are flagged "low confidence"
  candidateMin: number // any candidate ≥ this → review queue; else unknown
  r18Threshold: number // questionable + explicit ≥ this → R-18
  sensitiveThreshold: number // sensitive ≥ this → 민감
  ratingMargin: number // ± band around rating thresholds → review
  groupThreshold: number // this many characters (same game, mixed) → 단체
  assistAccept: number // PixAI alone ≥ this → auto-confirm
  agreeMin: number // two models both ≥ this on the same character → auto-confirm
  camieSoloMin: number // a character only Camie names needs ≥ this to even reach review
  knnCandidate: number // learned-character similarity ≥ this → candidate (CCIP same-character ≈ 0.64)
  knnAccept: number // learned-character similarity ≥ this (and clear of the runner-up) → auto-confirm
  knnMargin: number // best learned character must beat the second by this much to auto-confirm
  clusterSimilarity: number // unknown images this alike form a group (미확인 묶음)
  dupDistance: number // pHash bits that may differ for two pictures to count as duplicates
  dupDetail: number // and no 8×8 area may differ more than this (0–255): keeps 차분 (variants) apart
}

// Sorta 모바일's own settings (kept on the phone). The NAS connection's
// password lives natively (Android keystore), never here.
export interface Settings {
  nasId: string | null // the WebDAV connection
  organizeDir: string // Sorta's 정리 폴더 on the NAS ("/nas/<id>/<path>"); its .sorta has the 분류 정보 파일
  roots: Record<string, string> // a source folder of the PC (as the file names it) → the same folder on the NAS
  uploadFrom: string // phone folder whose pictures go up
  uploadTo: string // NAS folder they go to (e.g. a Sorta 원본 폴더)
  deviceId: string // names this phone's 모바일 변경 파일
  theme: 'light' | 'dark'
  safeR18: SafeMode
  safeSensitive: SafeMode
  cacheMB: number // NAS pictures kept on the phone
  autoUpdate: boolean // look for a new release at start (GitHub)
  // Library view (kept between sessions)
  libRatings: RatingPick[]
  libRatingsPrev: RatingPick[] | null
  libGroups: number[]
  libFolders?: string[] // 폴더 분류: hidden folders ('.' = 정리 폴더, else a 원본 폴더 as the PC names it)
  libFavOnly: boolean
  libSort: SortKey
  libDir: SortDir
  treeSort: 'name' | 'count' // 메뉴 tree: games / characters by name or image count
  thumbSize: 's' | 'm' | 'l'
  // LLM for 한글 이름 (명부 이미지 / 게임 이름 / 캐릭터 적은 게임) — the PC's 설정 › LLM, kept on this phone
  llmProvider: LlmProvider
  llmKeys: Partial<Record<LlmProvider, string>>
  llmModel: string
  llmBaseUrl: string
}

export type LlmProvider = 'gemini' | 'groq' | 'openrouter' | 'mistral' | 'ollama' | 'custom'
export const LLM_PRESETS: Record<LlmProvider, { llmBaseUrl: string; llmModel: string } | null> = {
  gemini: { llmBaseUrl: '', llmModel: 'gemini-2.5-flash' },
  groq: { llmBaseUrl: 'https://api.groq.com/openai/v1', llmModel: 'qwen/qwen3.8-27b' },
  openrouter: { llmBaseUrl: 'https://openrouter.ai/api/v1', llmModel: 'google/gemma-4-31b-it:free' },
  mistral: { llmBaseUrl: 'https://api.mistral.ai/v1', llmModel: 'mistral-large-latest' },
  ollama: { llmBaseUrl: 'http://localhost:11434/v1', llmModel: 'gemma3:12b' },
  custom: null
}

// 한글 이름: proposed shown names (system names stay).
export interface NameChange {
  kind: 'character' | 'affiliation' | 'series'
  id: number
  from: string
  to: string
  series?: string // its game, when a plan spans several
}
export interface NamePlan {
  source: string
  changes: NameChange[]
  unmatched: number // names of mine the source had nothing for
}
// 학습 예약 waiting for the PC
export interface LearnReservation {
  tag: string
  at: number
  sent: boolean // written to the NAS (else still on the phone)
}

export interface ProgressEvent {
  jobId: number
  label: string
  done: number
  total: number // 0 = indeterminate
  unit?: 'bytes' // done/total are bytes (shown as MB)
  state: 'queued' | 'running' | 'done' | 'failed' | 'cancelled'
  error?: string
  background?: boolean // never blocks other actions; yields to any other job
}

export interface AppInfo {
  version: string
  embedded: boolean // running inside Halftone (no own updater / window chrome)
  dataDir: string
  dbPath: string
  schemaVersion: number
}

// ---- library (renderer views) ----

export type LibraryNode =
  | { type: 'all' }
  | { type: 'favorite' }
  | { type: 'group'; id: number }
  | { type: 'affiliation'; id: number } // its characters' pictures (group shots included), sub-affiliations too
  | { type: 'dups' } // near-duplicate groups (중복 정리 view)
  | { type: 'setAside' } // duplicates the user set aside
  | { type: 'series'; id: number }
  | { type: 'character'; id: number }
  | { type: 'pending' } // has a character awaiting review
  | { type: 'ratingReview' } // rating fell in a borderline band
  | { type: 'unknown' } // classified, no character found
  | { type: 'original' } // marked "오리지널" (original character)
  | { type: 'other' } // marked "기타" (scenery, no people)
  | { type: 'groupShot'; id?: number } // 단체 사진으로만 분류 (id: of one game)
  | { type: 'unclassified' } // imported, tagger not run yet

export type RatingPick = Exclude<Rating, 'unknown'>
export type SortKey = 'name' | 'date' | 'type' | 'size' | 'stars' | 'random'
export type SortDir = 'asc' | 'desc'

export interface LibraryFilter {
  node: LibraryNode
  ratings: RatingPick[] // all three = no rating filter (unrated images included)
  groups?: number[] // only pictures in one of these groups (empty / absent = no group filter)
  folders?: string[] // 폴더 분류: hidden folders ('.' = 정리 폴더, else a 원본 폴더 path)
  favOnly?: boolean // 즐겨찾기만 (within the node)
  q: string
  sort: SortKey
  dir: SortDir
  seed?: number // random order: the same seed keeps the same order (재정렬 = new seed)
}

export interface TreeCharacter {
  id: number
  name: string
  count: number // base character: its images incl. outfit versions
  shown?: number // with the rating filter (only when it filters something)
  tag?: string | null // danbooru tag (무시 목록 works on tags)
  children?: TreeCharacter[] // outfit / version characters (e.g. Ako (Dress))
}
// 소속 in the library tree: sub-affiliations, then its characters.
export interface TreeAffiliation {
  id: number
  name: string
  count: number // pictures with any character of it (or of a sub-affiliation)
  shown?: number
  children: TreeAffiliation[]
  characters: TreeCharacter[]
}
export interface TreeSeries {
  id: number
  name: string
  count: number
  shown?: number
  affiliations: TreeAffiliation[] // top-level 소속 (조직도 order)
  characters: TreeCharacter[] // characters without a 소속
  groupShots?: number // 단체 사진 of this game
  groupShotsShown?: number
}
export type TreeCounts = {
  all: number
  favorite: number
  pending: number
  ratingReview: number
  unknown: number
  original: number
  other: number
  groupShot: number
  unclassified: number
  setAside: number
}
export interface LibraryTree {
  series: TreeSeries[]
  groups: { id: number; name: string; count: number; shown?: number }[]
  folders?: { path: string; count: number }[] // 폴더 분류: '.' = 정리 폴더, then the PC's 원본 폴더 with pictures
  counts: TreeCounts
  shown?: TreeCounts // the same with the rating filter (absent when nothing is filtered)
  dups: number | null // images in near-duplicate groups (null = not checked yet)
  ignored: { tag: string; name: string; series: string | null }[] // 무시한 캐릭터 (the settings list, named when known)
}

export interface DupGroup {
  key: string // member ids
  images: {
    id: number
    path: string
    name: string
    thumb: string | null
    width: number | null
    height: number | null
    size: number | null
    rating: Rating
    characters: string[]
  }[] // best first (suggested to keep)
}

export interface ImageItem {
  id: number
  path: string
  thumb: string | null
  width: number | null
  height: number | null
  rating: Rating
  ratingReview: boolean
  kind: ImageKind
  groupSeries?: string | null // 단체 사진: its game
  dupOf: number | null
  error: string | null
  name: string // file name
  fileSize: number | null
  mtime: number | null // file modified (ms)
  importedAt: number
  favorite: boolean
  stars: number // 0–5
  groups: number[] // fav_groups ids
  // One per detected character: name (null = unknown) and status.
  characters: { id: number | null; name: string | null; series: string | null; tag: string | null; status: MatchStatus; confidence: number | null }[]
}

export interface ModelInfo {
  id: ModelId
  license: string
  note?: string
  label: string
  installed: boolean
  bytes: number
  totalBytes: number
}

// ---- review (Phase 2) ----

export type ReviewKind = 'character' | 'rating'

export interface CharacterHit {
  id: number // 0 = not in the library yet: a character a tagger knows (see `tag`)
  name: string
  series: string
  n: number // images sorted under it
  tag?: string // model-known character: created via characterFromTag when picked
}

export interface ReviewCandidate {
  id: number
  name: string
  series: string
  score: number
  low: boolean // below reviewMin → "낮은 확신"
  refs: string[] // thumbnails of images already sorted under it (max 4)
  // Same character in another outfit as an already-confirmed one → the user
  // chooses "replace" (it's that outfit) or "both" (two outfits in the picture).
  relatedTo?: { id: number; name: string }
}

export interface ReviewItem {
  id: number
  path: string
  thumb: string | null
  width: number | null
  height: number | null
  rating: Rating
  ratingScore: number | null
  confirmed: { id: number; name: string; series: string }[] // already in the picture (auto/confirmed)
  candidates: ReviewCandidate[]
}

export interface UndoResult {
  ok: boolean
  label: string | null // what was undone; null = nothing left
}

// ---- character learning (Phase 3) ----

export interface LearnedCharacter {
  characterId: number
  name: string
  series: string
  tag: string
  refs: number // Safebooru reference pictures
  userRefs: number // user-confirmed reference crops
  learnedAt: number
}

export interface LearnPlanInfo {
  seriesTag: string
  source?: string // which site the counts come from
  learn: { name: string; post_count: number }[]
  known: number
  learned: number
  tooFew: number
  knownTags: string[] // a tagger already knows them
  learnedTags: string[] // learned before
  tooFewTags: { name: string; post_count: number }[] // too few usable pictures
}

export interface GameOption {
  tag: string // danbooru copyright tag, e.g. blue_archive
  name: string
}

// ---- organizing (Phase 4) ----

export interface OrganizeMove {
  id: number
  from: string
  to: string
}

export interface OrganizePlan {
  moves: OrganizeMove[]
  unsettled: number // still in review / unknown → stays put
  already: number // already in the right folder
  byFolder: { folder: string; n: number }[] // relative to the organize folder
}

export interface ManagedCharacter {
  id: number
  name: string
  aliases: string[]
  tag: string | null
  parentId: number | null // outfit version of
  seriesId: number
  series: string
  affiliation: string | null
  images: number
  refs: number // learning references
}

export interface UnknownCluster {
  key: string // member image ids (stable while the group is unchanged)
  images: { id: number; path: string; thumb: string | null; rating: Rating }[]
  similarity: number // weakest member's best link
}

export interface ClusterResult {
  clusters: UnknownCluster[]
  loose: number // unknown images that look like no other
  notEmbedded: number // not compared yet (learning model missing / pending)
}

// 소속 조직도 (Phase 4): nested affiliations of one game.
export interface OrgNode {
  id: number
  name: string
  aliases: string[] // earlier names (wiki answers in the old spelling still match)
  parentId: number | null
  order: number
}
export interface OrgCharacter {
  id: number
  name: string
  affiliationId: number | null
  images: number
}
export interface OrgChart {
  series: string
  wiki: string | null // Fandom domain, e.g. bluearchive.fandom.com
  nodes: OrgNode[]
  characters: OrgCharacter[] // base characters (outfit versions follow them)
}

// Affiliation found on the game's wiki for one character — shown for the
// user to accept, never applied on its own.
export interface WikiSuggestion {
  characterId: number
  name: string
  page: string | null // wiki page title
  url: string | null
  path: string[] // suggested nesting, top first (e.g. Liyue › Wangsheng Funeral Parlor)
  fields: { field: string; value: string }[] // everything affiliation-like on the page
  error?: string
}
export interface WikiLookupResult {
  wiki: string
  suggestions: WikiSuggestion[]
}

// 공유 파일 (.sortapack)
export interface PackExportOptions {
  seriesIds?: number[] // games to include (default: all)
  includeLearned: boolean // learned reference vectors
  includeUserRefs: boolean // vectors from my own confirmed pictures (off by default)
  // Also every picture under this folder (the organize folder) with its 분류 결과;
  // then all games go in and my own vectors travel per picture.
  filesRoot?: string
  filesRoots?: string[] // and the pictures under these folders (the source folders), placed by `roots`
}
export interface PackPreview {
  games: number
  newGames: number
  newAffiliations: number
  newCharacters: number
  learnedCharacters: number
  refs: number
  userRefs: number // references in the file that came from the sender's own pictures
  conflicts: string[] // "Hina: 내 소속 Gehenna · 파일 Prefect Team"
  modelMismatch: boolean // learned data made with another model → skipped
  app: string
  createdAt: number
  files: number // pictures with their 분류 결과 in the file (0 = games / characters only)
}
