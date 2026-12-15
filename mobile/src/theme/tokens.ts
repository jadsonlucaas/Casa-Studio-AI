/**
 * Design tokens do Casa Studio AI (mobile).
 * Paleta derivada da aplicação web (src/index.css): verde-petróleo como cor de destaque,
 * superfícies neutras e cores semânticas da fidelidade (existente / planejado / provisório).
 */
export const palette = {
  teal700: '#0F766E',
  teal600: '#0D9488',
  teal400: '#2DD4BF',
  teal50: '#E6F4F2',
  blue600: '#2563EB',
  amber600: '#D97706',
  green700: '#15803D',
  red600: '#DC2626',
  violet600: '#7C3AED',
  pink600: '#DB2777',
} as const

export interface ColorScheme {
  bg: string
  surface: string
  surfaceAlt: string
  surfaceRaised: string
  border: string
  borderStrong: string
  text: string
  textMuted: string
  textSubtle: string
  accent: string
  accentFg: string
  accentSoft: string
  canvas: string
  grid: string
  gridMajor: string
  danger: string
  dangerSoft: string
  planned: string
  plannedSoft: string
  provisional: string
  provisionalSoft: string
  existing: string
  existingSoft: string
  proposal: string
  overlay: string
  wall: string
  wallPartition: string
  dimension: string
  measure: string
  guide: string
  selection: string
  ink: string
}

export const lightColors: ColorScheme = {
  bg: '#EEF0F2',
  surface: '#FFFFFF',
  surfaceAlt: '#F6F7F8',
  surfaceRaised: '#FFFFFF',
  border: '#DFE2E6',
  borderStrong: '#C7CCD2',
  text: '#1D232A',
  textMuted: '#66707C',
  textSubtle: '#8A939D',
  accent: palette.teal700,
  accentFg: '#FFFFFF',
  accentSoft: palette.teal50,
  canvas: '#FBFBFA',
  grid: '#ECEDEB',
  gridMajor: '#DADCD8',
  danger: palette.red600,
  dangerSoft: '#FDECEC',
  planned: palette.blue600,
  plannedSoft: '#E8EFFD',
  provisional: palette.amber600,
  provisionalSoft: '#FCF1E3',
  existing: palette.green700,
  existingSoft: '#E7F4EC',
  proposal: palette.violet600,
  overlay: 'rgba(15,18,21,0.45)',
  wall: '#4B5563',
  wallPartition: '#6B7280',
  dimension: '#B91C1C',
  measure: palette.violet600,
  guide: palette.pink600,
  selection: palette.teal600,
  ink: '#1F2937',
}

export const darkColors: ColorScheme = {
  bg: '#0F1215',
  surface: '#171B1F',
  surfaceAlt: '#1E2328',
  surfaceRaised: '#222830',
  border: '#2B3138',
  borderStrong: '#3A424B',
  text: '#E6E9EC',
  textMuted: '#9099A3',
  textSubtle: '#6E7782',
  accent: palette.teal400,
  accentFg: '#062320',
  accentSoft: '#0F2E2B',
  canvas: '#12161A',
  grid: '#1B2025',
  gridMajor: '#252B31',
  danger: '#F87171',
  dangerSoft: '#3A1D1D',
  planned: '#60A5FA',
  plannedSoft: '#172338',
  provisional: '#FBBF24',
  provisionalSoft: '#33270F',
  existing: '#4ADE80',
  existingSoft: '#13291B',
  proposal: '#A78BFA',
  overlay: 'rgba(0,0,0,0.6)',
  wall: '#9CA3AF',
  wallPartition: '#7B8490',
  dimension: '#F87171',
  measure: '#A78BFA',
  guide: '#F472B6',
  selection: palette.teal400,
  ink: '#E5E7EB',
}

/** Espaçamentos em múltiplos de 4 pt. */
export const space = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32 } as const

export const radius = { sm: 6, md: 10, lg: 14, xl: 20, pill: 999 } as const

/** Escala tipográfica (fonte do sistema: SF Pro no iOS, Roboto no Android). */
export const type = {
  caption: { fontSize: 12, lineHeight: 16 },
  footnote: { fontSize: 13, lineHeight: 18 },
  body: { fontSize: 15, lineHeight: 21 },
  bodyStrong: { fontSize: 15, lineHeight: 21, fontWeight: '600' as const },
  label: { fontSize: 13, lineHeight: 17, fontWeight: '500' as const },
  overline: { fontSize: 11, lineHeight: 14, fontWeight: '700' as const, letterSpacing: 0.6 },
  title: { fontSize: 17, lineHeight: 22, fontWeight: '600' as const },
  headline: { fontSize: 22, lineHeight: 28, fontWeight: '700' as const },
  display: { fontSize: 28, lineHeight: 34, fontWeight: '700' as const },
} as const

/** Área mínima de toque recomendada (Apple HIG 44 pt / Material 48 dp). */
export const HIT = 44

/** Larguras de referência para layouts adaptativos. */
export const breakpoints = { tablet: 768, wide: 1100 } as const

export const elevation = {
  sm: { shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  md: { shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 4 },
} as const
