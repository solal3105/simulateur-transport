'use client'

import { Map as CarteMaplibre, setWorkerUrl, type StyleSpecification } from 'maplibre-gl'

import { debutMandat, PROJETS } from './catalogue'
import { couleurLigne, couleurProjet } from './couleurs'
import { couchesReseauActuel, sourcesReseauActuel } from './dessin-actuel'
import { chargerReseau, chargerTraces } from './donnees'
import { n } from './format'
import { dessinLigne } from './geo'
import { metresParDegre, stationsDuTrace } from './modele'
import type { PartiePartagee } from './partie'
import { PLAN_SOBRE } from './plan-sobre'
import { ouvertures } from './regles'
import { MARQUE, VILLES, type Ville } from './villes'

// Le worker est copié dans public/maplibre par scripts/copier-maplibre.mjs.
if (typeof window !== 'undefined') setWorkerUrl('/maplibre/maplibre-gl-worker.mjs')

/**
 * Les images et les vidéos d'un réseau, à partager sur les réseaux sociaux : le réseau sur le plan OpenStreetMap et le
 * réseau actuel, dessinés comme dans le jeu, avec son titre et ses voyageurs. La vidéo le montre se construire année par
 * année, comme sa page, chaque ligne se dessinant l'année où elle ouvre pendant que le compteur des voyageurs monte ;
 * l'image est sa dernière image. Tout se fabrique dans le navigateur : une carte cachée photographie une fois le plan
 * et le réseau actuel, puis les lignes du joueur, les noms et les textes sont dessinés par-dessus, image par image.
 */

/** Story pour un téléphone, paysage pour un ordinateur. */
export type Format = 'story' | 'paysage'

/** Ce qu'une image ou une vidéo de réseau montre. */
export interface Affiche {
  partie: Pick<PartiePartagee, 'ville' | 'libre' | 'chantiers' | 'lignes'>
  /** La fin du dernier mandat joué : 2038 dans la partie de base. */
  fin: number
  /** « Mon réseau TCL en 2038 », ou le titre d'un réseau publié. */
  titre: string
  /** « par Solal », pour un réseau publié. */
  auteur?: string
  voyageurs: number
  /** Ce que contient le réseau : « 14 projets sur 22, 3 lignes tracées ». */
  contenu: string
  equilibre: boolean
  /** L'adresse du site, écrite en bas. */
  adresse: string
}

/** La vidéo ne se fabrique pas dans ce navigateur, faute de savoir encoder une vidéo. */
export class VideoImpossible extends Error {}

/**
 * Le plan est dessiné deux fois plus fin que sa taille d'écran, comme sur un écran de téléphone : ses rues, les lignes et
 * les noms gardent la taille qu'ils ont dans le jeu une fois l'image vue sur un téléphone.
 */
const FINESSE = 2
const IMAGES_PAR_SECONDE = 30
/** Avant la première année, le temps de lire le titre. */
const INTRO = 0.8
/** Le temps qu'une ligne met à se dessiner, comme sur la carte du jeu. */
const DESSIN = 0.9
/** Le temps que le compteur met à ajouter les voyageurs d'une ligne qui ouvre. */
const COMPTE = 0.6
/** La dernière image reste à l'écran, le temps de lire la question et l'adresse. */
const FIN = 2.6

const ENCRE = '#1b1b1f'
const MUET = '#85858e'
/** Le fond du plan voilé, pour le halo des noms de lieux. */
const HALO = '#f7f5f1'

interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/** Où se place chaque chose, en pixels de l'image. */
const MISES: Record<Format, { W: number; H: number; carte: Rect }> = {
  story: { W: 1080, H: 1920, carte: { x: 0, y: 540, w: 1080, h: 880 } },
  paysage: { W: 1920, H: 1080, carte: { x: 780, y: 0, w: 1140, h: 1080 } },
}

/** Une ligne prête à dessiner : ses morceaux en pixels de l'image, et ses stations avec leur distance au départ. */
interface Trait {
  annee: number
  voyageurs: number
  couleur: string
  morceaux: { points: [number, number][]; longueur: number; cumul: number[] }[]
  stations: { p: [number, number]; morceau: number; abscisse: number }[]
}

