/**
 * Les lignes de métro, de tram et de téléphérique du réseau actuel, une par une, avec leurs stations dans
 * l'ordre, tirées des relations « route » d'OpenStreetMap ; en Île-de-France, aussi les RER et les trains
 * Transilien, et à Lyon le tram-train de l'Ouest lyonnais, avec le tracé de leurs voies. S'y ajoutent les lignes
 * en chantier que la carte dessine déjà comme existantes, parce qu'elles ouvrent avant celles du joueur (la ligne C
 * à Toulouse, le Grand Paris Express) : leurs gares viennent de data/<ville>/stations-futures.json. Et les bus à haut
 * niveau de service, comme le TVM, les Linéo ou les TramBus : ceux que leur réseau présente ainsi et ceux qui roulent
 * surtout sur des voies réservées (voir BHNS_OFFICIELS et lignesEnSitePropre).
 *
 * Le fichier sert à montrer les stations du réseau et le nom de chaque ligne, à accrocher une nouvelle station
 * sur une correspondance et à prolonger une ligne depuis son terminus. Il ne touche pas aux données du modèle
 * de fréquentation : ni le RER ni les bus n'y comptent comme une desserte existante.
 *
 *   node scripts/lignes-osm.mjs            toutes les villes
 *   node scripts/lignes-osm.mjs toulouse   une seule ville
 *
 * Les réponses brutes vont dans data/osm/<ville>/lignes.json, bhns-mesures.json et bhns.json, et pour
 * l'Île-de-France trains.json et quais.json (non versionnés) ; le résultat dans public/data/<dossier>/lignes.json.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const racine = join(dirname(fileURLToPath(import.meta.url)), '..')

// Sud, ouest, nord, est : la zone où chercher les lignes de chaque réseau. En Île-de-France, on prend aussi les RER et
// les trains Transilien.
const VILLES = {
  lyon: { dossier: '', zone: '45.62,4.70,45.88,5.12' },
  toulouse: { dossier: 'toulouse', zone: '43.50,1.30,43.72,1.56' },
  marseille: { dossier: 'marseille', zone: '43.14,4.70,43.80,5.85' },
  nice: { dossier: 'nice', zone: '43.63,7.10,43.80,7.40' },
  idf: { dossier: 'idf', zone: '48.10,1.43,49.25,3.57', trains: true },
}

const SERVEURS = [
  process.env.OVERPASS_URL ?? 'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
]

/**
 * Certains serveurs de secours répondent avec une copie d'OpenStreetMap vieille de plusieurs mois (en septembre 2026,
 * mai à juillet pour overpass.kumi.systems et overpass.private.coffee). Au-delà d'une semaine, on n'interroge plus ce
 * serveur et on réessaie les autres ; on ne garde la réponse la moins ancienne que si aucun ne répond avec des données
 * récentes.
 */
const FRAICHEUR = 7 * 24 * 3600 * 1000

async function interroger(requete) {
  let ancienne = null
  const perimes = new Set()
  const date = (brut) => Date.parse(brut.osm3s?.timestamp_osm_base ?? '') || 0
  for (let essai = 0; essai < 9; essai += 1) {
    const restants = SERVEURS.filter((s) => !perimes.has(s))
    const liste = restants.length ? restants : SERVEURS
    const serveur = liste[essai % liste.length]
    const r = await fetch(serveur, {
      method: 'POST',
      headers: { 'User-Agent': 'simulateur-transport-tcl', Accept: 'application/json' },
      body: new URLSearchParams({ data: requete }),
    }).catch((e) => ({ ok: false, status: e.cause?.code ?? e.message }))
    let statut = r.status
    if (r.ok) {
      const texte = await r.text().catch(() => '')
      if (texte.trim().startsWith('{')) {
        const brut = JSON.parse(texte)
        // Une requête interrompue en route (trop longue, trop de mémoire) répond quand même, avec une partie des éléments.
        if (/error/i.test(brut.remark ?? '')) statut = brut.remark
        else if (Date.now() - date(brut) < FRAICHEUR) return brut
        else {
          if (!ancienne || date(brut) > date(ancienne)) ancienne = brut
          perimes.add(serveur)
          statut = `données du ${brut.osm3s?.timestamp_osm_base}, trop anciennes`
        }
      }
    }
    console.log(`  ${serveur} : ${statut}, nouvel essai`)
    await new Promise((f) => setTimeout(f, 8000 * (essai + 1)))
  }
  if (ancienne) {
    console.log(`  faute de mieux, données du ${ancienne.osm3s?.timestamp_osm_base}`)
    return ancienne
  }
  throw new Error('OpenStreetMap ne répond pas')
}

const MODE = { subway: 'metro', tram: 'tram', light_rail: 'tram', aerialway: 'cable' }

// Un second réseau peut porter les mêmes noms de lignes que le principal : le tram T1 d'Aubagne n'est pas celui de
// Marseille. Ses lignes prennent le nom de leur ville.
const RESEAUX_SECONDAIRES = { "Lignes de l'Agglo": 'Aubagne' }
const arrondi = (v) => Math.round(v * 1e5) / 1e5

/** Le nom d'une station sans accents, tirets ni espaces : « Gare Part-Dieu - Villette » et « Gare Part-Dieu Villette » se retrouvent. */
const cleNom = (nom) =>
  (nom ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')

/**
 * Le nom d'une station tel qu'on le montre. Le quai d'un sens porte parfois sa direction, « Grand Arénas (dir
 * aéroport) », ou sa voie, et une gare son réseau entre parenthèses : ce n'est pas le nom de la station. Les
 * tirets longs deviennent des tirets simples, comme partout sur la carte.
 */
const nomStation = (nom) => {
  const propre = (nom ?? '')
    .replace(/\s*[\u2013\u2014]\s*/g, ' - ')
    .replace(/\s*\((?:dir|direction)\b[^)]*\)\s*$/i, '')
    // « Val-de-Fontenay (RER A) », « Charles de Gaulle - Étoile (RER) » : le réseau entre parenthèses n'est pas le nom.
    .replace(/\s*\((?:RER|Transilien|SNCF|métro|metro)\b[^)]*\)\s*$/i, '')
    // Le quai d'une gare porte parfois sa voie : « Paris Gare du Nord - Voie 42 ».
    .replace(/\s*-?\s*Voie\s+\w+$/i, '')
    .replace(/^Paris[\s-]+(?=Gare\b)/, '')
    .trim()
  return NOMS_GARES.get(cleNom(propre)) ?? propre
}

/**
 * Les gares dont le nom dans OpenStreetMap n'est pas celui qu'on lit sur un plan. Les grandes gares parisiennes portent
 * parfois « Paris » devant leur nom : on garde celui de leur station de métro, écrit de la même façon sur toutes les
 * lignes (« Gare de L'Est » sur certaines). D'autres ont « Gare » devant leur nom ou un nom abrégé. On compare les noms
 * sans tirets, espaces ni apostrophes : « Paris-Saint-Lazare » est « Paris Saint-Lazare ».
 */
