import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, createFileRoute } from '@tanstack/react-router'
import { ChevronRight, Loader2, LogOut, Search } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PasswordInput } from '@/components/password-input'
import {
  api,
  clearSession,
  enablePush,
  formatDate,
  loadSession,
  saveSession,
  syncPush,
} from '@/lib/client'
import { WORKER_MIN_PASSWORD } from '@/lib/credentials'
import { STAKEHOLDER_LABELS, foremanMatches, formatAmount } from '@/lib/shared'

export const Route = createFileRoute('/stakeholder')({
  head: () => ({
    meta: [
      { title: 'الشركاء — وردية الدهابة' },
      { name: 'description', content: 'مستثمر، صاحب اللوري، صاحب الخط: ادخل برقم تلفونك وشوف رؤساء الكلة المربوطين بيك.' },
      { property: 'og:title', content: 'الشركاء — وردية الدهابة' },
      { property: 'og:description', content: 'مستثمر، صاحب اللوري، صاحب الخط: ادخل برقم تلفونك وشوف رؤساء الكلة المربوطين بيك.' },
      { property: 'og:type', content: 'website' },
      { name: 'twitter:card', content: 'summary' },
    ],
  }),
  component: StakeholderPage,
})

type Payout = {
  shiftId: number
  outcome: string
  amount: string | null
  paidAt: string | null
  code: string
  shiftCreatedAt: string | null
  shiftEndedAt: string | null
  shiftStatus: string
}

type StakeholderState = {
  role: 'stakeholder'
  me: { id: number; type: string; label: string | null }
  foreman?: { name: string | null; phone: string } | null
  payouts: Payout[]
  notifications: {
    id: number
    title: string
    body: string
    createdAt: string | null
  }[]
}

type PartnerLink = {
  id: number
  type: string
  label: string | null
  foremanName: string | null
  foremanPhone: string
}

type PartnerList = {
  role: 'partner'
  view: 'list'
  phone: string | null
  links: PartnerLink[]
}

