# Casa Studio AI · Mobile

App nativo (React Native + Expo) do Casa Studio AI para Android e iOS, em celulares e tablets. Reaproveita as regras de negócio da aplicação web (`../src/domain`) e grava os projetos no próprio aparelho.

## Requisitos

- Node.js 22 LTS (mínimo 20.19)
- Para testar rápido no aparelho (inclusive iPhone, sem Mac nem conta paga): app **Expo Go** + `npm start`, lendo o QR code na mesma rede Wi-Fi. Todos os módulos usados fazem parte do SDK 58, mas isso ainda não foi verificado em aparelho real.
- Para o app instalado de verdade: build de desenvolvimento, preview ou produção via EAS (iOS exige conta Apple Developer).
- Conta Expo gratuita para os builds na nuvem (`npm i -g eas-cli && eas login`).

## Começar

```bash
cd mobile
npm ci
cp .env.example .env      # opcional; não contém segredos
npm start                 # abre o servidor de desenvolvimento
```

Com o build de desenvolvimento instalado, leia o QR code ou pressione `a` (Android) / `i` (iOS, só em Mac).

## Scripts

| Script | O que faz |
|---|---|
| `npm start` | Servidor de desenvolvimento (Metro) |
| `npm run typecheck` | TypeScript estrito |
| `npm run lint` / `npm run format` | ESLint / Prettier |
| `npm test` | Jest + React Native Testing Library |
| `npm run verify` | typecheck + lint + testes |
| `npm run bundle:check` | Gera os bundles Android e iOS sem aparelho |
| `npm run test:e2e` | Fluxos Maestro (precisa de emulador/aparelho) |
| `npm run build:preview:android` | APK instalável (EAS) |
| `npm run build:prod` | AAB + IPA para as lojas (EAS) |
| `npm run submit:android` / `submit:ios` | Envio às lojas (trilha interna / TestFlight) |
| `npm run update:preview` / `update:prod` | Atualização OTA |

## Estrutura

```
src/app/            rotas (Expo Router): abas Planta, 3D, Biblioteca, Fotos, Projeto + telas de detalhe
src/features/       editor 2D, propriedades, 3D, biblioteca, fotos, projetos
src/components/ui/  design system
src/services/       SQLite, arquivos de imagem, exportação/importação
src/stores/         Zustand (projeto, interface, preferências)
src/theme/          tokens de cor, espaço, tipografia
tests/              Jest (unit + componentes)
maestro/            fluxos E2E
```

O alias `@shared/*` aponta para `../src/*` (domínio da web). Não copie regras para cá: altere em `src/domain` e os dois apps recebem a mudança.

## Observação sobre rede restrita

Em ambientes sem acesso a `api.expo.dev`, use `EXPO_OFFLINE=1 npx expo install <pacote>` para instalar dependências com as versões compatíveis do SDK.

## Documentação

- [Arquitetura](../docs/MOBILE_ARCHITECTURE.md)
- [Matriz web ↔ mobile](../docs/MOBILE_FEATURE_MAPPING.md)
- [Dados e integrações](../docs/MOBILE_API_INTEGRATION.md)
- [Segurança e LGPD](../docs/MOBILE_SECURITY.md)
- [Design system](../docs/MOBILE_DESIGN_SYSTEM.md)
- [Build e publicação](../docs/MOBILE_BUILD_DEPLOYMENT.md)
- [Testes](../docs/MOBILE_TESTING.md)
- [Status](../docs/MOBILE_IMPLEMENTATION_STATUS.md)
