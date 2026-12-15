import { useWindowDimensions } from 'react-native'
import { breakpoints } from '@/theme/tokens'

/**
 * Classes de layout adaptativo. Tablets (iPad e Android ≥ 768 pt de largura) recebem
 * painéis laterais e múltiplas colunas; celulares, navegação hierárquica.
 */
export function useResponsive() {
  const { width, height } = useWindowDimensions()
  const shortest = Math.min(width, height)
  const isTablet = shortest >= 600 && width >= breakpoints.tablet
  return {
    width,
    height,
    isTablet,
    isWide: width >= breakpoints.wide,
    isLandscape: width > height,
    /** Colunas sugeridas para grades (biblioteca, fotos). */
    columns: width >= breakpoints.wide ? 4 : width >= breakpoints.tablet ? 3 : 2,
  }
}
