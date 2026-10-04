'use client'

import type { Feature, FeatureCollection, LineString, MultiLineString, Point } from 'geojson'
import { Map as CarteMaplibre, setWorkerUrl, type GeoJSONSource, type LayerSpecification, type StyleSpecification } from 'maplibre-gl'
import { clsx } from 'clsx'
import { motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'

import { PROJETS } from '@/lib/catalogue'
import { couleurLigne, couleurProjet } from '@/lib/couleurs'
import { chargerTraces } from '@/lib/donnees'
import { dessinLigne } from '@/lib/geo'
import { stationsDuTrace } from '@/lib/modele'
import { villeDePartie, type PartieCompacte } from '@/lib/partie'
import PLAN_OSM from '@/lib/plan-osm.json'
import type { ModeLigne } from '@/lib/types'
import { VILLES } from '@/lib/villes'

import { MiniCarte } from './MiniCarte'

// Le worker est copié dans public/maplibre par scripts/copier-maplibre.mjs.
if (typeof window !== 'undefined') setWorkerUrl('/maplibre/maplibre-gl-worker.mjs')

/**
 * Les aperçus des réseaux publiés : une photo du réseau sur le plan OpenStreetMap de la carte du jeu, ses projets et ses
 * lignes dans leurs couleurs, celles que le joueur a choisies comprises, avec les stations de ses lignes. Une seule carte,
 * cachée, prend les photos l'une après l'autre, d'abord celles des aperçus affichés, à la taille exacte où ils
 * s'affichent. Chaque photo est gardée dans le navigateur : à la visite suivante, elle s'affiche aussitôt.
 */

/** Change quand le dessin des aperçus change : les photos gardées dans le navigateur sont alors reprises. */
const VERSION = 1
/** Au-delà, les photos gardées sont effacées d'un coup avant d'en garder une nouvelle. */
const PHOTOS_GARDEES = 150
/** Le temps laissé au plan pour charger ce qu'il montre ; au-delà, l'aperçu se contente du dessin simple. */
const ATTENTE_MAX = 20_000

export interface Marges {
  top: number
  right: number
  bottom: number
  left: number
}

const PLAN = PLAN_OSM as unknown as Pick<StyleSpecification, 'glyphs' | 'sprite' | 'sources'> & { layers: LayerSpecification[] }

const vide = (): FeatureCollection => ({ type: 'FeatureCollection', features: [] })

/**
 * Le plan de la carte du jeu, sans ses écritures (noms de rues, numéros de routes, lieux), illisibles à la taille d'un
 * aperçu, et voilé de blanc pour que les couleurs du réseau ressortent par-dessus. Les lignes gardent la même épaisseur
 * quelle que soit l'étendue du réseau, pour rester lisibles sur un aperçu qui montre toute une agglomération.
 */
const STYLE: StyleSpecification = {
  version: 8,
  sprite: PLAN.sprite,
  sources: { ...PLAN.sources, traces: { type: 'geojson', data: vide() }, stations: { type: 'geojson', data: vide() } },
  layers: [
    ...PLAN.layers.filter((c) => c.type !== 'symbol'),
    { id: 'voile', type: 'background', paint: { 'background-color': '#fff', 'background-opacity': 0.35 } },
    {
      id: 'traces-liseré',
      type: 'line',
      source: 'traces',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#fff', 'line-width': 8 },
    },
    {
      id: 'traces',
      type: 'line',
      source: 'traces',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': ['get', 'couleur'], 'line-width': 4.5 },
    },
    {
      id: 'stations',
      type: 'circle',
      source: 'stations',
      // Vues de loin, les stations restent des points blancs dans la ligne ; de près, elles prennent leur rond cerclé.
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, 1.2, 10, 1.5, 12, 2.4, 14, 3.5],
        'circle-color': '#fff',
        'circle-stroke-color': ['get', 'couleur'],
        'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 9, 0, 10, 0.4, 12, 1.4, 14, 1.8],
      },
    },
  ],
}