function StakeholderPage() {
  const navigate = useNavigate()
  // 'partner' signs in by phone and sees his foremen; 'code' is the older sign-in by a code.
  const [phase, setPhase] = useState<'loading' | 'login' | 'partner' | 'code'>(
    'loading',
  )
  const [openLink, setOpenLink] = useState<number | null>(null)

  useEffect(() => {
    const session = loadSession()
    if (session && session.role === 'partner') {
      syncPush(session.token)
      setPhase('partner')
    } else if (session && session.role === 'stakeholder') {
      syncPush(session.token)
      setPhase('code')
    } else {
      setPhase('login')
    }
  }, [])

  const loggedOut = useCallback(() => {
    setOpenLink(null)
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
      <StakeholderLogin
        onDone={(role) => setPhase(role === 'partner' ? 'partner' : 'code')}
        onBack={() => navigate({ to: '/' })}
      />
    )
  if (phase === 'code')
    return <StakeholderMain path="/api/state" onLoggedOut={loggedOut} />
  if (openLink !== null)
    return (
      <StakeholderMain
        key={openLink}
        path={`/api/state?partner=${openLink}`}
        onBack={() => setOpenLink(null)}
        onLoggedOut={loggedOut}
      />
    )
  return <PartnerForemen onOpen={setOpenLink} onLoggedOut={loggedOut} />
}

function StakeholderLogin({
  onDone,
  onBack,
}: {
  onDone: (role: 'partner' | 'stakeholder') => void
  onBack: () => void
}) {
  const [mode, setMode] = useState<'phone' | 'code'>('phone')
  const [phone, setPhone] = useState('')
  const [pin, setPin] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit() {
    if (mode === 'code' && code.trim().length < 4) {
      toast.error('ادخل الكود السري اللي عطاك ياها رئيس الكلة')
      return
    }
    if (mode === 'phone' && phone.trim().length < 9) {
      toast.error('اكتب رقم التلفون صح')
      return
    }
    if (mode === 'phone' && pin.length < WORKER_MIN_PASSWORD) {
      toast.error(`كلمة السر لازم تكون ${WORKER_MIN_PASSWORD} خانات على الأقل`)
      return
    }
    setBusy(true)
    try {
      const role = mode === 'phone' ? 'partner' : 'stakeholder'
      const res = await api<{ token: string }>('/api/auth', {
        body:
          mode === 'phone'
            ? { action: 'partner-login', phone: phone.trim(), pin }
            : { action: 'stakeholder-login', code: code.trim() },
      })
      saveSession({ token: res.token, role })
      const push = await enablePush(res.token)
      if (push.ok) toast.success('التنبيهات مفعّلة — توصلك حتى والتطبيق مقفول')
      onDone(role)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'صار خطأ')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-dvh flex flex-col items-center justify-center px-4 gap-8">
      <div className="text-center space-y-2">
        <h1 className="text-4xl font-black text-primary">الشركاء</h1>
        <p className="text-muted-foreground">
          {mode === 'phone'
            ? 'مستثمر · صاحب اللوري · صاحب الخط — ادخل برقم تلفونك وكلمة السر. أول مرة، كلمة السر اللي تكتبها هي البتبقى حقتك.'
            : 'ادخل بالكود السري اللي أداك ليهو رئيس الكلة'}
        </p>
      </div>
      <div className="w-full max-w-sm space-y-4">
        {mode === 'phone' ? (
          <>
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
          </>
        ) : (
          <Input
            inputMode="numeric"
            autoComplete="one-time-code"
            aria-label="الكود السري"
            placeholder="الكود السري"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            className="h-16 text-2xl text-center tracking-[0.2em]"
            dir="ltr"
            onKeyDown={(e) => e.key === 'Enter' && submit()}
          />
        )}
        <Button
          onClick={submit}
          disabled={busy}
          className="w-full h-16 text-2xl font-bold"
        >
          {busy ? <Loader2 className="animate-spin" /> : 'دخول'}
        </Button>
        <button
          type="button"
          onClick={() => setMode(mode === 'phone' ? 'code' : 'phone')}
          className="block w-full py-3 text-lg font-bold text-center text-primary hover:underline"
        >
          {mode === 'phone'
            ? 'عندي كود قديم من رئيس الكلة'
            : 'دخول برقم التلفون'}
        </button>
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

/** Every foreman linked to this partner, with search by foreman name. */
function PartnerForemen({
  onOpen,
  onLoggedOut,
}: {
  onOpen: (linkId: number) => void
  onLoggedOut: () => void
}) {
  const navigate = useNavigate()
  const [list, setList] = useState<PartnerList | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')

  const refresh = useCallback(async () => {
    try {
      setList(await api<PartnerList>('/api/state'))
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

  if (!list) {
    return (
      <div className="min-h-dvh flex items-center justify-center text-muted-foreground">
        {error ? error : <Loader2 className="animate-spin h-8 w-8" />}
      </div>
    )
  }

  const shown = list.links.filter((l) => foremanMatches(l, query))

  return (
    <div className="min-h-dvh px-4 py-6 max-w-lg mx-auto space-y-5">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-black text-primary">رؤساء الكلة</h1>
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

      {list.links.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border p-8 text-center text-lg text-muted-foreground">
          ما فيه رئيس كلة ضافك بعد — أديه رقم تلفونك عشان يضيفك، وبيظهر هنا
          براهو
        </p>
      ) : (
        <>
          <div className="relative">
            <Search className="pointer-events-none absolute start-4 top-1/2 h-6 w-6 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              aria-label="بحث في رؤساء الكلة"
              placeholder="بحث باسم رئيس الكلة"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="h-14 ps-13 text-xl"
            />
          </div>
          <p className="text-base text-muted-foreground">
            {shown.length} من {list.links.length}
          </p>
          {shown.length === 0 && (
            <p className="py-4 text-center text-lg text-muted-foreground">
              ما لقينا رئيس كلة بهذا الاسم
            </p>
          )}
          <ul className="space-y-3">
            {shown.map((l) => (
              <li key={l.id}>
                <button
                  type="button"
                  onClick={() => onOpen(l.id)}
                  aria-label={`رئيس الكلة ${l.foremanName ?? l.foremanPhone}`}
                  className="block w-full rounded-2xl border border-primary/40 bg-card px-4 py-4 text-right space-y-1 transition-colors duration-200 hover:border-primary hover:bg-accent motion-reduce:transition-none"
                >
                  <span className="flex items-center justify-between gap-3">
                    <span className="text-xl font-bold truncate">
                      {l.foremanName ?? 'رئيس كلة'}
                    </span>
                    <Badge variant="secondary" className="shrink-0 text-base">
                      {STAKEHOLDER_LABELS[l.type] ?? l.type}
                    </Badge>
                  </span>
                  <span
                    className="block text-base text-muted-foreground text-right"
                    dir="ltr"
                  >
                    {l.foremanPhone}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}

function StakeholderMain({
  path,
  onBack,
  onLoggedOut,
}: {
  path: string
  onBack?: () => void
  onLoggedOut: () => void
}) {
  const navigate = useNavigate()
  const tokenRef = useRef<string | null>(null)
  const [state, setState] = useState<StakeholderState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const lastNotifId = useRef(0)
  const firstLoad = useRef(true)

  const refresh = useCallback(async () => {
    try {
      const res = await api<StakeholderState>(path)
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
  }, [onLoggedOut, path])

  useEffect(() => {
    const session = loadSession()
    if (
      !session ||
      (session.role !== 'stakeholder' && session.role !== 'partner')
    ) {
      onLoggedOut()
      return
    }
    tokenRef.current = session.token
    refresh()
    const timer = setInterval(refresh, 5000)
    return () => clearInterval(timer)
  }, [refresh, onLoggedOut])

  if (!state) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center gap-4 px-4 text-lg text-muted-foreground">
        {error ? (
          <>
            <p role="alert">{error}</p>
            {onBack && (
              <Button className="h-14 px-6 text-xl font-bold" onClick={onBack}>
                رجوع للقائمة
              </Button>
            )}
          </>
        ) : (
          <Loader2 className="animate-spin h-8 w-8" />
        )}
      </div>
    )
  }

  const total = state.payouts
    .filter((p) => p.outcome === 'amount')
    .reduce((sum, p) => sum + Number(p.amount ?? 0), 0)

  return (
    <div className="min-h-dvh px-4 py-6 max-w-lg mx-auto space-y-6">
      {onBack && (
        <Button
          variant="secondary"
          className="h-14 px-5 text-xl font-bold"
          onClick={onBack}
        >
          <ChevronRight className="h-6 w-6" /> رؤساء الكلة
        </Button>
      )}
      <header className="flex items-center justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-black text-primary truncate">
            {state.foreman
              ? (state.foreman.name ?? state.foreman.phone)
              : STAKEHOLDER_LABELS[state.me.type]}
          </h1>
          <p className="text-lg text-muted-foreground">
            {state.foreman
              ? `إنت ${STAKEHOLDER_LABELS[state.me.type] ?? state.me.type} عنده`
              : (state.me.label ?? '')}
          </p>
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

      <div className="rounded-2xl border border-primary/40 bg-primary/10 p-5 text-center">
        <p className="text-base text-muted-foreground">مجموع حساباتك</p>
        <p className="text-4xl font-black text-primary">
          {formatAmount(total)}
          <span className="text-lg"> قروش</span>
        </p>
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-primary">أرشيف وردياتك</h2>
        {state.payouts.length === 0 ? (
          <p className="text-center text-muted-foreground py-6">
            ما فيه حسابات بعد — أول ما يسجّل رئيس الكلة حسابك من وردية بتنظهر
            هنا
          </p>
        ) : (
          state.payouts.map((p) => (
            <div
              key={p.shiftId}
              className="rounded-2xl border border-border bg-card px-4 py-4 space-y-1"
            >
              <div className="flex items-center justify-between">
                <span className="font-black text-lg text-primary" dir="ltr">
                  {p.code}
                </span>
                <Badge
                  variant={p.shiftStatus === 'active' ? 'default' : 'secondary'}
                >
                  {p.shiftStatus === 'active' ? 'الوردية شغالة' : 'انتهت'}
                </Badge>
              </div>
              <p className="text-xl font-bold">
                {p.outcome === 'nothing' ? (
                  <span className="text-destructive">ظوطت — ما جابت حاجة</span>
                ) : (
                  <span className="text-primary">
                    نصيبك: {formatAmount(p.amount ?? '')} قروش
                  </span>
                )}
              </p>
              <p className="text-base text-muted-foreground">
                {formatDate(p.paidAt ?? p.shiftCreatedAt)}
              </p>
            </div>
          ))
        )}
      </section>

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
    </div>
  )
}
