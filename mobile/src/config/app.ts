import Constants from 'expo-constants'

/** Identificação do aplicativo nos arquivos exportados (equivalente ao APP_ID da web). */
export const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0'
export const APP_ID = `Casa Studio AI Mobile ${APP_VERSION}`

export type AppEnv = 'development' | 'staging' | 'production'

/** Ambiente informado pelo perfil de build (eas.json). Apenas informativo: não há servidor. */
export const APP_ENV: AppEnv = (process.env.EXPO_PUBLIC_APP_ENV as AppEnv | undefined) ?? 'development'

export const APP_VARIANT = (Constants.expoConfig?.extra?.appVariant as string | undefined) ?? 'development'
