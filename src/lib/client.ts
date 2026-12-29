// 'partner' signs in by phone; 'stakeholder' is the older sign-in by a generated code.
export type Role = 'foreman' | 'worker' | 'stakeholder' | 'partner'

// The real session lives in an httpOnly cookie the browser sends by itself.
// `token` is only a marker kept so the screens know which role is signed in.
export type Session = {
  token: string
  role: Role
}

const SESSION_KEY = 'wardiya_session'
const DEVICE_KEY = 'wardiya_device'

export function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Session
    return parsed && parsed.token && parsed.role ? parsed : null
  } catch {
    return null
  }
}

export function saveSession(session: Session): void {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session))
}

export function clearSession(): void {
  localStorage.removeItem(SESSION_KEY)
  // End the server session too; ignore failures (already signed out, offline).
  void fetch('/api/auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify({ action: 'logout' }),
  }).catch(() => {})
}

export function getDeviceId(): string {
  let id = localStorage.getItem(DEVICE_KEY)
  if (!id) {
    id = 'dev-' + Math.random().toString(36).slice(2) + Date.now().toString(36)
    localStorage.setItem(DEVICE_KEY, id)
  }
  return id
}

export async function api<T>(
  path: string,
  options: {
    method?: string | undefined
    body?: unknown
    token?: string | null | undefined
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {}
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'
  const res = await fetch(path, {
    credentials: 'same-origin',
    method: options.method ?? (options.body !== undefined ? 'POST' : 'GET'),
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : null,
  })
  const data = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (!res.ok) {
    throw new Error(data.error || 'صار خطأ — جرّب مرة ثانية')
  }
  return data
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  const output = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i)
  return output
}

/** Ask notification permission, subscribe to push, and store the subscription server-side. */
export async function enablePush(
  token: string,
): Promise<{ ok: boolean; error?: string }> {
  try {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      return { ok: false, error: 'المتصفح ما يدعم التنبيهات' }
    }
    if (typeof Notification === 'undefined') {
      return { ok: false, error: 'المتصفح ما يدعم التنبيهات' }
    }
    const permission = await Notification.requestPermission()
    if (permission !== 'granted') {
      return { ok: false, error: 'التنبيهات مقفولة من إعدادات الجهاز' }
    }
    const reg = await navigator.serviceWorker.register('/sw.js')
    await navigator.serviceWorker.ready
    const { publicKey } = await api<{ publicKey: string }>('/api/push')
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
    })
    await api('/api/push', { body: sub.toJSON(), token })
    return { ok: true }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'تعذر تفعيل التنبيهات',
    }
  }
}

/** Re-register an existing subscription with the current session identity. */
export async function syncPush(token: string): Promise<void> {
  try {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return
    if (
      typeof Notification === 'undefined' ||
      Notification.permission !== 'granted'
    )
      return
    const reg = await navigator.serviceWorker.getRegistration()
    if (!reg) return
    const sub = await reg.pushManager.getSubscription()
    if (!sub) return
    await api('/api/push', { body: sub.toJSON(), token })
  } catch {
    // ignore
  }
}

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return ''
  const d = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(d.getTime())) return ''
  return (
    d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' }) +
    ' — ' +
    d.toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' })
  )
}

/** Copy text; falls back to a hidden field where the clipboard API is blocked. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // fall through
  }
  try {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    area.remove()
    return ok
  } catch {
    return false
  }
}
