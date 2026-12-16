import { useState } from 'react'
import type { UsePwaInstallResult } from '../pwa/pwaInstall'

interface InstallPwaButtonProps {
  pwa: UsePwaInstallResult
}

export function InstallPwaButton({ pwa }: InstallPwaButtonProps) {
  const [showIosHint, setShowIosHint] = useState(false)

  if (pwa.isStandalone || (!pwa.canInstall && !pwa.isIosInstallable)) {
    return null
  }

  const handleClick = async () => {
    const result = await pwa.promptInstall()
    if (result === 'ios') {
      setShowIosHint((prev) => !prev)
    }
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={handleClick}
        disabled={pwa.isInstalling}
        className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 transition-colors flex items-center gap-1.5 disabled:opacity-60"
      >
        <svg
          className="w-4 h-4"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5m0 0l5-5m-5 5V3"
          />
        </svg>
        {pwa.isInstalling ? 'Instalando...' : 'Instalar App'}
      </button>

      {showIosHint && (
        <div className="absolute right-0 mt-2 w-72 p-3 rounded-xl bg-slate-800 border border-emerald-500/40 shadow-xl z-50 text-xs text-slate-200 space-y-1.5">
          <div className="flex items-center justify-between font-semibold text-emerald-300">
            <span>Instalar no iPhone / iPad</span>
            <button
              type="button"
              onClick={() => setShowIosHint(false)}
              className="text-slate-400 hover:text-white"
              aria-label="Fechar instruções"
            >
              ✕
            </button>
          </div>
          <p className="text-slate-300 leading-relaxed">
            Toque no ícone <strong>Compartilhar</strong> do Safari e selecione{' '}
            <strong>Adicionar à Tela de Início</strong>.
          </p>
        </div>
      )}
    </div>
  )
}

interface InstallPwaBannerProps {
  pwa: UsePwaInstallResult
}

export function InstallPwaBanner({ pwa }: InstallPwaBannerProps) {
  if (
    pwa.isStandalone ||
    pwa.bannerDismissed ||
    (!pwa.canInstall && !pwa.isIosInstallable)
  ) {
    return null
  }

  return (
    <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-500/15 via-slate-800 to-sky-500/10 border border-emerald-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-lg shadow-black/20">
      <div className="flex items-center gap-3.5">
        <img
          src="/web-app-manifest-192x192.png"
          alt="AgroTech"
          className="w-11 h-11 rounded-xl border border-emerald-500/30 flex-shrink-0"
        />
        <div>
          <h2 className="text-sm font-semibold text-white">
            Instale o AgroTech no seu dispositivo
          </h2>
          {pwa.canInstall ? (
            <p className="text-xs text-slate-300 mt-0.5">
              Acesse o monitoramento e o controle da bomba direto da tela inicial,
              em tela cheia.
            </p>
          ) : (
            <p className="text-xs text-slate-300 mt-0.5">
              No Safari, toque em <strong>Compartilhar</strong> e depois em{' '}
              <strong>Adicionar à Tela de Início</strong>.
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 self-end sm:self-center">
        {pwa.canInstall && (
          <button
            type="button"
            onClick={() => void pwa.promptInstall()}
            disabled={pwa.isInstalling}
            className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs transition-colors disabled:opacity-60"
          >
            {pwa.isInstalling ? 'Abrindo...' : 'Instalar agora'}
          </button>
        )}
        <button
          type="button"
          onClick={pwa.dismissBanner}
          className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 text-xs transition-colors"
        >
          Agora não
        </button>
      </div>
    </div>
  )
}
