# Arquitetura — CASA STUDIO AI

## Visão geral

```
┌──────────────── UI (React + Tailwind, componentes estilo shadcn/ui) ────────────────┐
│ TopBar · LeftPanel · Editor2D (Konva) · Viewer3D (R3F/Three) · RightPanel · Status │
└───────────────┬──────────────────────────────────────────────┬────────────────────┘
                │ lê (seletores)                               │ ações
        ┌───────▼────────┐   ┌──────────────┐   ┌──────────────▼───────────────┐
        │ projectStore   │   │ uiStore      │   │ domain/operations (puras)    │
        │ (fonte única)  │   │ cameraStore  │   │ project → novo project       │
        │ + histórico    │   │ prefsStore   │   └──────────────────────────────┘
        └───────┬────────┘   └──────────────┘
                │ autosave (debounce 600 ms)
        ┌───────▼────────────────────────┐
        │ persistence/db (Dexie/IndexedDB)│  projects · images(blobs) · prefs
        │ persistence/io (JSON + Zod)     │
        └─────────────────────────────────┘
```

### Pastas

| Pasta | Conteúdo |
|---|---|
| `src/domain/` | Núcleo sem dependência de interface: `schema.ts` (Zod + tipos), `geometry.ts`, `snapping.ts`, `units.ts`, `catalog.ts`, `materials.ts`, `factory.ts`, `operations.ts`, `migrations.ts`, `seed.ts` (residência), `exchange.ts` (formato de exportação/importação, usado também pelo app mobile) |
| `src/store/` | Zustand: `projectStore` (dados + histórico + salvamento), `uiStore` (interface, câmera e preferências separadas), `projectActions` (abrir/duplicar/alternativas/importar/exportar), `hooks` (ações de seleção, confirmação) |
| `src/persistence/` | `db.ts` (Dexie) e `io.ts` (exportação e importação) |
| `src/components/editor2d/` | Planta 2D (Konva) |
| `src/components/viewer3d/` | Cena 3D gerada dos dados, materiais procedurais e itens paramétricos |
| `src/components/panels/` | Painéis lateral, propriedades e fotografias |
| `tests/unit`, `tests/e2e` | Vitest e Playwright |
| `mobile/` | App nativo Expo (Android/iOS) que importa `src/domain` via `@shared/*`. Ver `docs/MOBILE_ARCHITECTURE.md` |

## Decisões técnicas

1. **Fonte única de dados.** O 2D e o 3D leem o mesmo `project` do `projectStore`. O 3D não guarda geometria própria: paredes, recortes, pisos e móveis são recalculados a partir do projeto, com `useMemo` por elemento para atualizar só o que mudou. Editar no 3D (arrastar) chama a mesma operação `updateItem` usada pelo 2D.
2. **Operações puras e imutáveis** (`domain/operations.ts`). Cada alteração gera um novo objeto `Project`. Isso dá desfazer/refazer por instantâneos, com compartilhamento estrutural e custo baixo, permite testar sem interface e prepara a Fase 3, em que a IA vai gerar operações estruturadas sobre essas mesmas funções.
3. **Gestos contínuos** (arrastar, girar, redimensionar) chamam `checkpoint()` no início e aplicam atualizações com `record:false`, gerando **um** passo no histórico.
4. **Metros como unidade interna** e coordenadas reais. O zoom altera apenas a escala da *Stage* do Konva (1 m = 100 px a 100%), nunca os dados. A unidade m/cm/mm afeta só a exibição e a digitação.
5. **Validação na fronteira.** Tudo que entra pelo IndexedDB ou por importação passa por `migrateAndValidate` (Zod + integridade referencial). `SCHEMA_VERSION` e a tabela `MIGRATIONS` permitem evoluir o formato.
6. **Fotografias como Blob no IndexedDB**, separadas do JSON do projeto, que guarda só metadados, para manter o salvamento automático leve. Na exportação, as fotos são embutidas em base64. Na importação, recebem novos IDs.
7. **Área ocupada por união de polígonos** (`polygon-clipping`), recortada pelo polígono do ambiente, sem dupla contagem em sobreposições.
8. **Carregamento sob demanda:** o motor 3D (Three.js) está em um *chunk* separado, carregado com `React.lazy`. Konva e Three ficam em *chunks* próprios.
9. **Liberação de recursos gráficos:** geometrias, materiais e texturas são descartados (`dispose`) quando o elemento muda ou sai de cena. O cache de texturas procedurais é limpo ao desmontar o 3D.
10. **shadcn/ui.** Os componentes (`components/ui/primitives.tsx`) seguem o padrão do shadcn/ui (Tailwind + variantes + `cn()`), mas foram escritos localmente em vez de gerados pela CLI do shadcn. A CLI depende de rede e de um registro externo, e o projeto precisava de poucos componentes. O resultado é o mesmo modelo de código, sem dependência externa em tempo de build.
11. **Sem `window.confirm`.** As confirmações usam um diálogo próprio (`confirmAction`), acessível e testável.
12. **Ponte de inspeção** (`window.__CASA__`, `__CASA_2D__`, `__CASA_3D__`): acesso somente leitura usado pelos testes de interface para comparar a cena 3D com os dados e converter coordenadas da planta para a tela.

## Preparação para as próximas fases (não implementadas)

- **Fase 2 (análise espacial):** `geometry.ts` já tem *footprints* reais (inclusive L e retrátil aberto), distância entre polígonos, distância até paredes e área livre, que são a base para colisões e circulação.
- **Fase 3 (IA):** as operações puras (`addItem`, `updateItem`, `alignItems`…) servem de alvo para comandos estruturados. A distinção existente/planejado/provisório e os `pendingFields` permitem que a IA respeite dados não confirmados.
- **Fase 4 (financeiro):** os IDs estáveis de itens e ambientes permitem vincular lançamentos.
- **Fase 5 (realismo):** o 3D já é gerado dos dados. É possível trocar materiais procedurais por PBR e itens por GLB sem mudar o modelo.