const NOMS_GARES = new Map(
  Object.entries({
    'Gare d’Austerlitz': 'Gare d’Austerlitz',
    'Gare de l’Est': 'Gare de l’Est',
    'Paris Austerlitz': 'Gare d’Austerlitz',
    'Paris Austerlitz RER': 'Gare d’Austerlitz',
    'Paris Montparnasse': 'Gare Montparnasse',
    'Paris Montparnasse 3 - Vaugirard': 'Gare Montparnasse',
    'Paris Saint-Lazare': 'Saint-Lazare',
    'Paris Est': 'Gare de l’Est',
    'Gare Albigny - Neuville': 'Albigny-Neuville',
    'Gare d’Istres': 'Istres',
    Salon: 'Salon-de-Provence',
  }).map(([avant, apres]) => [cleNom(avant), apres]),
)

/** Le nom de la ligne tel qu'on le montre : « A », « T1 », « 14 », « Téléo ». */
function reference(tags) {
  const brute = tags.ref
    ? tags.ref.replace(/^Ligne\s+/i, '').trim()
    : /(?:ligne|line|tram|métro|metro)\s+([A-Z0-9]+[a-z]?)/i.exec(tags.name ?? '')?.[1]
  if (!brute) return null
  return /^\p{L}{4,}$/u.test(brute) ? brute.charAt(0).toUpperCase() + brute.slice(1) : brute
}

/** Un train régional, exploité par la SNCF pour la région. */
const estTer = (t) => /^TER\s?\d/i.test(t.ref ?? '') || /\bTER\b|SNCF Voyageurs/i.test(`${t.network ?? ''} ${t.operator ?? ''}`)

/**
 * Ce qui n'est pas une ligne régulière de tram, de métro ou de téléphérique ouverte à tous : tramways touristiques,
 * projets, lignes fermées, navettes des soirs d'événement, et trains régionaux sur voies de tram-train, montrés à part
 * comme des trains (construireTramTrains).
 */
function horsReseau(t) {
  if (/touristique|historique|museum|disused|proposed|construction/i.test(`${t.name ?? ''} ${t.state ?? ''} ${t.service ?? ''}`))
    return true
  if (t.route === 'aerialway' && !/gondola|cable_car/.test(t.aerialway ?? 'gondola')) return true
  if (/^TN\s?\d/i.test(t.ref ?? '') || estTer(t)) return true
  // La navette LISA de l'aéroport Charles-de-Gaulle circule derrière les contrôles de sûreté.
  if (/^LISA$/i.test(t.name ?? '')) return true
  return false
}

/** Les stations d'une relation, dans l'ordre : les positions d'arrêt, à défaut les quais. */
function stationsDe(relation, noeuds, quais = new Map()) {
  const arrets = []
  for (const m of relation.members) {
    if (!/^(stop|stop_entry_only|stop_exit_only|platform|platform_entry_only|platform_exit_only)$/.test(m.role)) continue
    const n = m.type === 'node' ? noeuds.get(m.ref) : null
    const pos = n ? [n.lon, n.lat] : m.type === 'node' && m.lon ? [m.lon, m.lat] : m.geometry?.length ? moyenne(m.geometry) : null
    if (!pos) continue
    const nom = n?.tags?.name ?? (m.type === 'way' ? quais.get(m.ref) : undefined)
    arrets.push({ nom: nomStation(nom), pos: pos.map(arrondi), quai: m.role.startsWith('platform') })
  }
  // Les positions d'arrêt d'abord ; un quai compte aussi quand aucun arrêt de son nom n'est tout près, comme à Poissy
  // sur le RER A, dont l'arrêt manque dans OpenStreetMap.
  const arretsSeuls = arrets.filter((a) => !a.quai)
  const orphelin = (q) =>
    q.nom !== '' &&
    !arretsSeuls.some(
      (a) => cleNom(a.nom) === cleNom(q.nom) || Math.hypot((a.pos[0] - q.pos[0]) * 73000, (a.pos[1] - q.pos[1]) * 111320) < 300,
    )
  const positions = arretsSeuls.length ? arrets.filter((a) => !a.quai || orphelin(a)) : arrets
  // Deux arrêts de suite au même nom sont la même station (les deux quais, ou le quai et la position).
  const stations = []
  for (const a of positions) {
    const precedente = stations.at(-1)
    if (precedente && a.nom && cleNom(precedente.nom) === cleNom(a.nom)) continue
    if (precedente && Math.hypot(precedente.pos[0] - a.pos[0], (precedente.pos[1] - a.pos[1]) * 1.4) < 0.0008) continue
    stations.push({ nom: a.nom, pos: a.pos })
  }
  return stations
}

const moyenne = (geometrie) => [
  geometrie.reduce((t, g) => t + g.lon, 0) / geometrie.length,
  geometrie.reduce((t, g) => t + g.lat, 0) / geometrie.length,
]

/**
 * Les branches d'une ligne : une relation par sens, parfois une par branche ou par service partiel. On ne garde
 * qu'un exemplaire de chaque parcours, et on écarte ceux qui sont contenus dans un autre, comme un service qui
 * s'arrête avant le terminus.
 */
function branchesDistinctes(listes) {
  const suite = (stations) => `|${stations.map((s) => cleNom(s.nom) || s.pos.join(',')).join('|')}|`
  const triees = [...listes].sort((a, b) => b.length - a.length)
  const gardees = []
  for (const stations of triees) {
    const aller = suite(stations)
    const retour = suite([...stations].reverse())
    if (gardees.some((g) => g.cle.includes(aller) || g.cle.includes(retour))) continue
    gardees.push({ cle: aller, stations })
  }
  return gardees.map((g) => g.stations)
}

/** Simplification de Douglas-Peucker, en degrés. */
function simplifier(points, tolerance) {
  if (points.length < 3) return points
  const [a, b] = [points[0], points.at(-1)]
  let [max, indice] = [0, 0]
  for (let i = 1; i < points.length - 1; i += 1) {
    const p = points[i]
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)))
    const d = Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy))
    if (d > max) [max, indice] = [d, i]
  }
  if (max <= tolerance) return [a, b]
  return [...simplifier(points.slice(0, indice + 1), tolerance).slice(0, -1), ...simplifier(points.slice(indice), tolerance)]
}

/** Met bout à bout les voies qui se touchent, pour dessiner quelques longs traits plutôt que des milliers de petits. */
function enchainer(voies) {
  const cle = (p) => `${p[0]},${p[1]}`
  const parBout = new Map()
  voies.forEach((v, i) => {
    for (const p of [v[0], v.at(-1)]) parBout.set(cle(p), [...(parBout.get(cle(p)) ?? []), i])
  })
  const prises = new Set()
  const voisine = (p) => (parBout.get(cle(p)) ?? []).find((i) => !prises.has(i))
  const chaines = []
  for (let i = 0; i < voies.length; i += 1) {
    if (prises.has(i)) continue
    prises.add(i)
    let chaine = [...voies[i]]
    for (let j = voisine(chaine.at(-1)); j !== undefined; j = voisine(chaine.at(-1))) {
      prises.add(j)
      const v = cle(voies[j][0]) === cle(chaine.at(-1)) ? voies[j] : [...voies[j]].reverse()
      chaine = [...chaine, ...v.slice(1)]
    }
    for (let j = voisine(chaine[0]); j !== undefined; j = voisine(chaine[0])) {
      prises.add(j)
      const v = cle(voies[j].at(-1)) === cle(chaine[0]) ? voies[j] : [...voies[j]].reverse()
      chaine = [...v.slice(0, -1), ...chaine]
    }
    chaines.push(chaine)
  }
  return chaines
}