interface Scene {
  affiche: Affiche
  ville: Ville
  format: Format
  fond: ImageBitmap
  zoom: number
  traits: Trait[]
  lieux: { nom: string; p: [number, number]; grand: boolean }[]
  /** Les voyageurs des projets sans tracé, comptés l'année où ils ouvrent. */
  autres: { annee: number; voyageurs: number }[]
  debut: number
  derniere: number
  parAn: number
  duree: number
}

const longueurDe = (points: [number, number][]) => {
  const cumul = [0]
  for (let i = 1; i < points.length; i += 1) {
    cumul.push(cumul[i - 1]! + Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]))
  }
  return { cumul, longueur: cumul.at(-1) ?? 0 }
}

/**
 * Photographie le plan sobre et le réseau actuel au cadre du réseau. `placer` reçoit, le temps que la carte existe, de
 * quoi placer un point [lon, lat] sur l'image ; ce qu'il rend revient avec la photo.
 */
async function photographierPlan<T>(
  ville: Ville,
  cadre: [[number, number], [number, number]],
  carte: Rect,
  placer: (projeter: (p: [number, number]) => [number, number]) => T,
) {
  const [{ fond: fondCarte }, reseau] = await Promise.all([chargerTraces(ville.id), chargerReseau(ville.id)])
  const actuel = sourcesReseauActuel(fondCarte, reseau, metresParDegre(ville.latitude))
  const boite = document.createElement('div')
  boite.setAttribute('aria-hidden', 'true')
  boite.inert = true
  boite.style.cssText = `position:fixed;left:-20000px;top:0;width:${carte.w / FINESSE}px;height:${carte.h / FINESSE}px;pointer-events:none;`
  document.body.appendChild(boite)
  const style: StyleSpecification = {
    version: 8,
    sprite: PLAN_SOBRE.sprite,
    sources: {
      ...PLAN_SOBRE.sources,
      fond: { type: 'geojson', data: actuel.fond },
      lignes: { type: 'geojson', data: actuel.lignes },
      stations: { type: 'geojson', data: actuel.stations },
    },
    layers: [...PLAN_SOBRE.layers, ...couchesReseauActuel()],
  }
  let m: CarteMaplibre | null = null
  try {
    const carteCachee = new CarteMaplibre({
      container: boite,
      style,
      interactive: false,
      attributionControl: false,
      pixelRatio: FINESSE,
      fadeDuration: 0,
      canvasContextAttributes: { preserveDrawingBuffer: true },
    })
    m = carteCachee
    await new Promise<void>((pret, echec) => {
      const abandon = setTimeout(() => echec(new Error('Le plan ne s’est pas chargé.')), 30_000)
      // Avant le chargement, une erreur empêche tout ; après, une tuile manquante laisse seulement un blanc.
      const erreur = (e: { error?: { message: string } }) => {
        clearTimeout(abandon)
        echec(new Error(e.error?.message ?? 'Le plan ne s’est pas chargé.'))
      }
      carteCachee.on('error', erreur)
      carteCachee.once('load', () => {
        carteCachee.off('error', erreur)
        // Le haut garde la place de l'année, en vidéo.
        carteCachee.fitBounds(cadre, { padding: { top: 70, right: 36, bottom: 36, left: 36 }, maxZoom: 13.5, duration: 0 })
        carteCachee.once('idle', () => {
          clearTimeout(abandon)
          pret()
        })
        carteCachee.triggerRepaint()
      })
    })
    const fond = await createImageBitmap(carteCachee.getCanvas())
    const places = placer(([lon, lat]) => {
      const p = carteCachee.project([lon, lat])
      return [carte.x + p.x * FINESSE, carte.y + p.y * FINESSE]
    })
    return { fond, zoom: carteCachee.getZoom(), places }
  } finally {
    m?.remove()
    boite.remove()
  }
}

