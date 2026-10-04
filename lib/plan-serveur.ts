import { VectorTile, type VectorTileFeature } from '@mapbox/vector-tile'
import { PbfReader } from 'pbf'

/**
 * Le plan OpenStreetMap des images qui accompagnent les liens, dessiné sur le serveur, où la carte du jeu ne tourne pas.
 * On lit les mêmes tuiles vectorielles d'OpenFreeMap que la carte, et on trace en SVG les couches lisibles à l'échelle
 * d'une image d'aperçu (l'eau, la végétation, les zones habitées, les routes et les voies ferrées) avec les couleurs et
 * les épaisseurs du style « Liberty » de la carte (lib/plan-osm.json), voilées de blanc comme les aperçus des réseaux
 * publiés (lib/plan-sobre.ts). Le cadre se calcule comme la carte calcule le sien : le réseau tient dans la zone, à la
 * marge près, dans la projection de Mercator des tuiles.
 */

/** Une forme du plan, en pixels de l'image : toutes les formes d'une même couche en un seul chemin. */
export interface Forme {
  d: string
  remplissage?: string
  trait?: string
  epaisseur?: number
  opacite?: number
}

export interface Plan {
  formes: Forme[]
  /** Place un point [lon, lat] sur l'image. */
  projeter: (p: [number, number]) => [number, number]
  /** Le zoom de la carte du jeu qui montrerait ce cadre. */
  zoom: number
}

export interface Marges {
  top: number
  right: number
  bottom: number
  left: number
}

/** Le côté d'une tuile vectorielle sur la carte du jeu, en pixels d'écran. */
const TUILE = 512
const ZOOM_TUILES_MAX = 14
const TILEJSON = 'https://tiles.openfreemap.org/planet'

const mondeX = (lon: number) => ((lon + 180) / 360) * TUILE
const mondeY = (lat: number) => {
  const s = Math.sin((lat * Math.PI) / 180)
  return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * TUILE
}

/** Une valeur qui varie avec le zoom comme une interpolation exponentielle du style, constante hors de ses paliers. */
const expo =
  (base: number, paliers: [number, number][]) =>
  (z: number): number => {
    if (z <= paliers[0]![0]) return paliers[0]![1]
    for (let i = 1; i < paliers.length; i += 1) {
      const [z0, v0] = paliers[i - 1]!
      const [z1, v1] = paliers[i]!
      if (z > z1) continue
      const t = base === 1 ? (z - z0) / (z1 - z0) : (base ** (z - z0) - 1) / (base ** (z1 - z0) - 1)
      return v0 + (v1 - v0) * t
    }
    return paliers.at(-1)![1]
  }

/** Une couleur CSS (#rgb, #rrggbb, rgb(), rgba(), hsl(), hsla()) en composantes 0-255 et opacité 0-1. */
function rgba(couleur: string): [number, number, number, number] {
  const c = couleur.trim()
  if (c.startsWith('#')) {
    const h = c.length === 4 ? [...c.slice(1)].map((x) => x + x).join('') : c.slice(1)
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), 1]
  }
  const v = c
    .slice(c.indexOf('(') + 1, c.lastIndexOf(')'))
    .split(',')
    .map((x) => parseFloat(x))
  if (c.startsWith('rgb')) return [v[0]!, v[1]!, v[2]!, v[3] ?? 1]
  // hsl(teinte, saturation %, luminosité %)
  const [h, s, l] = [v[0]! / 360, v[1]! / 100, v[2]! / 100]
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s
  const p = 2 * l - q
  const canal = (t: number) => {
    const u = t < 0 ? t + 1 : t > 1 ? t - 1 : t
    return u < 1 / 6 ? p + (q - p) * 6 * u : u < 1 / 2 ? q : u < 2 / 3 ? p + (q - p) * (2 / 3 - u) * 6 : p
  }
  return [canal(h + 1 / 3) * 255, canal(h) * 255, canal(h - 1 / 3) * 255, v[3] ?? 1]
}
const css = ([r, g, b, a]: [number, number, number, number]) => `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${+a.toFixed(3)})`