// Dans OpenStreetMap, les relations du RER A vers Poissy s'arrêtent à Achères Grand Cormier, sans la gare de Poissy,
// qu'on reprend du train J.
const TERMINUS_OUBLIES = { A: { apres: 'Achères Grand Cormier', gare: 'Poissy' } }

/**
 * Remet à sa place une gare rangée au mauvais endroit dans une relation, comme Sartrouville listée après Marne-la-Vallée
 * sur le RER A : une gare qui allonge le parcours de plus de 2 km, quand on pourrait l'insérer ailleurs pour moitié
 * moins, est déplacée là où elle allonge le moins le parcours.
 */
function reordonner(stations) {
  const d = (a, b) => (a && b ? Math.hypot((a.pos[0] - b.pos[0]) * 73000, (a.pos[1] - b.pos[1]) * 111320) : 0)
  const cout = (liste, i) => d(liste[i - 1], liste[i]) + d(liste[i], liste[i + 1]) - d(liste[i - 1], liste[i + 1])
  let liste = [...stations]
  for (let tour = 0; tour < liste.length; tour += 1) {
    let deplacee = false
    for (let i = 0; i < liste.length && !deplacee; i += 1) {
      const actuel = cout(liste, i)
      if (actuel < 2000) continue
      const sans = [...liste.slice(0, i), ...liste.slice(i + 1)]
      let [meilleur, rang] = [Infinity, -1]
      for (let k = 0; k <= sans.length; k += 1) {
        const essai = d(sans[k - 1], liste[i]) + d(liste[i], sans[k]) - d(sans[k - 1], sans[k])
        if (essai < meilleur) [meilleur, rang] = [essai, k]
      }
      if (meilleur < actuel / 2) {
        liste = [...sans.slice(0, rang), liste[i], ...sans.slice(rang)]
        deplacee = true
      }
    }
    if (!deplacee) break
  }
  return liste
}

/**
 * Les RER et les trains Transilien d'Île-de-France. Le fond de carte ne les dessine pas comme le métro : on garde
 * donc le tracé de leurs voies, simplifié, pour les montrer comme des lignes du réseau actuel. Les RER vont de A à
 * E, les trains Transilien portent les autres lettres.
 */
