import { StrictMode, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { RegistryModule, registryPages } from './registry'
import type { RegistryPage } from './registry'
import './standalone.css'

function readPage(): RegistryPage {
  const hash = window.location.hash.slice(1)
  return registryPages.find((page) => page === hash) ?? 'territories'
}

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

function Standalone() {
  const page = useSyncExternalStore(subscribe, readPage, () => 'territories' as const)
  return <RegistryModule page={page} onPageChange={(next) => { window.location.hash = next }}
    mode={import.meta.env.VITE_REGISTRY_MODE === 'http' ? 'http' : 'mock'} apiBase={import.meta.env.VITE_REGISTRY_API_BASE} />
}

createRoot(document.getElementById('root')!).render(<StrictMode><Standalone /></StrictMode>)
