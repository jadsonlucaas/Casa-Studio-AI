# Criar móvel a partir de fotografia (caminho A)

Na aba **Fotografias**, cada foto tem o botão **Criar móvel a partir da foto**. A IA estima o tipo
(entre os móveis do catálogo), as medidas, a cor e o material. O usuário revisa tudo numa tela de
revisão e só então o móvel entra no projeto.

## Regras de fidelidade

- O móvel entra com origem **fotografia** e medidas e posição **estimadas** (aparece como provisório).
- Por padrão entra como **planejado**. "Existente" só se o usuário escolher.
- Só cria um item novo. Paredes, ambientes e medidas confirmadas não são tocados (há teste para isso).
- Medidas fora de 0,02–6 m são descartadas e trocadas pela medida típica do catálogo, com aviso.
- A IA só pode escolher ids de móveis do catálogo (nunca estrutura) e materiais de móvel.

## Privacidade

- Nada é enviado sem o usuário clicar em **Analisar foto**, e só com login na conta.
- O app redesenha a foto (no máximo 1568 px, JPEG) antes de enviar, o que remove metadados como GPS.
- A foto vai para a Edge Function do Supabase do próprio projeto e dela para a API da Anthropic.
  A função não grava a foto.

## Peças

| Onde | O quê |
|---|---|
| `supabase/functions/analisar-movel/index.ts` | Edge Function (Deno). Confere o login, valida o pedido e chama a API da Anthropic com saída estruturada. |
| `src/domain/photoFurniture.ts` | Valida a resposta e a converte em rascunho e item do catálogo. |
| `src/sync/analyzeFurniture.ts` | Reduz a imagem e chama a função. |
| `src/components/panels/PhotoFurnitureDialog.tsx` | Diálogo de análise e revisão. |
| `tests/unit/photo-furniture.test.ts`, `tests/e2e/photo-furniture.spec.ts` | Testes (a nuvem e a IA são simuladas). |

## Configuração (uma vez, no painel do Supabase)

1. Criar uma chave de API em console.anthropic.com (Settings → API keys).
2. Supabase → Edge Functions → Secrets: criar `ANTHROPIC_API_KEY` com a chave.
3. (Opcional) `CASA_VISION_MODEL`: o padrão é `claude-opus-5-5`. Use `claude-haiku-5-5` para custo menor.
4. Publicar a função: `supabase functions deploy analisar-movel` (a verificação de JWT fica ligada).

Sem a chave, a função responde "ainda não foi configurada" e o app mostra essa mensagem.

## Custo estimado

Uma foto reduzida tem cerca de 1.600 tokens de entrada. Com `claude-opus-5-5` em esforço baixo, cada
análise custa alguns centavos de dólar. Com `claude-haiku-5-5`, menos de 1 centavo.

## Próxima etapa (caminho B, ainda não feito)

Opcionalmente gerar um modelo 3D detalhado (GLB) a partir da foto para móveis escolhidos.