/** Prépare tout ce que l'image ou la vidéo dessine : le plan, les lignes, les noms, le calendrier. */
async function preparer(affiche: Affiche, format: Format): Promise<Scene> {
  const { partie } = affiche
  const ville = VILLES[partie.ville]
  const mise = MISES[format]
  const { projets } = await chargerTraces(ville.id)
  const parTrace = new Map(projets.features.map((f) => [f.properties.id, f.geometry.coordinates]))
  const liste = ouvertures(partie.chantiers, partie.lignes)

  // Les lignes en degrés : les tracés des projets décidés, les lignes du joueur avec leurs stations.
  const brutes = liste.flatMap((o) => {
    if (o.joueur) {
      const l = partie.lignes.find((x) => x.id === o.id)
      if (!l) return []
      const estStation = stationsDuTrace(l.arrets.length, l.passages)
      return [
        {
          o,
          couleur: couleurLigne(l.mode, l.couleur),
          morceaux: [dessinLigne(l.mode, l.arrets, ville.latitude, l.boucle)],
          stations: l.arrets.filter((_, i) => estStation[i]),
        },
      ]
    }
    const chantier = partie.chantiers.find((c) => c.id === o.id)
    const trace = PROJETS.get(o.id)?.trace
    const morceaux = trace ? parTrace.get(trace) : undefined
    if (!morceaux) return []
    return [{ o, couleur: couleurProjet(o.id, chantier), morceaux: morceaux as [number, number][][], stations: [] }]
  })
  const points = brutes.flatMap((b) => b.morceaux.flat())
  // Un réseau sans tracé montre son territoire.
  const cadre: [[number, number], [number, number]] = points.length
    ? [
        [Math.min(...points.map((p) => p[0])), Math.min(...points.map((p) => p[1]))],
        [Math.max(...points.map((p) => p[0])), Math.max(...points.map((p) => p[1]))],
      ]
    : ville.emprise
  const plan = await photographierPlan(ville, cadre, mise.carte, (projeter) => ({
    traits: brutes.map((b): Trait => {
      const morceaux = b.morceaux.map((m) => {
        const pts = m.map(projeter)
        return { points: pts, ...longueurDe(pts) }
      })
      // Une station se place au point du dessin le plus proche, à sa distance du départ de la ligne.
      const stations = b.stations.map((st) => {
        const p = projeter(st)
        let [morceau, rang, ecart] = [0, 0, Infinity]
        morceaux.forEach((m, k) =>
          m.points.forEach((q, i) => {
            const d = Math.hypot(q[0] - p[0], q[1] - p[1])
            if (d < ecart) [morceau, rang, ecart] = [k, i, d]
          }),
        )
        return { p, morceau, abscisse: morceaux[morceau]!.cumul[rang]! }
      })
      return { annee: b.o.annee, voyageurs: b.o.voyageurs, couleur: b.couleur, morceaux, stations }
    }),
    lieux: ville.lieux.map((l) => ({ nom: l.nom, p: projeter(l.pos), grand: Boolean(l.grand) })),
  }))
  const { traits, lieux } = plan.places
  const dessines = new Set(brutes.map((b) => b.o.id))
  const autres = liste.filter((o) => !dessines.has(o.id)).map((o) => ({ annee: o.annee, voyageurs: o.voyageurs }))

  const debut = debutMandat(1)
  const derniere = Math.max(affiche.fin, ...liste.map((o) => o.annee))
  // Une année dure un peu moins d'une demi-seconde, et la construction entière jamais plus de huit secondes.
  const parAn = Math.min(0.45, 8 / Math.max(1, derniere - debut))
  const duree = INTRO + (derniere - debut) * parAn + DESSIN + FIN
  return { affiche, ville, format, fond: plan.fond, zoom: plan.zoom, traits, lieux, autres, debut, derniere, parAn, duree }
}

const doux = (x: number) => 1 - (1 - x) ** 3
const borne = (x: number) => Math.min(1, Math.max(0, x))

/**
 * Répartit un texte en lignes qui tiennent dans la largeur et la hauteur données, en réduisant la taille par pas de 2 px
 * tant que ce n'est pas le cas. Une espace insécable garde ses deux mots ensemble.
 */
