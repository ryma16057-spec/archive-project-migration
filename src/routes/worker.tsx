import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, createFileRoute } from '@tanstack/react-router'
import { ChevronRight, Flame, Loader2, LogOut, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PasswordInput } from '@/components/password-input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  api,
  clearSession,
  enablePush,
  formatDate,
  getDeviceId,
  loadSession,
  saveSession,
  syncPush,
} from '@/lib/client'
import {
  STAGES,
  STAGE_LABELS,
  TEAM_LABELS,
  WORKER_TEAMS,
  displayName,
  formatAmount,
} from '@/lib/shared'

import { WORKER_MIN_PASSWORD } from '@/lib/credentials'

export const Route = createFileRoute('/worker')({
  head: () => ({
    meta: [
      { title: 'عامل — وردية الدهابة' },
      { name: 'description', content: 'ادخل ورديتك بكود الوردية ورقم تلفونك وتابع المراحل والتنبيهات.' },
      { property: 'og:title', content: 'عامل — وردية الدهابة' },
      { property: 'og:description', content: 'ادخل ورديتك بكود الوردية ورقم تلفونك وتابع المراحل والتنبيهات.' },
      { property: 'og:type', content: 'website' },
      { name: 'twitter:card', content: 'summary' },
    ],
  }),
  component: WorkerPage,
})

type WorkerRow = {
  id: number
  name: string
  nickname: string | null
  team: string
}

type WorkerState = {
  role: 'worker'
  me: { id: number; name: string; nickname: string | null; team: string }
  foremanName: string | null
  shift: {
    id: number
    code: string
    status: string
    stage: string
    outcome: string | null
    amount: string | null
    createdAt: string | null
  }
  workers: WorkerRow[]
  myAbsences: string[]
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
  myName: string
  myTeam: string
  myBurns: number
}

type MyShift = {
  shiftId: number
  code: string
  status: string
  stage: string
  outcome: string | null
  amount: string | null
  createdAt: string | null
  endedAt: string | null
  foremanName: string | null
  myName: string
  myNickname: string | null
  team: string
}

type ShiftList = {
  role: 'worker'
  view: 'list'
  phone: string | null
  shifts: MyShift[]
}

function WorkerPage() {
  const navigate = useNavigate()
  const [phase, setPhase] = useState<'loading' | 'login' | 'list'>('loading')
  const [openShift, setOpenShift] = useState<number | null>(null)

  useEffect(() => {
    const session = loadSession()
    if (session && session.role === 'worker') {
      syncPush(session.token)
      setPhase('list')
    } else {
      setPhase('login')
    }
  }, [])

  const loggedOut = useCallback(() => {
    setOpenShift(null)
    setPhase('login')
  }, [])

  if (phase === 'loading') {
    return (
      <div className="min-h-dvh flex items-center justify-center">
        <Loader2 className="animate-spin h-8 w-8 text-muted-foreground" />
      </div>
    )
  }
  if (phase === 'login')
    return (
      <WorkerLogin
        onDone={() => setPhase('list')}
        onBack={() => navigate({ to: '/' })}
      />
    )
  if (openShift !== null)
    return (
      <WorkerMain
        key={openShift}
        shiftId={openShift}
        onBack={() => setOpenShift(null)}
        onLoggedOut={loggedOut}
      />
    )
  return <WorkerShifts onOpen={setOpenShift} onLoggedOut={loggedOut} />
}

