/**
 * Mesure le détour des métros et des trams réels : pour chaque paire de stations voisines, la distance le long de la
 * voie d'OpenStreetMap (public/data/<réseau>/lignes.json), comparée à la ligne droite et à la courbe que la carte dessine
 * entre les stations (lib/courbe.ts). Puis, ligne par ligne, relie le détour réel à l'allongement de cette courbe. Le jeu
 * prend la longueur du tracé dessiné, sans marge (lib/modele.ts) : ces chiffres disent seulement combien les voies réelles
 * s'écartent de la ligne droite (docs/couts.md).
 *
 *   node_modules/.bin/jiti scripts/detours.ts
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { courbe } from '../lib/courbe'
import { metresParDegre } from '../lib/modele'
import type { ReseauActuel } from '../lib/reseau'
import { ID_VILLES, VILLES } from '../lib/villes'

type P = [number, number]
const racine = join(__dirname, '..')
/** Une station à plus de 60 m de la voie n'est pas sur cette partie du tracé. */
const ECART_VOIE = 60
/** Les lignes à part : Orlyval fait le tour de l'aéroport, la 3bis n'a que quatre stations. */
const ECARTEES = new Set(['Orlyval', '3bis'])

const lignes: { mode: string; nom: string; droit: number; voie: number; courbe: number }[] = []
for (const ville of ID_VILLES) {
  const v = VILLES[ville]
  const reseau = JSON.parse(
    readFileSync(join(racine, 'public', 'data', ...(v.dossier ? [v.dossier] : []), 'lignes.json'), 'utf8'),
  ) as ReseauActuel
  const mx = metresParDegre(v.latitude)
  const xy = (p: number[]): P => [p[0]! * mx, p[1]! * 111320]
  const d = (a: P, b: P) => Math.hypot(b[0] - a[0], b[1] - a[1])
  // La position d'un point le long d'une polyligne, et sa distance à elle.
  const projeter = (pts: P[], cumul: number[], q: P) => {
    let meilleur = { s: 0, e: Infinity }
    for (let i = 1; i < pts.length; i += 1) {
      const [a, b] = [pts[i - 1]!, pts[i]!]
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
      const l2 = dx * dx + dy * dy || 1
      const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l2))
      const e = Math.hypot(q[0] - a[0] - t * dx, q[1] - a[1] - t * dy)
      if (e < meilleur.e) meilleur = { s: cumul[i - 1]! + t * Math.sqrt(l2), e }
    }
    return meilleur
  }
  const avecCumul = (pts: P[]) => {
    const cumul = [0]
    for (let i = 1; i < pts.length; i += 1) cumul.push(cumul[i - 1]! + d(pts[i - 1]!, pts[i]!))
    return { pts, cumul }
  }
  for (const l of reseau.lignes) {
    if ((l.mode !== 'metro' && l.mode !== 'tram') || !l.trace?.length) continue
    const parties = l.trace.map((p) => avecCumul(p.map(xy)))
    const total = { droit: 0, voie: 0, courbe: 0 }
    for (const b of l.branches) {
      const stations = b.map((s) => xy(s.pos))
      if (stations.length < 2) continue
      const c = avecCumul(
        courbe(
          b.map((s) => s.pos),
          mx,
        ).map(xy),
      )
      const surCourbe = stations.map((q) => projeter(c.pts, c.cumul, q).s)
      for (let i = 1; i < stations.length; i += 1) {
        // La partie de voie qui porte les deux stations ; la plus courte quand les deux sens sont dessinés.
        let voie: number | null = null
        for (const p of parties) {
          const [a, b2] = [projeter(p.pts, p.cumul, stations[i - 1]!), projeter(p.pts, p.cumul, stations[i]!)]
          if (a.e < ECART_VOIE && b2.e < ECART_VOIE) voie = Math.min(voie ?? Infinity, Math.abs(b2.s - a.s))
        }
        const droit = d(stations[i - 1]!, stations[i]!)
        // Une boucle de terminus ou une voie mal lue donne plus du double de la ligne droite : on l'écarte.
        if (voie === null || voie > 2 * droit || voie < 0.98 * droit) continue
        total.droit += droit
        total.voie += voie
        total.courbe += Math.abs(surCourbe[i]! - surCourbe[i - 1]!)
      }
    }
    if (total.droit > 0) lignes.push({ mode: l.mode, nom: `${v.nom} ${l.ref ?? l.nom}`, ...total })
  }
}

for (const mode of ['metro', 'tram']) {
  const choisies = lignes.filter((l) => l.mode === mode)
  const somme = (f: (l: (typeof lignes)[number]) => number) => choisies.reduce((t, l) => t + f(l), 0)
  console.log(
    `\n${mode} : ${choisies.length} lignes, voie réelle / ligne droite ${(somme((l) => l.voie) / somme((l) => l.droit)).toFixed(3)}, courbe / ligne droite ${(somme((l) => l.courbe) / somme((l) => l.droit)).toFixed(3)}`,
  )
  for (const l of choisies)
    console.log(`  ${l.nom.padEnd(36)} voie ${(l.voie / l.droit).toFixed(3)}  courbe ${(l.courbe / l.droit).toFixed(3)}`)
  // Le détour réel en fonction de l'allongement de la courbe, par moindres carrés, sans les lignes à part.
  const points = choisies
    .filter((l) => !ECARTEES.has(l.nom.split(' ').at(-1)!))
    .map((l) => [l.courbe / l.droit - 1, l.voie / l.droit - 1] as const)
  const n = points.length
  const [sx, sy] = [points.reduce((t, p) => t + p[0], 0), points.reduce((t, p) => t + p[1], 0)]
  const sxx = points.reduce((t, p) => t + p[0] * p[0], 0)
  const sxy = points.reduce((t, p) => t + p[0] * p[1], 0)
  const pente = (n * sxy - sx * sy) / (n * sxx - sx * sx)
  const base = (sy - pente * sx) / n
  const moyenne = sy / n
  const r2 = 1 - points.reduce((t, p) => t + (p[1] - base - pente * p[0]) ** 2, 0) / points.reduce((t, p) => t + (p[1] - moyenne) ** 2, 0)
  console.log(`  détour = ${base.toFixed(3)} + ${pente.toFixed(2)} × allongement de la courbe (R² ${r2.toFixed(2)}, ${n} lignes)`)
}
