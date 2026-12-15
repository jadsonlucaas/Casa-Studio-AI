import { useSyncExternalStore } from 'react'

/** Largura abaixo da qual a interface usa o layout de celular (painéis em folhas e navegação inferior). */
export const MOBILE_QUERY = '(max-width: 767px)'

const mql = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(MOBILE_QUERY) : null)

const subscribe = (cb: () => void) => {
  const m = mql()
  m?.addEventListener('change', cb)
  return () => m?.removeEventListener('change', cb)
}

export const isMobileViewport = () => mql()?.matches ?? false

export function useIsMobile() {
  return useSyncExternalStore(subscribe, isMobileViewport, () => false)
}
