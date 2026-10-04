import { ImageResponse } from 'next/og'
import type { ReactElement, ReactNode } from 'react'

import { libre } from './budget'
import { catalogueDe, horizon, nombreProjets } from './catalogue'
import { facteurZoom, pointsActuels, rondActuel, traitsActuels } from './dessin-actuel'
import { enLettres, n } from './format'
import { FORMULE } from './formule'
import { cadreDe, cheminsFond, cheminsReseau, tracesDuReseau } from './miniature'
import { metresParDegre } from './modele'
import { polices } from './og'
import { mandatsDe, type PartieCompacte } from './partie'
import { FOND, planServeur, VOILE, type Marges } from './plan-serveur'
import type { ReseauActuel } from './reseau'
import { tracesProjets, type TracesProjets } from './traces'
import { MARQUE, VILLES, type IdVille, type Ville } from './villes'
import fondLyon from '@/public/data/fond.json'
import lignesLyon from '@/public/data/lignes.json'
import projetsLyon from '@/public/data/projets.json'
import fondIdf from '@/public/data/idf/fond.json'
import lignesIdf from '@/public/data/idf/lignes.json'
import projetsIdf from '@/public/data/idf/projets.json'
import fondMarseille from '@/public/data/marseille/fond.json'
import lignesMarseille from '@/public/data/marseille/lignes.json'
import projetsMarseille from '@/public/data/marseille/projets.json'
import fondNice from '@/public/data/nice/fond.json'
import lignesNice from '@/public/data/nice/lignes.json'
import projetsNice from '@/public/data/nice/projets.json'
import fondToulouse from '@/public/data/toulouse/fond.json'
import lignesToulouse from '@/public/data/toulouse/lignes.json'
import projetsToulouse from '@/public/data/toulouse/projets.json'

/**
 * Les images qui accompagnent un lien vers le simulateur sur les réseaux sociaux et les messageries, une par
 * situation : l'accueil d'un réseau, sa page de méthode, les réseaux publiés, un réseau publié et une partie
 * partagée par lien. Toutes suivent la même affiche : le texte à gauche sur la couleur du réseau, et à droite la
 * carte comme dans le jeu, le plan OpenStreetMap (lib/plan-serveur.ts), le réseau actuel et les tracés du réseau
 * montré dans leurs couleurs. Les chiffres viennent du jeu lui-même, jamais écrits à la main.
 */

export const TAILLE = { width: 1200, height: 630 }

type Fond = Parameters<typeof cheminsFond>[0]
type Projets = Parameters<typeof cheminsReseau>[0]

// Les tracés des projets : le fichier de chaque réseau, et ceux que dessinent les stations de son catalogue.
const projets = (ville: IdVille, fichier: unknown) => tracesProjets(ville, fichier as TracesProjets) as unknown as Projets

const DONNEES: Record<IdVille, { fond: Fond; projets: Projets; reseau: ReseauActuel }> = {
  lyon: { fond: fondLyon as unknown as Fond, projets: projets('lyon', projetsLyon), reseau: lignesLyon as unknown as ReseauActuel },
  toulouse: {
    fond: fondToulouse as unknown as Fond,
    projets: projets('toulouse', projetsToulouse),
    reseau: lignesToulouse as unknown as ReseauActuel,
  },
  marseille: {
    fond: fondMarseille as unknown as Fond,
    projets: projets('marseille', projetsMarseille),
    reseau: lignesMarseille as unknown as ReseauActuel,
  },
  nice: { fond: fondNice as unknown as Fond, projets: projets('nice', projetsNice), reseau: lignesNice as unknown as ReseauActuel },
  idf: { fond: fondIdf as unknown as Fond, projets: projets('idf', projetsIdf), reseau: lignesIdf as unknown as ReseauActuel },
}

/** La police n'a pas l'espace fine insécable que le français met entre les milliers. */
export const nombre = (v: number) => n(v).replace(/ /g, ' ')

