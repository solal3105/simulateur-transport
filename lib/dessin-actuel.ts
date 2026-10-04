import type { FeatureCollection, MultiLineString, Point } from 'geojson'
import type { FilterSpecification, LayerSpecification } from 'maplibre-gl'

import { stationsExistantes, type ModeExistant, type ReseauActuel } from './reseau'

/**
 * Le réseau actuel tel que la carte du jeu le dessine (components/carte/Carte.tsx), partagé avec les aperçus des réseaux
 * publiés et les images et vidéos à partager : d'abord les voies de métro et de tram du fond, en gris, qu'on ne voit
 * que là où aucune ligne en service ne passe encore, sur les lignes en chantier ; puis chaque ligne en service dans sa
 * couleur, cerclée de blanc, le métro par-dessus le tram et les trains ; enfin ses stations et les gares. Ce module ne
 * dépend d'aucun navigateur : le serveur s'en sert pour les images qui accompagnent les liens.
 */

/** Les couleurs du réseau actuel : chaque ligne a la sienne, le gris reste pour les voies et les lignes sans couleur connue. */
export const COULEURS_ACTUEL = {
  tram: '#9a9288',
  metroActuel: '#5d5852',
  gare: '#3f3a35',
}

/** L'ordre de dessin des lignes existantes, du train régional au métro, qui passe dessus. */
export const RANG_MODE: Record<ModeExistant, number> = { train: 0, rer: 1, bus: 2, tram: 2, cable: 3, metro: 4 }

/** Les épaisseurs suivent le zoom : ×0,6 au zoom 10, ×1,4 au zoom 13, ×3 au zoom 15, en progression exponentielle. */
export const PALIERS_LARGEUR: [number, number][] = [
  [10, 0.6],
  [13, 1.4],
  [15, 3],
]

/** Le facteur des épaisseurs à un zoom donné, tel que la carte l'applique. */
export function facteurZoom(z: number) {
  const p = PALIERS_LARGEUR
  if (z <= p[0]![0]) return p[0]![1]
  for (let i = 1; i < p.length; i += 1) {
    const [z0, v0] = p[i - 1]!
    const [z1, v1] = p[i]!
    if (z <= z1) return v0 + ((v1 - v0) * (1.5 ** (z - z0) - 1)) / (1.5 ** (z1 - z0) - 1)
  }
  return p.at(-1)![1]
}

/** Les épaisseurs de base, avant le facteur du zoom : le liseré blanc et la ligne, par mode ; les voies du fond. */
export const LARGEURS_ACTUEL = {
  bord: { metro: 7, rer: 6.2, tram: 4.6, bus: 4.6, cable: 4.6, train: 3.8 } as Record<ModeExistant, number>,
  ligne: { metro: 3.4, rer: 3, tram: 2.2, bus: 2.2, cable: 2.2, train: 1.8 } as Record<ModeExistant, number>,
  fond: { tram: { bord: 3.4, voie: 1.6 }, metro: { bord: 5, voie: 2.6 } },
}

/** Un trait du réseau actuel : ses morceaux [lon, lat], sa couleur et ses épaisseurs de base. */
export interface TraitActuel {
  morceaux: [number, number][][]
  couleur: string
  bord: number
  largeur: number
}

type Fond = FeatureCollection<MultiLineString, { kind: string }>

/**
 * Les traits du réseau actuel dans l'ordre où la carte les pose : les voies du fond (tram puis métro), puis les lignes en
 * service rangées du train au métro. Chaque groupe se dessine liserés d'abord, couleurs ensuite.
 */
export function traitsActuels(fond: Fond, reseau: ReseauActuel | null): TraitActuel[][] {
  const voies = (kind: 'tram' | 'metro', couleur: string) =>
    fond.features
      .filter((f) => f.properties.kind === kind)
      .map((f) => ({
        morceaux: f.geometry.coordinates as [number, number][][],
        couleur,
        bord: LARGEURS_ACTUEL.fond[kind].bord,
        largeur: LARGEURS_ACTUEL.fond[kind].voie,
      }))
  // Une ligne en chantier n'a pas encore de tracé : seul le gris du fond la montre.
  const lignes = (reseau?.lignes ?? [])
    .filter((l) => l.trace?.length)
    .sort((a, b) => RANG_MODE[a.mode] - RANG_MODE[b.mode])
    .map((l) => ({
      morceaux: l.trace!,
      couleur: l.couleur ?? COULEURS_ACTUEL.metroActuel,
      bord: LARGEURS_ACTUEL.bord[l.mode],
      largeur: LARGEURS_ACTUEL.ligne[l.mode],
    }))
  return [voies('tram', COULEURS_ACTUEL.tram), voies('metro', COULEURS_ACTUEL.metroActuel), lignes]
}