/** Une couleur qui passe d'une teinte à l'autre entre deux zooms, comme une interpolation linéaire du style. */
const melange =
  (z0: number, a: string, z1: number, b: string) =>
  (z: number): string => {
    const t = Math.min(1, Math.max(0, (z - z0) / (z1 - z0)))
    const [x, y] = [rgba(a), rgba(b)]
    return css([0, 1, 2, 3].map((i) => x[i]! + (y[i]! - x[i]!) * t) as [number, number, number, number])
  }

type Proprietes = Record<string, number | string | boolean>
type ParZoom<T> = T | ((z: number) => T)
const auZoom = <T>(v: ParZoom<T>, z: number): T => (typeof v === 'function' ? (v as (z: number) => T)(z) : v)

interface Couche {
  source: string
  filtre?: (p: Proprietes) => boolean
  /** Le plan ne dessine la couche qu'entre ces zooms, comme le style. */
  zmin?: number
  zmax?: number
  remplissage?: ParZoom<string>
  trait?: ParZoom<string>
  epaisseur?: ParZoom<number>
  opacite?: ParZoom<number>
}

const classe =
  (...noms: string[]) =>
  (p: Proprietes) =>
    noms.includes(String(p.class))
const horsTunnel = (p: Proprietes) => p.brunnel !== 'tunnel'
const route =
  (...noms: string[]) =>
  (p: Proprietes) =>
    noms.includes(String(p.class)) && horsTunnel(p) && p.ramp !== 1
const BORDURE_ROUTE = '#e9ac77'
const LARGEUR_GRANDE_ROUTE = expo(1.2, [
  [5, 0.4],
  [6, 0.7],
  [7, 1.75],
  [20, 22],
])

/**
 * Les couches du style « Liberty » retenues, dans son ordre et avec ses valeurs (lib/plan-osm.json). Les ponts prennent
 * l'aspect des routes ; les tunnels, les bâtiments et les écritures ne sont pas dessinés.
 */
const COUCHES: Couche[] = [
  { source: 'park', remplissage: '#d8e8c8', opacite: 0.7 },
  {
    source: 'landuse',
    filtre: classe('residential'),
    zmax: 12,
    remplissage: melange(9, 'hsla(0,3%,85%,0.84)', 12, 'hsla(35,57%,88%,0.49)'),
  },
  { source: 'landcover', filtre: classe('wood'), remplissage: 'hsla(98,61%,72%,0.7)', opacite: 0.4 },
  { source: 'landcover', filtre: classe('grass'), remplissage: 'rgba(176,213,154,1)', opacite: 0.3 },
  { source: 'landuse', filtre: classe('pitch'), remplissage: '#DEE3CD' },
  { source: 'landuse', filtre: classe('cemetery'), remplissage: 'hsl(75,37%,81%)' },
  { source: 'landuse', filtre: classe('hospital'), remplissage: '#fde' },
  { source: 'landuse', filtre: classe('school'), remplissage: 'rgb(236,238,204)' },
  {
    source: 'waterway',
    filtre: (p) => p.class === 'river' && horsTunnel(p),
    trait: '#a0c8f0',
    epaisseur: expo(1.2, [
      [11, 0.5],
      [20, 6],
    ]),
  },
  {
    source: 'waterway',
    filtre: (p) => p.class !== 'river' && horsTunnel(p),
    trait: '#a0c8f0',
    epaisseur: expo(1.3, [
      [13, 0.5],
      [20, 6],
    ]),
  },
  { source: 'water', filtre: horsTunnel, remplissage: 'rgb(158,189,255)' },
  { source: 'landcover', filtre: classe('sand'), remplissage: 'rgba(247,239,195,1)' },
  { source: 'aeroway', zmin: 11, remplissage: 'rgba(229,228,224,1)', opacite: 0.7 },
  {
    source: 'transportation',
    filtre: route('minor'),
    trait: '#cfcdca',
    opacite: expo(1, [
      [12, 0],
      [12.5, 1],
    ]),
    epaisseur: expo(1.2, [
      [12, 0.5],
      [13, 1],
      [14, 4],
      [20, 20],
    ]),
  },
  {
    source: 'transportation',
    filtre: route('secondary', 'tertiary'),
    trait: BORDURE_ROUTE,
    epaisseur: expo(1.2, [
      [8, 1.5],
      [20, 17],
    ]),
  },
  { source: 'transportation', filtre: route('primary', 'trunk'), trait: BORDURE_ROUTE, epaisseur: LARGEUR_GRANDE_ROUTE },
  { source: 'transportation', filtre: route('motorway'), zmin: 5, trait: BORDURE_ROUTE, epaisseur: LARGEUR_GRANDE_ROUTE },
  {
    source: 'transportation',
    filtre: route('minor'),
    trait: '#fff',
    epaisseur: expo(1.2, [
      [13.5, 0],
      [14, 2.5],
      [20, 18],
    ]),
  },
  {
    source: 'transportation',
    filtre: route('secondary', 'tertiary'),
    trait: '#fea',
    epaisseur: expo(1.2, [
      [6.5, 0],
      [8, 0.5],
      [20, 13],
    ]),
  },
  {
    source: 'transportation',
    filtre: route('primary', 'trunk'),
    trait: '#fea',
    epaisseur: expo(1.2, [
      [5, 0],
      [7, 1],
      [20, 18],
    ]),
  },
  {
    source: 'transportation',
    filtre: route('motorway'),
    zmin: 5,
    trait: '#fc8',
    epaisseur: expo(1.2, [
      [5, 0],
      [7, 1],
      [20, 18],
    ]),
  },
  {
    source: 'transportation',
    filtre: (p) => (p.class === 'rail' || p.class === 'transit') && horsTunnel(p),
    trait: '#bbb',
    epaisseur: expo(1.4, [
      [14, 0.4],
      [15, 0.75],
      [20, 2],
    ]),
  },
]

