// Copie de lib/modele.ts, faite par scripts/fonction-communaute.mjs : ne pas modifier ici.
import { courbe } from './courbe.ts'
import { coutLigne, totalCout } from './couts.ts'
import { FORMULE } from './formule.ts'
import { BOUTS_PROJETS, TERMINUS } from './terminus.ts'
import type { Terrain } from './terrain.ts'
import type { Chantier, Estimation, Mandat, ModeLigne, OptionsLigne } from './types.ts'
import type { IdVille, Ville } from './villes.ts'

/**
 * Estimation du coût et de la fréquentation d'une ligne tracée par le joueur.
 *
 * Le coût additionne la voie, les stations et les ouvrages qu'impose le terrain (lib/couts.ts), calés sur
 * 53 chantiers français (docs/couts.md).
 *
 * La fréquentation suit la formule retenue par le moteur de fréquentation (scripts/modele/moteur.py,
 * docs/modele.md), écrite dans lib/formule.ts : elle a été choisie parmi des milliers d'autres, calées
 * sur plus d'une centaine de lignes de métro, de tram et de bus d'une vingtaine de villes françaises,
 * et jugées sur des lignes et des villes absentes de leur calage. Ce module ne fait que la calculer :
 * les coefficients, les distances et la constante de chaque ville viennent tous de lib/formule.ts.
 */
export const DUREE_CHANTIER: Record<ModeLigne, number> = { tram: 5, bus: 3, metro: 8, cable: 4 }
/** Les rues ne sont pas droites : un tracé réel est plus long que la somme des segments. Le métro a sa propre règle. */
const DETOUR: Record<Exclude<ModeLigne, 'metro'>, number> = { tram: 1.12, bus: 1.12, cable: 1 }
/**
 * Un métro réel est plus long que les segments droits entre ses stations, et d'autant plus qu'il serpente. Sur 540 paires
 * de stations de 24 lignes des cinq réseaux, la voie d'OpenStreetMap fait en moyenne 5,2 % de plus que la ligne droite :
 * 1,3 % pour une ligne droite, plus 4,16 fois l'allongement de la courbe qui passe par ses stations (scripts/detours.ts).
 */
const DETOUR_METRO = { base: 0.013, sinuosite: 4.16 }
/** Distance en deçà de laquelle un habitant est considéré comme déjà desservi, et où se mesure la concurrence. */
const DEJA_DESSERVI = 400
/** Poids d'un emploi dans la mesure de la concurrence, comme dans le moteur. */
const POIDS_EMPLOI_CONCURRENCE = 0.3
/** Jusqu'où compte la couronne du bassin, et le bassin large. */
const COURONNE = 1000
const LARGE = 2000
/** Rayon du centre-ville, pour la part des arrêts au centre. */
const CENTRE = 1500

/** Fourchette affichée : le réel se situe dans cet intervalle pour huit lignes sur dix du calage. */
export const FOURCHETTE = FORMULE.fourchette

/** La distance autour d'un arrêt où la formule compte les habitants et les emplois. */
export const rayonBassin = (mode: ModeLigne) => (mode === 'metro' ? FORMULE.rayonMetro : FORMULE.rayonAutres)

const MY = 111320
/** Mètres par degré de longitude à une latitude donnée. */
export const metresParDegre = (latitude: number) => 111320 * Math.cos((latitude * Math.PI) / 180)
/** Distance en mètres, les longitudes comptées à la latitude de la ville. */
export const distance = (mx: number) => (a: [number, number], b: [number, number]) => Math.hypot((a[0] - b[0]) * mx, (a[1] - b[1]) * MY)

export interface Carreaux {
  /** [lon, lat, habitants, emplois, déjà desservi (0 ou 1)] */
  cellules: Float64Array[]
  index: Map<string, number[]>
  /** Mètres par degré de longitude à la latitude de la ville. */
  mx: number
  /** Constante de la formule pour la ville (lib/formule.ts). */
  constante: number
  /** Le centre de la ville, [lon, lat], d'où se mesure la distance au centre. */
  centre: [number, number]
  ville: IdVille
  /** Le relief et les grands cours d'eau, pour le coût des ouvrages ; sans eux, la voie et les stations seulement. */
  terrain?: Terrain
  /** Les arrêts du réseau actuel, [lon, lat, métro (1) ou tram (0)] : un prolongement doit partir de l'un d'eux. */
  existants: number[][]
}

