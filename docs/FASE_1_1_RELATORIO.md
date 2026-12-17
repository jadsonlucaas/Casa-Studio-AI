# Casa Studio AI — Fase 1.1: Relatório de estabilização, segurança e homologação técnica

Data: 2026-12-15 · Branch: `claude/project-thread-tx1le0` · Base: `a5e33af` (main)

Status usados (somente estes): **Concluído e validado** · **Implementado, aguardando validação** · **Em desenvolvimento** · **Reprovado** · **Bloqueado** · **Não iniciado**.

"Validado" aqui significa: coberto por teste automatizado que foi **executado** neste ambiente e passou. Nada que dependa de aparelho físico, do projeto Supabase real ou do GitHub Actions foi marcado como validado.

---

## 1. Resumo executivo

A Fase 1.1 corrigiu os três problemas P0 (integridade da sincronização, isolamento entre contas e salvamento local) e os itens P1 (colisão 3D, proteção estrutural no domínio, sincronização no app nativo e revisão de segurança). As correções foram feitas sobre o código existente, sem reconstruir o sistema e sem alterar dados da residência.

**Veredito: NO-GO para a Fase 2 neste momento** (detalhes na seção 20). Atualização de 2026-12-16: com sua autorização, a migração foi aplicada no Supabase real (dados conferidos antes e depois, sem alteração) e o CI do GitHub passou nos 5 jobs. Faltam as regras de proteção da `main` e os testes em aparelhos físicos.

## 2. Problemas encontrados e causa raiz

| # | Problema | Causa raiz |
|---|----------|-----------|
| P0-1 | Edições podiam ser sobrescritas entre aparelhos | Envio por `upsert` direto na tabela, com decisão por `updated_at` (relógio do aparelho). Sem revisão do servidor nem escrita condicional. |
| P0-2 | Projeto excluído podia "ressuscitar" ou edição ser apagada | Exclusão sem lápide (tombstone) e sem comparação de versão. |
| P0-3 | Reenvio após queda de conexão podia duplicar/gerar conflito falso | Sem identificador de operação (idempotência). |
| P0-4 | **Projetos de uma conta eram enviados para outra conta** ao trocar de login no mesmo navegador | Um único banco local para todos; ao entrar em outra conta, tudo era marcado para envio. Havia inclusive um teste que codificava esse comportamento (ver seção 15). |
| P0-5 | Edição podia se perder ao fechar/recarregar a aba | Gravação só assíncrona (IndexedDB) com `debounce`; `beforeunload` não garante término. |
| P0-6 | Status "salvo" exibido sem confirmação real; falha de gravação silenciosa | Estado da UI não refletia o resultado da transação. |
| P1-1 | Era possível atravessar paredes em movimentos rápidos/joystick | Colisão verificava só o ponto final do passo, sem varredura contínua; teclado e joystick tinham caminhos diferentes. |
| P1-2 | Estrutura bloqueada podia ser alterada por chamadas diretas | Bloqueio existia só na interface, não no domínio. |
| P1-3 | App nativo sem sincronização | Não implementado na fase anterior. |
| P1-4 | Importação aceitava números absurdos, imagens SVG e arquivos enormes | Validação só de formato (Zod), sem limites de sanidade. |

## 3. Integridade da sincronização (3.1) — **Implementado, aguardando validação**

Validado em Postgres 16 real com as funções SQL da migração (não em simulação). Falta aplicar no Supabase real.