/** Une couleur « #rrggbb » avec une opacité, pour les dégradés. */
const avecOpacite = (hex: string, a: number) => {
  const v = parseInt(hex.slice(1), 16)
  return `rgba(${(v >> 16) & 255}, ${(v >> 8) & 255}, ${v & 255}, ${a})`
}

/** Le fond de l'image des réseaux publiés. */
const ENCRE = '#17171b'

/** Un tracé à montrer sur la carte, en [lon, lat] : ses morceaux, sa couleur et les stations d'une ligne tracée. */
type Trace = ReturnType<typeof tracesDuReseau>[number]

/** La zone de la carte sur l'affiche : elle occupe la droite et passe sous le dégradé du texte. */
const CARTE = { x: 500, largeur: 700 }
/** Le réseau reste hors du dégradé, à gauche de la carte. */
const MARGES_AFFICHE: Marges = { top: 36, right: 36, bottom: 36, left: 200 }

const chemin = (points: [number, number][]) =>
  points.map(([x, y], i) => `${i ? 'L' : 'M'}${Math.round(x * 10) / 10} ${Math.round(y * 10) / 10}`).join('')

/** Les paliers des stations des lignes tracées, comme sur les aperçus des réseaux publiés. */
const palier = (z: number, paliers: [number, number][]) => {
  if (z <= paliers[0]![0]) return paliers[0]![1]
  for (let i = 1; i < paliers.length; i += 1) {
    const [z0, v0] = paliers[i - 1]!
    const [z1, v1] = paliers[i]!
    if (z <= z1) return v0 + ((v1 - v0) * (z - z0)) / (z1 - z0)
  }
  return paliers.at(-1)![1]
}

/**
 * La carte d'une affiche, comme dans le jeu : le plan OpenStreetMap voilé de blanc, le réseau actuel, puis les tracés
 * montrés, cerclés de blanc, avec les stations des lignes tracées, et par-dessus les noms des lieux. Sans tracé, elle
 * montre le territoire du réseau. `finesse` grossit le dessin pour une image vue en petit.
 */
