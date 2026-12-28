import { useState, type ComponentProps } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

/** Password field with a show/hide eye button. */
export function PasswordInput({
  className,
  ...props
}: Omit<ComponentProps<'input'>, 'type'>) {
  const [shown, setShown] = useState(false)
  return (
    <div className="relative">
      <Input
        {...props}
        type={shown ? 'text' : 'password'}
        className={cn('px-16', className)}
      />
      <button
        type="button"
        onClick={() => setShown(!shown)}
        aria-label={shown ? 'اخفي كلمة السر' : 'اظهر كلمة السر'}
        aria-pressed={shown}
        className="absolute end-1 top-1/2 -translate-y-1/2 flex h-14 w-14 items-center justify-center rounded-xl text-muted-foreground hover:text-primary focus-visible:outline-hidden focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {shown ? <EyeOff className="h-7 w-7" /> : <Eye className="h-7 w-7" />}
      </button>
    </div>
  )
}