- Revisão controlada pelo servidor (`revision bigint`), incrementada só dentro de `casa_push_project` / `casa_delete_project` (`SECURITY DEFINER`, `search_path=''`, `SELECT … FOR UPDATE`).
- Escrita condicional atômica: o servidor só aceita se `base_revision` = revisão atual; caso contrário devolve `conflict`.
- Idempotência: `last_op_id` (UUID por operação); repetir a mesma operação não incrementa revisão.
- Exclusão por lápide (`deleted_at`), sem re-criação de projetos excluídos; exclusão concorrente com edição preserva a edição como cópia.
- Conflito: as duas versões são preservadas. A versão local mantém o ID; a versão da nuvem é salva como "(cópia de conflito)" com ID determinístico (`<id>~conflito-r<revisão>`). Nenhuma decisão usa relógio do aparelho.
- Fila persistente: metadados (`dirty`, `localVersion`, `pendingOp`) ficam no banco local; após interrupção, a sincronização retoma e reconhece a própria escrita perdida.
- Edição local durante a sincronização: a gravação da versão da nuvem só acontece se a versão local não mudou (comparação por `localVersion`).
- Fotos: são enviadas antes do projeto; se uma falhar, o projeto não é publicado sem ela e fica pendente. Downloads que falham ficam numa fila e são refeitos.
- Escrita direta na tabela foi revogada para `anon` e `authenticated` (só leitura própria via RLS + funções).

## 4. Isolamento entre contas (3.2) — **Implementado, aguardando validação**

- Um banco por identidade: web `casa-studio-ai` (sem conta) e `casa-studio-ai::user:<id>`; nativo `casa-studio-ai.db` / `casa-studio-ai-user_<id>.db` e pastas de fotos separadas. Preferências, fila e fotos ficam dentro de cada banco.
- Trocar de conta cancela a sincronização em andamento (sinal de cancelamento), troca de banco e só então sincroniza a nova conta.
- Sair da conta limpa a sessão local (`scope: 'local'`) e volta ao espaço sem conta.
- Projetos criados sem conta ficam no espaço local e **nunca** são enviados automaticamente. Há um botão "Importar para esta conta" com confirmação, que cria cópias com novos IDs.
- Migração segura do banco único antigo: projetos que já estavam sincronizados com a conta antiga são copiados para o banco dessa conta, conferidos e só depois removidos do banco antigo. Nada é excluído sem verificação; a migração é idempotente.
- RLS validada em Postgres real para tabela e storage (conta B não lê/altera/exclui dados de A; anônimo não lê nem grava).

## 5. Salvamento local (3.3) — **Implementado, aguardando validação**

- Diário síncrono em `localStorage` gravado a cada alteração (limitado a 150 ms); ao abrir, uma alteração não confirmada no banco é recuperada. Isso não depende de `beforeunload` assíncrono.
- Gravação imediata em `pagehide`, `visibilitychange` (segundo plano) e `beforeunload`.
- Gravações serializadas com verificação de versão; se outra aba gravou antes, a alteração vira cópia em vez de sobrescrever.
- Falha de armazenamento (ex.: cota cheia) gera erro explícito e nova tentativa automática (2 s → 30 s).
- Estados reais exibidos: pendente, salvando, salvo localmente (com horário), sincronizando, sincronizado, conflito, erro, sem conexão.
- No app nativo, as gravações SQLite usam transações e o mesmo controle de versão.
- Limite: falha física do disco ou do sistema operacional durante a transação não é testável aqui; depende do comportamento do navegador/SQLite.

## 6. Navegação 3D (3.4) — **Implementado, aguardando validação**

- Um único caminho (`walkCommand` / `walkStep`) para teclado, joystick e qualquer deslocamento de câmera na perspectiva interna.
- Colisão contínua com subpassos de no máximo 5 cm, raio de corpo 0,20 m, espessura real das paredes.
- Portas/vãos só dão passagem se tiverem altura ≥ 1,80 m e largura ≥ corpo + folga; batentes são sólidos; janelas nunca dão passagem.
- Deslizamento ao longo da parede (inclusive diagonal), independência da taxa de quadros (4 ms a 100 ms testados), deslocamento de 10 m num quadro não atravessa parede.
- Posição inválida (ex.: preset dentro de móvel/parede) é corrigida para o ponto livre mais próximo.
- Móveis: colisão com móveis ativada na perspectiva interna (itens apoiados no piso). Validação de sensação de uso no aparelho é **pendente de validação pelo usuário**.

## 7. Proteção estrutural no domínio (3.5) — **Concluído e validado**

