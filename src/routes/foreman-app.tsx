import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, createFileRoute } from '@tanstack/react-router'
import {
  Copy,
  Flame,
  Loader2,
  LogOut,
  MessageCircle,
  Search,
  UserPlus,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import {
  api,
  clearSession,
  copyText,
  formatDate,
  loadSession,
  syncPush,
} from '@/lib/client'
import {
  JOIN_NOTICE_TITLE,
  STAGES,
  STAGE_LABELS,
  STAKEHOLDER_LABELS,
  STAKEHOLDER_TYPES,
  TEAM_LABELS,
  WORKER_TEAMS,
  displayName,
  findDuplicateWarnings,
  formatAmount,
  nextStage,
  parseWorkerLine,
  workerMatches,
  type ParsedWorker,
} from '@/lib/shared'

export const Route = createFileRoute('/foreman-app')({
  head: () => ({
    meta: [
      { title: 'لوحة رئيس الكلة — وردية الدهابة' },
      { name: 'description', content: 'شغّل الوردية، سجّل الحرقات، قدّم المراحل واكتب الحسابات.' },
      { property: 'og:title', content: 'لوحة رئيس الكلة — وردية الدهابة' },
      { property: 'og:description', content: 'شغّل الوردية، سجّل الحرقات، قدّم المراحل واكتب الحسابات.' },
      { property: 'og:type', content: 'website' },
      { name: 'twitter:card', content: 'summary' },
    ],
  }),
  component: ForemanApp,
})

type WorkerRow = {
  id: number
  name: string
  nickname: string | null
  phone: string | null
  team: string
}

const SEEN_JOIN_KEY = 'wardiya_seen_join'

type ForemanState = {
  role: 'foreman'
  me: { name: string | null; phone: string }
  activeShift: {
    id: number
    code: string
    stage: string
    createdAt: string | null
    workers: WorkerRow[]
    absences: { workerId: number; stage: string }[]
  } | null
  stakeholders: {
    id: number
    type: string
    label: string | null
    phone: string | null
    registered: boolean
  }[]
  notifications: {
    id: number
    title: string
    body: string
    createdAt: string | null
  }[]
}

type ArchiveShift = {
  id: number
  code: string
  status: string
  outcome: string | null
  amount: string | null
  createdAt: string | null
  endedAt: string | null
  workerCount: number
  burnCount: number
  payouts: {
    stakeholderId: number
    type: string
    label: string | null
    outcome: string
    amount: string | null
  }[]
}

function ForemanApp() {
  const navigate = useNavigate()
  const token = useRef<string | null>(null)
  const [state, setState] = useState<ForemanState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [endOpen, setEndOpen] = useState(false)
  const [endAmount, setEndAmount] = useState('')
  const [burnWorker, setBurnWorker] = useState<WorkerRow | null>(null)
  const [newCode, setNewCode] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  // Removing a burn mark deletes it, so it asks first.
  const [removeBurn, setRemoveBurn] = useState<{
    worker: WorkerRow
    stageId: string
    stageLabel: string
  } | null>(null)
  // Join notices stay on screen until the foreman taps «تمام».
  const [seenJoinId, setSeenJoinId] = useState(0)
  const lastNotifId = useRef(0)
  const firstLoad = useRef(true)

  const refresh = useCallback(async () => {
    try {
      const res = await api<ForemanState>('/api/state', {
        token: token.current ?? undefined,
      })
      setState(res)
      setError(null)
      const fresh = res.notifications.filter((n) => n.id > lastNotifId.current)
      if (!firstLoad.current && fresh.length > 0) {
        for (const n of fresh.slice(0, 3))
          toast(n.title, { description: n.body })
      }
      if (res.notifications.length > 0) {
        lastNotifId.current = Math.max(
          lastNotifId.current,
          ...res.notifications.map((n) => n.id),
        )
      }
      firstLoad.current = false
    } catch (err) {
      const message = err instanceof Error ? err.message : 'خطأ'
      if (message === 'غير مصرح') {
        clearSession()
        navigate({ to: '/foreman' })
        return
      }
      setError(message)
    }
  }, [navigate])

  useEffect(() => {
    const session = loadSession()
    if (!session || session.role !== 'foreman') {
      navigate({ to: '/foreman' })
      return
    }
    token.current = session.token
    setSeenJoinId(Number(localStorage.getItem(SEEN_JOIN_KEY)) || 0)
    syncPush(session.token)
    refresh()
    const timer = setInterval(refresh, 5000)
    return () => clearInterval(timer)
  }, [navigate, refresh])

  async function action(body: Record<string, unknown>): Promise<boolean> {
    try {
      await api('/api/foreman', {
        body: { ...body },
        token: token.current ?? undefined,
      })
      await refresh()
      return true
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'صار خطأ')
      return false
    }
  }

  if (!state) {
    return (
      <div className="min-h-dvh flex items-center justify-center text-muted-foreground">
        {error ? error : <Loader2 className="animate-spin h-8 w-8" />}
      </div>
    )
  }

  const shift = state.activeShift
  const joinNotices = state.notifications.filter(
    (n) => n.title === JOIN_NOTICE_TITLE && n.id > seenJoinId,
  )
  const shownWorkers = shift
    ? shift.workers.filter((w) => workerMatches(w, query))
    : []
  const burnCount = (workerId: number) =>
    shift ? shift.absences.filter((a) => a.workerId === workerId).length : 0

  return (
    <div className="min-h-dvh px-4 py-6 max-w-lg mx-auto space-y-6">
      <header className="flex items-center justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-black text-primary">رئيس الكلة</h1>
          {state.me.name && (
            <p className="text-lg text-muted-foreground truncate">
              {state.me.name}
            </p>
          )}
        </div>
        <Button
          variant="ghost"
          className="h-12 px-4 text-base"
          onClick={() => {
            clearSession()
            navigate({ to: '/' })
          }}
        >
          <LogOut className="ml-1 h-5 w-5" /> خروج
        </Button>
      </header>

      {!state.me.name && (
        <ForemanNameForm
          onSave={(name) => action({ action: 'set-name', name })}
        />
      )}

      {joinNotices.length > 0 && (
        <section
          role="status"
          aria-label={JOIN_NOTICE_TITLE}
          className="rounded-2xl border-2 border-primary bg-primary/15 p-4 space-y-3"
        >
          <h2 className="flex items-center gap-2 text-xl font-black text-primary">
            <UserPlus className="h-7 w-7 shrink-0" />
            {JOIN_NOTICE_TITLE}
          </h2>
          <ul className="space-y-1">
            {joinNotices.slice(0, 8).map((n) => (
              <li key={n.id} className="text-xl font-bold">
                {n.body}
              </li>
            ))}
          </ul>
          {joinNotices.length > 8 && (
            <p className="text-muted-foreground">
              و{joinNotices.length - 8} غيرهم
            </p>
          )}
          <Button
            className="w-full h-14 text-xl font-bold"
            onClick={() => {
              const top = Math.max(...joinNotices.map((n) => n.id))
              localStorage.setItem(SEEN_JOIN_KEY, String(top))
              setSeenJoinId(top)
            }}
          >
            تمام
          </Button>
        </section>
      )}

      <Tabs defaultValue="shift">
        <TabsList className="grid grid-cols-4 h-14 w-full">
          <TabsTrigger value="shift" className="text-base">
            الوردية
          </TabsTrigger>
          <TabsTrigger value="new" className="text-base">
            جديدة
          </TabsTrigger>
          <TabsTrigger value="accounts" className="text-base">
            الشركاء
          </TabsTrigger>
          <TabsTrigger value="archive" className="text-base">
            الأرشيف
          </TabsTrigger>
        </TabsList>

        <TabsContent value="shift" className="space-y-4 pt-4">
          {shift ? (
            <>
              <div className="rounded-2xl border border-primary/40 bg-card p-5 text-center space-y-3">
                <p className="text-base text-muted-foreground">
                  كود الوردية — شاركه مع العمال
                </p>
                <p
                  className="text-5xl font-black tracking-[0.2em] text-primary"
                  dir="ltr"
                >
                  {shift.code}
                </p>
                <ShiftCodeActions code={shift.code} />
              </div>

              <div className="flex flex-wrap gap-2 justify-center">
                {STAGES.map((s, i) => {
                  const current = STAGES.findIndex((x) => x.id === shift.stage)
                  const done = i < current
                  const isCurrent = s.id === shift.stage
                  return (
                    <span
                      key={s.id}
                      className={
                        'rounded-full px-4 py-2 text-base font-bold border transition-colors duration-200 ' +
                        (isCurrent
                          ? 'bg-primary text-primary-foreground border-primary'
                          : done
                            ? 'bg-muted text-muted-foreground border-border'
                            : 'bg-card text-muted-foreground border-border opacity-60')
                      }
                    >
                      {done ? '✓ ' : ''}
                      {s.label}
                    </span>
                  )
                })}
              </div>

              <Button
                size="lg"
                className="w-full h-16 text-xl font-bold"
                disabled={shift.stage === 'raf'}
                onClick={() =>
                  action({ action: 'complete-stage', shiftId: shift.id })
                }
              >
                {shift.stage === 'raf'
                  ? 'خلص الشغل — انتهي الوردية'
                  : `خلصت المرحلة — يلا على ${STAGE_LABELS[nextStage(shift.stage) ?? ''] ?? ''}`}
              </Button>

              <section className="space-y-3">
                <h2 className="text-lg font-bold text-primary">
                  العمال ({shift.workers.length}) — علّم X على الغايب (حرقة)
                </h2>
                <div className="relative">
                  <Search className="pointer-events-none absolute start-4 top-1/2 h-6 w-6 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    type="search"
                    aria-label="بحث في العمال"
                    placeholder="بحث بالاسم أو رقم التلفون"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    className="h-14 ps-13 text-xl"
                  />
                </div>
                {shownWorkers.length === 0 && (
                  <p className="py-4 text-center text-lg text-muted-foreground">
                    ما لقينا عامل بهذا الاسم أو الرقم
                  </p>
                )}
                {WORKER_TEAMS.map((team) => {
                  const members = shownWorkers.filter(
                    (w) => w.team === team.id,
                  )
                  if (members.length === 0) return null
                  return (
                    <div key={team.id} className="space-y-2">
                      <p className="text-base font-bold text-muted-foreground">
                        {team.label} ({members.length})
                      </p>
                      {members.map((w) => (
                        <div
                          key={w.id}
                          className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3"
                        >
                          <div className="min-w-0">
                            <p className="text-lg font-bold truncate">
                              {displayName(w)}
                            </p>
                            {w.phone && (
                              <p
                                className="text-base text-muted-foreground text-right"
                                dir="ltr"
                              >
                                {w.phone}
                              </p>
                            )}
                            {burnCount(w.id) > 0 && (
                              <Badge
                                variant="destructive"
                                className="mt-1 gap-1"
                              >
                                <Flame className="h-3 w-3" /> {burnCount(w.id)}{' '}
                                حرقة
                              </Badge>
                            )}
                          </div>
                          <Button
                            variant="destructive"
                            size="icon"
                            className="h-14 w-14 text-2xl font-black shrink-0"
                            aria-label={`حرقة لـ ${displayName(w)}`}
                            onClick={() => setBurnWorker(w)}
                          >
                            <X className="h-7 w-7" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  )
                })}
              </section>

              <Button
                variant="destructive"
                size="lg"
                className="w-full h-16 text-2xl font-black"
                onClick={() => {
                  setEndAmount('')
                  setEndOpen(true)
                }}
              >
                انتهت الوردية
              </Button>
            </>
          ) : (
            <div className="rounded-2xl border border-dashed border-border p-8 text-center text-muted-foreground text-lg">
              ما فيه وردية نشطة — افتح تبويب «جديدة» وابدأ وردية
            </div>
          )}

          {state.notifications.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-lg font-bold text-primary">آخر التنبيهات</h2>
              {state.notifications.slice(0, 10).map((n) => (
                <div
                  key={n.id}
                  className="rounded-xl border border-border bg-card px-4 py-3"
                >
                  <p className="font-bold">{n.title}</p>
                  <p className="text-base text-muted-foreground">{n.body}</p>
                  <p className="text-sm text-muted-foreground/70">
                    {formatDate(n.createdAt)}
                  </p>
                </div>
              ))}
            </section>
          )}
        </TabsContent>

        <TabsContent value="new" className="pt-4">
          <NewShiftForm
            onCreated={async (code) => {
              setNewCode(code)
              await refresh()
            }}
          />
        </TabsContent>

        <TabsContent value="accounts" className="space-y-4 pt-4">
          <p className="text-base text-muted-foreground">
            ضيف المستثمر أو صاحب اللوري أو صاحب الخط برقم تلفونه — حتى لو لسه
            ما سجل. أول ما يدخل برقمه بيلقاك في حسابه. مبالغهم تكتبها من تبويب
            الأرشيف بعد نهاية كل وردية.
          </p>
          <AddPartnerForm onAdded={refresh} />
          {state.stakeholders.length === 0 ? (
            <p className="text-center text-lg text-muted-foreground py-6">
              ما فيه شركاء بعد
            </p>
          ) : (
            state.stakeholders.map((s) => (
              <div
                key={s.id}
                className="rounded-xl border border-border bg-card px-4 py-3 space-y-1"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="text-lg font-bold truncate">
                    {s.label ?? STAKEHOLDER_LABELS[s.type]}
                  </span>
                  <Badge variant="secondary" className="shrink-0 text-base">
                    {STAKEHOLDER_LABELS[s.type]}
                  </Badge>
                </div>
                <div className="flex items-center justify-between gap-3 text-base text-muted-foreground">
                  <span dir="ltr">{s.phone ?? ''}</span>
                  <span>
                    {s.phone === null
                      ? 'بيدخل بكود'
                      : s.registered
                        ? 'مسجل'
                        : 'لسه ما سجل'}
                  </span>
                </div>
              </div>
            ))
          )}
        </TabsContent>

        <TabsContent value="archive" className="space-y-4 pt-4">
          <ArchiveList
            stakeholders={state.stakeholders}
            token={token.current}
            onChanged={refresh}
          />
        </TabsContent>
      </Tabs>

      {/* End-shift dialog */}
      <Dialog open={endOpen} onOpenChange={setEndOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-2xl">انتهت الوردية</DialogTitle>
            <DialogDescription>
              ظوطت؟ ولا جابت قروش؟ المبلغ واحد لكل العمال.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <Button
              variant="destructive"
              className="w-full h-16 text-2xl font-black"
              onClick={async () => {
                if (!shift) return
                const ok = await action({
                  action: 'end-shift',
                  shiftId: shift.id,
                  outcome: 'nothing',
                })
                if (ok) {
                  setEndOpen(false)
                  toast.success('تم — تنبيه «ظوطت» وصل للكل')
                }
              }}
            >
              ظوطت — ما جابت حاجة
            </Button>
            <div className="flex gap-2">
              <Input
                type="number"
                inputMode="decimal"
                min="0"
                placeholder="مبلغ الفرد (قروش)"
                value={endAmount}
                onChange={(e) => setEndAmount(e.target.value)}
                className="h-14 text-xl text-center"
              />
              <Button
                className="h-14 px-6 text-xl font-bold shrink-0"
                onClick={async () => {
                  if (!shift) return
                  const amount = Number(endAmount)
                  if (!endAmount || Number.isNaN(amount) || amount <= 0) {
                    toast.error('اكتب مبلغ صحيح')
                    return
                  }
                  const ok = await action({
                    action: 'end-shift',
                    shiftId: shift.id,
                    outcome: 'amount',
                    amount,
                  })
                  if (ok) {
                    setEndOpen(false)
                    toast.success('تم — كل عامل وصل تنبيه بمبلغه')
                  }
                }}
              >
                خلّص
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Burn dialog */}
      <Dialog
        open={burnWorker !== null}
        onOpenChange={(open) => !open && setBurnWorker(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-2xl">
              حرقة — {burnWorker ? displayName(burnWorker) : ''}
            </DialogTitle>
            <DialogDescription>
              اختار المرحلة اللي تغيب فيها. دوس على المرحلة مرة ثانية بشيلها.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            {STAGES.map((s) => {
              const marked =
                burnWorker && shift
                  ? shift.absences.some(
                      (a) => a.workerId === burnWorker.id && a.stage === s.id,
                    )
                  : false
              return (
                <Button
                  key={s.id}
                  variant={marked ? 'destructive' : 'secondary'}
                  className="h-16 text-xl font-bold"
                  onClick={async () => {
                    if (!burnWorker || !shift) return
                    if (marked) {
                      setRemoveBurn({
                        worker: burnWorker,
                        stageId: s.id,
                        stageLabel: s.label,
                      })
                      return
                    }
                    const ok = await action({
                      action: 'absence',
                      shiftId: shift.id,
                      workerId: burnWorker.id,
                      stage: s.id,
                    })
                    if (ok) toast(`انحطت X في ${s.label}`)
                  }}
                >
                  {marked ? <X className="ml-1 h-5 w-5" /> : null}
                  {s.label}
                </Button>
              )
            })}
          </div>
        </DialogContent>
      </Dialog>

      {/* New shift code dialog */}
      <Dialog
        open={newCode !== null}
        onOpenChange={(open) => !open && setNewCode(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-2xl">انبدأت الوردية</DialogTitle>
            <DialogDescription>
              هذا كود الوردية — وزّعه على العمال
            </DialogDescription>
          </DialogHeader>
          <p
            className="text-5xl font-black text-center tracking-[0.2em] text-primary"
            dir="ltr"
          >
            {newCode}
          </p>
          {newCode && <ShiftCodeActions code={newCode} />}
        </DialogContent>
      </Dialog>

      {/* Confirm before removing a burn mark */}
      <AlertDialog
        open={removeBurn !== null}
        onOpenChange={(open) => !open && setRemoveBurn(null)}
      >
        <AlertDialogContent className="rounded-2xl">
          <AlertDialogHeader className="text-right sm:text-right">
            <AlertDialogTitle className="text-2xl">
              تشيل الحرقة؟
            </AlertDialogTitle>
            <AlertDialogDescription className="text-lg">
              {removeBurn
                ? `حرقة ${displayName(removeBurn.worker)} في ${removeBurn.stageLabel} بتتمسح.`
                : ''}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-3 sm:space-x-0">
            <AlertDialogCancel className="h-14 text-xl font-bold">
              لا، خليها
            </AlertDialogCancel>
            <AlertDialogAction
              className="h-14 text-xl font-bold bg-destructive text-white hover:bg-destructive/90"
              onClick={async () => {
                if (!removeBurn || !shift) return
                const ok = await action({
                  action: 'absence',
                  shiftId: shift.id,
                  workerId: removeBurn.worker.id,
                  stage: removeBurn.stageId,
                })
                if (ok) toast('شلت الحرقة')
              }}
            >
              أيوه، شيلها
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

    </div>
  )
}

/** Shown to a foreman who has no name yet: workers and partners find him by it. */
function ForemanNameForm({
  onSave,
}: {
  onSave: (name: string) => Promise<boolean>
}) {
  const [name, setName] = useState('')
  return (
    <section className="rounded-2xl border border-primary/40 bg-card p-4 space-y-3">
      <h2 className="text-xl font-bold text-primary">اكتب اسمك</h2>
      <p className="text-base text-muted-foreground">
        العمال والشركاء بيشوفوك بيهو في قوايمهم.
      </p>
      <div className="flex gap-2">
        <Input
          aria-label="اسم رئيس الكلة"
          placeholder="اسمك"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="h-14 text-xl"
        />
        <Button
          className="h-14 px-6 text-xl font-bold shrink-0"
          onClick={async () => {
            if (name.trim().length < 2) {
              toast.error('اكتب اسمك')
              return
            }
            if (await onSave(name.trim())) toast.success('تم حفظ الاسم')
          }}
        >
          حفظ
        </Button>
      </div>
    </section>
  )
}

/** Add a partner by phone, name and type, before or after he registers. */
function AddPartnerForm({ onAdded }: { onAdded: () => Promise<void> }) {
  const [phone, setPhone] = useState('')
  const [name, setName] = useState('')
  const [type, setType] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function add() {
    if (phone.trim().length < 9) {
      toast.error('اكتب رقم التلفون صح')
      return
    }
    if (name.trim().length < 2) {
      toast.error('اكتب اسم الشريك')
      return
    }
    if (!type) {
      toast.error('اختار نوع الشريك')
      return
    }
    setBusy(true)
    try {
      const res = await api<{ registered: boolean }>('/api/foreman', {
        body: {
          action: 'add-partner',
          phone: phone.trim(),
          name: name.trim(),
          type,
        },
      })
      toast.success(
        res.registered
          ? 'تمت الإضافة — ظهرت في حسابه'
          : 'تمت الإضافة — أول ما يسجل برقمه بيلقاك في حسابه',
      )
      setPhone('')
      setName('')
      setType(null)
      await onAdded()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'صار خطأ')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section
      aria-label="إضافة شريك"
      className="rounded-2xl border border-border bg-card p-4 space-y-3"
    >
      <Input
        type="tel"
        inputMode="tel"
        aria-label="رقم تلفون الشريك"
        placeholder="رقم تلفون الشريك"
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        className="h-14 text-xl text-center"
        dir="ltr"
      />
      <Input
        aria-label="اسم الشريك"
        placeholder="اسم الشريك"
        value={name}
        onChange={(e) => setName(e.target.value)}
        className="h-14 text-xl text-center"
      />
      <div role="group" aria-label="نوع الشريك" className="grid grid-cols-3 gap-2">
        {STAKEHOLDER_TYPES.map((t) => (
          <Button
            key={t.id}
            type="button"
            variant={type === t.id ? 'default' : 'secondary'}
            aria-pressed={type === t.id}
            className="h-14 px-1 text-base font-bold whitespace-normal leading-tight"
            onClick={() => setType(t.id)}
          >
            {t.label}
          </Button>
        ))}
      </div>
      <Button
        className="w-full h-14 text-xl font-bold"
        disabled={busy}
        onClick={add}
      >
        {busy ? <Loader2 className="animate-spin" /> : 'إضافة شريك'}
      </Button>
    </section>
  )
}

/** Copy and WhatsApp-share buttons shown next to a shift code. */
function ShiftCodeActions({ code }: { code: string }) {
  const origin = typeof window === 'undefined' ? '' : window.location.origin
  const message = `كود وردية الدهابة: ${code}\nادخل من هنا: ${origin}/worker`
  return (
    <div className="grid grid-cols-2 gap-3">
      <Button
        variant="secondary"
        className="h-14 text-xl font-bold"
        onClick={async () => {
          if (await copyText(code)) toast('تم نسخ الكود')
          else toast.error('ما قدرنا ننسخ — انسخه بيديك')
        }}
      >
        <Copy className="h-6 w-6" /> نسخ
      </Button>
      <Button asChild className="h-14 text-xl font-bold">
        <a
          href={`https://wa.me/?text=${encodeURIComponent(message)}`}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="شارك الكود في واتساب"
        >
          <MessageCircle className="h-6 w-6" /> واتساب
        </a>
      </Button>
    </div>
  )
}

function NewShiftForm({
  onCreated,
}: {
  onCreated: (code: string) => Promise<void>
}) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)

  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
  const parsed: ParsedWorker[] = []
  const lineErrors: string[] = []
  lines.forEach((line, i) => {
    const res = parseWorkerLine(line)
    if ('error' in res)
      lineErrors.push(`سطر ${i + 1}: ${res.error} — «${line}»`)
    else parsed.push(res)
  })
  const warnings = findDuplicateWarnings(parsed)

  async function create() {
    if (parsed.length === 0) {
      toast.error('لازم عامل واحد على الأقل')
      return
    }
    setBusy(true)
    try {
      const res = await api<{ code: string }>('/api/foreman', {
        body: { action: 'create-shift', workers: parsed },
      })
      toast.success('انبدأت الوردية')
      setText('')
      await onCreated(res.code)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'صار خطأ')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-border bg-card p-4 text-base text-muted-foreground space-y-1">
        <p>الصق قائمة العمال — سطر لكل عامل:</p>
        <p dir="ltr" className="font-mono">
          اسم - لقب - فريق - رقم التلفون
        </p>
        <p>
          الفريق يكون: دوام، قطر، ردخ، طباخ، تفجير. اللقب ورقم التلفون اختياريين —
          العامل الما في القائمة بيضيف نفسه بكود الوردية.
        </p>
      </div>
      <Textarea
        dir="rtl"
        rows={8}
        placeholder={'أحمد - أبو شارة - قطر - 0912345678\nسالم - طباخ - 0923456789\nمنصور - ردخ - 0934567890'}
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="text-lg"
      />
      {lineErrors.map((e) => (
        <p key={e} className="text-base text-destructive">
          {e}
        </p>
      ))}
      {warnings.map((w) => (
        <p key={w} className="text-base text-destructive font-bold">
          تنبيه: {w}
        </p>
      ))}
      {parsed.length > 0 && (
        <div className="space-y-2">
          <p className="text-base font-bold text-muted-foreground">
            {parsed.length} عامل — راجع قبل ما تثبت:
          </p>
          {parsed.map((w, i) => (
            <div
              key={i}
              className="flex items-center justify-between rounded-xl border border-border bg-card px-4 py-2.5"
            >
              <span className="font-bold">{displayName(w)}</span>
              <Badge variant="secondary">{TEAM_LABELS[w.team]}</Badge>
            </div>
          ))}
        </div>
      )}
      <Button
        size="lg"
        className="w-full h-16 text-xl font-bold"
        onClick={create}
        disabled={busy}
      >
        {busy ? <Loader2 className="animate-spin" /> : 'ابدأ الوردية'}
      </Button>
    </div>
  )
}

function ArchiveList({
  stakeholders,
  token,
  onChanged,
}: {
  stakeholders: { id: number; type: string; label: string | null }[]
  token: string | null
  onChanged: () => Promise<void>
}) {
  const [shifts, setShifts] = useState<ArchiveShift[] | null>(null)
  const [openId, setOpenId] = useState<number | null>(null)
  const [amounts, setAmounts] = useState<Record<string, string>>({})

  useEffect(() => {
    api<{ shifts: ArchiveShift[] }>('/api/archive', {
      token: token ?? undefined,
    })
      .then((res) => setShifts(res.shifts))
      .catch(() => setShifts([]))
  }, [token])

  if (shifts === null)
    return (
      <Loader2 className="animate-spin h-8 w-8 mx-auto text-muted-foreground" />
    )
  if (shifts.length === 0)
    return (
      <p className="text-center text-muted-foreground py-8">
        الأرشيف فاضي — ما فيه ورديات بعد
      </p>
    )

  return (
    <div className="space-y-3">
      {shifts.map((s) => (
        <div
          key={s.id}
          className="rounded-2xl border border-border bg-card overflow-hidden"
        >
          <button
            type="button"
            className="w-full text-right px-4 py-4"
            onClick={() => setOpenId(openId === s.id ? null : s.id)}
          >
            <div className="flex items-center justify-between">
              <span className="font-black text-lg text-primary" dir="ltr">
                {s.code}
              </span>
              <Badge variant={s.status === 'active' ? 'default' : 'secondary'}>
                {s.status === 'active' ? 'نشطة' : 'انتهت'}
              </Badge>
            </div>
            <p className="text-base text-muted-foreground mt-1">
              {s.status === 'ended'
                ? s.outcome === 'nothing'
                  ? 'ظوطت — ما جابت حاجة'
                  : `الفرد: ${formatAmount(s.amount ?? '')} قروش`
                : 'شغالة الحين'}
              {' · '}
              {s.workerCount} عامل · {s.burnCount} حرقة ·{' '}
              {formatDate(s.endedAt ?? s.createdAt)}
            </p>
          </button>

          {openId === s.id && (
            <div className="border-t border-border px-4 py-4 space-y-3">
              <p className="font-bold text-primary">حسابات الشركاء</p>
              {stakeholders.length === 0 && (
                <p className="text-base text-muted-foreground">
                  ما فيه شركاء — ضيفهم من تبويب «الشركاء»
                </p>
              )}
              {stakeholders.map((st) => {
                const existing = s.payouts.find(
                  (p) => p.stakeholderId === st.id,
                )
                const key = `${s.id}-${st.id}`
                return (
                  <div key={st.id} className="space-y-2">
                    <p className="text-base font-bold">
                      {STAKEHOLDER_LABELS[st.type]}
                      {st.label ? ` — ${st.label}` : ''}
                      {existing && (
                        <span className="text-muted-foreground font-normal">
                          {' '}
                          (مسجّل:{' '}
                          {existing.outcome === 'nothing'
                            ? 'ظوطت'
                            : `${formatAmount(existing.amount ?? '')} قروش`}
                          )
                        </span>
                      )}
                    </p>
                    <div className="flex gap-2">
                      <Input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        placeholder="المبلغ"
                        value={amounts[key] ?? ''}
                        onChange={(e) =>
                          setAmounts({ ...amounts, [key]: e.target.value })
                        }
                        className="h-14 text-xl"
                      />
                      <Button
                        variant="secondary"
                        className="h-14 px-5 shrink-0 text-lg font-bold"
                        onClick={async () => {
                          const amount = Number(amounts[key])
                          if (
                            !amounts[key] ||
                            Number.isNaN(amount) ||
                            amount <= 0
                          ) {
                            toast.error('اكتب مبلغ صحيح')
                            return
                          }
                          try {
                            await api('/api/foreman', {
                              body: {
                                action: 'set-payout',
                                shiftId: s.id,
                                stakeholderId: st.id,
                                outcome: 'amount',
                                amount,
                              },
                              token,
                            })
                            toast.success('تم — وصل تنبيه لصاحب الحق')
                            await onChanged()
                          } catch (err) {
                            toast.error(
                              err instanceof Error ? err.message : 'صار خطأ',
                            )
                          }
                        }}
                      >
                        سجّل
                      </Button>
                      <Button
                        variant="ghost"
                        className="h-14 px-4 shrink-0 text-lg"
                        onClick={async () => {
                          try {
                            await api('/api/foreman', {
                              body: {
                                action: 'set-payout',
                                shiftId: s.id,
                                stakeholderId: st.id,
                                outcome: 'nothing',
                              },
                              token,
                            })
                            toast.success('انحطت ظوطت له')
                            await onChanged()
                          } catch (err) {
                            toast.error(
                              err instanceof Error ? err.message : 'صار خطأ',
                            )
                          }
                        }}
                      >
                        ظوطت
                      </Button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
