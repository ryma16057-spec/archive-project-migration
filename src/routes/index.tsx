import { useEffect, useState } from 'react'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { toast } from 'sonner'
import { loadSession } from '@/lib/client'

type InstallPromptEvent = Event & { prompt: () => Promise<void> }

export const Route = createFileRoute('/')({
  head: () => ({
    meta: [
      { title: 'وردية الدهابة — إدارة ورديات المنجم' },
      { name: 'description', content: 'تطبيق إدارة ورديات مناجم الذهب: العمال، المراحل، الحرقات والحسابات — كل واحد يشوف حسابه وورديته.' },
      { property: 'og:title', content: 'وردية الدهابة — إدارة ورديات المنجم' },
      { property: 'og:description', content: 'تطبيق إدارة ورديات مناجم الذهب: العمال، المراحل، الحرقات والحسابات — كل واحد يشوف حسابه وورديته.' },
      { property: 'og:type', content: 'website' },
      { name: 'twitter:card', content: 'summary' },
    ],
  }),
  component: Home,
})

const ROLES = [
  { to: '/worker', label: 'عامل', hint: 'دخول برقم تلفونك — تشوف كل وردياتك' },
  {
    to: '/foreman',
    label: 'رئيس الكلة',
    hint: 'شغّل الوردية وسجّل الحرقات والحسابات',
  },
  {
    to: '/stakeholder',
    label: 'مستثمر',
    hint: 'دخول برقم تلفونك — تشوف رؤساء الكلة المربوطين بيك',
  },
  {
    to: '/stakeholder',
    label: 'صاحب اللوري',
    hint: 'دخول برقم تلفونك — تشوف رؤساء الكلة المربوطين بيك',
  },
  {
    to: '/stakeholder',
    label: 'صاحب الخط',
    hint: 'دخول برقم تلفونك — تشوف رؤساء الكلة المربوطين بيك',
  },
] as const

function Home() {
  const navigate = useNavigate()
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(
    null,
  )

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault()
      setInstallEvent(e as InstallPromptEvent)
    }
    // Remembered sign-in: a foreman or worker reopening the app lands on his screen.
    const session = loadSession()
    if (session?.role === 'foreman') navigate({ to: '/foreman-app' })
    else if (session?.role === 'worker') navigate({ to: '/worker' })
    else if (session?.role === 'partner') navigate({ to: '/stakeholder' })
    window.addEventListener('beforeinstallprompt', handler)
    return () => window.removeEventListener('beforeinstallprompt', handler)
  }, [navigate])

  return (
    <div className="min-h-dvh flex flex-col items-center justify-center px-4 py-10 gap-8">
      <header className="text-center space-y-3">
        <img
          src="/icon-192.png"
          alt=""
          className="mx-auto h-24 w-24 rounded-3xl shadow-lg shadow-primary/20"
        />
        <h1 className="text-5xl font-black tracking-tight text-transparent bg-clip-text bg-linear-to-b from-primary to-chart-2">
          وردية الدهابة
        </h1>
        <p className="text-muted-foreground text-lg">
          إدارة ورديات المنجم — إنت منو؟
        </p>
      </header>

      <main className="w-full max-w-md space-y-4">
        {ROLES.map((role) => (
          <Link
            key={role.label}
            to={role.to}
            className="block w-full rounded-2xl border border-primary/40 bg-card px-6 py-6 text-right transition-colors duration-200 hover:border-primary hover:bg-accent active:scale-[0.99] motion-reduce:transition-none motion-reduce:active:scale-100"
          >
            <span className="block text-2xl font-bold text-primary">
              {role.label}
            </span>
            <span className="block text-base text-muted-foreground mt-1">
              {role.hint}
            </span>
          </Link>
        ))}

        {installEvent && (
          <button
            type="button"
            onClick={() => {
              installEvent.prompt().catch(() => {})
              setInstallEvent(null)
              toast(
                'لو ما ثبت التطبيق، افتح قائمة المتصفح واختار «تثبيت التطبيق»',
              )
            }}
            className="w-full rounded-2xl border border-dashed border-border px-6 py-4 text-lg font-semibold text-muted-foreground hover:text-primary hover:border-primary transition-colors duration-200 motion-reduce:transition-none"
          >
            ثبّت التطبيق على جهازك
          </button>
        )}
      </main>

      <p className="text-sm text-muted-foreground text-center max-w-xs">
        التنبيهات توصلك فورية حتى والتطبيق مقفول — فعّلها أول ما تسجل دخولك
      </p>
    </div>
  )
}