async function carteDe(
  ville: Ville,
  traces: Trace[],
  zone: { largeur: number; hauteur: number; marges: Marges; finesse: number; noms?: boolean },
) {
  const { largeur, hauteur, finesse } = zone
  const cadre = cadreDe(
    traces.flatMap((t) => t.morceaux),
    ville.emprise,
  )
  const plan = await planServeur({ largeur, hauteur, cadre, marges: zone.marges, finesse })
  const k = facteurZoom(plan.zoom) * finesse
  const p = plan.projeter
  const donnees = DONNEES[ville.id]
  const groupes = traitsActuels(donnees.fond, donnees.reseau)
  const points = pointsActuels(donnees.reseau, metresParDegre(ville.latitude))
  const rayon = palier(plan.zoom, [
    [9, 1.2],
    [10, 1.5],
    [12, 2.4],
    [14, 3.5],
  ])
  const cerne = palier(plan.zoom, [
    [9, 0],
    [10, 0.4],
    [12, 1.4],
    [14, 1.8],
  ])
  const lieux = zone.noms
    ? ville.lieux
        .map((l) => ({ ...l, xy: p(l.pos) }))
        .filter((l) => l.xy[0] > 40 && l.xy[0] < largeur - 40 && l.xy[1] > 14 && l.xy[1] < hauteur - 14)
    : []
  return (
    <div style={{ position: 'absolute', left: 0, top: 0, width: largeur, height: hauteur, display: 'flex', overflow: 'hidden' }}>
      <svg width={largeur} height={hauteur} viewBox={`0 0 ${largeur} ${hauteur}`} style={{ position: 'absolute', left: 0, top: 0 }}>
        <rect x={0} y={0} width={largeur} height={hauteur} fill={FOND} />
        {plan.formes.map((f, i) =>
          f.remplissage ? (
            <path key={`p${i}`} d={f.d} fill={f.remplissage} fillOpacity={f.opacite} />
          ) : (
            <path
              key={`p${i}`}
              d={f.d}
              fill="none"
              stroke={f.trait}
              strokeOpacity={f.opacite}
              strokeWidth={f.epaisseur}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ),
        )}
        <rect x={0} y={0} width={largeur} height={hauteur} fill={VOILE.couleur} fillOpacity={VOILE.opacite} />
        {groupes.flatMap((groupe, g) => [
          ...groupe.map((t, i) => (
            <path
              key={`ab${g}-${i}`}
              d={t.morceaux.map((m) => chemin(m.map(p))).join('')}
              fill="none"
              stroke="#fff"
              strokeWidth={t.bord * k}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )),
          ...groupe.map((t, i) => (
            <path
              key={`al${g}-${i}`}
              d={t.morceaux.map((m) => chemin(m.map(p))).join('')}
              fill="none"
              stroke={t.couleur}
              strokeWidth={t.largeur * k}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )),
        ])}
        {points.flatMap((pt, i) => {
          const rond = rondActuel(pt.genre, plan.zoom)
          if (!rond) return []
          const [x, y] = p(pt.pos)
          if (x < -10 || y < -10 || x > largeur + 10 || y > hauteur + 10) return []
          return [
            <circle
              key={`s${i}`}
              cx={x}
              cy={y}
              r={rond.rayon * finesse}
              fill="#fff"
              stroke={rond.couleur}
              strokeWidth={rond.cerne * finesse}
            />,
            ...(rond.centre ? [<circle key={`c${i}`} cx={x} cy={y} r={rond.centre * finesse} fill={rond.couleur} />] : []),
          ]
        })}
        {traces.map((t, i) => (
          <path
            key={`tb${i}`}
            d={t.morceaux.map((m) => chemin(m.map(p))).join('')}
            fill="none"
            stroke="#fff"
            strokeWidth={8 * finesse}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
        {traces.map((t, i) => (
          <path
            key={`tl${i}`}
            d={t.morceaux.map((m) => chemin(m.map(p))).join('')}
            fill="none"
            stroke={t.couleur}
            strokeWidth={4.5 * finesse}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
        {traces.flatMap((t, i) =>
          t.stations.map((a, j) => {
            const [x, y] = p(a)
            return (
              <circle key={`ts${i}-${j}`} cx={x} cy={y} r={rayon * finesse} fill="#fff" stroke={t.couleur} strokeWidth={cerne * finesse} />
            )
          }),
        )}
      </svg>
      {lieux.map((l) => (
        <div
          key={l.nom}
          style={{
            position: 'absolute',
            left: l.xy[0] - 150,
            top: l.xy[1] - 12,
            width: 300,
            height: 24,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: (l.grand ? 13 : 10.5) * finesse,
            fontWeight: 900,
            letterSpacing: (l.grand ? 1.3 : 1.05) * finesse,
            color: '#85858e',
            textShadow: '0 0 3px #f7f5f1, 0 0 3px #f7f5f1, 0 0 3px #f7f5f1',
          }}
        >
          {l.nom.toUpperCase()}
        </div>
      ))}
      <div
        style={{
          position: 'absolute',
          right: 10,
          bottom: 8,
          display: 'flex',
          fontSize: 13,
          fontWeight: 700,
          color: 'rgba(27,27,31,0.55)',
        }}
      >
        © OpenStreetMap
      </div>
    </div>
  )
}

/** Une étiquette blanche, pour un chiffre ou un statut. */
function Pastille({ ville, children }: { ville: Ville; children: string }) {
  return (
    <div
      style={{
        display: 'flex',
        padding: '9px 18px',
        marginRight: 10,
        borderRadius: 999,
        background: '#ffffff',
        color: ville.couleurs.fonce,
        fontSize: 21,
        fontWeight: 700,
      }}
    >
      {children}
    </div>
  )
}

/** La carte d'une affiche, à droite, pour des tracés donnés. */
const carteAffiche = (ville: Ville, traces: Trace[]) =>
  carteDe(ville, traces, { largeur: CARTE.largeur, hauteur: TAILLE.height, marges: MARGES_AFFICHE, finesse: 1.5, noms: true })

/** L'affiche commune : la couleur du réseau, la carte à droite, et le texte par-dessus un dégradé. */
function Affiche({ ville, carte, children }: { ville: Ville; carte: ReactElement; children: ReactNode }) {
  const c = ville.couleurs.principale
  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', position: 'relative', background: c, fontFamily: 'Figtree' }}>
      <div style={{ position: 'absolute', left: CARTE.x, top: 0, width: CARTE.largeur, height: TAILLE.height, display: 'flex' }}>
        {carte}
      </div>
      <div
        style={{
          position: 'absolute',
          left: CARTE.x - 1,
          top: 0,
          width: 240,
          height: TAILLE.height,
          backgroundImage: `linear-gradient(90deg, ${c} 0%, ${avecOpacite(c, 0.85)} 35%, ${avecOpacite(c, 0)} 100%)`,
        }}
      />
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: 720,
          height: TAILLE.height,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '48px 0 48px 56px',
          color: '#ffffff',
        }}
      >
        {children}
      </div>
    </div>
  )
}

/**
 * Le symbole du site (Logo, dans components/ui.tsx) tel qu'il se pose sur une image : la nouvelle ligne est découpée
 * dans le carré blanc, si bien qu'elle prend la couleur du fond, celle du réseau ou l'encre des réseaux publiés.
 */
function Symbole({ taille }: { taille: number }) {
  return (
    <svg width={taille} height={taille} viewBox="0 0 100 100">
      <defs>
        <clipPath id="carre">
          <rect width="100" height="100" rx="24" />
        </clipPath>
        <mask id="nouvelle">
          <rect width="100" height="100" fill="#ffffff" />
          <path d="M22 105V86L50 58L74 34H105" stroke="#000000" strokeWidth={13} strokeLinejoin="round" fill="none" />
        </mask>
      </defs>
      <g clipPath="url(#carre)">
        <g mask="url(#nouvelle)">
          <rect width="100" height="100" fill="#ffffff" />
          <path d="M0 58H100" stroke="#c4c2ba" strokeWidth={10} />
        </g>
        <circle cx="50" cy="58" r="10" fill="#ffffff" stroke={ENCRE} strokeWidth={3.5} />
      </g>
    </svg>
  )
}

/** Le symbole et le nom du site en tête de l'image, suivis de ce qui la situe : le réseau, l'année, le jeu libre. */
const Surtitre = ({ children }: { children: string }) => {
  const suite = children.startsWith(MARQUE) ? children.slice(MARQUE.length) : null
  return (
    <div style={{ display: 'flex', alignItems: 'center', fontSize: 25, fontWeight: 700, color: 'rgba(255,255,255,0.82)' }}>
      <Symbole taille={44} />
      <div style={{ display: 'flex', marginLeft: 14 }}>
        {suite === null ? (
          children
        ) : (
          <>
            <span style={{ fontWeight: 900, color: '#ffffff', letterSpacing: -0.5 }}>{MARQUE}</span>
            {suite ? <span style={{ whiteSpace: 'pre' }}>{suite}</span> : null}
          </>
        )}
      </div>
    </div>
  )
}

/** Un titre qui rapetisse quand il s'allonge, pour tenir en trois lignes. */
function Titre({ children, marge = 18 }: { children: string; marge?: number }) {
  const taille = children.length > 48 ? 50 : children.length > 34 ? 58 : 68
  return (
    <div
      style={{
        display: 'flex',
        maxWidth: 610,
        fontSize: taille,
        fontWeight: 900,
        lineHeight: 1.02,
        letterSpacing: -taille / 30,
        marginTop: marge,
      }}
    >
      {children}
    </div>
  )
}

const Rangee = ({ children }: { children: ReactNode }) => <div style={{ display: 'flex', flexWrap: 'wrap' }}>{children}</div>

const rendre = async (contenu: ReactElement) => new ImageResponse(contenu, { ...TAILLE, fonts: await polices })

/** Ce qui revient au joueur sur les deux mandats, une fois payés les projets décidés, les bus et les lignes existantes. */
const pourVosLignes = (ville: Ville) => `${enLettres(libre(ville.budget, 1) + libre(ville.budget, 2))} d’euros pour vos lignes`

/** Les tracés des projets du catalogue d'un réseau, pour montrer ce qu'on peut y décider. */
function tracesCatalogue(ville: Ville): Trace[] {
  if (!ville.catalogue) return []
  const partie: PartieCompacte = {
    v: 1,
    c: catalogueDe(ville.id)
      .filter((p) => p.trace)
      .map((p) => [p.id, 1, 0, '', 0]),
    l: [],
    f: {} as PartieCompacte['f'],
  }
  return tracesDuReseau(DONNEES[ville.id].projets, partie, ville.latitude)
}

/** L'image de l'accueil d'un réseau : ce qu'on y fait, avec l'argent disponible et le réseau actuel. */
export async function imageAccueil(ville: Ville) {
  const projets = nombreProjets(ville.id)
  const carte = await carteAffiche(ville, tracesCatalogue(ville))
  return rendre(
    <Affiche ville={ville} carte={carte}>
      <Surtitre>{`${MARQUE}, ${ville.nom}`}</Surtitre>
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <Titre marge={0}>{`Construisez le réseau ${ville.reseau} de 2038.`}</Titre>
        <div style={{ display: 'flex', fontSize: 28, fontWeight: 700, lineHeight: 1.3, marginTop: 22, maxWidth: 540 }}>
          {ville.catalogue
            ? `Choisissez parmi ${projets} projets réels ou tracez vos propres lignes : nous calculons leur prix et leurs voyageurs.`
            : 'Tracez vos lignes de tram, de bus, de métro ou de téléphérique : nous calculons leur prix et leurs voyageurs.'}
        </div>
      </div>
      <Rangee>
        <Pastille ville={ville}>{pourVosLignes(ville)}</Pastille>
        <Pastille ville={ville}>Accès anticipé</Pastille>
      </Rangee>
    </Affiche>,
  )
}

/** L'accueil lyonnais montre en plus les projets du catalogue sur sa carte. */
export async function imageAccueilLyon() {
  const ville = VILLES.lyon
  const projets = nombreProjets('lyon')
  const carte = await carteAffiche(ville, tracesCatalogue(ville))
  return rendre(
    <Affiche ville={ville} carte={carte}>
      <Surtitre>{`${MARQUE}, ${ville.nom}`}</Surtitre>
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <Titre marge={0}>{`Construisez le réseau ${ville.reseau} de 2038.`}</Titre>
        <div style={{ display: 'flex', fontSize: 28, fontWeight: 700, lineHeight: 1.3, marginTop: 22, maxWidth: 540 }}>
          {`Deux mandats, ${projets} projets réels sur la table, et vos propres lignes à tracer. Lesquels verront le jour ?`}
        </div>
      </div>
      <Rangee>
        <Pastille ville={ville}>{pourVosLignes(ville)}</Pastille>
        <Pastille ville={ville}>Accès anticipé</Pastille>
      </Rangee>
    </Affiche>,
  )
}

/** Le chiffre qui s'affiche en grand, avec sa légende. */
const Chiffre = ({ valeur, legende }: { valeur: string; legende: string }) => (
  <div style={{ display: 'flex', flexDirection: 'column', marginRight: 22, width: 196 }}>
    <div style={{ display: 'flex', fontSize: 36, fontWeight: 900, letterSpacing: -1, whiteSpace: 'nowrap' }}>{valeur}</div>
    <div style={{ display: 'flex', fontSize: 19, fontWeight: 700, lineHeight: 1.25, marginTop: 4, color: 'rgba(255,255,255,0.88)' }}>
      {legende}
    </div>
  </div>
)

/** Le nombre de chantiers réels sur lesquels sont calés les coûts des lignes (docs/couts.md). */
const CHANTIERS_COUTS = 53

/** L'image de la page qui explique les calculs d'un réseau. */
export async function imageMethode(ville: Ville) {
  const total = ville.budget.total.montants
  const carte = await carteAffiche(ville, [])
  return rendre(
    <Affiche ville={ville} carte={carte}>
      <Surtitre>{`${MARQUE}, ${ville.nom}`}</Surtitre>
      <Titre marge={0}>Comment nous calculons votre budget, vos coûts et vos voyageurs</Titre>
      <Rangee>
        <Chiffre
          valeur={enLettres(total[1])
            .replace('millions', 'M€')
            .replace(/milliards?/, 'Md€')}
          legende="d’investissement au premier mandat"
        />
        <Chiffre valeur={`${CHANTIERS_COUTS} chantiers`} legende="pour estimer le coût d’une ligne" />
        <Chiffre valeur={`${FORMULE.lignes} lignes`} legende={`de ${FORMULE.villes} villes pour estimer ses voyageurs`} />
      </Rangee>
    </Affiche>,
  )
}

/** Ce qu'il faut savoir d'un réseau pour son image : publié par un joueur, ou reçu par un lien. */
export interface ReseauApercu {
  partie: PartieCompacte
  titre: string
  /** « par Solal », ou rien pour une partie partagée par lien. */
  auteur?: string
  voyageurs: number
  investi: number
  libre: boolean
  /** Le budget de chaque mandat est tenu ; absent quand on ne le sait pas. */
  equilibre?: boolean
}

/** L'image d'un réseau : sa carte, son titre, les voyageurs qu'il gagne et ce qu'il coûte. */
export async function imageReseau(ville: Ville, r: ReseauApercu) {
  // Les points de passage guident le tracé sans être des stations : pas de rond pour eux.
  const carte = await carteAffiche(ville, tracesDuReseau(DONNEES[ville.id].projets, r.partie, ville.latitude))
  const lignes = r.partie.l.length
  const projets = r.partie.c.length
  const contenu = [
    projets ? `${projets} projet${projets > 1 ? 's' : ''}` : '',
    lignes ? `${lignes} ligne${lignes > 1 ? 's' : ''} tracée${lignes > 1 ? 's' : ''}` : '',
  ]
    .filter(Boolean)
    .join(' et ')
  return rendre(
    <Affiche ville={ville} carte={carte}>
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <Surtitre>{`${MARQUE}, ${ville.nom} en ${horizon(mandatsDe(r.partie))}${r.libre ? ', jeu libre' : ''}`}</Surtitre>
        <Titre>{r.titre}</Titre>
        {r.auteur ? (
          <div style={{ display: 'flex', fontSize: 28, fontWeight: 700, marginTop: 14, color: 'rgba(255,255,255,0.9)' }}>{r.auteur}</div>
        ) : null}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <div
          style={{ display: 'flex', fontSize: 96, fontWeight: 900, lineHeight: 1, letterSpacing: -3.5 }}
        >{`+${nombre(r.voyageurs)}`}</div>
        <div style={{ display: 'flex', fontSize: 28, fontWeight: 700, marginTop: 4, marginBottom: 22 }}>voyageurs par jour</div>
        <Rangee>
          <Pastille ville={ville}>{`${nombre(r.investi)} M€ investis`}</Pastille>
          {contenu ? <Pastille ville={ville}>{contenu}</Pastille> : null}
          {r.equilibre && !r.libre ? <Pastille ville={ville}>Budget tenu</Pastille> : null}
        </Rangee>
      </div>
    </Affiche>,
  )
}

/** Un réseau publié, tel que la page des réseaux publiés le montre en vitrine. */
export interface Vitrine {
  ville: IdVille
  titre: string
  voyageurs: number
  partie: PartieCompacte
}

/** La carte d'un réseau de la vitrine, sur le plan comme dans le jeu. */
const carteVitrine = (v: Vitrine) => {
  const ville = VILLES[v.ville]
  return carteDe(ville, tracesDuReseau(DONNEES[ville.id].projets, v.partie, ville.latitude), {
    largeur: 288,
    hauteur: 250,
    marges: { top: 14, right: 14, bottom: 14, left: 14 },
    finesse: 1,
  })
}

/** Une petite carte de réseau publié, pour la vitrine des réseaux publiés : sa carte, son titre et ses voyageurs. */
function CarteVitrine({ v, carte, rotation }: { v: Vitrine; carte: ReactElement; rotation: number }) {
  const ville = VILLES[v.ville]
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        width: 300,
        height: 380,
        marginLeft: -40,
        borderRadius: 28,
        overflow: 'hidden',
        background: ville.couleurs.principale,
        border: '6px solid #ffffff',
        transform: `rotate(${rotation}deg)`,
        boxShadow: '0 20px 50px rgba(0,0,0,0.35)',
      }}
    >
      <div style={{ position: 'relative', display: 'flex', width: 288, height: 250 }}>{carte}</div>
      <div style={{ display: 'flex', flexDirection: 'column', padding: '14px 20px', color: '#ffffff' }}>
        <div style={{ display: 'flex', fontSize: 22, fontWeight: 900, lineHeight: 1.1, maxHeight: 50, overflow: 'hidden' }}>{v.titre}</div>
        <div style={{ display: 'flex', fontSize: 32, fontWeight: 900, letterSpacing: -1, marginTop: 6 }}>{`+${nombre(v.voyageurs)}`}</div>
        <div style={{ display: 'flex', fontSize: 16, fontWeight: 700, color: 'rgba(255,255,255,0.85)' }}>voyageurs par jour</div>
      </div>
    </div>
  )
}

