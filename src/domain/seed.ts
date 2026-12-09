/**
 * Projeto inicial: "Minha Residência — Jadson".
 *
 * DADOS CONFIRMADOS (informados pelo usuário):
 *   Sala 3,00 × 3,80 m (11,40 m²) — parte inferior (frente).
 *   Cozinha 3,00 × 3,30 m (9,90 m²) — parte superior.
 *   Mesa de jantar 1,30 × 0,80 m.
 *   Piso porcelanato acetinado cinza-claro; paredes da sala Algodão Egípcio; teto amadeirado.
 *
 * DADOS PROVISÓRIOS (estimativas editáveis, marcadas como tal):
 *   Espessura das paredes (0,15 m), pé-direito (2,60 m), dimensões e posições
 *   de portas/janelas/passagem, dimensões de móveis sem medida informada e
 *   posições de todos os móveis (baseadas na descrição das fotografias).
 *
 * Nenhum elemento além dos descritos pelo usuário é criado.
 */
import { finishFrom, COLOR_ALGODAO_EGIPCIO, COLOR_CINZA_CLARO } from './materials'
import { emptyProject, makeFloor, makeItemFromCatalog, makeOpening, makeRoom, makeWall } from './factory'
import type { Item, Project, Verification, WallFace } from './schema'

export const RESIDENCE_NAME = 'Minha Residência — Jadson'

/** Valores provisórios usados apenas para viabilizar a representação gráfica. */
export const PROVISIONAL = {
  wallThickness: 0.15,
  ceilingHeight: 2.6,
  wainscotHeight: 1.3,
}

/** Medidas internas confirmadas. */
export const CONFIRMED = {
  width: 3.0,
  salaLength: 3.8,
  cozinhaLength: 3.3,
}

const v = (
  dimensions: Verification['dimensions'],
  position: Verification['position'],
  note: string,
  pendingFields: string[] = [],
): Verification => ({ dimensions, position, pendingFields, note })

const POS_FOTO = 'Posição estimada a partir da descrição das fotografias — confirmar.'
const DIM_PEND = 'Dimensões não informadas: valores de representação estimados e editáveis.'

