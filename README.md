# CASA STUDIO AI — Fase 1 (MVP funcional)

Aplicação local para planejamento residencial: planta baixa 2D com precisão métrica, visualização 3D sincronizada, biblioteca de móveis paramétricos, simulador de sofás, materiais, fotografias de referência, histórico de alterações e backup em JSON.

Tudo funciona **no seu aparelho**, inclusive sem internet. Os projetos e as fotografias ficam no armazenamento do navegador (IndexedDB). Opcionalmente, ao entrar numa conta em **Sincronizar**, eles também são copiados para a nuvem para abrir no celular e em outros aparelhos (veja a seção 4.1). Sem login, nada é enviado para a internet.

O primeiro projeto, **“Minha Residência — Jadson”**, é cadastrado automaticamente na primeira abertura.

---

## 1. Instalação

Requisitos: **Node.js 20 ou superior** (testado com Node 22) e npm.

```bash
cd casa-studio-ai
npm install
```

## 2. Execução

```bash
npm run dev          # modo desenvolvimento → http://localhost:5173
```

Versão de produção (aplicação executável estática):

```bash
npm run build        # gera a pasta dist/
npm run preview      # serve dist/ em http://localhost:4173
```

A pasta `dist/` pode ser servida por qualquer servidor estático (por exemplo `npx serve dist`). Ela não abre por duplo clique no `index.html` porque navegadores bloqueiam módulos JavaScript via `file://`.

## 3. Testes

```bash
npm run typecheck    # verificação de tipos TypeScript
npm run test         # testes unitários (Vitest)
npm run test:e2e     # testes de interface no navegador (Playwright)
npm run test:all     # os três em sequência
```

Na primeira execução do Playwright em um computador novo, instale o navegador com `npx playwright install chromium`. O arquivo `playwright.config.ts` usa automaticamente um Chromium local se encontrar um. Para apontar outro navegador, defina `PW_CHROME=/caminho/do/chrome`.

---

## 4. Como usar

| Área | O que faz |
|---|---|
| **Barra superior** | Nome do projeto (duplo clique renomeia), novo, abrir/gerenciar, salvar, criar alternativa de layout, desfazer, refazer, 2D / 3D / dividida, importar, exportar, tema claro/escuro, ajuda e configurações. |
| **Painel esquerdo** | Ambientes, Paredes, Portas, Janelas, Móveis, Eletrodomésticos, Iluminação, Materiais e Fotografias de referência. |
| **Área central** | Editor 2D (Konva) e/ou 3D (Three.js). Paleta inferior com selecionar, panorâmica, parede, ambiente, porta, janela, medir, enquadrar e painel de referências. |
| **Painel direito** | Propriedades do elemento selecionado: dimensões, posição, rotação, elevação, material, cor, brilho, opacidade, textura, bloqueio, visibilidade, situação (existente/planejado/provisório) e informações técnicas. |
| **Barra inferior** | Zoom, escala, unidade (m/cm/mm), coordenadas do cursor, grade, encaixe, bloqueio da estrutura, área selecionada/ocupada/livre e status do salvamento. |

**Editor 2D:** clique para selecionar, Shift+clique ou retângulo de seleção para vários, arraste para mover (com encaixe na grade, nas faces das paredes e linhas auxiliares de alinhamento), alças para redimensionar e girar, botão direito para o menu de contexto, roda do mouse para zoom, Espaço+arrastar ou botão do meio para panorâmica.

**3D:** clique seleciona; clique e arraste um objeto já selecionado para movê-lo sobre o piso (a alteração aparece no 2D). Vistas: perspectiva, superior, isométrica e interna (setas para andar). Botões para exibir/ocultar paredes, teto, móveis e sombras.