/** Un point du réseau actuel : une gare, une station de métro, de RER ou de train, ou un arrêt de tram ou de bus. */
export interface PointActuel {
  pos: [number, number]
  genre: 'gare' | 'grande' | 'petite'
}

export function pointsActuels(reseau: ReseauActuel | null, mx: number): PointActuel[] {
  return stationsExistantes(reseau, mx).map((s) => ({
    pos: s.pos,
    genre: s.gare ? 'gare' : s.lignes.some((l) => l.mode === 'metro' || l.mode === 'rer' || l.mode === 'train') ? 'grande' : 'petite',
  }))
}

/** Les ronds des points, par paliers de zoom interpolés en ligne droite : rayon, épaisseur du cerne, point central. */
export const RONDS_ACTUEL = {
  /** Les stations n'apparaissent qu'à partir de `zoomStations`, les gares dès `zoomGares`. */
  zoomStations: 10.5,
  zoomGares: 9,
  grande: [
    [10.5, 2.4],
    [14, 5.5],
  ] as [number, number][],
  petite: [
    [10.5, 1.6],
    [14, 4],
  ] as [number, number][],
  cerneStation: [
    [10.5, 1.2],
    [14, 2],
  ] as [number, number][],
  gare: [
    [9, 3.2],
    [12, 5.2],
    [15, 8],
  ] as [number, number][],
  cerneGare: [
    [9, 1.5],
    [12, 2.2],
    [15, 3],
  ] as [number, number][],
  centreGare: [
    [9, 1.1],
    [12, 1.9],
    [15, 3],
  ] as [number, number][],
}

const lineaire = (z: number, paliers: [number, number][]) => {
  if (z <= paliers[0]![0]) return paliers[0]![1]
  for (let i = 1; i < paliers.length; i += 1) {
    const [z0, v0] = paliers[i - 1]!
    const [z1, v1] = paliers[i]!
    if (z <= z1) return v0 + ((v1 - v0) * (z - z0)) / (z1 - z0)
  }
  return paliers.at(-1)![1]
}

/**
 * Le rond d'un point au zoom donné, comme sur la carte : les stations à partir du zoom 10,5, les gares dès le zoom 9,
 * cerclées de noir et pointées au centre. Null quand la carte ne le montre pas à ce zoom.
 */
export function rondActuel(sorte: PointActuel['genre'], z: number) {
  const r = RONDS_ACTUEL
  if (sorte === 'gare') {
    if (z < r.zoomGares) return null
    return { rayon: lineaire(z, r.gare), cerne: lineaire(z, r.cerneGare), couleur: COULEURS_ACTUEL.gare, centre: lineaire(z, r.centreGare) }
  }
  if (z < r.zoomStations) return null
  const grande = sorte === 'grande'
  return {
    rayon: lineaire(z, grande ? r.grande : r.petite),
    cerne: lineaire(z, r.cerneStation),
    couleur: grande ? COULEURS_ACTUEL.metroActuel : COULEURS_ACTUEL.tram,
    centre: 0,
  }
}

/** Une épaisseur de la carte, qui suit le zoom selon PALIERS_LARGEUR : le zoom reste l'expression la plus externe. */
export const largeurZoom = (base: number) =>
  ['interpolate', ['exponential', 1.5], ['zoom'], ...PALIERS_LARGEUR.flatMap(([z, k]) => [z, base * k])] as unknown as number

/** Une épaisseur par mode pour les lignes existantes. */
const largeurMode = (base: Record<ModeExistant, number>) =>
  [
    'interpolate',
    ['exponential', 1.5],
    ['zoom'],
    ...PALIERS_LARGEUR.flatMap(([z, k]) => [
      z,
      ['match', ['get', 'mode'], ...Object.entries(base).flatMap(([mode, b]) => [mode, b * k]), base.tram * k],
    ]),
  ] as unknown as number

const genre = (kind: string): FilterSpecification => ['==', ['get', 'kind'], kind]
const largeur = largeurZoom

/**
 * Les couches du réseau actuel sur une carte MapLibre, dans l'ordre de la carte du jeu. Elles lisent trois sources :
 * « fond » (les voies, propriété kind), « lignes » (mode, couleur, rang, dessinee) et « stations » (grande, gare).
 */
