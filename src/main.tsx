import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { useProjectStore } from './store/projectStore'
import { useUIStore } from './store/uiStore'

// Inspeção somente-leitura para testes automatizados e depuração (dados locais).
declare global {
  interface Window {
    __CASA__?: { project: () => unknown; selection: () => unknown; canUndo: () => boolean }
  }
}
window.__CASA__ = {
  project: () => useProjectStore.getState().project,
  selection: () => useUIStore.getState().selection,
  canUndo: () => useProjectStore.getState().canUndo(),
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