**Tirar fotos:** o botão da barra superior (no celular: **Mais → Tirar fotos da casa**, ou **Fotos** na tela 3D) fotografa a planta 2D inteira (paredes, móveis e medidas, sem a grade) e cada ambiente por dentro, na altura dos olhos: até 4 cantos e 2 paredes opostas, sempre com paredes, teto e móveis. As fotos aparecem numa galeria por ambiente, para ampliar e baixar (no celular, salvar ou compartilhar). Elas não ficam guardadas no projeto: ao fechar a janela, basta tirar de novo.

Atalhos principais: `V` selecionar, `H` panorâmica, `W` parede, `R` ambiente (ou girar 90° com seleção), `M` medir, `D` porta, `J` janela, `Del` excluir, `Ctrl+D` duplicar, `L` bloquear, `Ctrl+Z`/`Ctrl+Y` desfazer/refazer, `Ctrl+S` salvar, `1`/`2`/`3` modos de visualização, `F` enquadrar, `F1` ajuda.

---

### 4.1 Sincronização entre aparelhos (notebook ↔ celular)

1. No notebook, toque no ícone de nuvem na barra superior (no celular: ícone de nuvem no topo ou **Mais → Sincronizar com outros aparelhos**).
2. Na primeira vez, escolha **Criar conta** (e-mail e senha) e confirme pelo link enviado por e-mail. Depois use **Entrar** com a mesma conta nos dois aparelhos.
3. A partir daí, cada alteração é salva primeiro no aparelho e enviada à nuvem em seguida. O outro aparelho recebe ao abrir o app, ao voltar para a aba ou em até 30 segundos.

Como funciona:

- Banco na nuvem: Supabase (projeto `casa-studio-ai`, plano gratuito). Cada projeto é guardado inteiro, como no arquivo `.casa.json`, na tabela `projects`; as fotografias ficam no bucket privado `project-images`. Regras de segurança (RLS) garantem que cada conta só vê os próprios dados.
- O conteúdo do projeto não é alterado pela sincronização: medidas, elementos e marcações de provisório chegam exatamente como foram salvos.
- Sem internet, o app continua funcionando e envia as alterações quando a conexão voltar.
- Se o mesmo projeto for alterado em dois aparelhos antes de sincronizar, as duas versões são mantidas: a mais recente fica com o nome original e a outra aparece como “(cópia de conflito)”.
- A cópia inicial da residência criada num aparelho novo, se não for editada, não é enviada; ao entrar na conta, o app abre os projetos que já estão na nuvem.
- Configuração: `src/sync/config.ts` (URL e chave publicável do Supabase, que podem ser trocadas pelas variáveis `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY`; `VITE_SYNC_DISABLED=1` desliga a sincronização). O app nativo em `mobile/` ainda não sincroniza.

## 5. Funcionalidades implementadas (Fase 1)