const TUILE = 500

export function preparerCarreaux(
  brut: number[][],
  arrets: number[][],
  ville: Pick<Ville, 'id' | 'latitude' | 'centre'>,
  terrain?: Terrain,
): Carreaux {
  const mx = metresParDegre(ville.latitude)
  const metres = distance(mx)
  const cle = (lon: number, lat: number) => `${Math.floor((lon * mx) / TUILE)}:${Math.floor((lat * MY) / TUILE)}`
  const indexArrets = new Map<string, [number, number][]>()
  for (const [lon, lat] of arrets) {
    const k = cle(lon!, lat!)
    const l = indexArrets.get(k) ?? []
    l.push([lon!, lat!])
    indexArrets.set(k, l)
  }
  const cellules: Float64Array[] = []
  const index = new Map<string, number[]>()
  brut.forEach(([lon, lat, pop, jobs], i) => {
    const p: [number, number] = [lon!, lat!]
    let desservi = 0
    const tx = Math.floor((lon! * mx) / TUILE)
    const ty = Math.floor((lat! * MY) / TUILE)
    for (let dx = -1; dx <= 1 && !desservi; dx += 1) {
      for (let dy = -1; dy <= 1 && !desservi; dy += 1) {
        for (const a of indexArrets.get(`${tx + dx}:${ty + dy}`) ?? []) {
          if (metres(p, a) <= DEJA_DESSERVI) {
            desservi = 1
            break
          }
        }
      }
    }
    cellules.push(Float64Array.of(lon!, lat!, pop!, jobs!, desservi))
    const k = cle(lon!, lat!)
    const l = index.get(k) ?? []
    l.push(i)
    index.set(k, l)
  })
  return { cellules, index, mx, constante: FORMULE.constantes[ville.id], centre: ville.centre, ville: ville.id, terrain, existants: arrets }
}

/** La somme des segments droits d'un tracé, en mètres. */
function longueurDroite(points: [number, number][], mx: number) {
  const metres = distance(mx)
  let m = 0
  for (let i = 1; i < points.length; i += 1) m += metres(points[i - 1]!, points[i]!)
  return m
}

/**
 * La longueur de voie d'une ligne, en km. Un métro compte ses détours selon qu'il serpente : on mesure combien la courbe
 * qui passe par ses points (celle que dessine la carte) est plus longue que ses segments droits.
 */
export function longueurKm(arrets: [number, number][], mode: ModeLigne, mx: number, boucle = false) {
  const ferme = estBoucle(boucle, arrets)
  const droit = longueurDroite(traceFerme(arrets, ferme), mx)
  if (mode !== 'metro') return (droit / 1000) * DETOUR[mode]
  const allongement = droit > 0 ? Math.max(0, longueurDroite(courbe(arrets, mx, ferme), mx) / droit - 1) : 0
  return (droit / 1000) * (1 + DETOUR_METRO.base + DETOUR_METRO.sinuosite * allongement)
}

/** Distance, en mètres, en deçà de laquelle le premier point d'un prolongement est bien la station existante. */
const ECART_TERMINUS = 150

/**
 * Le premier point d'un prolongement doit être une station du réseau actuel, du même mode : une station de
 * métro pour un métro, un arrêt de tram pour un tram, le terminus d'un bus à haut niveau de service ou d'un
 * téléphérique pour ces deux modes (lib/terminus.ts). Sinon, la ligne est une ligne à part entière.
 */
export function prolongementPossible(
  mode: ModeLigne,
  depart: [number, number] | undefined,
  carreaux: Pick<Carreaux, 'mx' | 'existants' | 'ville'>,
) {
  if (!depart) return false
  const metres = distance(carreaux.mx)
  if (mode === 'bus' || mode === 'cable') return TERMINUS[carreaux.ville][mode].some((t) => metres(depart, t) <= ECART_TERMINUS)
  const genre = mode === 'metro' ? 1 : 0
  return carreaux.existants.some((a) => a[2] === genre && metres(depart, [a[0]!, a[1]!]) <= ECART_TERMINUS)
}

/** En deçà, en mètres, le premier point d'une ligne est bien le terminus de la ligne du joueur qu'elle continue. */
export const ECART_SUITE = 60

/** Ce qu'il faut savoir d'une ligne pour reconnaître qu'elle en continue une autre. */
type TraceMandat = { mode: ModeLigne; arrets: [number, number][]; mandat: Mandat; aPart?: boolean; boucle?: boolean }