- `updateWall`, `setWallLength`, `updateOpening` (inclusive parede de destino), `updateItem`, `updateRoom`, `addWall`, `addOpening`, `addRoom`, `removeEntities`, `duplicateEntities` recusam alterar elementos bloqueados ou estrutura bloqueada.
- Parede bloqueada protege suas aberturas; parede com abertura bloqueada não é excluída.
- Campos de estado (`locked`, `visible`, `status`, `verification`) continuam editáveis para permitir desbloquear.
- Mecanismo explícito para migração/administração: `authorizeStructuralChange(motivo)` gera um token tipado que precisa ser passado de forma deliberada.
- Desfazer/refazer usa instantâneos já protegidos, portanto não reintroduz alterações recusadas.
- Validado por testes unitários e E2E (T13, T13b, T14).

## 8. Sincronização no app nativo (3.6) — **Implementado, aguardando validação**

- O app Expo usa o **mesmo motor** (`src/sync/core.ts`) e o mesmo cliente Supabase (`src/sync/supabaseRemote.ts`) da web, com armazenamento SQLite (`src/sync/sqlStore.ts`).
- Nova tela "Conta e sincronização" (entrar, criar conta, sair, sincronizar, importar projetos locais com confirmação).
- Interoperabilidade web ↔ nativo testada com SQLite real (`node:sqlite`) contra o Postgres de teste (T22).
- Bundles Android e iOS gerados com sucesso (`expo export`, saída 0).
- Execução em iPhone/Android físico: **pendente de validação pelo usuário**.

## 9. Revisão de segurança (3.7) — **Implementado, aguardando validação**

| Item | Situação |
|------|----------|
| Autenticação | E-mail + senha do Supabase; sessão por aparelho; saída limpa a sessão local. |
| RLS | Leitura só do próprio `user_id`; escrita apenas pelas funções `SECURITY DEFINER`, que usam `auth.uid()` e nunca um ID recebido do cliente. |
| API | Funções validam tipo do JSON, `data.id = p_id`, tamanho ≤ 8 MB, comprimento de ID/nome. `EXECUTE` só para `authenticated`. |
| Fotos | Caminho `<uid>/<imageId>` com políticas por pasta; bucket restrito a formatos raster (SVG recusado). Importação recusa SVG/HTML e imagens > 25 MB. |
| Credenciais | Nenhuma chave administrativa no código. A chave publicável do Supabase continua no código (é pública por desenho; a proteção é a RLS). `service_role` não é usada. |
| Variáveis de ambiente | App nativo aceita `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_KEY` (somente valores públicos). |
| Importação | Limites de tamanho (arquivo 60 MB, projeto 8 MB), números fora de faixa, quantidades excessivas, referências quebradas e JSON inválido são recusados sem gravar nada (T23). |
| Dados recebidos da nuvem | Passam pela mesma validação antes de serem gravados. |
| Logs | Não há registro de dados sensíveis no console. |
| Dependências | `npm audit --omit=dev`: web 0 vulnerabilidades; app nativo 24 moderadas (ver risco R5), nenhuma alta/crítica. |
| Fotos órfãs | Removidas da nuvem quando o projeto é excluído (melhor esforço). Fotos removidas de um projeto que continua existindo permanecem no storage (risco R6). |

## 10. Preservação dos dados da residência (4) — **Concluído e validado**

Nenhum dado da residência foi alterado. Testes de regressão verificam, após salvar, importar, exportar, sincronizar (web e nativo), migrar o banco e mudar de conta:
Sala 3,00 × 3,80 m (11,40 m²), Cozinha 3,00 × 3,30 m (9,90 m²), Mesa 1,30 × 0,80 m, alinhamento, aberturas, parede divisória, acabamentos (porcelanato acetinado, teto amadeirado), móveis, fotos originais e a distinção confirmado/estimado/provisório (T21, T30, regressão E2E).

## 11. Migração de banco (Supabase) — **Implementado, aguardando validação**

