# Design system mobile

A identidade visual do web foi preservada: mesmas cores de destaque, mesma legenda de status e mesma família de ícones (Lucide). O que mudou foi a escala, pensada para toque.

## Tokens (`mobile/src/theme/tokens.ts`)

| Token | Claro | Escuro | Uso |
|---|---|---|---|
| `accent` | `#0F766E` | `#2DD4BF` | Ações principais, seleção, abas ativas |
| `planned` | azul | azul claro | Elementos planejados (simulação) |
| `provisional` | âmbar | âmbar claro | Medidas/posições a confirmar |
| `existing` | verde | verde claro | Existente com medidas confirmadas |
| `proposal` | — | — | Proposta futura (cristaleira) |
| `danger` | vermelho | vermelho claro | Excluir, erros |

- **Espaçamento**: escala 4/8 (`xxs 2, xs 4, sm 8, md 12, lg 16, xl 20, xxl 24, xxxl 32`).
- **Raios**: `sm 6, md 10, lg 14, xl 20`.
- **Tipografia**: `display, title, headline, body, bodyStrong, label, footnote, caption, overline`; números com `tabular-nums`.
- **Toque**: `HIT = 44` pt mínimo em todo controle (diretriz Apple/Material).
- **Breakpoints**: tablet quando a menor dimensão ≥ 600 e a largura ≥ 768; layout largo a partir de 1100.
- **Tema**: claro, escuro ou automático (segue o sistema).

## Componentes (`mobile/src/components/ui`)

`AppText`, `Button` (primary, secondary, soft, ghost, danger; estado de carregamento), `IconButton` (rótulo de acessibilidade obrigatório), `Card`/`Section`, `Badge`, `ListRow`, `Segmented`, `SwitchRow`, `Field`/`FieldRow`, `TextField`, `NumberField` (aceita vírgula, converte unidade, mostra mínimo/máximo), `CommitTextField`, `SelectField` (folha com busca), `ColorField`, `Sheet` (folha inferior no celular, centralizada no tablet), `ToastHost`, e estados `EmptyState`, `ErrorState`, `LoadingState`, `Skeleton`.

## Estados de interface

Cada tela trata: carregando (abertura do banco), vazio (sem fotos, busca sem resultado, nada selecionado), erro (falha de gravação, arquivo inválido, falha do 3D com `GLBoundary`), sucesso (avisos breves) e bloqueado (item travado mostra campos desabilitados e aviso).

## Acessibilidade

Rótulos em todos os botões de ícone, papéis (`button`, `header`), unidade lida nos campos numéricos ("Largura em cm"), contraste dos tokens verificado contra fundo claro e escuro, suporte a fonte ampliada do sistema e vibração opcional.

## Ícone e splash

Ícone: casa com paredes internas (planta) em branco sobre `#0F766E`. Ícone adaptativo do Android com fundo, primeiro plano e versão monocromática (Android 13+). Splash com o mesmo símbolo e fundo escuro no modo escuro. Arquivos em `mobile/assets/`.
