# Arquitetura do app mobile

## Visão geral

O app mobile (`mobile/`) é um aplicativo **nativo** em React Native + Expo (não é WebView nem PWA). Ele convive com a aplicação web no mesmo repositório e **reaproveita o domínio da web sem cópia**: as regras de negócio em `src/domain/` (esquema Zod, geometria, encaixe, operações, catálogo, materiais, migrações, residência inicial e formato de troca) são importadas pelo app através do alias `@shared/*`.

```
casa-studio-ai/
├── src/                    ← aplicação web (Vite + React + Konva + R3F + Dexie)
│   └── domain/             ← regras de negócio PURAS, compartilhadas web + mobile
│       └── exchange.ts     ← (novo) formato de exportação/importação comum
├── mobile/                 ← app Expo (este documento)
│   ├── src/app/            ← rotas (Expo Router)
│   ├── src/features/       ← editor 2D, inspetor, 3D, biblioteca, fotos, projetos
│   ├── src/components/ui/  ← design system
│   ├── src/services/       ← persistência (SQLite + arquivos) e troca de arquivos
│   ├── src/stores/         ← Zustand (projeto, interface, preferências)
│   └── tests/              ← Jest + React Native Testing Library
└── docs/MOBILE_*.md
```

## Decisões principais

| Tema | Decisão | Motivo |
|---|---|---|
| Framework | Expo SDK 58, React Native 0.88, React 19, TypeScript estrito | Builds Android/iOS na nuvem (EAS) sem Mac local |
| Navegação | Expo Router (rotas por arquivo) com abas + pilha + modais | Deep links (`casastudio://`) e rotas tipadas |
| Estado | Zustand (mesmo padrão do web) | O `projectStore` é um porte direto: histórico de 100 passos, desfazer/refazer, salvamento automático |
| Dados | **SQLite local** (`expo-sqlite`) + fotos em arquivos (`expo-file-system`) | Equivale ao IndexedDB/Dexie do web. Não é um segundo banco de servidor: cada aparelho guarda os próprios projetos, como cada navegador já fazia |
| Preferências | AsyncStorage (tema, vibração, dica de gestos) | Dados não sensíveis |
| Validação | Zod (esquema do domínio) + React Hook Form nos formulários | Mesmo esquema do web |
| Planta 2D | `react-native-svg` + gestos (`react-native-gesture-handler` v3) | Konva é exclusivo do DOM; o desenho foi portado para SVG mantendo as mesmas regras |
| 3D | `@react-three/fiber/native` + `expo-gl` + three.js | Mesma biblioteca do web; renderização sob demanda para poupar bateria |
| Ícones | `lucide-react-native` | Mesma família do web |
| Troca de dados | Arquivo `.casa.json` (mesmo envelope do web) | Não existe backend; exportar no web e importar no celular (e vice-versa) funciona |

## Camadas

1. **Domínio compartilhado** (`@shared/domain/*`): funções puras, sem React, sem DOM. Nenhuma regra de negócio foi duplicada no mobile.
2. **Serviços** (`mobile/src/services`): `ProjectRepository` (SQLite) e `ImageStore` (arquivos), atrás de interfaces. Nos testes, implementações em memória substituem as nativas (`setStorage`).
3. **Stores** (`mobile/src/stores`): estado de projeto e de interface.
4. **Features** (`mobile/src/features`): lógica de tela (seleção, ferramentas de desenho, ações, cena 3D).
5. **Rotas e componentes** (`mobile/src/app`, `mobile/src/components/ui`).

## Como o código compartilhado é resolvido

- **TypeScript**: `paths` em `mobile/tsconfig.json` (`@shared/*` → `../src/*`), incluindo `../src/domain/**/*.ts`.
- **Metro**: `watchFolders` inclui `../src`; um `resolveRequest` faz com que dependências importadas pelos arquivos compartilhados (`zod`, `polygon-clipping`) sejam resolvidas a partir de `mobile/node_modules`.
- **Jest**: `moduleNameMapper` + `moduleDirectories`.
- **Web**: o lint da raiz (`oxlint`) ignora `mobile/**`; o build web não inclui o app.

## Navegação

| Rota | Tela |
|---|---|
| `(tabs)/index` | Planta (editor 2D) |
| `(tabs)/viewer` | Visualização 3D |
| `(tabs)/library` | Biblioteca de objetos |
| `(tabs)/photos` | Fotografias de referência |
| `(tabs)/project` | Projeto, configurações, exportar/importar, tema |
| `projects` (modal) | Gerenciar projetos e alternativas |
| `element/[type]/[id]` | Propriedades de um elemento (celular) |
| `elements` | Lista de todos os elementos |
| `photo/[id]` | Detalhe da foto |
| `about` | Sobre, privacidade, ajuda de gestos |

## Layout adaptativo

`useResponsive()` classifica a janela como tablet quando a menor dimensão é ≥ 600 pt e a largura ≥ 768 pt. No tablet a planta ganha o **painel de propriedades lateral** (como no web) e a tela Projeto usa duas colunas. Em celular, a seleção mostra um cartão inferior com ações rápidas e abre as propriedades em tela própria. Rotação livre (`orientation: default`) e iPad com `supportsTablet`.

## Ciclo de vida dos dados

1. Primeira abertura: o banco é criado e a residência é semeada **uma única vez** (marcador `residenceSeeded`).
2. Cada alteração passa por `apply()` → histórico → salvamento com atraso de 700 ms.
3. Ao ir para segundo plano, `flushPendingSave()` grava imediatamente.
4. Na abertura, o projeto passa por `migrateAndValidate` (mesmas migrações do web).