/** Ce qu'une photo montre : les tracés du réseau, les stations de ses lignes, et le cadre qui les contient. */
async function dessinDuReseau(partie: PartieCompacte) {
  const ville = VILLES[villeDePartie(partie) ?? 'lyon']
  const { projets } = await chargerTraces(ville.id)
  const parTrace = new Map(projets.features.map((f) => [f.properties.id, f.geometry]))
  const traits: Feature<MultiLineString | LineString, { couleur: string }>[] = []
  const stations: Feature<Point, { couleur: string }>[] = []
  for (const [id, , , varianteId, option] of partie.c) {
    const trace = PROJETS.get(id)?.trace
    const geometrie = trace ? parTrace.get(trace) : undefined
    if (!geometrie) continue
    const couleur = couleurProjet(id, { varianteId: varianteId || undefined, option: option === 1 })
    traits.push({ type: 'Feature', properties: { couleur }, geometry: geometrie })
  }
  for (const l of partie.l) {
    const couleur = couleurLigne(l.m as ModeLigne, l.c)
    traits.push({
      type: 'Feature',
      properties: { couleur },
      geometry: { type: 'LineString', coordinates: dessinLigne(l.m, l.a, ville.latitude, l.b === 1) },
    })
    const estStation = stationsDuTrace(l.a.length, l.p)
    l.a.forEach((a, i) => {
      if (estStation[i]) stations.push({ type: 'Feature', properties: { couleur }, geometry: { type: 'Point', coordinates: a } })
    })
  }
  const points = traits.flatMap((t) => (t.geometry.type === 'LineString' ? t.geometry.coordinates : t.geometry.coordinates.flat()))
  // Un réseau sans tracé montre son territoire.
  const cadre: [[number, number], [number, number]] = points.length
    ? [
        [Math.min(...points.map((p) => p[0]!)), Math.min(...points.map((p) => p[1]!))],
        [Math.max(...points.map((p) => p[0]!)), Math.max(...points.map((p) => p[1]!))],
      ]
    : ville.emprise
  return {
    traits: { type: 'FeatureCollection', features: traits } as FeatureCollection,
    stations: { type: 'FeatureCollection', features: stations } as FeatureCollection,
    cadre,
  }
}

/** La carte cachée qui prend les photos, créée à la première demande, hors de l'écran. */
let photographe: Promise<CarteMaplibre> | null = null
function carteCachee() {
  photographe ??= new Promise<CarteMaplibre>((resoudre, refuser) => {
    const boite = document.createElement('div')
    boite.setAttribute('aria-hidden', 'true')
    boite.inert = true
    boite.style.cssText = 'position:fixed;left:-20000px;top:0;width:400px;height:250px;pointer-events:none;'
    document.body.appendChild(boite)
    try {
      const m = new CarteMaplibre({
        container: boite,
        style: STYLE,
        interactive: false,
        attributionControl: false,
        // Les noms apparaissent d'un coup, sans fondu à moitié photographié.
        fadeDuration: 0,
        canvasContextAttributes: { preserveDrawingBuffer: true },
      })
      const echec = () => {
        m.remove()
        boite.remove()
        refuser(new Error('Plan indisponible'))
      }
      m.once('error', echec)
      m.once('load', () => {
        m.off('error', echec)
        resoudre(m)
      })
    } catch (e) {
      boite.remove()
      refuser(e)
    }
  }).catch((e: unknown) => {
    // Un prochain aperçu pourra réessayer.
    photographe = null
    throw e
  })
  return photographe
}

/** Une page cachée ne dessine plus : on attend qu'elle revienne au premier plan. */
const premierPlan = () =>
  new Promise<void>((resoudre) => {
    if (!document.hidden) return resoudre()
    const revenir = () => {
      if (document.hidden) return
      document.removeEventListener('visibilitychange', revenir)
      resoudre()
    }
    document.addEventListener('visibilitychange', revenir)
  })

/**
 * Attend que le plan ait fini de charger et de dessiner ce qu'il montre ; faux s'il n'y arrive pas à temps. Le temps ne
 * compte pas pendant que la page est cachée, puisqu'elle ne dessine plus.
 */