/** Le fond du plan et le voile blanc posé dessus, comme sur les aperçus. */
export const FOND = '#f8f4f0'
export const VOILE = { couleur: '#fff', opacite: 0.35 }

let modele: { url: string; lu: number } | null = null
/** L'adresse des tuiles du jour : OpenFreeMap publie une nouvelle version du plan chaque semaine. */
async function adresseTuiles() {
  if (modele && Date.now() - modele.lu < 6 * 3600_000) return modele.url
  const r = await fetch(TILEJSON, { signal: AbortSignal.timeout(5000), next: { revalidate: 21600 } } as RequestInit)
  const url = ((await r.json()) as { tiles?: string[] }).tiles?.[0]
  if (!url) throw new Error('Tuiles introuvables')
  modele = { url, lu: Date.now() }
  return url
}

async function lireTuile(modeleUrl: string, z: number, x: number, y: number) {
  const r = await fetch(modeleUrl.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)), {
    signal: AbortSignal.timeout(8000),
    // Une version de tuile ne change jamais : elle se garde.
    cache: 'force-cache',
  })
  if (!r.ok) throw new Error(`Tuile ${z}/${x}/${y} : ${r.status}`)
  return new VectorTile(new PbfReader(new Uint8Array(await r.arrayBuffer())))
}

/**
 * Le plan d'une zone de l'image qui contient le cadre [[ouest, sud], [est, nord]], à `marges` près des bords. `finesse`
 * donne le nombre de pixels de l'image par pixel de la carte du jeu : à 1,5, tout est dessiné une fois et demie plus
 * gros que sur un écran. Sans tuiles (serveur injoignable), le plan est vide : l'image garde son fond et le réseau.
 */
