# Modelo de dados (esquema v1)

Definido em `src/domain/schema.ts` com Zod. Todas as medidas estão em **metros**. Na planta, X cresce para a direita e Y para baixo; a frente da residência fica embaixo. Rotação em graus, sentido horário. A frente de cada objeto aponta para +Y local.

## Campos comuns (Wall, Opening, Room, Item)

| Campo | Descrição |
|---|---|
| `id` | Identificador único (`wall_…`, `item_…`) |
| `type` | `wall` · `opening` · `room` · `item` |
| `name` | Nome |
| `status` | `existente` · `planejado` |
| `verification.dimensions` / `.position` | `confirmado` · `estimado` · `pendente` |
| `verification.pendingFields` | Campos não confirmados (ex.: `["height"]`) |
| `verification.note` | Origem/justificativa da estimativa |
| `source` | `informado_usuario` · `fotografia` · `estimativa` · `biblioteca` · `criado_usuario` · `importado` |
| `visible`, `locked` | Visibilidade e bloqueio |
| `createdAt`, `updatedAt` | ISO 8601 |

Um elemento é **provisório** quando a medida ou a posição não está confirmada, ou quando há campos pendentes (`isProvisional`).

## Entidades

- **Project**: `schemaVersion`, `id`, `name`, `description`, `layout {parentProjectId, label}` (LayoutVersion), `settings` (ProjectSettings), `floors[]`, `rooms[]`, `walls[]`, `openings[]`, `items[]`, `measurements[]`, `referenceImages[]`.
- **ProjectSettings**: `unit` (m/cm/mm), `gridSize`, `showGrid`, `snap`, `showDimensions`, `structureLocked`, `defaultWallThickness`, `defaultWallHeight`.
- **Floor**: `name`, `elevation`, `ceilingHeight` (pé-direito), `ceilingHeightConfirmation`.
- **Room**: `polygon[]`, `floorFinish`, `ceilingFinish`, `notes`.
- **Wall**: `start`, `end` (eixo), `thickness`, `height`, `partition`, `faces.left|right {finish, wainscot{height, finish, heightConfirmation} | null}`. “Esquerda” é o lado da normal `(dy, −dx)` no sentido início→fim.
- **Opening** (Door/Window/Opening): `kind` (`door`/`window`/`opening`), `wallId`, `offset` (do início da parede até o centro), `width`, `height`, `sillHeight`, `hinge`, `swing`, `finish`.
- **Item** (Furniture/Appliance/iluminação/estrutural): `kind`, `catalogId` (forma paramétrica), `category`, `position`, `elevation`, `rotation`, `width`, `depth`, `height`, `finish`, `finishLabel`, `accentColor?`, `cornerRadius`, `sofa?` (SofaParams), `cabinetProposal?`.
- **SofaParams**: `sofaType` (`dois_lugares`/`tres_lugares`/`L`/`chaise`/`retratil`), `seats`, `armWidth`, `chaiseLength`, `chaiseSide`, `closedDepth`, `openDepth`, `retractState` (`fechado`/`parcial`/`aberto`), `fabric`.
- **CabinetProposal**: `enabled`, `glassDoor`, `led`, `orientation`, `books`, `glasses`. Marcada como **proposta**, não como elemento existente.
- **Finish** (Material aplicado): `materialId`, `color`, `gloss`, `opacity`, `textureScale`, `textureRotation`.
- **Measurement**: `a`, `b`, `name`.
- **ReferenceImage**: `name`, `roomId`, `mime`, `size`. O binário fica na tabela `images` do IndexedDB.

## Separação de estados

| Estado | Onde fica | Persistido? |
|---|---|---|
| Dados do projeto | `projectStore.project` | IndexedDB `projects` |
| Histórico | `projectStore.past/future` | Não (por sessão) |
| Interface (ferramenta, seleção, painéis) | `uiStore` | Larguras dos painéis em localStorage |
| Câmera 3D | `cameraStore` | Não |
| Preferências (tema) | `prefsStore` | localStorage |
| Biblioteca de objetos e materiais | `domain/catalog.ts`, `domain/materials.ts` | Código-fonte |
| Fotografias | IndexedDB `images` (Blob) | Sim |

## Arquivo de exportação (`*.casa.json`)

```json
{
  "format": "casa-studio-ai/project",
  "schemaVersion": 1,
  "exportedAt": "2026-12-09T…",
  "app": "Casa Studio AI 0.1.0 (Fase 1)",
  "project": { "...": "Project completo" },
  "images": [{ "id": "img_…", "dataUrl": "data:image/png;base64,…" }]
}
```

A importação valida o formato, migra versões antigas, verifica as referências e cria um **novo** projeto (novo ID), sem sobrescrever o existente.
