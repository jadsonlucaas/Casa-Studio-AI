# Inventário de funcionalidades e matriz de equivalência web ↔ mobile

Classificações usadas:

- **Equivalente**: mesma funcionalidade e mesma regra de negócio (o código do domínio é o mesmo arquivo).
- **Adaptada**: mesma finalidade, com interação redesenhada para toque/tela pequena.
- **Nova no mobile**: recurso que só faz sentido no aparelho.
- **Parcial**: existe, mas com escopo menor que o web (detalhe na coluna de observações).
- **Pendente**: não implementada nesta versão; listada em `MOBILE_IMPLEMENTATION_STATUS.md`.
- **Não aplicável**: o recurso não existe no sistema de origem ou não se aplica a um app local-first.

> Contexto: o Casa Studio AI web é **local-first**. Não há backend, API, login, banco remoto nem notificações. O app mobile segue o mesmo modelo, sem inventar serviços que não existem.

## 1. Projetos e dados

| Funcionalidade (web) | Onde no web | Mobile | Classificação | Observações |
|---|---|---|---|---|
| Projeto inicial com a residência (seed) | `domain/seed.ts` | Semeado uma única vez no primeiro uso | Equivalente | Mesmo `seed.ts`; medidas confirmadas preservadas (sala 3,00×3,80; cozinha 3,00×3,30; mesa 1,30×0,80) |
| Novo projeto / renomear / duplicar / excluir com confirmação | `Dialogs.tsx` | Tela **Projetos** (modal) | Adaptada | Exclusão com `Alert` nativo de confirmação |
| Alternativa de layout sem alterar o original | `Dialogs.tsx` | Tela **Projetos** | Equivalente | `domain/operations` compartilhado |
| Salvamento automático | `projectStore` + Dexie | `projectStore` + SQLite (debounce 700 ms) | Adaptada | Também grava ao ir para segundo plano (`AppState`) |
| Indicador de salvamento / "Salvar agora" | `StatusBar`, `TopBar` | Indicador no cabeçalho da planta | Adaptada | Sem botão manual; o salvamento é imediato ao sair do app |
| Desfazer / refazer (100 passos) | `projectStore` | Botões no cabeçalho da planta | Equivalente | Mesmo limite |
| Exportar projeto (JSON com fotografias) | `persistence/io.ts` | Projeto › Exportar (folha de compartilhamento) | Equivalente | Mesmo envelope `.casa.json` via `domain/exchange.ts` — arquivos trocáveis entre web e mobile |
| Importar projeto e rejeitar arquivo inválido | `persistence/io.ts` | Projeto › Importar (seletor de arquivos) | Equivalente | Mesma validação Zod e migrações |
| Migração de versões do esquema | `domain/migrations.ts` | Aplicada ao abrir e importar | Equivalente | |

## 2. Planta baixa 2D

| Funcionalidade (web) | Mobile | Classificação | Observações |
|---|---|---|---|
| Pan e zoom (mouse/roda) | Arrastar com um dedo, pinça para zoom, toque duplo para enquadrar | Adaptada | `react-native-gesture-handler` + SVG |
| Grade e passo de encaixe | Projeto › Grade de encaixe | Equivalente | |
| Encaixe automático (grade, paredes, alinhamentos) com guias | Ao arrastar móveis | Equivalente | `domain/snapping.ts` compartilhado |
| Selecionar elemento | Toque; prioridade aberturas › móveis › paredes › medições › ambientes | Adaptada | Área de toque ampliada (44 pt) |
| Mover móvel | Arrastar o móvel selecionado | Adaptada | Com encaixe e respeito a bloqueio |
| Girar 90°, duplicar, excluir, bloquear, ocultar | Cartão de seleção (celular) / painel lateral (tablet) | Adaptada | |
| Mover com setas do teclado | — | Não aplicável | Substituído por arrastar e por campos numéricos de posição |
| Seleção múltipla e alinhamento | — | Pendente | Mobile usa seleção única |
| Desenhar parede | Ferramenta Parede: toques sucessivos | Adaptada | |
| Desenhar ambiente (polígono) | Ferramenta Ambiente + "Concluir" | Adaptada | |
| Medir distância e cotas | Ferramenta Medir; cotas automáticas ligáveis | Equivalente | |
| Inserir porta, janela, passagem na parede | Propriedades da parede | Adaptada | |
| Áreas de circulação (folgas) | Desenhadas na planta | Equivalente | |
| Cores por status (existente / planejado / provisório / proposta) | Mesma legenda | Equivalente | Tokens em `theme/tokens.ts` copiados do CSS web |
| Bloquear estrutura | Projeto › Bloquear estrutura | Equivalente | |