export async function planServeur(o: {
  largeur: number
  hauteur: number
  cadre: [[number, number], [number, number]]
  marges: Marges
  finesse: number
  zoomMax?: number
}): Promise<Plan> {
  const [[ouest, sud], [est, nord]] = o.cadre
  const utile = {
    w: (o.largeur - o.marges.left - o.marges.right) / o.finesse,
    h: (o.hauteur - o.marges.top - o.marges.bottom) / o.finesse,
  }
  const [w0, h0] = [mondeX(est) - mondeX(ouest), mondeY(sud) - mondeY(nord)]
  const zoomMax = o.zoomMax ?? 13.5
  const zoom = Math.max(0, Math.min(zoomMax, Math.log2(Math.min(w0 > 0 ? utile.w / w0 : Infinity, h0 > 0 ? utile.h / h0 : Infinity))))
  const echelle = 2 ** zoom
  // Le centre du cadre, en pixels du monde à ce zoom, tombe au centre de la zone utile de l'image.
  const [cx, cy] = [((mondeX(ouest) + mondeX(est)) / 2) * echelle, ((mondeY(nord) + mondeY(sud)) / 2) * echelle]
  const [ix, iy] = [
    o.marges.left + (o.largeur - o.marges.left - o.marges.right) / 2,
    o.marges.top + (o.hauteur - o.marges.top - o.marges.bottom) / 2,
  ]
  const projeterMonde = (X: number, Y: number): [number, number] => [ix + (X - cx) * o.finesse, iy + (Y - cy) * o.finesse]
  const projeter = ([lon, lat]: [number, number]) => projeterMonde(mondeX(lon) * echelle, mondeY(lat) * echelle)

  const zt = Math.max(0, Math.min(ZOOM_TUILES_MAX, Math.floor(zoom)))
  const cote = TUILE * 2 ** (zoom - zt)
  const n = 2 ** zt
  const [X0, X1] = [cx - ix / o.finesse, cx + (o.largeur - ix) / o.finesse]
  const [Y0, Y1] = [cy - iy / o.finesse, cy + (o.hauteur - iy) / o.finesse]
  const tuiles: [number, number][] = []
  for (let x = Math.max(0, Math.floor(X0 / cote)); x <= Math.min(n - 1, Math.floor(X1 / cote)); x += 1)
    for (let y = Math.max(0, Math.floor(Y0 / cote)); y <= Math.min(n - 1, Math.floor(Y1 / cote)); y += 1) tuiles.push([x, y])

  let lues: { x: number; y: number; tuile: VectorTile }[] = []
  try {
    const url = await adresseTuiles()
    lues = await Promise.all(tuiles.map(async ([x, y]) => ({ x, y, tuile: await lireTuile(url, zt, x, y) })))
  } catch {
    return { formes: [], projeter, zoom }
  }

  const arrondi = (v: number) => Math.round(v * 10) / 10
  const formes: Forme[] = []
  for (const c of COUCHES) {
    if ((c.zmin !== undefined && zoom < c.zmin) || (c.zmax !== undefined && zoom >= c.zmax)) continue
    const epaisseur = c.epaisseur === undefined ? undefined : auZoom(c.epaisseur, zoom) * o.finesse
    const opacite = c.opacite === undefined ? 1 : auZoom(c.opacite, zoom)
    if (opacite <= 0 || (epaisseur !== undefined && epaisseur <= 0.05)) continue
    const surface = c.remplissage !== undefined
    const morceaux: string[] = []
    for (const { x, y, tuile } of lues) {
      const couche = tuile.layers[c.source]
      if (!couche) continue
      for (let i = 0; i < couche.length; i += 1) {
        const f: VectorTileFeature = couche.feature(i)
        if (f.type !== (surface ? 3 : 2) || (c.filtre && !c.filtre(f.properties))) continue
        // Une forme hors de l'image ne se dessine pas.
        const [bx0, by0, bx1, by1] = f.bbox()
        const [ax, ay] = projeterMonde((x + bx0! / f.extent) * cote, (y + by0! / f.extent) * cote)
        const [bx, by] = projeterMonde((x + bx1! / f.extent) * cote, (y + by1! / f.extent) * cote)
        if (bx < 0 || by < 0 || ax > o.largeur || ay > o.hauteur) continue
        for (const anneau of f.loadGeometry()) {
          let chemin = ''
          let precedent: [number, number] | null = null
          anneau.forEach((p, k) => {
            const [px, py] = projeterMonde((x + p.x / f.extent) * cote, (y + p.y / f.extent) * cote)
            const q: [number, number] = [arrondi(px), arrondi(py)]
            // Un point à moins d'un demi-pixel du précédent ne change rien au dessin.
            if (precedent && k < anneau.length - 1 && Math.abs(q[0] - precedent[0]) + Math.abs(q[1] - precedent[1]) < 0.5) return
            chemin += `${chemin ? 'L' : 'M'}${q[0]} ${q[1]}`
            precedent = q
          })
          if (chemin) morceaux.push(surface ? `${chemin}Z` : chemin)
        }
      }
    }
    if (!morceaux.length) continue
    formes.push({
      d: morceaux.join(''),
      ...(surface ? { remplissage: auZoom(c.remplissage!, zoom) } : { trait: auZoom(c.trait!, zoom), epaisseur }),
      opacite,
    })
  }
  return { formes, projeter, zoom }
}