/** L'image de la page des réseaux publiés : les plus soutenus en vitrine, et combien il y en a. */
export async function imageCommunaute(vitrine: Vitrine[], total: number) {
  const villes = new Set(vitrine.map((v) => v.ville)).size
  const cartes = await Promise.all(vitrine.map(carteVitrine))
  const rotations = [-7, 3, 9]
  return rendre(
    <div style={{ width: '100%', height: '100%', display: 'flex', background: ENCRE, fontFamily: 'Figtree', color: '#ffffff' }}>
      <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', width: 560, padding: '52px 0 52px 56px' }}>
        <Surtitre>{MARQUE}</Surtitre>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', fontSize: 68, fontWeight: 900, lineHeight: 1.02, letterSpacing: -2.2 }}>
            Les réseaux imaginés par les joueurs
          </div>
          <div style={{ display: 'flex', fontSize: 27, fontWeight: 700, lineHeight: 1.3, marginTop: 20, color: 'rgba(255,255,255,0.85)' }}>
            Soutenez ceux que vous aimez, comparez-les au vôtre, reprenez-les pour votre partie.
          </div>
        </div>
        {total > 0 ? (
          <div style={{ display: 'flex', fontSize: 26, fontWeight: 900 }}>
            {`${nombre(total)} réseau${total > 1 ? 'x' : ''} publié${total > 1 ? 's' : ''}${villes > 1 ? ` sur ${villes} territoires` : ''}`}
          </div>
        ) : (
          <div style={{ display: 'flex' }} />
        )}
      </div>
      <div style={{ display: 'flex', flex: 1, alignItems: 'center', justifyContent: 'center', paddingRight: 30 }}>
        {vitrine.length > 0
          ? vitrine.map((v, i) => <CarteVitrine key={i} v={v} carte={cartes[i]!} rotation={rotations[i] ?? 0} />)
          : (['lyon', 'toulouse', 'marseille'] as IdVille[]).map((id, i) => (
              <div
                key={id}
                style={{
                  display: 'flex',
                  alignItems: 'flex-end',
                  width: 220,
                  height: 300,
                  marginLeft: -30,
                  padding: 22,
                  borderRadius: 28,
                  background: VILLES[id].couleurs.principale,
                  border: '6px solid #ffffff',
                  transform: `rotate(${rotations[i]}deg)`,
                  fontSize: 30,
                  fontWeight: 900,
                }}
              >
                {VILLES[id].nom}
              </div>
            ))}
      </div>
    </div>,
  )
}
