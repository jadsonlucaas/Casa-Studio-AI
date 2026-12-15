/**
 * Polyfills mínimos para o domínio compartilhado com a aplicação web (src/domain).
 * O Hermes não oferece `structuredClone` nem `crypto.randomUUID` em todas as versões.
 */
import { randomUUID } from 'expo-crypto'

type GlobalWithPolyfills = typeof globalThis & {
  structuredClone?: <T>(value: T) => T
}

const g = globalThis as GlobalWithPolyfills
const c = (g as unknown as { crypto?: { randomUUID?: () => string } }).crypto

if (typeof g.structuredClone !== 'function') {
  // Os objetos do projeto são dados JSON puros (validados por Zod), então a cópia via JSON é fiel.
  g.structuredClone = <T>(value: T): T => (value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T))
}

if (!c) {
  Object.defineProperty(g, 'crypto', { value: { randomUUID }, configurable: true })
} else if (typeof c.randomUUID !== 'function') {
  try {
    c.randomUUID = randomUUID
  } catch {
    // Objeto crypto não extensível: o domínio usa um identificador alternativo.
  }
}