/**
 * La ligne du joueur que celle-ci continue : décidée à un mandat précédent, du même mode, et commençant ou finissant là
 * où celle-ci commence. Sa station de départ est alors déjà construite. Le lien de partage n'a pas à le dire : la suite
 * se reconnaît à son tracé, dans le jeu comme à la relecture d'une partie.
 */
export function suiteDe<L extends TraceMandat>(ligne: TraceMandat, lignes: readonly L[], mx: number): L | undefined {
  const depart = ligne.arrets[0]
  // Une boucle n'a pas de bout : elle ne continue rien, et rien ne la continue.
  if (!depart || ligne.boucle) return undefined
  const metres = distance(mx)
  return lignes.find(
    (l) =>
      l !== ligne &&
      !l.boucle &&
      l.mandat < ligne.mandat &&
      l.mode === ligne.mode &&
      [l.arrets[0], l.arrets.at(-1)].some((t) => t !== undefined && metres(t, depart) <= ECART_SUITE),
  )
}

/**
 * Le prolongement du catalogue que cette ligne continue : un projet décidé à un mandat précédent, du même mode, dont
 * elle part de la dernière station (lib/terminus.ts). Cette station sera construite avec lui. Comme pour un terminus
 * existant, on accepte un départ à 150 m : on pose souvent le premier arrêt sur la gare voisine de la future station.
 */
export function projetContinue(
  ligne: TraceMandat,
  chantiers: readonly Pick<Chantier, 'id' | 'mandat'>[],
  mx: number,
): { id: string; mandat: Mandat; ligne: string } | undefined {
  const depart = ligne.arrets[0]
  if (!depart || ligne.boucle) return undefined
  const metres = distance(mx)
  for (const c of chantiers) {
    const p = BOUTS_PROJETS[c.id]
    if (p && c.mandat < ligne.mandat && p.mode === ligne.mode && p.bouts.some((b) => metres(b.pos, depart) <= ECART_TERMINUS))
      return { id: c.id, mandat: c.mandat, ligne: p.ligne }
  }
  return undefined
}

/**
 * La première station d'une ligne est déjà payée quand la ligne continue l'une de vos lignes ou un prolongement du
 * catalogue décidés à un mandat précédent : on le reconnaît au tracé, dans le jeu comme sur le serveur. Une ligne que le
 * joueur a mise à part n'en continue aucune, et paie sa première station.
 */
export const premiereStationPayee = <L extends TraceMandat>(
  ligne: TraceMandat,
  lignes: readonly L[],
  chantiers: readonly Pick<Chantier, 'id' | 'mandat'>[],
  mx: number,
) => !ligne.aPart && !ligne.boucle && Boolean(suiteDe(ligne, lignes, mx) ?? projetContinue(ligne, chantiers, mx))

/** Quels points du tracé sont des stations : tous, sauf les points de passage, et toujours les deux terminus. */
/** Une boucle demande au moins trois stations : en deçà, elle ne ferait qu'un aller-retour. */
export const estBoucle = (boucle: boolean | undefined, arrets: readonly unknown[]) => Boolean(boucle) && arrets.length >= 3

/** Le tracé dessiné d'une ligne : une boucle revient à son premier point. */
export const traceFerme = <P>(arrets: readonly P[], boucle?: boolean): P[] =>
  estBoucle(boucle, arrets) ? [...arrets, arrets[0]!] : [...arrets]

export function stationsDuTrace(nombre: number, passages: number[] = []) {
  const passe = new Set(passages)
  return Array.from({ length: nombre }, (_, i) => i === 0 || i === nombre - 1 || !passe.has(i))
}

