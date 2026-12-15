# Status da implementação mobile

Atualizado em 15/12/2026. Versão do app: 1.0.0.

## Pronto

- App nativo Expo SDK 58 (Android, iOS, celulares, tablets Android e iPad), rotação livre, tema claro/escuro.
- Domínio da web reaproveitado sem cópia (`@shared/domain`); formato de exportação comum extraído para `src/domain/exchange.ts`.
- Persistência local: SQLite + fotos em arquivos; salvamento automático e ao sair do app; migrações.
- Residência inicial semeada uma vez, com medidas confirmadas preservadas e itens provisórios sinalizados.
- Projetos: criar, abrir, renomear, duplicar, alternativa de layout, excluir com confirmação.
- Planta 2D por gestos: pan, pinça, enquadrar, grade, encaixe com guias, selecionar, arrastar, girar, duplicar, excluir, bloquear, ocultar; desenhar paredes e ambientes; medir; cotas; folgas; inserir portas/janelas/passagens.
- Propriedades completas (móveis, paredes, aberturas, ambientes, medições), simulador de sofá, proposta de cristaleira, acabamentos.
- Biblioteca com busca, escolha de ambiente e móvel personalizado.
- Visualização 3D com predefinições de câmera e camadas.
- Fotos: câmera e galeria, associação a ambiente, exclusão.
- Exportar/importar `.casa.json` compatível com o web.
- Painel de propriedades lateral no tablet; cartão de seleção e tela de propriedades no celular.
- Ícone, ícone adaptativo/monocromático Android e splash próprios.
- EAS: perfis development, preview (APK), production (AAB/IPA), submit e update.
- 49 testes Jest/RNTL passando; fluxos Maestro escritos.

## Pendente (próximas versões)

| Item | Observação |
|---|---|
| Seleção múltipla e alinhamento | No web existe; no mobile a seleção é única |
| Tela dividida 2D + 3D no tablet | Boa candidata para iPad/tablet na horizontal |
| Arrastar móvel diretamente no 3D | Edição hoje pela planta/propriedades |
| Sombras no 3D | Desligadas por desempenho; avaliar em aparelho real |
| Comparar foto com o projeto (sobreposição) | Existe no web |
| Executar Maestro e testes em aparelhos reais | Exige emulador/aparelho e build de preview |
| `eas init` e publicação | Dependem da conta Expo e das contas de loja do responsável |
| Capturas de tela para as lojas | Gerar a partir do build de preview |

## Não aplicável (sem backend no sistema)

Login, API remota, TanStack Query, SecureStore, push, biometria e sincronização. Ver `MOBILE_API_INTEGRATION.md`.

## Regras de fidelidade da residência

Nenhum elemento novo foi inventado no projeto da residência. As medidas confirmadas (sala 3,00 × 3,80 m; cozinha 3,00 × 3,30 m; mesa 1,30 × 0,80 m) vêm do mesmo `seed.ts` do web e são verificadas por teste. Valores provisórios (paredes 0,15 m, pé-direito 2,60 m, barrado 1,30 m, posições estimadas) aparecem em âmbar e na lista de pendências.