## 3. Propriedades (painel direito do web)

| Funcionalidade | Mobile | Classificação |
|---|---|---|
| Dimensões, posição, rotação, elevação com unidade escolhida | Tela de propriedades / painel no tablet, teclado decimal, vírgula aceita | Adaptada |
| Status (existente/planejado), confirmação de medidas, pendências | Seção Status | Equivalente |
| Simulador de sofá (tipo, chaise, lado, retrátil) | Seção Sofá | Equivalente |
| Proposta de cristaleira e iluminação LED | Seção Proposta | Equivalente |
| Material, cor, acabamento, textura | Editor de acabamento | Equivalente |
| Parede: espessura, altura, faces, barrado | Propriedades da parede | Equivalente |
| Abertura: largura, altura, peitoril, dobradiça, lado | Propriedades da abertura | Equivalente |
| Ambiente: nome, piso, área, perímetro, área livre | Propriedades do ambiente | Equivalente |
| Informações técnicas | Seção técnica | Equivalente |

## 4. Biblioteca, 3D, fotografias, ajuda

| Funcionalidade (web) | Mobile | Classificação | Observações |
|---|---|---|---|
| Biblioteca por categorias e busca | Aba **Biblioteca** | Adaptada | Ao adicionar, volta à planta com o item selecionado |
| Móvel personalizado | Biblioteca › Personalizado | Equivalente | |
| Visualização 3D com órbita | Aba **3D** (R3F nativo + expo-gl) | Adaptada | Arrastar orbita, pinça aproxima |
| Predefinições de câmera | Perspectiva, Superior, Isométrica, Interna | Equivalente | |
| Mostrar/ocultar paredes, teto, móveis | Interruptores | Equivalente | |
| Sombras e passeio com teclado no 3D | — | Pendente / Não aplicável | Sombras desligadas por desempenho em aparelhos modestos; teclado não se aplica |
| Arrastar móvel no 3D atualizando o 2D | — | Pendente | Edição continua pela planta e pelas propriedades |
| Tela dividida 2D + 3D | — | Pendente | Candidata para tablets na horizontal |
| Importar fotografias e associar ao ambiente | Aba **Fotos** (galeria) | Equivalente | Fotos gravadas em `Documents/images/` |
| Tirar foto com a câmera | Aba **Fotos** | Nova no mobile | Permissão pedida só no uso |
| Comparar foto com o projeto (sobreposição) | — | Pendente | |
| Atalhos de teclado e ajuda (F1) | Dica de gestos + tela **Sobre** | Adaptada | |
| Tema claro/escuro | Automático + escolha manual | Adaptada | |
| Vibração ao selecionar | Projeto › Vibração | Nova no mobile | |

## 5. Itens do escopo técnico pedido que não se aplicam

| Item | Situação | Motivo |
|---|---|---|
| Autenticação, sessão, refresh token | Não aplicável | O sistema não possui login nem backend |
| TanStack Query / API REST | Não aplicável | Não há API remota; consultas são locais (SQLite) |
| SecureStore | Não aplicável | Não há token ou segredo para guardar |
| Notificações push | Não aplicável | Não há servidor que as envie nem regra de negócio documentada |
| Biometria (LocalAuthentication) | Não aplicável | Sem conta/sessão a proteger; pode ser opção futura de bloqueio local |
| Sincronização entre aparelhos | Não aplicável | Troca de dados por arquivo `.casa.json` (compatível com o web) |
