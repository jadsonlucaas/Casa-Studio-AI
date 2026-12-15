# Integração com APIs e dados

## Situação encontrada

A análise do repositório mostrou que o Casa Studio AI **não possui backend, API, autenticação nem banco remoto**. A aplicação web grava tudo no próprio navegador (IndexedDB via Dexie). Seguindo as diretrizes do projeto (não inventar APIs nem substituir integrações reais por simulações), o app mobile **não cria nenhum serviço remoto**.

Por isso, os itens do escopo técnico ligados a rede ficam assim:

| Item pedido | Situação | Comentário |
|---|---|---|
| Cliente HTTP, interceptadores, retry, timeout | Não aplicável | Não há endpoint a consumir |
| TanStack Query | Não instalado | Sem consultas remotas, adicionaria peso sem uso. Pode entrar junto com uma API futura |
| Login, sessão, refresh token, logout | Não aplicável | Não há contas |
| SecureStore | Não instalado | Não há segredo nem token para guardar |
| Push notifications | Não aplicável | Não há servidor nem regra de negócio documentada |
| Upload de arquivos | Adaptado | As fotos ficam no aparelho e vão dentro do arquivo exportado |

## Persistência local

| Web | Mobile |
|---|---|
| Dexie / IndexedDB, tabelas `projects` e `images` | SQLite (`casa-studio.db`): tabela `projects` (JSON validado), tabela `meta`; fotos em `Documents/images/<projeto>/<id>.<ext>` |
| Salvamento com atraso | Mesmo comportamento (700 ms) + gravação ao sair do app |
| Migrações de esquema (`domain/migrations.ts`) | As mesmas, aplicadas ao abrir/importar. Versão do banco local controlada por `PRAGMA user_version` |

## Troca de dados entre web e mobile

O formato de exportação foi extraído para `src/domain/exchange.ts` e é usado **pelos dois apps**:

- `buildExportEnvelope(project, images, app)`: monta o JSON com o projeto e as fotos em base64.
- `parseExport(text)`: valida com Zod, aplica migrações e devolve mensagens claras em português.
- `reidentifyImported(project)`: gera novos ids ao importar, para nunca sobrescrever um projeto existente.

A refatoração na web foi mínima e compatível: `src/persistence/io.ts` passou a chamar essas funções e continua exportando `exportFileName` e `parseExport`. Os 31 testes unitários e os 18 testes de aceitação (Playwright) do web continuam passando.

Fluxo no celular: **Projeto › Exportar** abre a folha de compartilhamento do sistema (salvar em Arquivos, Drive, e-mail, WhatsApp). **Projeto › Importar** abre o seletor de arquivos e aceita o `.casa.json` gerado pelo web.

## Se um backend for criado no futuro

A camada `ProjectRepository` (`mobile/src/services/persistence/types.ts`) é o ponto de extensão: um repositório remoto pode ser adicionado ao lado do SQLite, com TanStack Query para cache e SecureStore para tokens. Essa decisão de negócio (sincronização, contas) ainda não foi tomada e não foi presumida.