const dessinFini = (m: CarteMaplibre) =>
  new Promise<boolean>((resoudre) => {
    let abandon: ReturnType<typeof setTimeout> | undefined
    const armer = () => {
      abandon = setTimeout(expirer, ATTENTE_MAX)
    }
    const expirer = () => {
      if (document.hidden) return void premierPlan().then(armer)
      m.off('idle', fini)
      resoudre(false)
    }
    function fini() {
      clearTimeout(abandon)
      resoudre(true)
    }
    m.once('idle', fini)
    armer()
    m.triggerRepaint()
  })

/** Une photo prise ; `entiere` est faux si une partie du plan n'a pas pu être chargée : on ne la garde pas. */
type Prise = { photo: Blob; entiere: boolean } | null

interface Travail {
  partie: PartieCompacte
  largeur: number
  hauteur: number
  ratio: number
  marges: Marges
  entree: Entree
  rendre: (prise: Prise) => void
}

interface Entree {
  photo: Promise<string | null>
  /** Le nombre d'aperçus affichés qui attendent cette photo : sans eux, elle passe après les autres. */
  attendue: number
}

const entrees = new Map<string, Entree>()
const enAttente: Travail[] = []
let occupe = false

async function prendre(t: Travail): Promise<Prise> {
  await premierPlan()
  const [m, dessin] = await Promise.all([carteCachee(), dessinDuReseau(t.partie)])
  let entiere = true
  const manque = () => {
    entiere = false
  }
  m.on('error', manque)
  try {
    const boite = m.getContainer()
    boite.style.width = `${t.largeur}px`
    boite.style.height = `${t.hauteur}px`
    m.setPixelRatio(t.ratio)
    m.resize()
    ;(m.getSource('traces') as GeoJSONSource).setData(dessin.traits)
    ;(m.getSource('stations') as GeoJSONSource).setData(dessin.stations)
    m.fitBounds(dessin.cadre, { padding: t.marges, maxZoom: 13, duration: 0 })
    if (!(await dessinFini(m))) return null
    const photo = await new Promise<Blob | null>((rendre) => m.getCanvas().toBlob(rendre, 'image/jpeg', 0.88))
    return photo ? { photo, entiere } : null
  } finally {
    m.off('error', manque)
  }
}

/** Prend les photos une à une, en commençant par celles qu'un aperçu affiché attend. */
async function travailler() {
  if (occupe) return
  occupe = true
  try {
    for (;;) {
      const i = enAttente.findIndex((t) => t.entree.attendue > 0)
      if (i < 0) return
      const [t] = enAttente.splice(i, 1)
      t!.rendre(await prendre(t!).catch(() => null))
    }
  } finally {
    occupe = false
  }
}

/** La base du navigateur où les photos restent d'une visite à l'autre ; sans elle, elles sont reprises à chaque visite. */
let base: Promise<IDBDatabase | null> | null = null
function ouvrirBase() {
  base ??= new Promise((resoudre) => {
    try {
      const ouverture = indexedDB.open('apercus-reseaux', 1)
      ouverture.onupgradeneeded = () => ouverture.result.createObjectStore('photos')
      ouverture.onsuccess = () => resoudre(ouverture.result)
      ouverture.onerror = () => resoudre(null)
    } catch {
      resoudre(null)
    }
  })
  return base
}

async function lirePhoto(cle: string): Promise<Blob | null> {
  const b = await ouvrirBase()
  if (!b) return null
  return new Promise((resoudre) => {
    try {
      const requete = b.transaction('photos').objectStore('photos').get(cle)
      requete.onsuccess = () => resoudre(requete.result instanceof Blob ? requete.result : null)
      requete.onerror = () => resoudre(null)
    } catch {
      resoudre(null)
    }
  })
}

async function garderPhoto(cle: string, photo: Blob) {
  const b = await ouvrirBase()
  try {
    const magasin = b?.transaction('photos', 'readwrite').objectStore('photos')
    if (!magasin) return
    const compte = magasin.count()
    compte.onsuccess = () => {
      if (compte.result >= PHOTOS_GARDEES) magasin.clear()
      magasin.put(photo, cle)
    }
  } catch {
    // Sans place dans le navigateur, la photo sera reprise à la prochaine visite.
  }
}