/** One account per worker: phone + password. No shift code here. */
function WorkerLogin({
  onDone,
  onBack,
}: {
  onDone: () => void
  onBack: () => void
}) {
  const [phone, setPhone] = useState('')
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit() {
    if (phone.trim().length < 9) {
      toast.error('اكتب رقم التلفون صح')
      return
    }
    if (pin.length < WORKER_MIN_PASSWORD) {
      toast.error(`كلمة السر لازم تكون ${WORKER_MIN_PASSWORD} خانات على الأقل`)
      return
    }
    setBusy(true)
    try {
      const res = await api<{ token: string }>('/api/auth', {
        body: { action: 'worker-login', phone: phone.trim(), pin },
      })
      saveSession({ token: res.token, role: 'worker' })
      const push = await enablePush(res.token)
      if (push.ok) toast.success('التنبيهات مفعّلة — توصلك حتى والتطبيق مقفول')
      else if (push.error) toast(push.error)
      onDone()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'صار خطأ')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-dvh flex flex-col items-center justify-center px-4 gap-8">
      <div className="text-center space-y-2">
        <h1 className="text-4xl font-black text-primary">عامل</h1>
        <p className="text-muted-foreground">
          ادخل برقم تلفونك وكلمة السر. أول مرة، كلمة السر اللي تكتبها هي البتبقى
          حقتك.
        </p>
      </div>
      <div className="w-full max-w-sm space-y-4">
        <Input
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          aria-label="رقم التلفون"
          placeholder="رقم التلفون"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          className="h-16 text-2xl text-center"
          dir="ltr"
          onKeyDown={(e) => e.key === 'Enter' && submit()}
        />
        <PasswordInput
          autoComplete="current-password"
          aria-label="كلمة السر"
          placeholder="كلمة السر (8 خانات على الأقل)"
          value={pin}
          onChange={(e) => setPin(e.target.value)}
          className="h-16 text-xl text-center"
          onKeyDown={(e) => e.key === 'Enter' && submit()}
        />
        <Button
          onClick={() => submit()}
          disabled={busy}
          className="w-full h-16 text-2xl font-bold"
        >
          {busy ? <Loader2 className="animate-spin" /> : 'دخول'}
        </Button>
        <button
          type="button"
          onClick={onBack}
          className="block w-full py-3 text-lg text-center text-muted-foreground hover:text-primary"
        >
          رجوع
        </button>
      </div>
    </div>
  )
}

