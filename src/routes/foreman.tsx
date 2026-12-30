import { useEffect, useState } from 'react'
import { Link, useNavigate, createFileRoute } from '@tanstack/react-router'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PasswordInput } from '@/components/password-input'
import { api, enablePush, loadSession, saveSession } from '@/lib/client'
import { FOREMAN_MIN_PASSWORD } from '@/lib/credentials'

export const Route = createFileRoute('/foreman')({
  head: () => ({
    meta: [
      { title: 'رئيس الكلة — وردية الدهابة' },
      {
        name: 'description',
        content: 'دخول رئيس الكلة برقم التلفون وكلمة السر لتشغيل الوردية.',
      },
      { property: 'og:title', content: 'رئيس الكلة — وردية الدهابة' },
      {
        property: 'og:description',
        content: 'دخول رئيس الكلة برقم التلفون وكلمة السر لتشغيل الوردية.',
      },
      { property: 'og:type', content: 'website' },
      { name: 'twitter:card', content: 'summary' },
    ],
  }),
  component: ForemanEntry,
})

function ForemanEntry() {
  const navigate = useNavigate()
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [phone, setPhone] = useState('')
  const [pin, setPin] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)

  // Already signed in on this phone: go straight to the dashboard.
  useEffect(() => {
    if (loadSession()?.role === 'foreman') navigate({ to: '/foreman-app' })
  }, [navigate])

  async function submit() {
    if (phone.trim().length < 9) {
      toast.error('اكتب رقم التلفون صح')
      return
    }
    if (mode === 'register' && name.trim().length < 2) {
      toast.error('اكتب اسمك')
      return
    }
    if (mode === 'register' && pin.length < FOREMAN_MIN_PASSWORD) {
      toast.error(`كلمة السر لازم تكون ${FOREMAN_MIN_PASSWORD} خانة على الأقل`)
      return
    }
    if (mode === 'login' && pin.length < 1) {
      toast.error('اكتب كلمة السر')
      return
    }
    setBusy(true)
    try {
      const res = await api<{ token: string; role: 'foreman' }>('/api/auth', {
        body:
          mode === 'register'
            ? {
                action: 'foreman-register',
                phone: phone.trim(),
                name: name.trim(),
                pin,
              }
            : { action: 'foreman-login', phone: phone.trim(), pin },
      })
      saveSession({ token: res.token, role: 'foreman' })
      const push = await enablePush(res.token)
      if (push.ok) toast.success('التنبيهات مفعّلة — توصلك حتى والتطبيق مقفول')
      navigate({ to: '/foreman-app' })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'صار خطأ')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-dvh flex flex-col items-center justify-center px-4 gap-8">
      <div className="text-center space-y-2">
        <h1 className="text-4xl font-black text-primary">رئيس الكلة</h1>
        <p className="text-muted-foreground">
          {mode === 'login'
            ? 'ادخل برقم تلفونك وكلمة السر'
            : 'سجّل حساب جديد برقم تلفونك وكلمة سر تختارها'}
        </p>
      </div>
      <div className="w-full max-w-sm space-y-4">
        {mode === 'register' && (
          <Input
            aria-label="الاسم"
            placeholder="اسمك — بيظهر للعمال والشركاء"
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="h-16 text-xl text-center"
          />
        )}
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
          autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          aria-label="كلمة السر"
          placeholder={
            mode === 'login'
              ? 'كلمة السر'
              : `كلمة السر (${FOREMAN_MIN_PASSWORD} خانة على الأقل)`
          }
          value={pin}
          onChange={(e) => setPin(e.target.value)}
          className="h-16 text-xl text-center"
          onKeyDown={(e) => e.key === 'Enter' && submit()}
        />
        <Button
          onClick={submit}
          disabled={busy}
          className="w-full h-16 text-2xl font-bold"
        >
          {busy ? (
            <Loader2 className="animate-spin" />
          ) : mode === 'login' ? (
            'دخول'
          ) : (
            'تسجيل'
          )}
        </Button>
        <button
          type="button"
          onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
          className="block w-full py-3 text-lg font-bold text-center text-primary hover:underline"
        >
          {mode === 'login' ? 'أول مرة؟ سجّل حساب جديد' : 'عندي حساب — دخول'}
        </button>
        <Link
          to="/"
          className="block py-3 text-lg text-center text-muted-foreground hover:text-primary"
        >
          رجوع
        </Link>
      </div>
    </div>
  )
}