function construireTrains(brut, quaisBruts) {
  const noeuds = new Map(brut.elements.filter((e) => e.type === 'node').map((e) => [e.id, e]))
  // Le nom des quais dessinés comme des surfaces, quand l'arrêt manque : ils ne sont pas dans la première requête.
  const quais = new Map(quaisBruts.elements.filter((e) => e.tags?.name).map((e) => [e.id, e.tags.name]))
  const groupes = new Map()
  for (const r of brut.elements.filter((e) => e.type === 'relation' && e.tags?.route === 'train')) {
    const t = r.tags
    const ref = (t.ref ?? '').trim()
    if (!/^[A-Z]$/.test(ref) || !/RER|Transilien/.test(t.network ?? '')) continue
    const stations = reordonner(stationsDe(r, noeuds, quais))
    if (stations.length < 2) continue
    const groupe = groupes.get(ref) ?? { ref, rer: /RER/.test(t.network), couleur: null, listes: [], voies: new Map() }
    groupe.listes.push(stations)
    for (const m of r.members) {
      if (m.type === 'way' && m.geometry?.length > 1 && !/^platform/.test(m.role)) {
        groupe.voies.set(
          m.ref,
          m.geometry.map((g) => [arrondi(g.lon), arrondi(g.lat)]),
        )
      }
    }
    if (!groupe.couleur && /^#[0-9a-f]{6}$/i.test(t.colour ?? '')) groupe.couleur = t.colour.toLowerCase()
    groupes.set(ref, groupe)
  }
  // Une gare que les relations d'OpenStreetMap oublient au bout d'une branche : on la remet, à la position de la même
  // gare sur une autre ligne.
  const toutes = [...groupes.values()].flatMap((g) => g.listes.flat())
  for (const [ref, { apres, gare }] of Object.entries(TERMINUS_OUBLIES)) {
    const groupe = groupes.get(ref)
    const position = toutes.find((s) => s.nom === gare)
    if (!groupe || !position) throw new Error(`gare introuvable pour la ligne ${ref} : ${gare}`)
    groupe.listes = groupe.listes.map((b) => (b[0].nom === apres ? [position, ...b] : b.at(-1).nom === apres ? [...b, position] : b))
  }
  return [...groupes.values()].map((g) => {
    const traits = enchainer([...g.voies.values()])
    const branches = branchesDistinctes(g.listes)
    return {
      id: `${g.rer ? 'rer' : 'train'}-${g.ref}`,
      mode: g.rer ? 'rer' : 'train',
      ref: g.ref,
      nom: `${g.rer ? 'RER' : 'Train'} ${g.ref}`,
      couleur: g.couleur,
      branches,
      terminus: terminusDesVoies(branches, traits),
      trace: traits.map((c) => simplifier(c, 0.00012)),
    }
  })
}

/**
 * Les terminus d'un RER ou d'un train : les bouts de ses branches où ses voies s'arrêtent aussi. OpenStreetMap coupe
 * parfois une ligne en tronçons, comme le RER C à Champ de Mars et à Choisy-le-Roi : le bout d'un tronçon où la voie
 * continue n'est pas un terminus.
 */
function terminusDesVoies(branches, traits) {
  const m = (a, b) => Math.hypot((a[0] - b[0]) * 73000, (a[1] - b[1]) * 111320)
  // Une voie passe par la gare quand elle s'en approche à moins de 250 m et continue plus d'un kilomètre de part et d'autre.
  const traversee = (s) =>
    traits.some((t) => {
      let [proche, rang] = [Infinity, -1]
      t.forEach((p, i) => {
        const d = m(p, s.pos)
        if (d < proche) [proche, rang] = [d, i]
      })
      if (proche > 250) return false
      const longueur = (morceau) => morceau.reduce((total, p, i) => (i ? total + m(morceau[i - 1], p) : 0), 0)
      return longueur(t.slice(0, rang + 1)) > 1000 && longueur(t.slice(rang)) > 1000
    })
  const traversees = new Set(branches.flatMap((b) => b.slice(1, -1).map((s) => cleNom(s.nom))))
  const noms = new Set()
  for (const b of branches) {
    for (const s of [b[0], b.at(-1)]) if (s.nom && !traversees.has(cleNom(s.nom)) && !traversee(s)) noms.add(s.nom)
  }
  return [...noms]
}

/**
 * Les trains régionaux qui roulent sur des voies de tram-train, comme le tram-train de l'Ouest lyonnais vers Brignais,
 * Sain-Bel et Lozanne. OpenStreetMap les range parmi les tramways (route=light_rail), mais ce sont des TER : la carte
 * les montre comme les trains franciliens, et le joueur ne les prolonge pas. Leurs relations listent mal les arrêts
 * (rôles absents ou propres à un sens, arrêts en double) : on prend tous les arrêts nommés de la relation, et on les
 * range dans l'ordre où on les rencontre en suivant ses voies d'un terminus à l'autre.
 */
function construireTramTrains(brut) {
  const noeuds = new Map(brut.elements.filter((e) => e.type === 'node').map((e) => [e.id, e]))
  const groupes = new Map()
  for (const r of brut.elements.filter((e) => e.type === 'relation' && e.tags?.route === 'light_rail' && estTer(e.tags))) {
    const t = r.tags
    const ref = (t.ref ?? '').trim()
    if (!ref) continue
    const groupe = groupes.get(ref) ?? { ref, couleur: null, listes: [], voies: new Map() }
    const voies = r.members
      .filter((m) => m.type === 'way' && m.geometry?.length > 1 && !/^platform/.test(m.role))
      .map((m) => [m.ref, m.geometry.map((g) => [arrondi(g.lon), arrondi(g.lat)])])
    for (const [id, v] of voies) groupe.voies.set(id, v)
    // Les arrêts nommés de la relation, un par nom, à la position d'arrêt d'un train plutôt qu'au bâtiment de la gare.
    const arrets = new Map()
    for (const m of r.members) {
      const n = m.type === 'node' ? noeuds.get(m.ref) : null
      const nt = n?.tags ?? {}
      if (!n || !nt.name) continue
      if (!/stop|station/.test(m.role) && nt.public_transport !== 'stop_position' && !/^(stop|station|halt)$/.test(nt.railway ?? ''))
        continue
      const nom = nomStation(nt.name)
      const deja = arrets.get(cleNom(nom))
      if (!deja || (nt.public_transport === 'stop_position' && !deja.position))
        arrets.set(cleNom(nom), { nom, pos: [arrondi(n.lon), arrondi(n.lat)], position: nt.public_transport === 'stop_position' })
    }
    const stations = rangerLeLongDesVoies(
      [...arrets.values()].map(({ nom, pos }) => ({ nom, pos })),
      voies.map(([, v]) => v),
    )
    if (stations.length >= 2) groupe.listes.push(stations)
    if (!groupe.couleur && /^#[0-9a-f]{6}$/i.test(t.colour ?? '')) groupe.couleur = t.colour.toLowerCase()
    groupes.set(ref, groupe)
  }
  return [...groupes.values()]
    .filter((g) => g.listes.length)
    .map((g) => ({
      id: `train-${g.ref.replace(/\s+/g, '-')}`,
      mode: 'train',
      ref: g.ref,
      nom: `Tram-train ${g.ref}`,
      couleur: g.couleur,
      branches: branchesDistinctes(g.listes),
      trace: enchainer([...g.voies.values()]).map((c) => simplifier(c, 0.00012)),
    }))
}

/** Les plus courtes distances, le long des voies, d'un point à tous les autres. */
function distancesDepuis(voisins, depart) {
  const d = voisins.map(() => Infinity)
  const fait = voisins.map(() => false)
  d[depart] = 0
  for (;;) {
    let i = -1
    for (let k = 0; k < d.length; k += 1) if (!fait[k] && d[k] < Infinity && (i < 0 || d[k] < d[i])) i = k
    if (i < 0) return d
    fait[i] = true
    for (const [j, longueur] of voisins[i]) if (d[i] + longueur < d[j]) d[j] = d[i] + longueur
  }
}

/**
 * Range des arrêts dans l'ordre où on les rencontre en suivant des voies, d'un terminus à l'autre : par leur distance,
 * le long des voies, au terminus le plus éloigné. Les voies d'une relation se touchent par leurs points communs ; le
 * bout d'une voie qui ne touche aucune autre (une voie listée sans l'aiguillage qui la relie, un trou dans la relation)
 * est relié en ligne droite au point le plus proche d'un autre morceau. Un arrêt à plus de 300 m des voies est écarté.
 */
function rangerLeLongDesVoies(arrets, voies) {
  if (!arrets.length) return []
  const kx = 111320 * Math.cos((arrets[0].pos[1] * Math.PI) / 180)
  const metres = (a, b) => Math.hypot((a[0] - b[0]) * kx, (a[1] - b[1]) * 111320)
  const rangs = new Map()
  const points = []
  const voisins = []
  const point = (p) => {
    const cle = `${p[0]},${p[1]}`
    if (!rangs.has(cle)) {
      rangs.set(cle, points.length)
      points.push(p)
      voisins.push([])
    }
    return rangs.get(cle)
  }
  const relier = (i, j) => {
    const longueur = metres(points[i], points[j])
    voisins[i].push([j, longueur])
    voisins[j].push([i, longueur])
  }
  for (const v of voies) for (let k = 1; k < v.length; k += 1) relier(point(v[k - 1]), point(v[k]))
  // Les morceaux de voies qui se touchent.
  const morceaux = () => {
    const morceau = points.map(() => -1)
    let n = 0
    for (let i = 0; i < points.length; i += 1) {
      if (morceau[i] >= 0) continue
      const pile = [i]
      morceau[i] = n
      while (pile.length) for (const [j] of voisins[pile.pop()]) if (morceau[j] < 0) (pile.push(j), (morceau[j] = n))
      n += 1
    }
    return { morceau, n }
  }
  const avant = morceaux().morceau
  const plusProche = (i, accepte) => {
    let [j, e] = [-1, Infinity]
    for (let k = 0; k < points.length; k += 1) {
      if (!accepte(k)) continue
      const x = metres(points[i], points[k])
      if (x < e) [j, e] = [k, x]
    }
    return j
  }
  const bouts = points.map((_, i) => i).filter((i) => voisins[i].length === 1)
  for (const i of bouts) {
    const j = plusProche(i, (k) => avant[k] !== avant[i])
    if (j >= 0) relier(i, j)
  }
  // S'il reste des morceaux à part, le plus proche du premier lui est relié, jusqu'à n'en avoir plus qu'un.
  for (let { morceau, n } = morceaux(); n > 1; { morceau, n } = morceaux()) {
    let [a, b, e] = [-1, -1, Infinity]
    for (let i = 0; i < points.length; i += 1) {
      if (morceau[i] !== 0) continue
      const j = plusProche(i, (k) => morceau[k] !== 0)
      const x = metres(points[i], points[j])
      if (x < e) [a, b, e] = [i, j, x]
    }
    relier(a, b)
  }
  // Chaque arrêt sur le point des voies le plus proche.
  const places = arrets.flatMap((a) => {
    let [meilleur, e] = [-1, Infinity]
    points.forEach((p, i) => {
      const x = metres(p, a.pos)
      if (x < e) [meilleur, e] = [i, x]
    })
    return e <= 300 ? [{ ...a, point: meilleur }] : []
  })
  if (places.length < 2) return places.map(({ nom, pos }) => ({ nom, pos }))
  const depuisUn = distancesDepuis(voisins, places[0].point)
  const terminus = places.reduce((a, b) => (depuisUn[b.point] > depuisUn[a.point] ? b : a))
  const depuisTerminus = distancesDepuis(voisins, terminus.point)
  return places.sort((a, b) => depuisTerminus[a.point] - depuisTerminus[b.point]).map(({ nom, pos }) => ({ nom, pos }))
}

function construire(brut) {
  const noeuds = new Map(brut.elements.filter((e) => e.type === 'node').map((e) => [e.id, e]))
  const groupes = new Map()
  for (const r of brut.elements.filter((e) => e.type === 'relation' && MODE[e.tags?.route])) {
    const t = r.tags
    if (horsReseau(t)) continue
    const ref = reference(t)
    if (!ref) continue
    const mode = MODE[t.route]
    const stations = stationsDe(r, noeuds)
    if (stations.length < 2) continue
    const lieu = RESEAUX_SECONDAIRES[t.network] ?? null
    const cle = `${mode}:${ref}:${lieu}`
    const groupe = groupes.get(cle) ?? { mode, ref, lieu, couleur: null, listes: [], voies: new Map() }
    groupe.listes.push(stations)
    for (const m of r.members) {
      if (m.type === 'way' && m.geometry?.length > 1 && !/^(platform|stop)/.test(m.role)) {
        groupe.voies.set(
          m.ref,
          m.geometry.map((g) => [arrondi(g.lon), arrondi(g.lat)]),
        )
      }
    }
    if (!groupe.couleur && /^#[0-9a-f]{6}$/i.test(t.colour ?? '')) groupe.couleur = t.colour.toLowerCase()
    groupes.set(cle, groupe)
  }
  return [...groupes.values()].map((g) => ({
    id: g.lieu ? `${g.mode}-${g.ref}-${g.lieu}` : `${g.mode}-${g.ref}`,
    mode: g.mode,
    ref: g.ref,
    // Une ligne qui porte un vrai nom (Téléo, Rhônexpress) le garde ; les autres s'appellent « Métro A », « Tram T1 ».
    nom:
      (/^\p{L}{4,}$/u.test(g.ref) ? g.ref : `${g.mode === 'metro' ? 'Métro' : g.mode === 'tram' ? 'Tram' : 'Téléphérique'} ${g.ref}`) +
      (g.lieu ? ` d’${g.lieu}` : ''),
    couleur: g.couleur,
    branches: branchesDistinctes(g.listes),
    // Le tracé des voies, pour dessiner la ligne dans sa couleur et écrire son nom le long.
    trace: enchainer([...g.voies.values()]).map((c) => simplifier(c, 0.00005)),
  }))
}

/**
 * OpenStreetMap ne dit pas qu'une ligne de bus est un bus à haut niveau de service. Une ligne de bus figure parmi les
 * lignes existantes si son réseau, ou l'autorité qui l'organise, la présente comme telle (BHNS_OFFICIELS), ou si plus
 * de la moitié de son parcours, tous sens et toutes variantes confondus, emprunte une voie réservée aux bus
 * (highway=busway). Les couloirs peints sur la chaussée ne comptent pas : OpenStreetMap ne dit pas toujours de
 * quel côté ils sont, et à Paris ils feraient passer des lignes ordinaires comme le 38 ou le 26 (voir docs/villes.md).
 */
const PART_SITE_PROPRE = 0.5

/**
 * Les lignes que leur réseau, ou l'autorité qui l'organise, présente comme des bus à haut niveau de service, avec la
 * page qui le dit, relevées le 26 septembre 2026 ; les lignes de nuit et celles qui ne circulent pas encore n'y sont
 * pas. On les reconnaît dans OpenStreetMap à leur réseau (tag network) et à leur nom court (tag ref, sans tenir compte
 * des majuscules). Une ligne qu'OpenStreetMap ne décrit pas encore telle qu'elle circule n'y est pas trouvée : le
 * script le signale, et elle apparaîtra quand la carte sera à jour. `nom` remplace le nom court d'OpenStreetMap quand
 * la ligne est connue sous un autre : l'Aixpress est la ligne A d'Aix en bus.
 */
const BHNS_OFFICIELS = {
  lyon: [
    // Le TramBus est le mode de bus à haut niveau de service du réseau TCL ; la C3 y entre en septembre 2025 sous le
    // nom TB11.
    { reseau: 'TCL', refs: ['TB11'], source: 'https://magazine.sytral.fr/cest-tout-nouveau/' },
    { reseau: 'TCL', refs: ['TB12'], source: 'https://sytral-mobilites.fr/fr/projets-mis-en-service/tb12-part-dieu-kimmerling_-r.html' },
  ],
  toulouse: [
    // « Du L1 au L14, les Linéo sont des Bus à Haut Niveau de Service » ; il n'y a pas de L13.
    {
      reseau: 'Tisséo',
      refs: ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8', 'L9', 'L10', 'L11', 'L12', 'L14'],
      source:
        'https://metropole.toulouse.fr/mon-quotidien/deplacements-stationnement/se-deplacer/se-deplacer-avec-les-transports-en-commun',
    },
  ],
  marseille: [
    // Le rapport d'activité 2018 de la Métropole annonce la mise en service du bus à haut niveau de service entre
    // Castellane et Luminy, la ligne B1 de la RTM.
    { reseau: 'RTM', refs: ['B1'], source: 'https://ampmetropole.fr/wp-content/uploads/2022/08/rapport_activite_2018_ampmetropole.pdf' },
    {
      reseau: 'RTM',
      refs: ['B2', 'B3', 'B4', 'B5'],
      source: 'https://ampmetropole.fr/mobilite-transports/bhns/la-metropole-inaugure-le-bus-a-haut-niveau-de-service-b4-a-marseille/',
    },
    {
      reseau: 'Aix-en-Bus',
      refs: ['A'],
      nom: 'Aixpress',
      source: 'https://ampmetropole.fr/mobilite-transports/la-metropole-met-en-service-les-bus-articules-de-laixpress/',
    },
    // Le BAM de Miramas, dont le nom court dans OpenStreetMap est « BHNS ».
    {
      reseau: 'La Métropole Mobilité',
      refs: ['BHNS'],
      nom: 'BAM',
      source: 'https://ampmetropole.fr/mobilite-transports/avec-le-bam-la-metropole-transforme-la-mobilite-a-miramas/',
    },
  ],
  nice: [
    // Les lignes 8 et 12 sont devenues les bus à haut niveau de service 8+ et 12+ le 26 octobre 2024. En septembre 2026,
    // OpenStreetMap décrit encore les lignes 8 et 12 d'avant, avec d'autres terminus.
    { reseau: "Lignes d'Azur", refs: ['8+', '12+'], source: 'https://www.nicecotedazur.org/projets/bus-a-haut-niveau-de-service/' },
  ],
  idf: [
    // Les lignes qu'Île-de-France Mobilités range parmi les bus à haut niveau de service (highFrequencyBus) dans son
    // référentiel des lignes.
    { reseau: 'Pompadour', refs: ['TVM', '393'], source: 'https://data.iledefrance-mobilites.fr/explore/dataset/referentiel-des-lignes/' },
    { reseau: 'Sénart', refs: ['Tzen 1'], source: 'https://data.iledefrance-mobilites.fr/explore/dataset/referentiel-des-lignes/' },
    {
      reseau: 'Évry Centre Essonne',
      refs: ['Tzen 4'],
      source: 'https://data.iledefrance-mobilites.fr/explore/dataset/referentiel-des-lignes/',
    },
  ],
}

/** Une chaîne à mettre telle quelle dans une expression régulière d'une requête Overpass. */
const echapper = (texte) => texte.replace(/[.*+?^${}()|[\]\\]/g, '\\\\$&')

/**
 * La liste officielle d'un réseau en une ligne de texte, que la réponse d'Overpass répète pour qu'on sache avec quelle
 * liste elle a été faite.
 */
const marqueOfficiels = (officiels) =>
  officiels
    .map((o) => `${o.reseau}:${o.refs.join(',')}`)
    .join(';')
    .replace(/["\\]/g, '')

/** Les relations d'une entrée de la liste officielle, dans la zone du réseau, rangées dans l'ensemble .o<rang>. */
const requeteOfficielle = (o, rang, zone) =>
  `rel["route"~"^(bus|trolleybus)$"]["network"="${o.reseau}"]["ref"~"^(${o.refs.map(echapper).join('|')})$",i](${zone})->.o${rang};`

/**
 * La longueur de chaque parcours de bus qui emprunte au moins une voie réservée de la zone, et celle de ses voies
 * réservées ; de même pour les parcours des lignes officielles, où qu'ils passent. Les autres parcours de la même ligne,
 * trouvés par sa relation route_master, comptent aussi : une variante qui touche une voie réservée ne fait pas de toute
 * la ligne un bus en site propre.
 */
const requeteMesures = (zone, officiels) => `[out:json][timeout:900];
way["highway"="busway"](${zone})->.v;
rel(bw.v)["route"~"^(bus|trolleybus)$"]->.touchent;
${officiels.map((o, i) => requeteOfficielle(o, i, zone)).join('\n')}
rel(br.touchent)["type"="route_master"]->.maitres;
(.touchent;${officiels.map((_, i) => `.o${i};`).join('')}rel(r.maitres)["route"~"^(bus|trolleybus)$"];)->.rs;
foreach.rs->.r(
  (way(r.r:"");way(r.r:"forward");way(r.r:"backward");)->.w;
  way.w["highway"="busway"]->.b;
  make parcours relation=r.u(id()),longueur=w.sum(length()),voie_reservee=b.sum(length());
  out;
);
.rs out tags;
make demande officiels="${marqueOfficiels(officiels)}";
out;`

/**
 * Ce qui n'est pas une ligne de bus régulière : les bus de nuit, les services scolaires, les navettes touristiques. Le
 * nom d'un parcours cite ses terminus : une ligne qui finit à la « Cité scolaire » ou à l'« Office de tourisme » reste
 * une ligne régulière.
 */
function busHorsReseau(t) {
  if (horsReseau(t)) return true
  const nom = `${t.name ?? ''} ${t.network ?? ''}`
  if (t.by_night === 'only' || /noctilien|noctambus|bus de nuit/i.test(nom)) return true
  const service = `${t.service ?? ''} ${t.bus ?? ''}`
  if (
    t.school === 'yes' ||
    /school|scolaire/i.test(service) ||
    /^SCOL/i.test(t.ref ?? '') ||
    /(service|circuit|ligne)s? scolaire/i.test(nom)
  )
    return true
  return /touris/i.test(service) || /city ?tour|open ?tour|big ?bus/i.test(nom)
}

/** L'entrée de la liste officielle qui désigne une relation, s'il y en a une. */
const officielle = (officiels, t) =>
  officiels.find((o) => o.reseau === t.network && o.refs.some((r) => r.toLowerCase() === (t.ref ?? '').trim().toLowerCase()))

/**
 * Les bus à haut niveau de service d'un réseau, avec la part de leur parcours sur voie réservée, leurs relations et,
 * pour ceux de la liste officielle, la page qui les présente ainsi. Une ligne est l'ensemble des parcours qui portent
 * le même réseau et le même nom (tag ref).
 */
function lignesEnSitePropre(mesures, officiels) {
  const etiquettes = new Map(mesures.elements.filter((e) => e.type === 'relation').map((e) => [e.id, e.tags]))
  const lignes = new Map()
  for (const p of mesures.elements.filter((e) => e.type === 'parcours')) {
    const id = Number(p.tags.relation)
    const t = etiquettes.get(id)
    if (!t?.ref || busHorsReseau(t)) continue
    const cle = `${t.network ?? ''}|${t.ref}`
    const o = officielle(officiels, t)
    const ligne = lignes.get(cle) ?? {
      reseau: t.network ?? '',
      ref: o?.nom ?? t.ref.trim(),
      relations: [],
      longueur: 0,
      reservee: 0,
      source: o?.source,
    }
    ligne.relations.push(id)
    ligne.longueur += Number(p.tags.longueur)
    ligne.reservee += Number(p.tags.voie_reservee)
    lignes.set(cle, ligne)
  }
  return [...lignes.values()]
    .map((l) => ({ ...l, part: l.longueur ? l.reservee / l.longueur : 0 }))
    .filter((l) => l.part > PART_SITE_PROPRE || l.source)
    .sort((a, b) => b.part - a.part)
}

/** Le nom court d'un bus tel qu'on l'écrit : « TVM » plutôt que « Tvm », « Tzen 1 », « 393 ». */
const refBus = (ref) => (/^\p{L}{2,3}$/u.test(ref) ? ref.toUpperCase() : ref)

/** La distance en mètres entre deux points [lon, lat], à la latitude de l'Île-de-France, comme ailleurs dans ce script. */
const metres = (a, b) => Math.hypot((a[0] - b[0]) * 73000, (a[1] - b[1]) * 111320)
const longueur = (points) => points.reduce((total, p, i) => (i ? total + metres(points[i - 1], p) : 0), 0)

/**
 * Sur un parcours de bus, la position d'arrêt sur la chaussée n'a souvent pas de nom quand le quai à côté en a un,
 * comme sur le Tzen 1 : elle prend celui du quai du même parcours le plus proche, à moins de 60 m.
 */
function nommerPositions(relation, noeuds) {
  const quais = relation.members
    .filter((m) => m.type === 'node' && m.role.startsWith('platform'))
    .map((m) => noeuds.get(m.ref))
    .filter((n) => n?.tags?.name)
  const nommes = new Map(noeuds)
  for (const m of relation.members) {
    const n = noeuds.get(m.ref)
    if (m.type !== 'node' || !m.role.startsWith('stop') || !n || n.tags?.name) continue
    const proche = quais
      .map((q) => ({ q, d: metres([q.lon, q.lat], [n.lon, n.lat]) }))
      .filter((x) => x.d < 60)
      .sort((a, b) => a.d - b.d)[0]
    if (proche) nommes.set(n.id, { ...n, tags: { ...n.tags, name: proche.q.tags.name } })
  }
  return nommes
}

/**
 * Un arrêt de bus porte souvent le nom de la gare ou de la station qu'il dessert, avec un mot de plus ou de moins :
 * « Gare de Sucy-Bonneuil », « Choisy-le-Roi RER », « Métro La Rose », « Pompadour » pour « Créteil Pompadour ». À
 * moins de 400 m d'une station ou d'une gare dont le nom recouvre le sien, il prend le nom de la station : la carte n'en
 * montre qu'une, et la correspondance y apparaît. Un nom plus long que celui de la station ne compte que s'il la
 * désigne (« Gare de Corbeil-Essonnes - Zola ») : « La Rose Le Clos » n'est pas la station La Rose. Une station du
 * même nom passe avant une plus proche dont le nom ne fait que recouvrir celui de l'arrêt.
 */
function nomDeStation(arret, reperes) {
  const cle = cleNom(arret.nom)
  const noyau = cle.replace(/^(gare(de|du|des|d)?|metro)/, '').replace(/(garerer|garesncf|rer|sncf|gare)$/, '')
  if (noyau.length < 5) return arret.nom
  const designe = noyau !== cle
  let [trouve, distance, exact] = [null, 400, false]
  for (const r of reperes) {
    const k = cleNom(r.nom)
    const egal = k === noyau
    if (k.length < 5 || !(egal || k.includes(noyau) || (designe && noyau.includes(k)))) continue
    const d = metres(r.pos, arret.pos)
    if (d < 400 && ((egal && !exact) || (egal === exact && d < distance))) [trouve, distance, exact] = [r, d, egal]
  }
  return trouve?.nom ?? arret.nom
}

/**
 * Les bus à haut niveau de service, une ligne par nom, comme le métro et le tram : leurs arrêts dans l'ordre et le tracé
 * de leurs voies. Une ligne qui porte un vrai nom (TVM, Tzen 1, Aixpress) le garde ; les autres s'appellent « Bus 393 ». `reperes`
 * sont les stations et les gares du réseau, dont les arrêts de bus voisins prennent le nom.
 */
function construireBus(brut, choisies, reperes) {
  const noeuds = new Map(brut.elements.filter((e) => e.type === 'node').map((e) => [e.id, e]))
  const quais = new Map(brut.elements.filter((e) => e.type === 'way' && e.tags?.name).map((e) => [e.id, e.tags.name]))
  const relations = new Map(brut.elements.filter((e) => e.type === 'relation').map((e) => [e.id, e]))
  // Deux réseaux peuvent avoir chacun leur ligne 20 : leur identifiant porte alors le nom du réseau.
  const refs = choisies.map((l) => refBus(l.ref))
  return choisies.flatMap((l) => {
    const ref = refBus(l.ref)
    const listes = []
    const voies = new Map()
    let couleur = null
    for (const id of l.relations) {
      const r = relations.get(id)
      if (!r) throw new Error(`bus ${ref} : relation ${id} absente de la réponse d'OpenStreetMap`)
      // Deux arrêts de suite qui prennent le nom de la même station n'en font qu'un.
      const stations = stationsDe(r, nommerPositions(r, noeuds), quais)
        .map((s) => ({ ...s, nom: nomDeStation(s, reperes) }))
        .filter((s, i, liste) => !i || !s.nom || cleNom(s.nom) !== cleNom(liste[i - 1].nom))
      const sesVoies = r.members.filter((m) => m.type === 'way' && m.geometry?.length > 1 && !/^(platform|stop)/.test(m.role))
      for (const m of sesVoies) {
        voies.set(
          m.ref,
          m.geometry.map((g) => [arrondi(g.lon), arrondi(g.lat)]),
        )
      }
      // Des arrêts rangés dans le désordre, comme sur un sens du Tzen 4, font un trajet d'arrêt en arrêt bien plus long
      // que les voies du parcours.
      const km = sesVoies.reduce((t, m) => t + longueur(m.geometry.map((g) => [g.lon, g.lat])), 0)
      if (stations.length >= 2) listes.push({ stations, enOrdre: longueur(stations.map((s) => s.pos)) <= 1.5 * km })
      if (!couleur && /^#[0-9a-f]{6}$/i.test(r.tags.colour ?? '')) couleur = r.tags.colour.toLowerCase()
    }
    if (!listes.length) return []
    // Les parcours dans le désordre ne comptent que si la ligne n'en a pas d'autre.
    const bonnes = listes.some((x) => x.enOrdre) ? listes.filter((x) => x.enOrdre) : listes
    const doublon = refs.filter((x) => x === ref).length > 1
    return [
      {
        id: `bus-${ref}${doublon ? `-${l.reseau}` : ''}`,
        mode: 'bus',
        ref,
        nom: /\p{L}{3}/u.test(ref) ? ref : `Bus ${ref}`,
        couleur,
        branches: branchesDistinctes(bonnes.map((x) => x.stations)),
        trace: enchainer([...voies.values()]).map((c) => simplifier(c, 0.00005)),
      },
    ]
  })
}

/**
 * Les bus à haut niveau de service d'un réseau : on mesure d'abord la part de voie réservée des lignes candidates, puis
 * on ne télécharge que les lignes retenues. La réponse gardée des mesures doit avoir été faite avec la liste officielle
 * d'aujourd'hui.
 */
async function busEnSitePropre(ville, zone, reperes) {
  const officiels = BHNS_OFFICIELS[ville] ?? []
  const mesures = await lireOuInterroger(ville, 'bhns-mesures.json', requeteMesures(zone, officiels), (b) =>
    b.elements.some((e) => e.type === 'demande' && e.tags?.officiels === marqueOfficiels(officiels)),
  )
  const choisies = lignesEnSitePropre(mesures, officiels)
  const liste = choisies.map(
    (l) => `${refBus(l.ref)} (${l.reseau}, ${Math.round(l.part * 100)} % de voie réservée${l.source ? ', présenté comme tel' : ''})`,
  )
  console.log(`${ville} : ${liste.length ? `bus à haut niveau de service ${liste.join(', ')}` : 'aucun bus à haut niveau de service'}`)
  for (const o of officiels) {
    for (const ref of o.refs) {
      const trouvee = mesures.elements.some((e) => e.type === 'relation' && officielle([{ ...o, refs: [ref] }], e.tags ?? {}))
      if (!trouvee) console.log(`  ${ref} (${o.reseau}), présenté comme bus à haut niveau de service, introuvable dans OpenStreetMap`)
    }
  }
  if (!choisies.length) return []
  const ids = choisies.flatMap((l) => l.relations)
  const brut = await lireOuInterroger(
    ville,
    'bhns.json',
    `[out:json][timeout:240];rel(id:${ids.join(',')})->.r;.r out geom;node(r.r);out;way(r.r)["public_transport"="platform"];out tags;`,
    // La réponse gardée doit contenir toutes les lignes retenues, qui changent quand on refait les mesures.
    (b) => ids.every((id) => b.elements.some((e) => e.type === 'relation' && e.id === id)),
  )
  return construireBus(brut, choisies, reperes)
}

// Les listes de gares de data/idf/stations-futures.json omettent les gares déjà ouvertes sur une autre ligne, qui ne
// changent rien aux habitants desservis. Pour montrer la ligne entière, on les remet à leur place, à la position de
// la gare existante : [gare qui précède, gare omise], la première gare de la ligne quand rien ne la précède.
const GARES_OMISES = {
  idf: {
    15: [
      ['Arcueil - Cachan', 'Villejuif - Gustave Roussy'],
      ['Bondy', 'Rosny - Bois-Perrier'],
    ],
    18: [[null, "Aéroport d'Orly"]],
  },
}

// La ligne 15 fera le tour de Paris, avec une antenne jusqu'à Noisy - Champs. Sa liste donne d'abord le tronçon sud, de
// Pont de Sèvres à Noisy - Champs, puis l'ouest et l'est, de Saint-Cloud à Nogent - Le Perreux : on la parcourt depuis
// son seul terminus, Noisy - Champs, et on la referme à Champigny Centre, où elle passe déjà.
const BOUCLES = { idf: { 15: { reprise: 'Saint-Cloud', fermeture: 'Champigny Centre' } } }

/**
 * Les lignes en chantier que la carte dessine déjà : une ligne nouvelle s'ajoute au réseau, un prolongement allonge
 * la branche dont il part. Chaque gare porte la date d'ouverture de la ligne, pour le dire à qui la survole.
 */
function ajouterFutures(ville, lignes) {
  const chemin = join(racine, 'data', ville, 'stations-futures.json')
  if (!existsSync(chemin)) return lignes
  const existantes = lignes.flatMap((l) => l.branches.flat())
  const gareExistante = (nom) => {
    const trouvee = existantes.find((s) => cleNom(s.nom) === cleNom(nom))
    if (!trouvee) throw new Error(`${ville} : gare existante introuvable, ${nom}`)
    return trouvee
  }
  for (const future of JSON.parse(readFileSync(chemin, 'utf8')).lignes) {
    let gares = future.stations.map((s) => ({ nom: nomStation(s.nom), pos: s.pos.map(arrondi) }))
    for (const [avant, nom] of GARES_OMISES[ville]?.[future.ligne] ?? []) {
      const rang = avant === null ? 0 : gares.findIndex((g) => g.nom === avant) + 1
      if (avant !== null && rang === 0) throw new Error(`${ville} : gare introuvable sur la ligne ${future.ligne}, ${avant}`)
      gares.splice(rang, 0, { nom, pos: gareExistante(nom).pos })
    }
    const boucle = BOUCLES[ville]?.[future.ligne]
    if (boucle) {
      const reprise = gares.findIndex((g) => g.nom === boucle.reprise)
      gares = [...gares.slice(0, reprise).reverse(), ...gares.slice(reprise), gares.find((g) => g.nom === boucle.fermeture)]
    }
    gares = gares.map((g) => ({ ...g, ouverture: future.ouverture }))
    const ligne = lignes.find((l) => l.mode === 'metro' && l.ref === future.ligne)
    if (ligne) {
      // Un prolongement : il part du terminus d'une branche, qu'on allonge de ses gares nouvelles.
      const depart = cleNom(gares[0].nom)
      const suite = gares.slice(1)
      let allongee = false
      ligne.branches = ligne.branches.map((b) => {
        if (cleNom(b.at(-1).nom) === depart) return ((allongee = true), [...b, ...suite])
        if (cleNom(b[0].nom) === depart) return ((allongee = true), [...[...suite].reverse(), ...b])
        return b
      })
      if (!allongee) throw new Error(`${ville} : la ligne ${future.ligne} ne finit pas à ${gares[0].nom}`)
    } else {
      lignes.push({
        id: `metro-${future.ligne}`,
        mode: 'metro',
        ref: future.ligne,
        nom: `Métro ${future.ligne}`,
        couleur: null,
        branches: [gares],
      })
    }
  }
  return lignes
}

const demandees = process.argv.slice(2)
/**
 * Les relations brutes d'OpenStreetMap, gardées dans data/osm pour ne pas interroger le serveur à chaque fois. `valide`
 * dit si une réponse gardée convient encore ; sinon, on interroge de nouveau.
 */
async function lireOuInterroger(ville, fichier, requete, valide = () => true) {
  const chemin = join(racine, 'data', 'osm', ...(ville === 'lyon' ? [] : [ville]), fichier)
  if (existsSync(chemin) && process.env.RAFRAICHIR !== '1') {
    const garde = JSON.parse(readFileSync(chemin, 'utf8'))
    if (valide(garde)) return garde
  }
  console.log(`${ville} : interrogation d'OpenStreetMap`)
  const brut = await interroger(requete)
  mkdirSync(dirname(chemin), { recursive: true })
  writeFileSync(chemin, JSON.stringify(brut))
  return brut
}

/**
 * Les gares et les haltes ferroviaires du territoire, pour qu'on les repère sur la carte et qu'une station posée tout
 * près s'y accroche : on écarte les stations de métro, de tram et de funiculaire, les petits trains des parcs
 * d'attractions et les gares sans nom. Une gare est un point, ou une surface dont on prend le centre.
 */
function construireGares(brut) {
  const gares = []
  for (const e of brut.elements.filter((e) => e.tags?.name)) {
    const t = e.tags
    const [lon, lat] = e.type === 'node' ? [e.lon, e.lat] : [e.center?.lon, e.center?.lat]
    if (lon === undefined || lat === undefined) continue
    if (/^(subway|light_rail|tram|funicular|monorail|miniature)$/.test(t.station ?? '')) continue
    if ((t.subway === 'yes' || t.light_rail === 'yes' || t.tram === 'yes') && t.train !== 'yes') continue
    if (t.usage === 'tourism' || t.tourism || t['railway:historic'] || /touristique|historique|petit train|railroad|vélorail/i.test(t.name))
      continue
    // Une gare fermée garde souvent son bâtiment et son nom ; une gare en service a un exploitant, un réseau ou un code.
    if (t['disused:railway'] || t.disused || t.train === 'no') continue
    if (!(t.operator || t.network || t.train === 'yes' || t.public_transport || t.uic_ref || t['railway:ref'])) continue
    const nom = nomStation(t.name)
    // Une gare a parfois plusieurs éléments du même nom (le bâtiment, son emprise, un quai) : on n'en garde qu'un.
    if (gares.some((g) => cleNom(g.nom) === cleNom(nom) && Math.hypot((g.pos[0] - lon) * 73000, (g.pos[1] - lat) * 111320) < 500)) continue
    gares.push({ nom, pos: [arrondi(lon), arrondi(lat)] })
  }
  return gares.sort((a, b) => a.nom.localeCompare(b.nom, 'fr'))
}

for (const [ville, { dossier, zone, trains }] of Object.entries(VILLES)) {
  if (demandees.length && !demandees.includes(ville)) continue
  const brut = await lireOuInterroger(
    ville,
    'lignes.json',
    `[out:json][timeout:240];rel["route"~"^(subway|tram|light_rail|aerialway)$"](${zone})->.r;.r out geom;node(r.r);out;`,
  )
  const ferroviaires = trains
    ? construireTrains(
        await lireOuInterroger(
          ville,
          'trains.json',
          `[out:json][timeout:300];rel["route"="train"]["network"~"RER|Transilien"](${zone})->.r;.r out geom;node(r.r);out;`,
        ),
        await lireOuInterroger(
          ville,
          'quais.json',
          `[out:json][timeout:240];rel["route"="train"]["network"~"RER|Transilien"](${zone});way(r)["public_transport"="platform"];out tags;`,
        ),
      )
    : []
  const autres = [...ajouterFutures(ville, construire(brut)), ...construireTramTrains(brut), ...ferroviaires]
  const gares = construireGares(
    await lireOuInterroger(ville, 'gares.json', `[out:json][timeout:180];nwr["railway"~"^(station|halt)$"](${zone});out center;`),
  )
  const bus = await busEnSitePropre(ville, zone, [...autres.flatMap((l) => l.branches.flat()), ...gares])
  // Les bus viennent en dernier : un arrêt de bus tout près d'une station de métro ou de tram s'y fond, et la station
  // garde sa position et son nom.
  const lignes = [...autres, ...bus].sort(
    (a, b) =>
      Number(a.mode === 'bus') - Number(b.mode === 'bus') ||
      a.mode.localeCompare(b.mode) ||
      a.ref.localeCompare(b.ref, 'fr', { numeric: true }),
  )
  const sortie = join(racine, 'public', 'data', ...(dossier ? [dossier] : []), 'lignes.json')
  writeFileSync(sortie, JSON.stringify({ lignes, gares }))
  console.log(
    `${ville} : ${lignes.length} lignes (${lignes.map((l) => `${l.ref} ${l.branches.map((b) => b.length).join('+')}`).join(', ')}), ` +
      `${gares.length} gares, ${Math.round(JSON.stringify({ lignes, gares }).length / 1024)} Ko`,
  )
}