export function couchesReseauActuel(): LayerSpecification[] {
  return [
    // Les voies de métro et de tram du fond de carte, en gris et plus fines que les lignes en couleur qui les
    // recouvrent : on ne les voit que là où aucune ligne en service ne passe encore, sur les lignes en chantier.
    {
      id: 'tram-bord',
      type: 'line',
      source: 'fond',
      filter: genre('tram'),
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#fff', 'line-width': largeur(LARGEURS_ACTUEL.fond.tram.bord) },
    },
    {
      id: 'tram-actuel',
      type: 'line',
      source: 'fond',
      filter: genre('tram'),
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': COULEURS_ACTUEL.tram, 'line-width': largeur(LARGEURS_ACTUEL.fond.tram.voie) },
    },
    {
      id: 'metro-bord',
      type: 'line',
      source: 'fond',
      filter: genre('metro'),
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#fff', 'line-width': largeur(LARGEURS_ACTUEL.fond.metro.bord) },
    },
    {
      id: 'metro-actuel',
      type: 'line',
      source: 'fond',
      filter: genre('metro'),
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': COULEURS_ACTUEL.metroActuel, 'line-width': largeur(LARGEURS_ACTUEL.fond.metro.voie) },
    },
    // Les lignes en service, chacune dans sa couleur, cerclées de blanc ; le métro passe sur le tram et les trains.
    {
      id: 'lignes-bord',
      type: 'line',
      source: 'lignes',
      filter: ['get', 'dessinee'],
      layout: { 'line-cap': 'round', 'line-join': 'round', 'line-sort-key': ['get', 'rang'] },
      paint: { 'line-color': '#fff', 'line-width': largeurMode(LARGEURS_ACTUEL.bord) },
    },
    {
      id: 'lignes-actuelles',
      type: 'line',
      source: 'lignes',
      filter: ['get', 'dessinee'],
      layout: { 'line-cap': 'round', 'line-join': 'round', 'line-sort-key': ['get', 'rang'] },
      paint: {
        'line-color': ['get', 'couleur'],
        'line-width': largeurMode(LARGEURS_ACTUEL.ligne),
      },
    },
    {
      id: 'stations',
      type: 'circle',
      source: 'stations',
      filter: ['!=', ['get', 'gare'], true],
      minzoom: RONDS_ACTUEL.zoomStations,
      paint: {
        'circle-radius': [
          'interpolate',
          ['linear'],
          ['zoom'],
          ...RONDS_ACTUEL.grande.flatMap(([z, v], i) => [z, ['case', ['get', 'grande'], v, RONDS_ACTUEL.petite[i]![1]]]),
        ] as unknown as number,
        'circle-color': '#fff',
        'circle-stroke-color': ['case', ['get', 'grande'], COULEURS_ACTUEL.metroActuel, COULEURS_ACTUEL.tram],
        'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], ...RONDS_ACTUEL.cerneStation.flat()] as unknown as number,
      },
    },
    // Les gares, visibles dès la vue d'ensemble pour qu'on s'y repère : un rond cerclé de noir, pointé au centre.
    {
      id: 'gares',
      type: 'circle',
      source: 'stations',
      filter: ['==', ['get', 'gare'], true],
      minzoom: RONDS_ACTUEL.zoomGares,
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], ...RONDS_ACTUEL.gare.flat()] as unknown as number,
        'circle-color': '#fff',
        'circle-stroke-color': COULEURS_ACTUEL.gare,
        'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], ...RONDS_ACTUEL.cerneGare.flat()] as unknown as number,
      },
    },
    {
      id: 'gares-centre',
      type: 'circle',
      source: 'stations',
      filter: ['==', ['get', 'gare'], true],
      minzoom: RONDS_ACTUEL.zoomGares,
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], ...RONDS_ACTUEL.centreGare.flat()] as unknown as number,
        'circle-color': COULEURS_ACTUEL.gare,
      },
    },
  ]
}

/** Les trois sources des couches du réseau actuel, pour une carte qui ne montre que lui : les aperçus. */
export function sourcesReseauActuel(fond: Fond, reseau: ReseauActuel | null, mx: number) {
  return {
    fond: { ...fond, features: fond.features.filter((f) => f.properties.kind === 'tram' || f.properties.kind === 'metro') } as Fond,
    lignes: {
      type: 'FeatureCollection',
      features: (reseau?.lignes ?? []).map((l) => ({
        type: 'Feature',
        properties: {
          mode: l.mode,
          couleur: l.couleur ?? COULEURS_ACTUEL.metroActuel,
          rang: RANG_MODE[l.mode],
          dessinee: Boolean(l.trace?.length),
        },
        geometry: { type: 'MultiLineString', coordinates: l.trace?.length ? l.trace : l.branches.map((b) => b.map((st) => st.pos)) },
      })),
    } as FeatureCollection<MultiLineString>,
    stations: {
      type: 'FeatureCollection',
      features: pointsActuels(reseau, mx).map((p) => ({
        type: 'Feature',
        properties: { grande: p.genre === 'grande', gare: p.genre === 'gare' },
        geometry: { type: 'Point', coordinates: p.pos },
      })),
    } as FeatureCollection<Point>,
  }
}