/** «وردياتي»: every shift this worker is in. */
function WorkerShifts({
  onOpen,
  onLoggedOut,
}: {
  onOpen: (shiftId: number) => void
  onLoggedOut: () => void
}) {
  const navigate = useNavigate()
  const [list, setList] = useState<ShiftList | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)

  const refresh = useCallback(async () => {
    try {
      setList(await api<ShiftList>('/api/state'))
      setError(null)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'خطأ'
      if (message === 'غير مصرح') {
        clearSession()
        onLoggedOut()
        return
      }
      setError(message)
    }
  }, [onLoggedOut])

  useEffect(() => {
    refresh()
    const timer = setInterval(refresh, 10000)
    return () => clearInterval(timer)
  }, [refresh])

  if (adding)
    return (
      <AddShift
        onBack={() => setAdding(false)}
        onJoined={(shiftId) => {
          setAdding(false)
          onOpen(shiftId)
        }}
      />
    )

  if (!list) {
    return (
      <div className="min-h-dvh flex items-center justify-center text-muted-foreground">
        {error ? error : <Loader2 className="animate-spin h-8 w-8" />}
      </div>
    )
  }

  return (
    <div className="min-h-dvh px-4 py-6 max-w-lg mx-auto space-y-5">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-black text-primary">وردياتي</h1>
          {list.phone && (
            <p className="text-base text-muted-foreground text-right" dir="ltr">
              {list.phone}
            </p>
          )}
        </div>
        <Button
          variant="ghost"
          className="h-12 px-4 text-base"
          onClick={() => {
            clearSession()
            onLoggedOut()
            navigate({ to: '/' })
          }}
        >
          <LogOut className="ml-1 h-5 w-5" /> خروج
        </Button>
      </header>

      <Button
        className="w-full h-16 text-2xl font-bold"
        onClick={() => setAdding(true)}
      >
        <Plus className="h-7 w-7" /> إضافة وردية
      </Button>

      {list.shifts.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border p-8 text-center text-lg text-muted-foreground">
          ما عندك ورديات بعد — دوس «إضافة وردية» واكتب الكود اللي أداك ليهو رئيس
          الكلة
        </p>
      ) : (
        <ul className="space-y-3">
          {list.shifts.map((s) => (
            <li key={s.shiftId}>
              <button
                type="button"
                onClick={() => onOpen(s.shiftId)}
                aria-label={`وردية ${s.code}`}
                className="block w-full rounded-2xl border border-primary/40 bg-card px-4 py-4 text-right space-y-2 transition-colors duration-200 hover:border-primary hover:bg-accent motion-reduce:transition-none"
              >
                <span className="flex items-center justify-between gap-3">
                  <span className="text-xl font-bold truncate">
                    {s.foremanName ?? 'رئيس الكلة'}
                  </span>
                  <span
                    className="text-2xl font-black text-primary shrink-0"
                    dir="ltr"
                  >
                    {s.code}
                  </span>
                </span>
                <span className="flex items-center justify-between gap-3">
                  <Badge variant="secondary" className="text-base">
                    {TEAM_LABELS[s.team] ?? s.team}
                  </Badge>
                  <Badge
                    variant={s.status === 'active' ? 'default' : 'secondary'}
                    className="text-base"
                  >
                    {s.status === 'active'
                      ? `شغالة — ${STAGE_LABELS[s.stage] ?? s.stage}`
                      : 'انتهت'}
                  </Badge>
                </span>
                <span className="block text-base text-muted-foreground">
                  {displayName({ name: s.myName, nickname: s.myNickname })}
                  {' · '}
                  {formatDate(s.endedAt ?? s.createdAt)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-primary">أرشيفي</h2>
        <WorkerArchive token={null} />
      </section>
    </div>
  )
}

/** Join a new shift by its code, with a name and category for that shift only. */
function AddShift({
  onBack,
  onJoined,
}: {
  onBack: () => void
  onJoined: (shiftId: number) => void
}) {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  // Set once the code is right and the phone is not on the foreman's list.
  const [needsProfile, setNeedsProfile] = useState(false)
  const [name, setName] = useState('')
  const [nickname, setNickname] = useState('')
  const [team, setTeam] = useState<string | null>(null)

  async function submit(withProfile: boolean) {
    if (code.trim().length < 3) {
      toast.error('ادخل كود الوردية')
      return
    }
    if (withProfile && name.trim().length < 1) {
      toast.error('اكتب اسمك')
      return
    }
    if (withProfile && !team) {
      toast.error('اختار فريقك')
      return
    }
    setBusy(true)
    setProblem(null)
    try {
      const res = await api<
        | { joined: true; shiftId: number; needsProfile?: false }
        | { needsProfile: true }
      >('/api/worker', {
        body: {
          action: 'join-shift',
          code: code.trim(),
          deviceId: getDeviceId(),
          ...(withProfile && team
            ? {
                name: name.trim(),
                team,
                ...(nickname.trim() ? { nickname: nickname.trim() } : {}),
              }
            : {}),
        },
      })
      if (res.needsProfile) {
        setNeedsProfile(true)
        return
      }
      toast.success('دخلت الوردية')
      onJoined(res.shiftId)
    } catch (err) {
      setProblem(err instanceof Error ? err.message : 'صار خطأ')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-dvh flex flex-col items-center justify-center px-4 py-8 gap-6">
      <header className="text-center space-y-2">
        <h1 className="text-3xl font-black text-primary">إضافة وردية</h1>
        <p className="text-muted-foreground">
          {needsProfile
            ? 'اكتب اسمك واختار فريقك في الوردية دي بس'
            : 'اكتب كود الوردية اللي أداك ليهو رئيس الكلة'}
        </p>
      </header>
      <div className="w-full max-w-sm space-y-4">
        <Input
          inputMode="numeric"
          autoComplete="off"
          aria-label="كود الوردية"
          placeholder="كود الوردية"
          value={code}
          onChange={(e) => {
            setCode(e.target.value.replace(/\D/g, ''))
            setNeedsProfile(false)
            setProblem(null)
          }}
          className="h-16 text-3xl text-center tracking-[0.3em]"
          dir="ltr"
          onKeyDown={(e) => e.key === 'Enter' && submit(needsProfile)}
        />
        {needsProfile && (
          <>
            <Input
              aria-label="الاسم"
              placeholder="الاسم"
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-16 text-2xl text-center"
            />
            <Input
              aria-label="اللقب"
              placeholder="اللقب (اختياري)"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              className="h-14 text-xl text-center"
            />
            <div
              role="group"
              aria-label="الفريق"
              className="grid grid-cols-2 gap-2"
            >
              {WORKER_TEAMS.map((t) => (
                <Button
                  key={t.id}
                  type="button"
                  variant={team === t.id ? 'default' : 'secondary'}
                  aria-pressed={team === t.id}
                  className="h-14 text-xl font-bold"
                  onClick={() => setTeam(t.id)}
                >
                  {t.label}
                </Button>
              ))}
            </div>
          </>
        )}
        {problem && (
          <p
            role="alert"
            className="rounded-xl border border-destructive/60 bg-destructive/10 px-4 py-3 text-lg font-bold text-center"
          >
            {problem}
          </p>
        )}
        <Button
          onClick={() => submit(needsProfile)}
          disabled={busy}
          className="w-full h-16 text-2xl font-bold"
        >
          {busy ? (
            <Loader2 className="animate-spin" />
          ) : needsProfile ? (
            'ادخل الوردية'
          ) : (
            'التالي'
          )}
        </Button>
        <button
          type="button"
          onClick={onBack}
          className="block w-full py-3 text-lg text-center text-muted-foreground hover:text-primary"
        >
          رجوع لوردياتي
        </button>
      </div>
    </div>
  )
}

function WorkerMain({
  shiftId,
  onBack,
  onLoggedOut,
}: {
  shiftId: number
  onBack: () => void
  onLoggedOut: () => void
}) {
  const navigate = useNavigate()
  const tokenRef = useRef<string | null>(null)
  const [state, setState] = useState<WorkerState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [qrntBusy, setQrntBusy] = useState(false)
  const lastNotifId = useRef(0)
  const firstLoad = useRef(true)

  const refresh = useCallback(async () => {
    try {
      const res = await api<WorkerState>(`/api/state?shift=${shiftId}`)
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
        onLoggedOut()
        return
      }
      setError(message)
    }
  }, [onLoggedOut, shiftId])

  useEffect(() => {
    const session = loadSession()
    if (!session || session.role !== 'worker') {
      onLoggedOut()
      return
    }
    tokenRef.current = session.token
    refresh()
    const timer = setInterval(refresh, 5000)
    return () => clearInterval(timer)
  }, [refresh, onLoggedOut])

  async function qrnt() {
    setQrntBusy(true)
    try {
      await api('/api/worker', {
        body: { action: 'qrnt', shiftId },
        token: tokenRef.current ?? undefined,
      })
      toast.success('انرسلت القرنة — كل العمال وصلهم التنبيه')
      await refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'صار خطأ')
    } finally {
      setQrntBusy(false)
    }
  }

  async function completeStage() {
    if (!state) return
    try {
      await api('/api/foreman', {
        body: { action: 'complete-stage', shiftId: state.shift.id },
        token: tokenRef.current ?? undefined,
      })
      toast.success('تم — الفريق اللي بعدكم وصلهم تنبيه')
      await refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'صار خطأ')
    }
  }

  if (!state) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center gap-4 px-4 text-lg text-muted-foreground">
        {error ? (
          <>
            <p role="alert">{error}</p>
            <Button className="h-14 px-6 text-xl font-bold" onClick={onBack}>
              رجوع لوردياتي
            </Button>
          </>
        ) : (
          <Loader2 className="animate-spin h-8 w-8" />
        )}
      </div>
    )
  }

  const { me, shift } = state
  const stageIdx = STAGES.findIndex((s) => s.id === shift.stage)
  const currentStage = STAGES[stageIdx]
  const canCompleteStage =
    shift.status === 'active' &&
    currentStage !== undefined &&
    (currentStage.id === 'taabah' || currentStage.id === 'raf'
      ? true
      : me.team === currentStage.id)

  return (
    <div className="min-h-dvh px-4 py-6 max-w-lg mx-auto space-y-6">
      <Button
        variant="secondary"
        className="h-14 px-5 text-xl font-bold"
        onClick={onBack}
      >
        <ChevronRight className="h-6 w-6" /> وردياتي
      </Button>
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-black text-primary">
            {displayName(me)}
          </h1>
          <Badge variant="secondary" className="mt-1">
            {TEAM_LABELS[me.team]}
          </Badge>
        </div>
        <Button
          variant="ghost"
          className="h-12 px-4 text-base"
          onClick={() => {
            clearSession()
            onLoggedOut()
            navigate({ to: '/' })
          }}
        >
          <LogOut className="ml-1 h-5 w-5" /> خروج
        </Button>
      </header>

      <Tabs defaultValue="shift">
        <TabsList className="grid grid-cols-2 h-14 w-full">
          <TabsTrigger value="shift" className="text-base">
            الوردية
          </TabsTrigger>
          <TabsTrigger value="archive" className="text-base">
            أرشيفي
          </TabsTrigger>
        </TabsList>

        <TabsContent value="shift" className="space-y-5 pt-4">
          <div className="rounded-2xl border border-primary/40 bg-card p-5 text-center space-y-1">
            <p className="text-base text-muted-foreground">
              {state.foremanName
                ? `وردية ${state.foremanName}`
                : 'وردية رقم'}
            </p>
            <p
              className="text-4xl font-black tracking-[0.3em] text-primary"
              dir="ltr"
            >
              {shift.code}
            </p>
          </div>

          {shift.status === 'ended' ? (
            <div
              className={
                'rounded-2xl border p-6 text-center space-y-2 ' +
                (shift.outcome === 'nothing'
                  ? 'border-destructive/60 bg-destructive/10'
                  : 'border-primary/60 bg-primary/10')
              }
            >
              <p className="text-xl font-bold text-muted-foreground">
                انتهت الوردية
              </p>
              {shift.outcome === 'nothing' ? (
                <p className="text-4xl font-black text-destructive">ظوطت</p>
              ) : (
                <>
                  <p className="text-xl font-bold text-muted-foreground">
                    نصيبك
                  </p>
                  <p className="text-5xl font-black text-primary">
                    {formatAmount(shift.amount ?? '')}
                    <span className="text-xl"> قروش</span>
                  </p>
                </>
              )}
            </div>
          ) : (
            <>
              <div className="flex flex-wrap gap-2 justify-center">
                {STAGES.map((s, i) => {
                  const done = i < stageIdx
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
              <p className="text-center text-lg font-bold">
                المرحلة الحالية: {STAGE_LABELS[shift.stage]}
              </p>
              {canCompleteStage && (
                <Button
                  size="lg"
                  className="w-full h-16 text-xl font-bold"
                  disabled={shift.stage === 'raf'}
                  onClick={completeStage}
                >
                  {shift.stage === 'raf'
                    ? 'خلص الشغل — بانتظار رئيس الكلة'
                    : `خلصت المرحلة — نبه الفريق اللي بعدنا`}
                </Button>
              )}
            </>
          )}

          {me.team === 'tabbakh' && shift.status === 'active' && (
            <Button
              variant="destructive"
              disabled={qrntBusy}
              onClick={qrnt}
              className="w-full h-32 text-4xl font-black rounded-3xl border-2 border-primary/50 shadow-lg shadow-destructive/20 animate-pulse motion-reduce:animate-none"
            >
              {qrntBusy ? <Loader2 className="animate-spin" /> : 'قرنت'}
            </Button>
          )}

          {state.myAbsences.length > 0 && (
            <div className="flex items-center gap-2 text-destructive font-bold">
              <Flame className="h-5 w-5" />
              حرقاتك هذي الوردية:{' '}
              {state.myAbsences.map((s) => STAGE_LABELS[s] ?? s).join('، ')}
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

        <TabsContent value="archive" className="pt-4">
          <WorkerArchive token={tokenRef.current} />
        </TabsContent>
      </Tabs>
    </div>
  )
}

function WorkerArchive({ token }: { token: string | null }) {
  const [shifts, setShifts] = useState<ArchiveShift[] | null>(null)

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
        ما اشتغلت وردية بعد — أول ما تدخل وردية بتظهر هنا
      </p>
    )

  return (
    <div className="space-y-3">
      {shifts.map((s) => (
        <div
          key={s.id}
          className="rounded-2xl border border-border bg-card px-4 py-4 space-y-1"
        >
          <div className="flex items-center justify-between">
            <span className="font-black text-lg text-primary" dir="ltr">
              {s.code}
            </span>
            <Badge variant={s.status === 'active' ? 'default' : 'secondary'}>
              {s.status === 'active' ? 'شغالة' : 'انتهت'}
            </Badge>
          </div>
          <p className="font-bold">
            {s.status === 'active'
              ? 'داخلة الحين'
              : s.outcome === 'nothing'
                ? 'ظوطت — ما جابت حاجة'
                : `نصيبك: ${formatAmount(s.amount ?? '')} قروش`}
          </p>
          <p className="text-base text-muted-foreground">
            فريقك: {TEAM_LABELS[s.myTeam] ?? s.myTeam}
            {s.myBurns > 0 ? ` · ${s.myBurns} حرقة` : ' · بدون حرقات'}
            {' · '}
            {formatDate(s.endedAt ?? s.createdAt)}
          </p>
        </div>
      ))}
    </div>
  )
}