/** Une empreinte courte du réseau dessiné : une partie modifiée change de photo. */
function empreinte(texte: string) {
  let a = 0xdeadbeef
  let b = 0x41c6ce57
  for (let i = 0; i < texte.length; i++) {
    const c = texte.charCodeAt(i)
    a = Math.imul(a ^ c, 2654435761)
    b = Math.imul(b ^ c, 1597334677)
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36)
}

/** Demande la photo d'un réseau ; `lacher` dit que l'aperçu qui l'attendait n'est plus affiché. */
function suivrePhoto(id: string, partie: PartieCompacte, largeur: number, hauteur: number, marges: Marges) {
  const ratio = window.devicePixelRatio >= 1.5 ? 2 : 1
  const dessin = empreinte(
    JSON.stringify([partie.w, partie.c.map((c) => [c[0], c[3], c[4]]), partie.l.map((l) => [l.m, l.a, l.p, l.b, l.c])]),
  )
  const cle = [VERSION, id, dessin, largeur, hauteur, ratio, marges.top, marges.right, marges.bottom, marges.left].join(':')
  let entree = entrees.get(cle)
  if (!entree) {
    const nouvelle: Entree = { attendue: 0, photo: Promise.resolve(null) }
    nouvelle.photo = (async () => {
      const gardee = await lirePhoto(cle)
      if (gardee) return URL.createObjectURL(gardee)
      const prise = await new Promise<Prise>((rendre) => {
        enAttente.push({ partie, largeur, hauteur, ratio, marges, entree: nouvelle, rendre })
        void travailler()
      })
      // Une photo manquée ou incomplète n'est pas gardée : un prochain affichage la reprendra.
      if (!prise?.entiere) entrees.delete(cle)
      if (!prise) return null
      if (prise.entiere) void garderPhoto(cle, prise.photo)
      return URL.createObjectURL(prise.photo)
    })().catch(() => null)
    entrees.set(cle, nouvelle)
    entree = nouvelle
  }
  const suivie = entree
  suivie.attendue += 1
  void travailler()
  let lachee = false
  return {
    photo: suivie.photo,
    lacher: () => {
      if (lachee) return
      lachee = true
      suivie.attendue -= 1
    },
  }
}

const SANS_MARGE: Marges = { top: 0, right: 0, bottom: 0, left: 0 }

/**
 * L'aperçu d'un réseau publié sur le plan OpenStreetMap, à la taille de son cadre, que `className` place et dimensionne
 * (en position relative ou absolue). En attendant la photo, le fond du plan ; si le plan ne se charge pas, le dessin
 * simple du réseau. `marges` garde de la place aux pastilles posées sur l'aperçu : le réseau ne passe pas dessous.
 */
export function ApercuReseau({
  id,
  partie,
  marges = SANS_MARGE,
  className,
}: {
  id: string
  partie: PartieCompacte
  marges?: Marges
  className?: string
}) {
  const boite = useRef<HTMLDivElement>(null)
  const [photo, setPhoto] = useState<{ url: string | null } | null>(null)

  useEffect(() => {
    const el = boite.current
    if (!el) return
    const { width, height } = el.getBoundingClientRect()
    if (width < 1 || height < 1) return
    // Le réseau garde au moins un dixième du cadre autour de lui, en plus de la place des pastilles.
    const air = Math.round(Math.min(width, height) / 10)
    const suivi = suivrePhoto(id, partie, Math.round(width), Math.round(height), {
      top: marges.top + air,
      right: marges.right + air,
      bottom: marges.bottom + air,
      left: marges.left + air,
    })
    let actif = true
    void suivi.photo.then((url) => actif && setPhoto({ url }))
    return () => {
      actif = false
      suivi.lacher()
    }
  }, [id, partie, marges])

  return (
    <div ref={boite} className={clsx('overflow-hidden bg-[#f2efe9]', className)}>
      {photo?.url ? (
        <motion.img
          src={photo.url}
          alt=""
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.35 }}
          className="absolute inset-0 h-full w-full object-cover"
        />
      ) : photo ? (
        <MiniCarte partie={partie} className="absolute inset-0" />
      ) : (
        <div aria-hidden="true" className="absolute inset-0 animate-pulse bg-[#e9e4da]" />
      )}
    </div>
  )
}
