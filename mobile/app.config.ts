import type { ConfigContext, ExpoConfig } from 'expo/config'

/**
 * Configuração dinâmica do Expo.
 *
 * APP_VARIANT (definida nos perfis do eas.json) separa as instalações de
 * desenvolvimento, homologação (preview) e produção no mesmo aparelho.
 * Nenhum segredo é lido aqui: o aplicativo é 100% local e não usa chaves de API.
 */
type Variant = 'development' | 'preview' | 'production'

const variant = ((process.env.APP_VARIANT as Variant | undefined) ?? 'development') satisfies Variant

const BASE_ID = 'com.jadsonlucaas.casastudioai'
const VARIANTS: Record<Variant, { suffix: string; name: string }> = {
  development: { suffix: '.dev', name: 'Casa Studio (Dev)' },
  preview: { suffix: '.preview', name: 'Casa Studio (Homolog.)' },
  production: { suffix: '', name: 'Casa Studio AI' },
}

const v = VARIANTS[variant]

/** Projeto EAS: definido por `eas init` (EAS_PROJECT_ID) sem gravar IDs de conta no repositório. */
const easProjectId = process.env.EAS_PROJECT_ID

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: v.name,
  slug: 'casa-studio-ai',
  scheme: 'casastudio',
  version: '1.0.0',
  orientation: 'default',
  icon: './assets/icon.png',
  userInterfaceStyle: 'automatic',
  runtimeVersion: { policy: 'appVersion' },
  ...(easProjectId ? { updates: { url: `https://u.expo.dev/${easProjectId}` } } : {}),
  ios: {
    bundleIdentifier: BASE_ID + v.suffix,
    buildNumber: '1',
    supportsTablet: true,
    requireFullScreen: false,
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  android: {
    package: BASE_ID + v.suffix,
    versionCode: 1,
    adaptiveIcon: {
      backgroundColor: '#0F766E',
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
    // Apenas as permissões realmente usadas (câmera para fotografias de referência).
    permissions: ['android.permission.CAMERA'],
    blockedPermissions: [
      'android.permission.RECORD_AUDIO',
      'android.permission.ACCESS_FINE_LOCATION',
      'android.permission.ACCESS_COARSE_LOCATION',
      'android.permission.SYSTEM_ALERT_WINDOW',
    ],
  },
  web: {
    favicon: './assets/favicon.png',
  },
  plugins: [
    'expo-router',
    [
      'expo-splash-screen',
      {
        image: './assets/splash-icon.png',
        imageWidth: 160,
        resizeMode: 'contain',
        backgroundColor: '#F4F6F7',
        dark: { image: './assets/splash-icon.png', backgroundColor: '#0F1215' },
      },
    ],
    'expo-sqlite',
    'expo-sharing',
    'expo-image',
    'expo-font',
    'expo-localization',
    'expo-asset',
    [
      'expo-image-picker',
      {
        photosPermission:
          'O Casa Studio AI acessa suas fotos para você anexar fotografias de referência dos ambientes. As fotos ficam somente no aparelho.',
        cameraPermission: 'O Casa Studio AI usa a câmera para fotografar os ambientes como referência. As fotos ficam somente no aparelho.',
        microphonePermission: false,
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
  },
  extra: {
    appVariant: variant,
    ...(easProjectId ? { eas: { projectId: easProjectId } } : {}),
  },
})