Arquivo: `supabase/migrations/20261216120000_casa_sync_revisions.sql`. **Não foi aplicada ao projeto real.**

- Não exclui dados: só adiciona colunas com valor padrão, restrições compatíveis com os dados atuais, funções e ajustes de permissão (T24 confirma em Postgres real).
- Efeito colateral: versões antigas do app que ainda gravem direto na tabela passarão a receber erro de permissão — por isso a web e o app devem ser publicados junto com a migração.
- Rollback: `supabase/rollback/20261216120000_casa_sync_revisions_down.sql` (fora da pasta de migrações; remove as funções e restaura a escrita direta; colunas novas permanecem). Projetos excluídos pela versão nova ficam como lápide e a versão antiga os mostraria de novo: o script só lista essas lápides, sem apagá-las.

## 12. Testes executados (5)

Ambiente: container Linux, Node 22, Postgres 16 local descartável (sem dados reais), Chromium headless.

| Suíte | Resultado |
|-------|-----------|
| Web — `tsc` (typecheck) | OK |
| Web — `oxlint` | 0 erros (avisos preexistentes) |
| Web — Vitest (unit + integração com Postgres real) | **99 de 99 passaram** (11 arquivos) |
| Web — Playwright E2E | **31 de 31 passaram** |
| Web — build de produção | OK |
| Nativo — `tsc`, `eslint`, Jest | OK — **51 de 51 passaram** (12 suítes) |
| Nativo — bundles Android + iOS (`expo export`) | OK (saída 0) |
| `npm audit` (produção, nível alto) | web 0; nativo 0 altas/críticas (24 moderadas) |

Mapa dos testes T01–T30:

| ID | O que verifica | Onde |
|----|----------------|------|
| T01/T02 | Offline → salvo local → ao reconectar chega à nuvem e a outro aparelho | sync-engine |
| T03 | Edição simultânea em dois aparelhos preserva as duas versões | sync-engine |
| T04 / T04b | 12 envios realmente simultâneos: só 1 aceito; criação simultânea | server (Postgres) |
| T05 / T05b | Exclusão × edição concorrentes | sync-engine |
| T06 / T06b / T07 | Resposta perdida, reenvio idempotente, mesmo `opId` | sync-engine, server |
| T08 | Trocar conta A → B não mostra nem envia nada de A | E2E |
| T09 / T09b | RLS: conta B e anônimo sem acesso | server (Postgres) |
| T10 | Storage: conta B sem acesso às fotos de A | server (Postgres) |
| T11/T12 | Fechar a página de repente recupera a alteração | E2E |
| T13 / T13b / T14 | Proteção estrutural e de móveis no domínio | unit + E2E |
| T15–T19 | Colisão: teclado, joystick, portas, batentes, janelas, movimentos rápidos | unit + E2E |
| T20 / T29 / T29b | Fotos íntegras, falha de download/envio | sync-engine |
| T21 | Medidas confirmadas idênticas após sincronizar | sync-engine |
| T22 | Web ↔ app nativo (SQLite) pelo mesmo servidor | native-sync |
| T23 | Importação inválida/maliciosa recusada | unit |
| T24 | Migração sobre dados existentes sem perda | server (Postgres) |
| T25 | Falha de gravação informada e recuperada | E2E |
| T26 | Edição durante a sincronização preservada | sync-engine |
| T27 | Troca de conta com sincronização em andamento | E2E |
| T28 | Relógios divergentes não decidem nada | sync-engine |
| T30 | Atualização do app com projetos existentes (IndexedDB v2→v3, banco único → por conta, SQLite v1) | upgrade |

## 13. Testes E2E

Playwright (Chromium headless, 1 worker): **31 de 31 passaram** (4,0 min), incluindo T08, T11/T12, T15, T25, T27 e a regressão de medidas.

## 14. CI (6) — **Concluído e validado**