function couper(
  g: CanvasRenderingContext2D,
  texte: string,
  o: { police: string; graisse: number; taille: number; min: number; largeur: number; hauteur: number; interligne: number },
) {
  for (let taille = o.taille; ; taille -= 2) {
    g.font = `${o.graisse} ${taille}px ${o.police}`
    const lignes: string[] = []
    for (const mot of texte.split(' ')) {
      const essai = lignes.length ? `${lignes.at(-1)} ${mot}` : mot
      if (lignes.length && g.measureText(essai).width <= o.largeur) lignes[lignes.length - 1] = essai
      else lignes.push(mot)
    }
    // La hauteur du bloc, du haut des lettres de la première ligne à la ligne de base de la dernière.
    const haut = (lignes.length - 1) * taille * o.interligne + taille * 0.75
    if (taille <= o.min || (haut <= o.hauteur && lignes.every((l) => g.measureText(l).width <= o.largeur))) return { taille, lignes }
  }
}

/** Dessine l'image de la scène au temps t, en secondes ; `video` ajoute l'année et fait monter le compteur. */
function dessiner(g: CanvasRenderingContext2D, s: Scene, t: number, video: boolean, police: string) {
  const { W, H, carte } = MISES[s.format]
  const a = s.affiche
  const debutAnnee = (annee: number) => INTRO + (annee - s.debut) * s.parAn
  const annee = Math.min(s.derniere, Math.max(s.debut, s.debut + Math.floor((t - INTRO) / s.parAn)))

  g.fillStyle = s.ville.couleurs.principale
  g.fillRect(0, 0, W, H)

  // Le plan, les lignes ouvertes, chacune dessinée jusqu'où elle en est, puis les noms de lieux, par-dessus comme dans le jeu.
  g.save()
  g.beginPath()
  g.rect(carte.x, carte.y, carte.w, carte.h)
  g.clip()
  g.drawImage(s.fond, carte.x, carte.y)
  const avancee = (tr: Trait) => (video ? doux(borne((t - debutAnnee(tr.annee)) / DESSIN)) : 1)
  const traces = s.traits.map((tr) => ({ tr, p: avancee(tr) })).filter((x) => x.p > 0)
  g.lineCap = 'round'
  g.lineJoin = 'round'
  const chemin = (tr: Trait, p: number) => {
    g.beginPath()
    for (const m of tr.morceaux) {
      const jusque = m.longueur * p
      m.points.forEach((q, i) => {
        if (i === 0) return g.moveTo(q[0], q[1])
        if (m.cumul[i]! <= jusque) return g.lineTo(q[0], q[1])
        const avant = m.cumul[i - 1]!
        if (avant >= jusque) return
        const f = (jusque - avant) / (m.cumul[i]! - avant)
        const r = m.points[i - 1]!
        g.lineTo(r[0] + (q[0] - r[0]) * f, r[1] + (q[1] - r[1]) * f)
      })
    }
  }
  // Les épaisseurs des aperçus de la page des réseaux publiés.
  for (const { tr, p } of traces) {
    chemin(tr, p)
    g.strokeStyle = '#fff'
    g.lineWidth = 8 * FINESSE
    g.stroke()
  }
  for (const { tr, p } of traces) {
    chemin(tr, p)
    g.strokeStyle = tr.couleur
    g.lineWidth = 4.5 * FINESSE
    g.stroke()
  }
  // Vues de loin, les stations restent des points blancs dans la ligne ; de près, elles prennent leur rond cerclé.
  const z = s.zoom
  const palier = (pts: [number, number][]) => {
    if (z <= pts[0]![0]) return pts[0]![1]
    for (let i = 1; i < pts.length; i += 1) {
      const [z0, v0] = pts[i - 1]!
      const [z1, v1] = pts[i]!
      if (z <= z1) return v0 + ((v1 - v0) * (z - z0)) / (z1 - z0)
    }
    return pts.at(-1)![1]
  }
  const rayon =
    palier([
      [9, 1.2],
      [10, 1.5],
      [12, 2.4],
      [14, 3.5],
    ]) * FINESSE
  const cerne =
    palier([
      [9, 0],
      [10, 0.4],
      [12, 1.4],
      [14, 1.8],
    ]) * FINESSE
  for (const { tr, p } of traces) {
    for (const st of tr.stations) {
      if (st.abscisse > tr.morceaux[st.morceau]!.longueur * p + 0.5) continue
      g.beginPath()
      g.arc(st.p[0], st.p[1], rayon, 0, Math.PI * 2)
      g.fillStyle = '#fff'
      g.fill()
      if (cerne > 0) {
        g.strokeStyle = tr.couleur
        g.lineWidth = cerne
        g.stroke()
      }
    }
  }
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  for (const l of s.lieux) {
    g.font = `800 ${(l.grand ? 13 : 10.5) * FINESSE}px ${police}`
    g.letterSpacing = `${(l.grand ? 1.3 : 1.05) * FINESSE}px`
    g.lineJoin = 'round'
    g.strokeStyle = HALO
    g.lineWidth = 5 * FINESSE
    g.strokeText(l.nom.toUpperCase(), l.p[0], l.p[1])
    g.fillStyle = MUET
    g.fillText(l.nom.toUpperCase(), l.p[0], l.p[1])
  }
  g.letterSpacing = '0px'
  g.restore()

  // L'année, sur la carte, pendant la vidéo.
  g.textAlign = 'left'
  g.textBaseline = 'alphabetic'
  if (video) {
    const taille = s.format === 'story' ? 46 : 44
    g.font = `900 ${taille}px ${police}`
    const largeur = g.measureText(String(annee)).width + taille * 1.1
    const [x, y] = [carte.x + 36, carte.y + 36]
    g.fillStyle = ENCRE
    g.beginPath()
    g.roundRect(x, y, largeur, taille * 1.6, taille * 0.8)
    g.fill()
    g.fillStyle = '#fff'
    g.fillText(String(annee), x + taille * 0.55, y + taille * 1.12)
  }

  // Les voyageurs : ceux des lignes ouvertes, ajoutés en douceur l'année de leur ouverture, à la centaine comme dans le jeu.
  const ouverts = [...s.traits, ...s.autres].reduce((total, o) => total + o.voyageurs * doux(borne((t - debutAnnee(o.annee)) / COMPTE)), 0)
  const voyageurs = video ? Math.round(ouverts / 100) * 100 : a.voyageurs
  const question = video ? borne((t - (s.duree - FIN)) / 0.5) : 1

  g.fillStyle = '#fff'
  const texte = (txt: string, x: number, y: number, taille: number, graisse: number, alpha = 1) => {
    g.globalAlpha = alpha
    g.font = `${graisse} ${taille}px ${police}`
    g.fillText(txt, x, y)
    g.globalAlpha = 1
  }
  const bloc = (lignes: string[], x: number, y: number, taille: number, graisse: number, interligne: number) =>
    lignes.forEach((l, i) => texte(l, x, y + i * taille * interligne, taille, graisse))
  const phrase = `${a.contenu}${a.partie.libre ? ', en jeu libre.' : a.equilibre ? ' et un budget tenu.' : '.'}`

  if (s.format === 'story') {
    texte(MARQUE, 70, 120, 40, 800, 0.85)
    // Le titre finit toujours sur la même ligne de base et remonte d'autant qu'il a de lignes.
    const bas = a.auteur ? 400 : 440
    const ti = couper(g, a.titre, { police, graisse: 900, taille: 100, min: 52, largeur: W - 140, hauteur: 230, interligne: 1.06 })
    bloc(ti.lignes, 70, bas - (ti.lignes.length - 1) * ti.taille * 1.06, ti.taille, 900, 1.06)
    if (a.auteur) texte(a.auteur, 70, 470, 40, 700, 0.9)
    texte(`+${n(voyageurs)}`, 70, 1560, 124, 900)
    texte('voyageurs de plus par jour, avec', 70, 1625, 42, 700)
    const ph = couper(g, phrase, { police, graisse: 700, taille: 42, min: 32, largeur: W - 140, hauteur: 90, interligne: 1.3 })
    bloc(ph.lignes, 70, 1683, ph.taille, 700, 1.3)
    texte('Et vous, que construiriez-vous ?', 70, 1812, 44, 800, question)
    texte(a.adresse, 70, 1868, 34, 700, 0.9)
  } else {
    const largeur = carte.x - 80 - 56
    texte(MARQUE, 80, 110, 34, 800, 0.85)
    const bas = a.auteur ? 330 : 370
    const ti = couper(g, a.titre, { police, graisse: 900, taille: 84, min: 44, largeur, hauteur: 250, interligne: 1.06 })
    bloc(ti.lignes, 80, bas - (ti.lignes.length - 1) * ti.taille * 1.06, ti.taille, 900, 1.06)
    if (a.auteur) texte(a.auteur, 80, 392, 34, 700, 0.9)
    texte(`+${n(voyageurs)}`, 80, 700, 116, 900)
    texte('voyageurs de plus par jour, avec', 80, 756, 34, 700)
    const ph = couper(g, phrase, { police, graisse: 700, taille: 34, min: 26, largeur, hauteur: 80, interligne: 1.3 })
    bloc(ph.lignes, 80, 804, ph.taille, 700, 1.3)
    texte('Et vous, que construiriez-vous ?', 80, 968, 36, 800, question)
    texte(a.adresse, 80, 1016, 28, 700, 0.9)
  }
}

