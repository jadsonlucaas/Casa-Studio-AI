# Testes do app mobile

Resultados abaixo são de execuções reais neste ambiente (container Linux, sem emulador/aparelho), em 15/12/2026.

## O que foi executado

| Verificação | Comando | Resultado |
|---|---|---|
| Tipos (TypeScript estrito, inclui o domínio compartilhado) | `npm run typecheck` | ✅ sem erros |
| Lint (eslint-config-expo) | `npm run lint` | ✅ 0 problemas |
| Testes unitários e de componentes (Jest + RNTL) | `npm test` | ✅ **49 de 49** em 11 suítes |
| Bundle Android (Hermes) | `npx expo export --platform android` | ✅ gerado (≈ 9,7 MB) |
| Bundle iOS | `npx expo export --platform ios` | ✅ gerado |
| Geração dos projetos nativos | `npx expo prebuild --no-install` | ✅ Android e iOS gerados (pastas descartadas depois); permissões e textos conferidos |
| Web: tipos, unitários, lint | `npm run typecheck`, `npm test`, `npm run lint` (raiz) | ✅ 31 de 31; lint só com avisos que já existiam |
| Web: build de produção | `npm run build` (raiz) | ✅ |
| Web: aceitação (Playwright) | `npx playwright test` (raiz) | ✅ **18 de 18** |

## O que NÃO foi executado

- **Maestro (E2E em aparelho)**: os fluxos estão em `mobile/maestro/`, mas não rodaram porque o ambiente não tem emulador Android nem simulador iOS.
- **Teste visual em aparelho real** (desempenho do 3D, gestos, teclado, câmera): depende de um build de desenvolvimento/preview instalado.
- `expo-doctor`: precisa de acesso aos serviços do Expo, bloqueados neste ambiente.

## Suítes Jest

| Arquivo | Cobre |
|---|---|
| `tests/unit/sharedDomain.test.ts` | Domínio compartilhado no React Native: medidas confirmadas intactas (sala, cozinha, mesa), paredes e pé-direito provisórios, polyfills; troca `.casa.json` web↔mobile, arquivo gerado pelo web, rejeição de arquivo inválido |
| `tests/unit/viewport.test.ts` | Zoom na pinça, conversão tela↔mundo, enquadrar planta |
| `tests/unit/hitTest.test.ts` | Seleção por toque: móvel, abertura antes da parede, parede e ambiente, toque fora da planta |
| `tests/unit/projectStore.test.ts` | Desfazer/refazer, arraste contínuo como um passo, limite do histórico, salvamento automático, gravação ao ir para segundo plano, falha de gravação sem perda |
| `tests/unit/projectService.test.ts` | Semear só na primeira abertura, alternativa sem alterar o original, duplicar com fotos, excluir com fotos, renomear, abrir outro ao excluir o aberto |
| `tests/unit/editorActions.test.ts` | Bloqueio individual e da estrutura, excluir parede com aberturas, duplicar e girar, adicionar da biblioteca; desenhar paredes, fechar ambiente, medir |
| `tests/unit/forms.test.ts` | Esquemas Zod dos formulários e lista de pendências |
| `tests/components/NumberField.test.tsx` | Vírgula decimal, conversão de unidade, mínimo/máximo, texto inválido |
| `tests/components/Inspector.test.tsx` | Editar largura com histórico, status provisório, item bloqueado, estado vazio |
| `tests/components/Library.test.tsx` | Busca, adicionar objeto, estado vazio, móvel personalizado |
| `tests/components/SelectionCard.test.tsx` | Resumo da seleção, abrir propriedades, girar 90° |

Nos testes, SQLite e arquivos são trocados por implementações em memória (`tests/helpers/memoryStorage.ts`) através de `setStorage`, e os módulos nativos (AsyncStorage, háptico, roteador, ícones) são simulados em `tests/setup.ts`.

## Fluxos Maestro (`mobile/maestro/`)

1. `01-abrir-e-navegar.yaml`: abre o app limpo e percorre as cinco abas.
2. `02-adicionar-objeto.yaml`: busca "poltrona", adiciona, confere a seleção e desfaz.
3. `03-editar-propriedade.yaml`: abre as propriedades e altera a largura.

Para rodar: instale o build de preview no emulador/aparelho, instale o [Maestro](https://maestro.mobile.dev) e execute `npm run test:e2e` dentro de `mobile/`.