Arquivo `.github/workflows/ci.yml`, jobs:
`web` (typecheck, lint, unit, build) · `database` (Postgres 16 de serviço: migrações, concorrência real, RLS, sincronização web/nativo, T30) · `e2e` (Playwright) · `mobile` (typecheck, lint, Jest, bundles Android/iOS) · `audit` (npm audit, falha em alto/crítico).
Nenhum segredo é usado. Os 5 jobs passaram no GitHub Actions no PR #5 (último commit do PR).

Ajustes feitos ao rodar no GitHub: (1) remoção do banco de teste só depois de as conexões fecharem (erro 57P01 no CI); (2) três corridas em testes E2E antigos de aceitação, que falhavam também na `main` com o Chromium headless do CI (reproduzido localmente com o mesmo navegador).

**Configuração para o dono do repositório** (não tenho permissão de administrador): em GitHub → Settings → Branches → Add rule para `main`: marcar "Require a pull request before merging", "Require status checks to pass" e selecionar `Web — typecheck, lint, unit, build`, `Banco — migrações, concorrência, RLS e sincronização`, `E2E (Playwright, Chromium)`, `App nativo — typecheck, lint, testes, bundles Android/iOS`, `Auditoria de dependências`; marcar "Require branches to be up to date".

## 15. Testes alterados ou substituídos

- `tests/unit/sync.test.ts`: o teste antigo "ao conectar outra conta, os projetos locais são reenviados" afirmava o comportamento que causava o vazamento entre contas (P0-4). Foi substituído por um teste que exige o oposto (isolamento). O motivo está documentado no próprio arquivo.
- `tests/e2e/sync.spec.ts`: a nuvem simulada passou a implementar o novo protocolo (funções com revisão) e múltiplas contas.
- `tests/e2e/acceptance.spec.ts`: três testes da Fase 1 tinham corridas que só apareciam com o navegador do CI (também falhavam na `main`). "gerencia projetos" passou a esperar a troca de projeto (`expect.poll`) "mede distâncias" espera o quadro seguinte à troca de ferramenta antes de clicar e "arrastar no 3D" espera a câmera parar antes de calcular o clique. As verificações não foram relaxadas. O editor 2D também passou a ler a ferramenta atual no momento do clique.
- Nenhum outro teste foi removido.

## 16. Homologação em aparelhos (7) — **web aprovado pelo usuário; app nativo pendente de validação pelo usuário**

**Resultado informado pelo usuário em 2026-12-17:** os 8 passos abaixo foram executados na versão web de produção (Safari do iPhone e computador) e **passaram**. O app nativo (Expo Go) ainda não foi testado: o usuário estava num computador corporativo, onde não deve instalar ferramentas; fica para o computador pessoal.

Observação da homologação web: numa ocasião, uma alteração no projeto "Minha Residência" ficou salva localmente, mas só subiu para a nuvem depois de o usuário clicar em "Sincronizar" (o botão mostrava a nuvem riscada). Nenhum dado foi perdido. Fica registrado para investigação caso se repita.


Nenhum teste foi feito em aparelho físico. Emuladores não estavam disponíveis neste ambiente. Roteiro sugerido (iPhone primeiro):

1. Abrir a versão de homologação (web: link de preview do PR na Vercel; iPhone: Expo Go com o QR do `npx expo start`).
2. Sem conta: criar um projeto, mover um móvel, fechar o app à força, reabrir → a alteração deve estar lá.
3. Entrar na conta → o projeto local **não** deve ir para a nuvem sozinho; usar "Importar para esta conta" e confirmar.
4. Abrir a mesma conta no computador → o projeto importado aparece; editar nos dois ao mesmo tempo, sincronizar → deve surgir uma "(cópia de conflito)", sem perda.
5. Excluir no computador enquanto edita no iPhone → a edição do iPhone deve ser preservada.
6. Modo avião: editar, voltar a conexão → status passa de "sem conexão"/"pendente" para "sincronizado".
7. Sair da conta e entrar com outra → nada da primeira conta deve aparecer.
8. Perspectiva interna: andar com o joystick contra paredes, janela e pela porta/passagem.
9. Conferir medidas da sala e cozinha e a mesa após cada passo.