- **Projetos:** criar, renomear, duplicar, excluir com confirmação, abrir anteriores, alternativas de layout (cópia vinculada sem alterar o original), salvamento automático (cerca de 0,6 s após cada alteração) e recuperação após fechar o navegador.
- **Editor 2D métrico:** paredes (desenho em sequência, comprimento, espessura e altura editáveis, arrastar extremidades com paredes conectadas), divisórias, ambientes (polígono, área e perímetro), portas, janelas e passagens (arrastáveis ao longo da parede, com folha e arco de abertura), móveis (arrastar, girar, redimensionar, duplicar, excluir, bloquear), seleção múltipla, alinhamento, zoom/panorâmica sem alterar dimensões reais, grade, encaixe, linhas auxiliares, cotas automáticas (medidas dos ambientes, dimensões do objeto e distância até as paredes), distância entre dois objetos e ferramenta de medição manual com medições salvas.
- **3D sincronizado:** gerado a partir da mesma fonte de dados do 2D (Zustand). Paredes com recortes reais de portas e janelas, barrado cerâmico, piso e teto por ambiente, móveis paramétricos, seleção, edição por arraste, iluminação e sombras.
- **Biblioteca** com 51 objetos paramétricos (sala, cozinha, quarto, banheiro, estrutura, iluminação e utilidades) e **móvel personalizado** com dimensões livres. Nada é inserido automaticamente.
- **Simulador de sofás:** tipo (2 lugares, 3 lugares, L, chaise, retrátil), largura, profundidade, altura, lugares, braços, comprimento e lado da chaise, profundidade fechado/aberto, estados fechado/parcial/aberto, tecido e cor, além de um botão para comparar com outro modelo.
- **Proposta de cristaleira** para a estante, marcada como *proposta futura*: porta de vidro, LED, orientação vertical/horizontal, livros e taças.
- **Materiais:** 29 materiais simplificados (pisos, paredes, tetos, móveis e esquadrias) com textura procedural, cor, brilho, opacidade, escala e orientação da textura.
- **Fotografias de referência:** importar, nomear, associar a ambiente, ampliar, excluir com confirmação, organizar por ambiente e comparar em um painel flutuante que fica aberto durante a edição. As fotos permanecem locais.
- **Histórico:** desfazer/refazer de até 150 passos. Um arraste conta como um único passo.
- **Importação/Exportação JSON** com validação (Zod), versão do esquema, migrações e fotografias embutidas.
- **Fidelidade:** cada elemento registra se é *existente* ou *planejado*, a situação de medidas e posição (confirmada, estimada ou pendente), os campos pendentes, a origem da informação e uma observação. A planta usa contorno tracejado laranja para provisório e azul para planejado. O painel do projeto lista todas as medidas pendentes.

---

## 6. Testes executados

**Unitários (Vitest), 31 testes** em `tests/unit/`:
- O projeto inicial respeita as medidas confirmadas (11,40 + 9,90 = 21,30 m², largura 3,00 m), a sala fica na frente e a cozinha atrás, a mesa mede 1,30 × 0,80 com altura pendente, o sofá em L é planejado com 1,95 × 1,00 e chaise de 1,55, paredes e pé-direito são provisórios e não há elementos inventados.
- Geometria: área por união sem dupla contagem, rotação, footprint do sofá em L e do retrátil, distâncias até paredes e entre objetos, área livre e peças de parede com aberturas.
- Unidades e formatação pt-BR, operações (comprimento de parede, duplicar, excluir parede com aberturas, bloqueio, alinhamento).
- Validação e migração (arquivo inválido, esquema mais novo, referências quebradas).
- Persistência em IndexedDB, exportação e importação com fotografia (*round-trip* byte a byte), desfazer/refazer e gesto contínuo como passo único.

**Interface (Playwright, Chromium real com WebGL), 18 testes** em `tests/e2e/acceptance.spec.ts`, cobrindo todos os critérios da seção 28: abrir a aplicação e ver sala e cozinha; alternar 2D/3D/dividida; selecionar, arrastar, redimensionar e girar um móvel conferindo o objeto 3D correspondente; adicionar e excluir; alterar cor e material; medir e ver cotas (também em cm); alterar dimensões e configuração do sofá; reorganizar a mesa e os móveis da cozinha; arrastar no 3D e ver o 2D atualizado; bloquear paredes; importar fotografias e recuperá-las após reabrir; desfazer e refazer; salvar, fechar e reabrir; salvamento automático; exportar e reimportar com verificação de integridade; rejeitar arquivo inválido; alternativa de layout sem alterar o original, duplicar e excluir projeto; desenhar parede e inserir porta e janela. Os testes também verificam a ausência de erros no console.

---

## 7. Medidas pendentes de confirmação

Cadastradas como **provisórias**, marcadas visualmente e editáveis:

| Item | Valor provisório usado |
|---|---|
| Espessura de todas as paredes | 0,15 m |
| Pé-direito / altura das paredes | 2,60 m |
| Altura do revestimento cerâmico da cozinha | 1,30 m (“aproximadamente meia altura”) |
| Porta frontal: largura, altura e posição | 0,80 × 2,10 m, à direita da fachada |
| Janela frontal: largura, altura, peitoril e posição | 1,20 × 1,00 m, peitoril 1,10 m, à esquerda |
| Passagem sala/cozinha: largura, altura e posição | 0,80 × 2,10 m, deslocada à esquerda |
| Janela da cozinha | 1,00 × 1,00 m, peitoril 1,10 m, na parede de fundo sobre a pia |
| Porta externa da cozinha: parede e posição | 0,80 × 2,10 m, parede de fundo à esquerda |
| Altura da mesa de jantar | 0,76 m |
| Cadeiras, estante, TV, roteador, luminárias | dimensões genéricas |
| Geladeira, cooktop, balcões, pia, armários, paneleiro, forno, porta-temperos, escorredor, galões | dimensões genéricas |
| Lado das paredes de cooktop/balcão e de armários/geladeira | cooktop e balcão à esquerda, armários e geladeira à direita |
| Parede da TV | lateral direita da sala |
| Posição de todos os móveis | estimada a partir da descrição das fotografias |
| Cor exata “Algodão Egípcio” | aproximação `#ece3d0` |
| Acabamento externo das paredes | não informado; cor neutra apenas para representação |

Para confirmar uma medida, edite o valor e use **“Marcar medidas e posição como confirmadas”** no painel de propriedades.

---

## 8. Limitações conhecidas

- Os móveis são **modelos geométricos simplificados** e proporcionais, não reproduções de produtos reais. Ainda não há importação de modelos GLTF/GLB; a arquitetura já separa forma paramétrica (`shape`) e dados, o que permite adicionar isso depois.
- As texturas são **procedurais**: padrões desenhados em canvas, sem fotos de material.
- Paredes são retângulos ao longo do eixo. Cantos são resolvidos por sobreposição, sem esquadria (*miter*) automática. Ao mudar a espessura, a parede cresce igualmente para os dois lados do eixo, e os ambientes não são recalculados.
- Ambientes são polígonos desenhados à parte das paredes; não há detecção automática de ambientes fechados.
- Há um único pavimento na interface, embora o modelo de dados já suporte vários.
- A edição pelo 3D cobre seleção e arraste sobre o piso. Rotação e redimensionamento são feitos no 2D ou no painel.
- A escala na barra inferior (1:N) é aproximada, considerando 96 dpi.
- Sem login na sincronização, os dados ficam só no navegador em uso. Limpar os dados do site apaga os projetos, por isso entre numa conta ou exporte backups regularmente.
- Colisões, circulação e sugestões são da Fase 2 e **não** foram implementadas.

## 9. Dependências

| Pacote | Uso |
|---|---|
| react, react-dom 19 | Interface |
| typescript 7, vite 8 | Linguagem e build |
| tailwindcss 4 (+ clsx, tailwind-merge) | Estilos; componentes no padrão shadcn/ui escritos localmente |
| lucide-react | Ícones |
| konva, react-konva | Editor 2D |
| three, @react-three/fiber, @react-three/drei | Motor 3D |
| zustand | Estado (fonte única de dados) |
| dexie | IndexedDB |
| zod | Validação e esquema versionado |
| polygon-clipping | União e interseção de polígonos (área ocupada sem dupla contagem) |
| vitest, fake-indexeddb | Testes unitários |
| @playwright/test | Testes de interface |

## 10. Próximos passos recomendados

1. **Confirmar as medidas pendentes** (lista acima), principalmente a espessura das paredes, o pé-direito e as posições de portas e janelas.
2. Importar as fotografias reais de cada ambiente e ajustar as posições dos móveis existentes.
3. **Fase 2, quando autorizada:** colisões, sobreposição, objetos fora dos ambientes, abertura de portas, gavetas e geladeira, circulação com as faixas configuráveis (<60, 60–79, 80–89, ≥90 cm) e comparação de layouts.
4. Biblioteca com modelos GLB e cotas lineares editáveis na planta.

Documentação técnica: [docs/ARQUITETURA.md](docs/ARQUITETURA.md) e [docs/MODELO_DE_DADOS.md](docs/MODELO_DE_DADOS.md).
