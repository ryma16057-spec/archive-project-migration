export const STAGES = [
  { id: 'duwam', label: 'دوام' },
  { id: 'qatr', label: 'قطر' },
  { id: 'radakh', label: 'ردخ' },
  { id: 'taabah', label: 'تعبئة' },
  { id: 'raf', label: 'رفع' },
] as const
export type StageId = (typeof STAGES)[number]['id']

export const WORKER_TEAMS = [
  { id: 'duwam', label: 'دوام' },
  { id: 'qatr', label: 'قطر' },
  { id: 'radakh', label: 'ردخ' },
  { id: 'tabbakh', label: 'طباخ' },
  { id: 'tafjeer', label: 'تفجير' },
] as const
export type TeamId = (typeof WORKER_TEAMS)[number]['id']

export const STAGE_LABELS: Record<string, string> = Object.fromEntries(
  STAGES.map((s) => [s.id, s.label]),
)
export const TEAM_LABELS: Record<string, string> = Object.fromEntries(
  WORKER_TEAMS.map((t) => [t.id, t.label]),
)

export const STAKEHOLDER_TYPES = [
  { id: 'investor', label: 'مستثمر' },
  { id: 'lorry', label: 'صاحب اللوري' },
  { id: 'line', label: 'صاحب الخط' },
] as const
export type StakeholderType = (typeof STAKEHOLDER_TYPES)[number]['id']
export const STAKEHOLDER_LABELS: Record<string, string> = Object.fromEntries(
  STAKEHOLDER_TYPES.map((t) => [t.id, t.label]),
)

export function nextStage(stage: string): StageId | null {
  const i = STAGES.findIndex((s) => s.id === stage)
  if (i < 0 || i >= STAGES.length - 1) return null
  return STAGES[i + 1]?.id ?? null
}

export function stageIndex(stage: string): number {
  return STAGES.findIndex((s) => s.id === stage)
}

export type ParsedWorker = {
  name: string
  nickname: string | null
  phone: string | null
  team: TeamId
}

const TEAM_KEYWORDS: Record<string, TeamId> = {
  دوام: 'duwam',
  الدوام: 'duwam',
  قطر: 'qatr',
  القطع: 'qatr',
  ردخ: 'radakh',
  الردخ: 'radakh',
  طباخ: 'tabbakh',
  الطباخ: 'tabbakh',
  طباخين: 'tabbakh',
  تفجير: 'tafjeer',
  التفجير: 'tafjeer',
  مفجر: 'tafjeer',
  مفجرين: 'tafjeer',
  // The category used to be called ديناميت; it is shown as تفجير everywhere.
  ديناميت: 'tafjeer',
  الديناميت: 'tafjeer',
}

function normalize(s: string): string {
  return s.replace(/\s+/g, ' ').trim()
}

/** Parse one pasted line into { name, nickname, phone, team }. */
export function parseWorkerLine(raw: string): ParsedWorker | { error: string } {
  let text = raw
  let phone: string | null = null
  const phoneMatch = text.match(/\+?\d[\d ]{7,}\d/)
  if (phoneMatch) {
    const digits = phoneMatch[0].replace(/\D/g, '')
    if (digits.length >= 9 && digits.length <= 15) {
      phone = phoneMatch[0].trim()
      text = text.replace(phoneMatch[0], ' ')
    }
  }
  const line = normalize(text.replace(/[|;]/g, ','))
  if (!line) return { error: 'سطر فاضي' }
  let parts: string[]
  if (/[-—،,]/.test(line)) {
    parts = line
      .split(/[-—،,]+/)
      .map(normalize)
      .filter(Boolean)
  } else {
    parts = line.split(/\s+/).map(normalize).filter(Boolean)
  }
  let team: TeamId | null = null
  const rest: string[] = []
  for (const part of parts) {
    const key = normalize(part).replace(/^(فريق|تيم)\s+/, '')
    if (!team && TEAM_KEYWORDS[key]) {
      team = TEAM_KEYWORDS[key]
    } else {
      rest.push(normalize(part))
    }
  }
  if (!team) return { error: 'ما تعرفنا على الفريق (دوام، قطر، ردخ، طباخ، تفجير)' }
  if (rest.length === 0) return { error: 'الاسم ناقص' }
  const name = rest[0]
  const nickname = rest.length > 1 ? rest.slice(1).join(' ') : null
  if (!name) return { error: 'الاسم ناقص' }
  return { name, nickname: nickname || null, phone, team }
}

/** Duplicate names without a nickname (or ambiguous duplicates). */
export function findDuplicateWarnings(workers: ParsedWorker[]): string[] {
  const warnings: string[] = []
  const byName = new Map<string, ParsedWorker[]>()
  for (const w of workers) {
    const key = normalize(w.name)
    const list = byName.get(key) ?? []
    list.push(w)
    byName.set(key, list)
  }
  for (const [name, list] of byName) {
    if (list.length > 1 && list.some((w) => !normalize(w.nickname ?? ''))) {
      warnings.push(`الاسم «${name}» مكرر بدون لقب — مين فيهم؟`)
    }
    const withNick = list.filter((w) => normalize(w.nickname ?? ''))
    const nickKeys = new Set(withNick.map((w) => normalize(w.nickname ?? '')))
    if (withNick.length > 1 && nickKeys.size < withNick.length) {
      warnings.push(`الاسم «${name}» مكرر بنفس اللقب — غيّر اللقب`)
    }
  }
  return warnings
}

export function displayName(w: {
  name: string
  nickname?: string | null
}): string {
  return w.nickname ? `${w.name} (${w.nickname})` : w.name
}

export function formatAmount(
  amount: string | number | null | undefined,
): string {
  if (amount === null || amount === undefined) return ''
  const n = Number(amount)
  if (Number.isNaN(n)) return String(amount)
  return n.toLocaleString('ar-EG')
}

/** Title of the notice the foreman gets when a worker joins his shift. */
export const JOIN_NOTICE_TITLE = 'عامل جديد دخل الوردية'

/** What the join notice says: the worker's name and category. */
export function joinNoticeBody(w: {
  name: string
  nickname?: string | null
  team: string
}): string {
  return `${displayName(w)} — ${TEAM_LABELS[w.team] ?? w.team}`
}

/** Workers-list search: matches part of the name, nickname or phone number. */
export function workerMatches(
  w: { name: string; nickname?: string | null; phone?: string | null },
  query: string,
): boolean {
  const q = normalize(query)
  if (!q) return true
  if (normalize(`${w.name} ${w.nickname ?? ''}`).includes(q)) return true
  const digits = q.replace(/\D/g, '').replace(/^(249|0+)/, '')
  if (!digits) return false
  return (w.phone ?? '').replace(/\D/g, '').includes(digits)
}

/** Shown when a phone that is already in a shift tries to join it again. */
export const ALREADY_IN_SHIFT =
  'إنت مسجل في الوردية دي من قبل برقمك ده — افتحها من «وردياتي»'

/** Partner's foremen-list search: matches part of the foreman's name or phone. */
export function foremanMatches(
  f: { foremanName: string | null; foremanPhone: string },
  query: string,
): boolean {
  return workerMatches({ name: f.foremanName ?? '', phone: f.foremanPhone }, query)
}