## 17. Organização dos PRs (8)

O trabalho foi entregue em **um PR com commits separados por assunto**, em vez de oito PRs, porque as mudanças de sincronização, isolamento e salvamento dependem do mesmo formato de metadados e da mesma migração; separá-las geraria PRs que não compilam ou não passam nos testes isoladamente. Mapeamento:

| PR sugerido | Commit |
|-------------|--------|
| PR01 sincronização + PR02 isolamento + PR03 salvamento | `6a2c39e` |
| PR04 colisão 3D + PR05 proteção estrutural (+ E2E) | `160fb37` |
| PR06 sincronização nativa | `d5e816e` |
| PR07 segurança/importação + T30 | `13d92aa` |
| PR08 CI + relatório | último commit |

## 18. Riscos residuais

- **R1** Migração aplicada no Supabase real em 2026-12-16 (`casa_sync_revisions` e o complemento `casa_projects_revoke_truncate`, que retira o TRUNCATE que o papel `authenticated` ainda tinha por padrão). Conferido após aplicar: o único projeto continua com o mesmo conteúdo (mesmo md5 do campo `data`), `revision = 1`, não excluído; `authenticated` só tem SELECT na tabela; as duas funções são SECURITY DEFINER, executáveis só por `authenticated` (não por `anon`); bucket aceita só imagens. Versões antigas do app (abas abertas, app instalado antes) não conseguem mais gravar na nuvem até serem atualizadas; os dados delas ficam no aparelho.
- **R1b** O Security Advisor do Supabase aponta "Leaked password protection" desativada (configuração do painel Auth, não do código) e marca como aviso as duas funções SECURITY DEFINER, que são intencionais (validam `auth.uid()` e o dono da linha).
- **R2** Nada testado em aparelho físico (iOS/Android) nem no Supabase real (bloqueado neste ambiente).
- **R3** Proteção da `main` ativada pelo dono em 2026-12-16 (ruleset `main`).
- **R4** O diário em `localStorage` tem limite de ~5 MB por site; projetos muito grandes podem não caber no diário (a gravação principal no IndexedDB continua funcionando).
- **R5** App nativo: 24 vulnerabilidades moderadas em dependências (ferramentas de build/teste do Expo e Jest; `css-what` via `react-native-svg`). A correção sugerida pelo npm é rebaixar o Expo para a versão 52, o que não é aceitável; acompanhar atualizações do Expo SDK.
- **R6** Fotos removidas de um projeto que continua existindo permanecem no storage da conta (não vazam, mas ocupam espaço).
- **R7** Projetos criados em versões antigas abertas em outra aba durante a atualização podem gerar uma cópia de conflito local (comportamento seguro, mas visível).

## 19. Impactos e rollback

- Usuários existentes: na primeira abertura, o banco local é atualizado (v2 → v3) sem perda; projetos já sincronizados com a conta passam para o espaço dessa conta.
- Rollback do código: reverter o merge do PR. Rollback do banco: `supabase/rollback/…_down.sql` (restaura permissões antigas; as colunas novas são inofensivas). Dados não são excluídos em nenhum dos sentidos.

## 20. Veredito GO/NO-GO

**NO-GO** para iniciar a Fase 2 neste momento.

Critérios atendidos: correções P0 e P1 implementadas; testes automatizados executados e aprovados (web, banco real de teste, app nativo, bundles); dados da residência preservados; nenhuma credencial administrativa adicionada; migração e merge feitos somente após sua autorização.

Para passar a GO, faltam:
1. ~~Autorização e aplicação da migração no Supabase~~ — feito em 2026-12-16.
2. ~~Regras de proteção da `main`~~ — feito em 2026-12-16 (ruleset ativo: sem exclusão, sem force push, PR obrigatório, 5 checks do CI exigidos com a branch atualizada).
3. Roteiro da seção 16: web aprovado em 2026-12-17; falta o app nativo no iPhone.

Mesmo após GO, a Fase 2 só começa com sua autorização explícita.
