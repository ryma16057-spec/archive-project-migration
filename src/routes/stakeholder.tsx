import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, createFileRoute } from '@tanstack/react-router'
import { Loader2, LogOut } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  api,
  clearSession,
  enablePush,
  formatDate,
  loadSession,
  saveSession,
  syncPush,
} from '@/lib/client'
import { STAKEHOLDER_LABELS, formatAmount } from '@/lib/shared'

export const Route = createFileRoute('/stakeholder')({
  head: () => ({
    meta: [
      { title: 'أصحاب الحقوق — وردية الدهابة' },
      { name: 'description', content: 'مستثمر، أصحاب الخط، صاحب اللوري: ادخل بكودك السري وشوف حسابك.' },
      { property: 'og:title', content: 'أصحاب الحقوق — وردية الدهابة' },
      { property: 'og:description', content: 'مستثمر، أصحاب الخط، صاحب اللوري: ادخل بكودك السري وشوف حسابك.' },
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
  payouts: Payout[]
  notifications: {
    id: number
    title: string
    body: string
    createdAt: string | null
  }[]
}

function StakeholderPage() {
  const navigate = useNavigate()
  const [phase, setPhase] = useState<'loading' | 'code' | 'main'>('loading')

  useEffect(() => {
    const session = loadSession()
    if (session && session.role === 'stakeholder') {
      syncPush(session.token)
      setPhase('main')
    } else {
      setPhase('code')
    }
  }, [])

  if (phase === 'loading') {
    return (
      <div className="min-h-dvh flex items-center justify-center">
        <Loader2 className="animate-spin h-8 w-8 text-muted-foreground" />
      </div>
    )
  }
  if (phase === 'main')
    return <StakeholderMain onLoggedOut={() => setPhase('code')} />
  return (
    <StakeholderLogin
      onDone={() => setPhase('main')}
      onBack={() => navigate({ to: '/' })}
    />
  )
}

function StakeholderLogin({
  onDone,
  onBack,
}: {
  onDone: () => void
  onBack: () => void
}) {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit() {
    if (code.trim().length < 3) {
      toast.error('ادخل الكود السري اللي عطاك ياها رئيس الكلة')
      return
    }
    setBusy(true)
    try {
      const res = await api<{ token: string }>('/api/auth', {
        body: { action: 'stakeholder-login', code: code.trim() },
      })
      saveSession({ token: res.token, role: 'stakeholder' })
      const push = await enablePush(res.token)
      if (push.ok) toast.success('التنبيهات مفعّلة — توصلك حتى والتطبيق مقفول')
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
        <h1 className="text-4xl font-black text-primary">أصحاب الحقوق</h1>
        <p className="text-muted-foreground">
          مستثمر · أصحاب الخط · صاحب اللوري — ادخل بكودك السري وتشوف حسابك بس
        </p>
      </div>
      <div className="w-full max-w-sm space-y-4">
        <Input
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="الكود السري"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          className="h-16 text-3xl text-center tracking-[0.4em]"
          dir="ltr"
          onKeyDown={(e) => e.key === 'Enter' && submit()}
        />
        <Button
          onClick={submit}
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

function StakeholderMain({ onLoggedOut }: { onLoggedOut: () => void }) {
  const navigate = useNavigate()
  const tokenRef = useRef<string | null>(null)
  const [state, setState] = useState<StakeholderState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const lastNotifId = useRef(0)
  const firstLoad = useRef(true)

  const refresh = useCallback(async () => {
    try {
      const res = await api<StakeholderState>('/api/state', {
        token: tokenRef.current ?? undefined,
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
        onLoggedOut()
        return
      }
      setError(message)
    }
  }, [onLoggedOut])

  useEffect(() => {
    const session = loadSession()
    if (!session || session.role !== 'stakeholder') {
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
      <div className="min-h-dvh flex items-center justify-center text-muted-foreground">
        {error ? error : <Loader2 className="animate-spin h-8 w-8" />}
      </div>
    )
  }

  const total = state.payouts
    .filter((p) => p.outcome === 'amount')
    .reduce((sum, p) => sum + Number(p.amount ?? 0), 0)

  return (
    <div className="min-h-dvh px-4 py-6 max-w-lg mx-auto space-y-6">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-black text-primary">
            {STAKEHOLDER_LABELS[state.me.type]}
          </h1>
          {state.me.label && (
            <p className="text-muted-foreground">{state.me.label}</p>
          )}
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            clearSession()
            onLoggedOut()
            navigate({ to: '/' })
          }}
        >
          <LogOut className="ml-1 h-4 w-4" /> خروج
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