export function estimer(mode: ModeLigne, arrets: [number, number][], carreaux: Carreaux, options: OptionsLigne = {}): Estimation {
  const { mx } = carreaux
  const metres = distance(mx)
  // La longueur et le relief suivent tout le tracé ; le bassin de voyageurs ne compte que les stations.
  const estStation = stationsDuTrace(arrets.length, options.passages)
  // Une boucle revient à sa première station : le tronçon qui la referme compte, sans station de plus.
  const boucle = estBoucle(options.boucle, arrets)
  const trace = boucle ? [...arrets, arrets[0]!] : arrets
  // La première station existe déjà : celle d'une ligne existante qu'on prolonge, ou celle d'une de vos lignes qu'on continue.
  const prolonge = !boucle && ((Boolean(options.prolonge) && prolongementPossible(mode, arrets[0], carreaux)) || Boolean(options.suite))
  const km = longueurKm(arrets, mode, mx, boucle)
  const detail = coutLigne(mode, trace, km, mx, carreaux.ville, carreaux.terrain, {
    estStation: boucle ? [...estStation, false] : estStation,
    prolonge,
  })
  const stations = arrets.filter((_, i) => estStation[i])
  const cout = totalCout(detail)
  const c = FORMULE.coefficients
  const r = rayonBassin(mode)
  const w = FORMULE.poidsEmplois
  // Pour chaque carreau à portée de la ligne, la distance à l'arrêt le plus proche.
  const portee = Math.max(r, FORMULE.poidsCouronne ? COURONNE : 0, DEJA_DESSERVI, c.bassinLarge ? LARGE : 0)
  const pas = Math.ceil(portee / TUILE)
  const proches = new Map<number, number>()
  for (const a of stations) {
    const tx = Math.floor((a[0] * mx) / TUILE)
    const ty = Math.floor((a[1] * MY) / TUILE)
    for (let dx = -pas; dx <= pas; dx += 1) {
      for (let dy = -pas; dy <= pas; dy += 1) {
        for (const i of carreaux.index.get(`${tx + dx}:${ty + dy}`) ?? []) {
          const cel = carreaux.cellules[i]!
          const d = metres([cel[0]!, cel[1]!], a)
          if (d > portee) continue
          const avant = proches.get(i)
          if (avant === undefined || d < avant) proches.set(i, d)
        }
      }
    }
  }
  let habitants = 0
  let emplois = 0
  let habitantsNonDesservis = 0
  let poidsNouveau = 0
  let loin = 0
  let large = 0
  let autour = 0
  let dejaServi = 0
  for (const [i, d] of proches) {
    const cel = carreaux.cellules[i]!
    const hab = cel[2]!
    const emp = cel[3]!
    const deja = cel[4]!
    if (d <= r) {
      habitants += hab
      emplois += emp
      if (!deja) {
        habitantsNonDesservis += hab
        poidsNouveau += hab + w * emp
      }
    }
    if (d <= COURONNE) loin += hab + w * emp
    if (d <= LARGE) large += hab + w * emp
    if (d <= DEJA_DESSERVI) {
      autour += hab + POIDS_EMPLOI_CONCURRENCE * emp
      if (deja) dejaServi += hab + POIDS_EMPLOI_CONCURRENCE * emp
    }
  }
  const poids = habitants + w * emplois
  const auCentre = stations.map((a) => metres(a, carreaux.centre))
  const variables = {
    bassin: Math.log1p(poids + FORMULE.poidsCouronne * Math.max(0, loin - poids)),
    stations: Math.log(Math.max(1, stations.length)),
    // Les voyageurs dépendent de la longueur à vol d'oiseau entre les stations, comme avant : le détour ne change que le prix.
    longueur: Math.log(Math.max(0.5, longueurDroite(trace, mx) / 1000)),
    distanceCentre: Math.log1p(Math.min(...auCentre) / 1000),
    partCentre: auCentre.filter((d) => d < CENTRE).length / Math.max(1, stations.length),
    concurrence: autour > 0 ? dejaServi / autour : 0,
    bassinLarge: Math.log1p(large),
  }
  // À Paris, le métro compte ses voyageurs aux entrées, sans les correspondances : on estime pareil.
  let exposant = carreaux.constante + FORMULE.modes[mode] + (FORMULE.ajustements[carreaux.ville]?.[mode] ?? 0)
  for (const [nom, coefficient] of Object.entries(c) as [keyof typeof variables, number][]) exposant += coefficient * variables[nom]
  const voyageurs = stations.length >= 2 && poids > 0 ? Math.exp(exposant) : 0
  const nouveaux = poids > 0 ? voyageurs * (poidsNouveau / poids) : 0
  return {
    km,
    cout,
    duree: DUREE_CHANTIER[mode],
    voyageurs: Math.round(voyageurs),
    bas: Math.round(voyageurs * FOURCHETTE.bas),
    haut: Math.round(voyageurs * FOURCHETTE.haut),
    nouveaux: Math.round(nouveaux),
    habitants: Math.round(habitants),
    emplois: Math.round(emplois),
    habitantsNonDesservis: Math.round(habitantsNonDesservis),
    detail,
  }
}
