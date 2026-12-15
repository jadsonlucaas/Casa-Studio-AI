# Build, distribuição e atualização

Nada foi publicado em lojas nem em canais de atualização. Os passos abaixo exigem a **sua** conta Expo (gratuita) e, para as lojas, contas Google Play Console (taxa única) e Apple Developer (anual).

## Pré-requisitos (Windows, macOS ou Linux)

1. Node.js 22 LTS (o projeto exige ≥ 20.19).
2. `npm install -g eas-cli` e `eas login`.
3. No celular, para testar rápido e de graça (Android ou iPhone): instale o **Expo Go**, rode `npm start` em `mobile/` e leia o QR code na mesma rede Wi-Fi. Os módulos usados (SQLite, GL, gestos, câmera) fazem parte do SDK 58; ainda não verificado em aparelho real. Para o app instalado, use os builds abaixo.
   - **iPhone/iPad**: builds instaláveis exigem conta Apple Developer (US$ 99/ano). Caminho mais simples: `npm run build:prod` + `npm run submit:ios` e instalar pelo TestFlight. O perfil `preview` para iOS (ad hoc) exige registrar o aparelho antes com `eas device:create`.
4. VS Code: abra a pasta `casa-studio-ai`; as tarefas são scripts npm dentro de `mobile/`.

## Primeira configuração

```bash
cd mobile
npm ci
eas init                # cria o projeto na sua conta Expo e devolve o ID
```

Copie o ID para `EAS_PROJECT_ID` (variável de ambiente local ou no painel do EAS). Com ele, o app ativa as atualizações OTA (`https://u.expo.dev/<id>`). Sem ele, tudo funciona, só não há atualização OTA.

## Perfis (`mobile/eas.json`)

| Perfil | Identificador | Saída | Uso |
|---|---|---|---|
| `development` | `com.jadsonlucaas.casastudioai.dev` | APK / iOS interno com dev client | Desenvolvimento com recarga ao vivo (`npm start`) |
| `development-simulator` | idem | build para simulador iOS | Somente em Mac |
| `preview` | `com.jadsonlucaas.casastudioai.preview` | **APK** instalável / iOS ad hoc | Testes internos, compartilhar link de instalação |
| `production` | `com.jadsonlucaas.casastudioai` | **AAB** (Play) / IPA (App Store, TestFlight) | Publicação |

As três variantes têm nome e identificador diferentes e podem ficar instaladas ao mesmo tempo.

## Comandos

```bash
npm run build:preview:android   # APK para instalar direto no Android
npm run build:preview:ios       # requer aparelhos registrados (eas device:create)
npm run build:prod              # AAB + IPA, versão incrementada automaticamente
npm run submit:android          # envia para a trilha interna do Play, como rascunho
npm run submit:ios              # envia para o TestFlight
npm run update:preview          # atualização OTA (só JS/arquivos) no canal preview
npm run update:prod             # atualização OTA em produção
```

Os builds rodam nos servidores do Expo: **não é preciso Mac** para gerar o app de iPhone/iPad. As credenciais de assinatura (keystore Android, certificados Apple) são criadas e guardadas pelo EAS na sua conta; nenhuma credencial fica no repositório.

## Atualizações OTA

`runtimeVersion` segue a versão do app (`appVersion`). Mudanças só de JavaScript/estilo vão por `eas update`; mudanças de módulos nativos, permissões ou ícones exigem novo build.

## Checagens locais antes de um build

```bash
npm run verify        # typecheck + lint + testes
npm run bundle:check  # gera os bundles Android e iOS (Hermes) sem aparelho
npm run doctor        # expo-doctor (precisa de internet)
```

## Publicação nas lojas (resumo)

- **Google Play**: criar o app no Play Console com o pacote `com.jadsonlucaas.casastudioai`, preencher "Segurança dos dados" (nenhum dado coletado), classificação etária e ficha (capturas de celular e tablet). Primeiro envio pela trilha interna.
- **App Store**: criar o app no App Store Connect com o bundle id acima, rótulo de privacidade "Data Not Collected", capturas de iPhone e iPad. Distribuir antes pelo TestFlight.

## Web

O app web e o deploy na Vercel não mudam: a Vercel continua construindo a raiz (`npm run build`, saída `dist/`). A pasta `mobile/` não entra no build web.
