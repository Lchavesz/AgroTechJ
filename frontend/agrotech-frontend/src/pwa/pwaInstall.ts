import { useCallback, useEffect, useState } from 'react'

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[]
  readonly userChoice: Promise<{
    outcome: 'accepted' | 'dismissed'
    platform: string
  }>
  prompt(): Promise<void>
}

let deferredPrompt: BeforeInstallPromptEvent | null = null
let initialized = false
const listeners = new Set<() => void>()

function notifyListeners(): void {
  listeners.forEach((listener) => listener())
}

export function isRunningStandalone(): boolean {
  if (typeof window === 'undefined') return false
  const nav = window.navigator as Navigator & { standalone?: boolean }
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    nav.standalone === true
  )
}

export function isIosDevice(): boolean {
  if (typeof window === 'undefined') return false
  const ua = window.navigator.userAgent
  const isAppleMobile = /iPad|iPhone|iPod/.test(ua)
  const isIpadOs =
    window.navigator.platform === 'MacIntel' &&
    window.navigator.maxTouchPoints > 1
  return isAppleMobile || isIpadOs
}

/**
 * Registra o Service Worker e captura o evento beforeinstallprompt
 * o mais cedo possível no carregamento da página.
 */
export function initPwa(): void {
  if (initialized || typeof window === 'undefined') {
    return
  }
  initialized = true

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferredPrompt = event as BeforeInstallPromptEvent
    notifyListeners()
  })

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null
    notifyListeners()
  })

  if ('serviceWorker' in navigator) {
    const register = () => {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .catch((err) => {
          console.warn('[PWA] Falha ao registrar Service Worker:', err)
        })
    }

    if (document.readyState === 'complete') {
      register()
    } else {
      window.addEventListener('load', register, { once: true })
    }
  }
}

export interface UsePwaInstallResult {
  canInstall: boolean
  isIosInstallable: boolean
  isStandalone: boolean
  isInstalling: boolean
  bannerDismissed: boolean
  promptInstall: () => Promise<'accepted' | 'dismissed' | 'ios' | 'unavailable'>
  dismissBanner: () => void
}

export function usePwaInstall(): UsePwaInstallResult {
  const [, setTick] = useState(0)
  const [isStandalone, setIsStandalone] = useState<boolean>(() =>
    isRunningStandalone()
  )
  const [isInstalling, setIsInstalling] = useState(false)
  const [bannerDismissed, setBannerDismissed] = useState(false)

  useEffect(() => {
    initPwa()

    const handleChange = () => {
      setIsStandalone(isRunningStandalone())
      setTick((prev) => prev + 1)
    }

    listeners.add(handleChange)

    const mediaQuery = window.matchMedia('(display-mode: standalone)')
    mediaQuery.addEventListener('change', handleChange)

    return () => {
      listeners.delete(handleChange)
      mediaQuery.removeEventListener('change', handleChange)
    }
  }, [])

  const canInstall = !isStandalone && deferredPrompt !== null
  const isIosInstallable = !isStandalone && !canInstall && isIosDevice()

  const promptInstall = useCallback(async () => {
    if (isIosInstallable) {
      return 'ios' as const
    }

    if (!deferredPrompt) {
      return 'unavailable' as const
    }

    try {
      setIsInstalling(true)
      await deferredPrompt.prompt()
      const choice = await deferredPrompt.userChoice
      if (choice.outcome === 'accepted') {
        deferredPrompt = null
      }
      notifyListeners()
      return choice.outcome
    } finally {
      setIsInstalling(false)
    }
  }, [isIosInstallable])

  const dismissBanner = useCallback(() => {
    setBannerDismissed(true)
  }, [])

  return {
    canInstall,
    isIosInstallable,
    isStandalone,
    isInstalling,
    bannerDismissed,
    promptInstall,
    dismissBanner,
  }
}