export function createResidenceProject(): Project {
  const t = PROVISIONAL.wallThickness
  const H = PROVISIONAL.ceilingHeight
  const W = CONFIRMED.width
  const Lk = CONFIRMED.cozinhaLength
  const Ls = CONFIRMED.salaLength
  const salaTop = Lk + t // face da divisória do lado da sala
  const salaBottom = salaTop + Ls

  const p = emptyProject(RESIDENCE_NAME)
  p.description =
    'Sala e cozinha alinhadas longitudinalmente. Frente da residência na parte inferior da planta. ' +
    'Itens com selo "Provisório" possuem medidas ou posições ainda não confirmadas.'
  const floor = makeFloor({ name: 'Térreo', ceilingHeight: H, ceilingHeightConfirmation: 'estimado' })
  p.floors = [floor]
  const fid = floor.id

  // ---------- Ambientes (medidas internas confirmadas) ----------
  const cozinha = makeRoom({
    floorId: fid,
    name: 'Cozinha',
    polygon: [
      { x: 0, y: 0 },
      { x: W, y: 0 },
      { x: W, y: Lk },
      { x: 0, y: Lk },
    ],
    floorMaterial: 'piso_porcelanato_acetinado',
    floorColor: COLOR_CINZA_CLARO,
    ceilingMaterial: 'teto_madeira',
    status: 'existente',
    source: 'informado_usuario',
    verification: v('confirmado', 'confirmado', 'Medidas internas informadas: 3,00 × 3,30 m.'),
    notes: 'Piso porcelanato acetinado cinza-claro. Teto amadeirado. Revestimento cerâmico antigo até aproximadamente meia altura; paredes claras na parte superior.',
  })
  const sala = makeRoom({
    floorId: fid,
    name: 'Sala',
    polygon: [
      { x: 0, y: salaTop },
      { x: W, y: salaTop },
      { x: W, y: salaBottom },
      { x: 0, y: salaBottom },
    ],
    floorMaterial: 'piso_porcelanato_acetinado',
    floorColor: COLOR_CINZA_CLARO,
    ceilingMaterial: 'teto_madeira_tabica',
    status: 'existente',
    source: 'informado_usuario',
    verification: v('confirmado', 'confirmado', 'Medidas internas informadas: 3,00 × 3,80 m.'),
    notes: 'Piso porcelanato acetinado cinza-claro. Paredes na cor Algodão Egípcio. Teto amadeirado com tabica.',
  })
  p.rooms = [cozinha, sala]

  // ---------- Paredes ----------
  const wallVerification = v(
    'estimado',
    'confirmado',
    'Espessura e altura (pé-direito) não confirmadas: valores provisórios. A posição deriva das medidas internas confirmadas.',
    ['thickness', 'height'],
  )
  const exterior: WallFace = { finish: finishFrom('parede_pintura_fosca', '#d6d5d0'), wainscot: null }
  const salaFace: WallFace = { finish: finishFrom('parede_pintura_fosca', COLOR_ALGODAO_EGIPCIO), wainscot: null }
  const cozinhaFace: WallFace = {
    finish: finishFrom('parede_pintura_fosca', '#f3f1ea'),
    wainscot: { height: PROVISIONAL.wainscotHeight, finish: finishFrom('parede_revestimento_ceramico', '#e2dccd'), heightConfirmation: 'estimado' },
  }
  const mkWall = (name: string, sx: number, sy: number, ex: number, ey: number, left: WallFace, right: WallFace, partition = false) =>
    makeWall({
      floorId: fid,
      name,
      start: { x: sx, y: sy },
      end: { x: ex, y: ey },
      thickness: t,
      height: H,
      status: 'existente',
      source: 'informado_usuario',
      verification: structuredClone(wallVerification),
      faces: { left: structuredClone(left), right: structuredClone(right) },
      partition,
    })

  // Sentido início→fim: "left" = normal (dy, -dx) em coordenadas Y para baixo.
  const wFundo = mkWall('Parede de fundo (cozinha)', -t, -t / 2, W + t, -t / 2, exterior, cozinhaFace)
  const wCozEsq = mkWall('Parede lateral esquerda (cozinha)', -t / 2, 0, -t / 2, Lk + t / 2, cozinhaFace, exterior)
  const wCozDir = mkWall('Parede lateral direita (cozinha)', W + t / 2, 0, W + t / 2, Lk + t / 2, exterior, cozinhaFace)
  const wDivisoria = mkWall('Parede divisória sala/cozinha (até o teto)', 0, Lk + t / 2, W, Lk + t / 2, cozinhaFace, salaFace)
  const wSalaEsq = mkWall('Parede lateral esquerda (sala)', -t / 2, Lk + t / 2, -t / 2, salaBottom, salaFace, exterior)
  const wSalaDir = mkWall('Parede lateral direita (sala)', W + t / 2, Lk + t / 2, W + t / 2, salaBottom, exterior, salaFace)
  const wFachada = mkWall('Fachada (sala)', -t, salaBottom + t / 2, W + t, salaBottom + t / 2, salaFace, exterior)
  p.walls = [wFundo, wCozEsq, wCozDir, wDivisoria, wSalaEsq, wSalaDir, wFachada]

  // ---------- Aberturas (existentes; dimensões e posições provisórias) ----------
  const openVer = (extra: string) => v('estimado', 'estimado', `Dimensões e posição exata não confirmadas. ${extra}`, ['width', 'height', 'offset'])
  const portaFrontal = makeOpening({
    kind: 'door',
    wallId: wFachada.id,
    offset: 2.35 + t,
    width: 0.8,
    height: 2.1,
    name: 'Porta frontal (madeira)',
    status: 'existente',
    source: 'informado_usuario',
    verification: openVer('Porta rente à fachada.'),
    color: '#7a5233',
  })
  portaFrontal.swing = 'left' // abre para dentro da sala
  const janelaFrontal = makeOpening({
    kind: 'window',
    wallId: wFachada.id,
    offset: 0.95 + t,
    width: 1.2,
    height: 1.0,
    sillHeight: 1.1,
    name: 'Janela frontal',
    status: 'existente',
    source: 'informado_usuario',
    verification: openVer('Peitoril estimado.'),
  })
  const passagem = makeOpening({
    kind: 'opening',
    wallId: wDivisoria.id,
    offset: 0.55,
    width: 0.8,
    height: 2.1,
    name: 'Passagem sala/cozinha (deslocada à esquerda)',
    status: 'existente',
    source: 'informado_usuario',
    verification: openVer('Passagem deslocada para a esquerda.'),
  })
  const janelaCozinha = makeOpening({
    kind: 'window',
    wallId: wFundo.id,
    offset: 1.85 + t,
    width: 1.0,
    height: 1.0,
    sillHeight: 1.1,
    name: 'Janela sobre a pia',
    status: 'existente',
    source: 'informado_usuario',
    verification: openVer('Parede escolhida por estar sobre a pia; as laterais são ocupadas por cooktop/balcão e armários/geladeira.'),
  })
  const portaExterna = makeOpening({
    kind: 'door',
    wallId: wFundo.id,
    offset: 0.55 + t,
    width: 0.8,
    height: 2.1,
    name: 'Porta externa da cozinha (madeira)',
    status: 'existente',
    source: 'informado_usuario',
    verification: openVer('Parede e posição da porta externa precisam ser confirmadas.'),
    color: '#7a5233',
  })
  portaExterna.swing = 'right' // abre para dentro da cozinha
  p.openings = [portaFrontal, janelaFrontal, passagem, janelaCozinha, portaExterna]

  // ---------- Itens existentes / planejados ----------
  const item = (catalogId: string, x: number, y: number, o: Partial<Item>): Item =>
    makeItemFromCatalog(catalogId, fid, { x, y }, { status: 'existente', source: 'fotografia', ...o })

  const salaCenterY = (salaTop + salaBottom) / 2
  const cozCenterY = Lk / 2

  const items: Item[] = [
    // ---- Sala ----
    item('mesa_jantar', 1.9, salaTop + 1.0, {
      name: 'Mesa de jantar',
      width: 1.3,
      depth: 0.8,
      height: 0.76,
      cornerRadius: 0.08,
      finishLabel: 'Tampo amadeirado, cantos arredondados, estrutura metálica dourada',
      accentColor: '#c9a54a',
      source: 'informado_usuario',
      verification: v('confirmado', 'estimado', 'Comprimento 1,30 m e largura 0,80 m confirmados. Altura pendente (0,76 m é estimativa). ' + POS_FOTO, ['height']),
    }),
    item('cadeira', 1.9, salaTop + 0.35, {
      name: 'Cadeira 1',
      rotation: 0,
      verification: v('estimado', 'estimado', 'Duas cadeiras visíveis nas fotografias. ' + DIM_PEND + ' ' + POS_FOTO, ['width', 'depth', 'height']),
    }),
    item('cadeira', 1.9, salaTop + 1.65, {
      name: 'Cadeira 2',
      rotation: 180,
      verification: v('estimado', 'estimado', 'Duas cadeiras visíveis nas fotografias. ' + DIM_PEND + ' ' + POS_FOTO, ['width', 'depth', 'height']),
    }),
    item('estante', W - 0.175, salaTop + 0.5, {
      name: 'Estante vertical amadeirada',
      rotation: 90,
      finishLabel: 'Estrutura amadeirada, quatro compartimentos visíveis',
      verification: v('pendente', 'estimado', 'Dimensões pendentes de confirmação. ' + DIM_PEND + ' ' + POS_FOTO, ['width', 'depth', 'height']),
    }),
    item('roteador', W - 0.175, salaTop + 0.5, {
      name: 'Roteador de internet',
      rotation: 90,
      elevation: 0.9,
      verification: v('estimado', 'estimado', DIM_PEND + ' Local de apoio (sobre a estante) estimado.', ['width', 'depth', 'height', 'elevation']),
    }),
    item('tv', W - 0.03, salaCenterY + 0.85, {
      name: 'Televisão (instalada na parede lateral)',
      rotation: 90,
      verification: v('pendente', 'estimado', 'Tamanho da TV não informado. Parede lateral escolhida provisoriamente. ' + DIM_PEND, ['width', 'height', 'elevation']),
    }),
    item('luminaria_central', W / 2, salaCenterY, {
      name: 'Iluminação central (sala)',
      elevation: H - 0.08,
      verification: v('estimado', 'estimado', 'Tipo e dimensões da luminária não informados. Posição central.', ['width', 'depth', 'height']),
    }),
    // Sofá planejado (simulação)
    item('sofa_l', 0.775, salaBottom - 0.075 - 0.975, {
      name: 'Sofá em L (simulação planejada)',
      status: 'planejado',
      source: 'informado_usuario',
      rotation: 270,
      verification: v('estimado', 'estimado', 'Hipótese inicial de planejamento (1,95 × 1,00 m; chaise 1,55 m) — não é medida de produto adquirido.'),
    }),
    // ---- Cozinha ----
    item('pia', 1.85, 0.275, {
      name: 'Pia de aço inoxidável',
      finishLabel: 'Aço inoxidável',
      verification: v('pendente', 'estimado', 'Pia posicionada sob a janela. ' + DIM_PEND, ['width', 'depth', 'height']),
    }),
    item('escorredor', 2.25, 0.25, {
      name: 'Escorredor de louças',
      verification: v('pendente', 'estimado', DIM_PEND + ' ' + POS_FOTO, ['width', 'depth', 'height']),
    }),
    item('balcao', 0.275, 1.3, {
      name: 'Balcão branco (suporte do cooktop)',
      rotation: 270,
      finish: finishFrom('movel_mdf', '#f4f4f2'),
      verification: v('pendente', 'estimado', DIM_PEND + ' ' + POS_FOTO, ['width', 'depth', 'height']),
    }),
    item('cooktop', 0.275, 1.3, {
      name: 'Cooktop preto (5 bocas)',
      rotation: 270,
      finishLabel: 'Vidro preto, cinco bocas',
      verification: v('pendente', 'estimado', DIM_PEND + ' Instalado sobre o balcão branco.', ['width', 'depth']),
    }),
    item('balcao', 0.25, 2.25, {
      name: 'Balcão auxiliar amadeirado',
      rotation: 270,
      width: 0.9,
      depth: 0.5,
      finish: finishFrom('movel_madeira', '#a77b52'),
      accentColor: '#f1eee6',
      finishLabel: 'Estrutura amadeirada com portas claras',
      verification: v('pendente', 'estimado', DIM_PEND + ' ' + POS_FOTO, ['width', 'depth', 'height']),
    }),
    item('forno_eletrico', 0.25, 2.25, {
      name: 'Forno elétrico',
      rotation: 270,
      verification: v('pendente', 'estimado', DIM_PEND + ' Local de apoio (sobre o balcão auxiliar) estimado.', ['width', 'depth', 'height']),
    }),
    item('porta_temperos', 0.05, 1.3, {
      name: 'Porta-temperos',
      rotation: 270,
      verification: v('pendente', 'estimado', DIM_PEND + ' ' + POS_FOTO, ['width', 'depth', 'height', 'elevation']),
    }),
    item('paneleiro', W - 0.275, 0.3, {
      name: 'Paneleiro com nichos',
      rotation: 90,
      finishLabel: 'Amadeirado com portas claras e nichos',
      accentColor: '#f1eee6',
      verification: v('pendente', 'estimado', DIM_PEND + ' ' + POS_FOTO, ['width', 'depth', 'height']),
    }),
    item('armario_inferior', W - 0.275, 1.3, {
      name: 'Armário de cozinha — módulos inferiores',
      rotation: 90,
      accentColor: '#f1eee6',
      finishLabel: 'Amadeirado com portas claras',
      verification: v('pendente', 'estimado', DIM_PEND + ' ' + POS_FOTO, ['width', 'depth', 'height']),
    }),
    item('armario_superior', W - 0.175, 1.3, {
      name: 'Armário de cozinha — módulos superiores',
      rotation: 90,
      accentColor: '#f1eee6',
      finishLabel: 'Amadeirado com portas claras',
      verification: v('pendente', 'estimado', DIM_PEND + ' ' + POS_FOTO, ['width', 'depth', 'height', 'elevation']),
    }),
    item('geladeira', W - 0.375, 2.4, {
      name: 'Geladeira Brastemp (inox)',
      rotation: 90,
      finishLabel: 'Acabamento inox',
      verification: v('pendente', 'estimado', 'Modelo exato não informado. ' + DIM_PEND, ['width', 'depth', 'height']),
    }),
    item('galao_agua', W - 0.2, 3.05, {
      name: 'Galões de água',
      verification: v('pendente', 'estimado', 'Quantidade e dimensões não informadas (representado um volume). ' + POS_FOTO, ['width', 'depth', 'height']),
    }),
    item('luminaria_central', W / 2, cozCenterY, {
      name: 'Iluminação central (cozinha)',
      elevation: H - 0.08,
      verification: v('estimado', 'estimado', 'Tipo e dimensões da luminária não informados. Posição central.', ['width', 'depth', 'height']),
    }),
  ]
  p.items = items
  return p
}
