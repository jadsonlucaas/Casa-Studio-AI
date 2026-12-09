import type { Unit } from './schema'

export const UNIT_FACTOR: Record<Unit, number> = { m: 1, cm: 100, mm: 1000 }
export const UNIT_DECIMALS: Record<Unit, number> = { m: 2, cm: 1, mm: 0 }
export const UNIT_LABEL: Record<Unit, string> = { m: 'metros', cm: 'centímetros', mm: 'milímetros' }

/** Converte metros para a unidade de exibição. */
export function toUnit(meters: number, unit: Unit): number {
  return meters * UNIT_FACTOR[unit]
}

/** Converte da unidade de exibição para metros. */
export function fromUnit(value: number, unit: Unit): number {
  return value / UNIT_FACTOR[unit]
}

const nf = (decimals: number) =>
  new Intl.NumberFormat('pt-BR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })

/** Formata um comprimento em metros na unidade escolhida, ex.: "3,00 m". */
export function formatLength(meters: number, unit: Unit, withUnit = true): string {
  const v = toUnit(meters, unit)
  const s = nf(UNIT_DECIMALS[unit]).format(Math.abs(v) < 1e-9 ? 0 : v)
  return withUnit ? `${s} ${unit}` : s
}

/** Formata área em m² (sempre em m² para leitura arquitetônica). */
export function formatArea(m2: number): string {
  return `${nf(2).format(m2)} m²`
}

/** Interpreta número digitado em pt-BR ("3,5") ou en ("3.5"). */
export function parseNumber(text: string): number | null {
  const t = text.trim().replace(/\s/g, '')
  if (!t) return null
  const normalized = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t
  const n = Number(normalized)
  return Number.isFinite(n) ? n : null
}

/** Arredonda para 0,1 mm para evitar ruído de ponto flutuante. */
export function roundMeters(v: number): number {
  return Math.round(v * 10000) / 10000
}