const policeDuSite = async () => {
  await document.fonts.ready
  return getComputedStyle(document.body).fontFamily
}

/** L'image d'un réseau, la dernière image de sa vidéo, en PNG. */
export async function fabriquerImage(affiche: Affiche, format: Format): Promise<Blob> {
  const [scene, police] = await Promise.all([preparer(affiche, format), policeDuSite()])
  const { W, H } = MISES[format]
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  dessiner(canvas.getContext('2d')!, scene, scene.duree, false, police)
  scene.fond.close()
  return new Promise((ok, echec) => canvas.toBlob((b) => (b ? ok(b) : echec(new Error('Image vide'))), 'image/png'))
}

/**
 * La vidéo d'un réseau qui se construit, en MP4 lisible par les réseaux sociaux. `progression` reçoit la part faite,
 * de 0 à 1. Lève VideoImpossible si le navigateur ne sait encoder aucune vidéo que le format MP4 accepte.
 */
export async function fabriquerVideo(affiche: Affiche, format: Format, progression: (part: number) => void): Promise<Blob> {
  const { BufferTarget, CanvasSource, getFirstEncodableVideoCodec, Mp4OutputFormat, Output, QUALITY_HIGH } = await import('mediabunny')
  const { W, H } = MISES[format]
  const codec =
    typeof VideoEncoder === 'undefined'
      ? null
      : await getFirstEncodableVideoCodec(['avc', 'hevc', 'vp9', 'av1'], { width: W, height: H, quality: QUALITY_HIGH })
  if (!codec) throw new VideoImpossible()
  const [scene, police] = await Promise.all([preparer(affiche, format), policeDuSite()])
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const g = canvas.getContext('2d')!
  const cible = new BufferTarget()
  const sortie = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: cible })
  const source = new CanvasSource(canvas, { codec, quality: QUALITY_HIGH })
  sortie.addVideoTrack(source, { frameRate: IMAGES_PAR_SECONDE })
  await sortie.start()
  const total = Math.ceil(scene.duree * IMAGES_PAR_SECONDE)
  for (let i = 0; i < total; i += 1) {
    dessiner(g, scene, i / IMAGES_PAR_SECONDE, true, police)
    await source.add(i / IMAGES_PAR_SECONDE, 1 / IMAGES_PAR_SECONDE)
    progression((i + 1) / total)
  }
  await sortie.finalize()
  scene.fond.close()
  return new Blob([cible.buffer!], { type: 'video/mp4' })
}
