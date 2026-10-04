'use client'

import { clsx } from 'clsx'
import { animate, AnimatePresence, motion, useReducedMotion } from 'motion/react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'

import { exigerAcces } from '@/lib/acces'
import { libre as libreDuMandat } from '@/lib/budget'
import { catalogueDe, debutMandat, horizon, mandatsJoues, PROJETS } from '@/lib/catalogue'
import { compterReprise, profilLocal, soutenir, soutiensLocaux } from '@/lib/communaute'
import { couleurLigne, couleurOuverture, couleurProjet } from '@/lib/couleurs'
import { de, enLettres, n, nombreEnLettres } from '@/lib/format'
import type { PartiePartagee } from '@/lib/lien'
import { objectifs } from '@/lib/objectifs'
import { partagerImage } from '@/lib/partage'
import { coutDeLigne, ouvertures, resoudre, resumer } from '@/lib/regles'
import { useJeu } from '@/lib/store'
import { adresseAccueil, adresseReseaux, MARQUE, VILLES } from '@/lib/villes'

import { useCompteur } from '../anim'
import { Carte } from '../carte/Carte'
import { useCouleursReseau } from '../couleurs'
import { Comparaison } from '../ecrans/Comparaison'
import { ListeObjectifs } from '../partie/Objectifs'
import { Bouton, Icone, Logo } from '../ui'
import { PiedPublication, type Publication } from './Publication'

const MARGES_ORDI = { top: 90, left: 60, right: 60, bottom: 170 }
const MARGES_TELEPHONE = { top: 80, left: 24, right: 24, bottom: 150 }
const date = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
const pluriel = (nombre: number, mot: string) => `${n(nombre)} ${mot}${nombre > 1 ? 's' : ''}`

/**
 * La page d'un réseau publié. Sa carte se construit à l'ouverture, année par année, chaque ligne se dessinant quand elle
 * ouvre ; la frise du bas permet de revenir à n'importe quelle année. À côté, qui l'a fait et pourquoi, ce qu'il apporte,
 * ses lignes, et trois gestes directs : le soutenir, le reprendre pour sa propre partie, le partager.
 */
export function PageReseau({ partie, publication }: { partie: PartiePartagee; publication: Publication }) {
  const router = useRouter()
  const jeu = useJeu()
  const ville = VILLES[partie.ville]
  useCouleursReseau(ville.id)
  const { chantiers, lignes, leviers, libre } = partie
  const mandats = partie.mandats ?? 2
  const fin = horizon(mandats)

  const avecTrace = useMemo(() => catalogueDe(ville.id).filter((p) => p.trace), [ville])
  const resultat = useMemo(() => resumer(chantiers, lignes, leviers, ville, mandats), [chantiers, lignes, leviers, ville, mandats])
  const liste = useMemo(() => ouvertures(chantiers, lignes), [chantiers, lignes])
  const projetsRetenus = useMemo(() => {
    const faits = new Set(chantiers.map((c) => c.id))
    return avecTrace.filter((p) => faits.has(p.id)).length
  }, [avecTrace, chantiers])
  const listeObjectifs = useMemo(
    () => objectifs({ chantiers, lignes, leviers, mandats, libre }, ville),
    [chantiers, lignes, leviers, mandats, libre, ville],
  )

  // La construction : des années de 2026 à la dernière ouverture, jouées à l'arrivée, et qu'on reprend sur la frise.
  const debut = debutMandat(1)
  const derniere = Math.max(fin, ...liste.map((o) => o.annee))
  const { annee, enLecture, lire, arreter, aller } = useConstruction(debut, derniere)
  const cumul = liste.filter((o) => o.annee <= annee).reduce((t, o) => t + o.voyageurs, 0)
  const voyageursAnimes = useCompteur(cumul, 0.5, 0)

  // La ligne mise en avant, sur la carte comme dans la liste.
  const [choisie, setChoisie] = useState<string | null>(null)
  const choix = liste.find((o) => o.id === choisie) ?? null

  const [grand, setGrand] = useState(true)
  useEffect(() => {
    const mesurer = () => setGrand(window.innerWidth >= 1024)
    mesurer()
    window.addEventListener('resize', mesurer)
    return () => window.removeEventListener('resize', mesurer)
  }, [])

  // Comparer n'a de sens qu'avec une partie dans la même ville.
  const aUnePartie = jeu.chantiers.length + jeu.lignes.length > 0
  const comparable = aUnePartie && jeu.ville === ville.id
  const [comparer, setComparer] = useState(false)

  const budgetReel = libreDuMandat(ville.budget, 1) + libreDuMandat(ville.budget, 2)
  const contenu = [
    ville.catalogue && projetsRetenus ? pluriel(projetsRetenus, 'projet') + ' du catalogue' : '',
    lignes.length ? `${n(lignes.length)} ligne${lignes.length > 1 ? 's' : ''} tracée${lignes.length > 1 ? 's' : ''}` : '',
  ].filter(Boolean)
  const resume = `${contenu.join(' et ')}, pour ${n(resultat.investi)} M€.`
  const budget = libre
    ? resultat.investi <= budgetReel
      ? `Joué sans limite de budget, il tiendrait pourtant dans les ${enLettres(budgetReel)} d’euros que ${ville.nom} peut consacrer à de nouvelles lignes en douze ans.`
      : `Joué sans limite de budget, il coûte ${(resultat.investi / budgetReel).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} fois ce que ${ville.nom} peut consacrer à de nouvelles lignes en douze ans.`
    : resultat.equilibre
      ? `Il tient le vrai budget sur ses ${nombreEnLettres(mandats)} mandats.`
      : `Il dépasse le vrai budget de ${n(-resultat.deficit)} M€.`

  return (
    <main className="min-h-dvh bg-white lg:fixed lg:inset-0">
      <div className="relative h-[60svh] min-h-[380px] lg:absolute lg:inset-y-0 lg:right-[560px] lg:left-0 lg:h-auto">
        <Carte
          marges={grand ? MARGES_ORDI : MARGES_TELEPHONE}
          decor
          anneeMax={annee}
          partie={partie}
          ville={ville.id}
          choisie={choisie}
          surChoix={setChoisie}
        />
        <Link
          href={adresseAccueil(ville.id)}
          className="absolute top-4 left-4 flex items-center gap-2.5 rounded-full bg-white/95 py-1 pr-4 pl-1 shadow-flotte lg:top-6 lg:left-6"
        >
          <Logo taille={34} />
          <span className="text-[14.5px] font-black lg:text-[16px]">{MARQUE}</span>
        </Link>
        <AnimatePresence>
          {choix ? (
            <motion.div
              key={choix.id}
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ type: 'spring', stiffness: 380, damping: 30 }}
              className="absolute top-16 right-4 left-4 flex items-start gap-3 rounded-2xl bg-white p-3.5 shadow-flotte lg:top-6 lg:right-6 lg:left-auto lg:w-[340px]"
            >
              <span aria-hidden="true" className="mt-1 h-3 w-6 shrink-0 rounded-full" style={{ background: couleurOuverture(choix) }} />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-[15px] leading-tight font-black">{choix.nom}</span>
                <span className="chiffres text-[13px] font-semibold text-gris">{detailOuverture(choix, partie)}</span>
              </div>
              <button
                type="button"
                onClick={() => setChoisie(null)}
                aria-label="Ne plus mettre cette ligne en avant"
                className="-m-1.5 grid size-9 shrink-0 place-items-center rounded-full text-gris hover:bg-sable"
              >
                <Icone nom="fermer" taille={16} />
              </button>
            </motion.div>
          ) : null}
        </AnimatePresence>
        <Frise
          debut={debut}
          fin={derniere}
          horizon={fin}
          annee={annee}
          enLecture={enLecture}
          lire={lire}
          arreter={arreter}
          aller={aller}
          liste={liste}
          choisir={setChoisie}
        />
      </div>

      <div className="relative -mt-6 flex flex-col gap-6 rounded-t-[26px] bg-white px-5 pt-6 pb-10 lg:absolute lg:inset-y-0 lg:right-0 lg:mt-0 lg:w-[560px] lg:gap-7 lg:overflow-y-auto lg:rounded-none lg:px-11 lg:pt-8 lg:shadow-[-8px_0_30px_rgb(0_0_0/0.08)]">
        <Link
          href={adresseReseaux(ville.id)}
          className="-mt-1 flex min-h-10 items-center gap-2 self-start text-[14px] font-extrabold text-gris hover:text-encre"
        >
          <Icone nom="retour" taille={17} epaisseur={2.4} />
          Les réseaux publiés pour {ville.nom}
        </Link>

        <header className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2 text-[13px] font-extrabold">
            <span className="flex items-center gap-2 rounded-full bg-sable px-3 py-1.5">
              <span aria-hidden="true" className="size-2.5 rounded-full bg-rouge" />
              {ville.reseau}
            </span>
            <span
              className={clsx(
                'rounded-full px-3 py-1.5',
                libre ? 'bg-sable' : resultat.equilibre ? 'bg-rouge-pale text-rouge-fonce' : 'bg-encre text-white',
              )}
            >
              {libre ? 'Jeu libre' : resultat.equilibre ? 'Vrai budget tenu' : 'Vrai budget dépassé'}
            </span>
          </div>
          <h1 className="text-[32px] leading-[1.02] font-black tracking-[-0.03em] text-balance lg:text-[42px]">{publication.titre}</h1>
          <p className="text-[14.5px] font-semibold text-gris">
            par <span className="font-extrabold text-encre">{publication.auteur?.pseudo ?? 'un joueur'}</span>, le{' '}
            {date(publication.creeLe)}
            {publication.source ? (
              <>
                , inspiré de{' '}
                <Link href={`/reseau/${publication.source.id}`} className="font-extrabold text-encre underline underline-offset-3">
                  « {publication.source.titre} »
                </Link>
                {publication.source.pseudo ? ` ${de(publication.source.pseudo)}` : ''}
              </>
            ) : null}
          </p>
          {/* Les mots de l'auteur, en citation : ils ne se confondent pas avec nos textes. */}
          {publication.intention ? (
            <blockquote className="border-l-4 border-rouge py-0.5 pl-4 text-[17px] leading-snug font-semibold text-balance lg:text-[18px]">
              {publication.intention}
            </blockquote>
          ) : null}
        </header>

        <Gestes
          publication={publication}
          partie={partie}
          aUnePartie={aUnePartie}
          fin={fin}
          image={{ voyageurs: resultat.voyageurs, equilibre: resultat.equilibre, projetsRetenus, avecTrace: avecTrace.length }}
          quitter={() => router.push(adresseAccueil(ville.id))}
        />

        <section aria-labelledby="score" className="flex flex-col gap-2">
          <h2 id="score" className="text-[15px] font-semibold text-gris">
            En {fin}, ce réseau transporte chaque jour
          </h2>
          <p className="flex flex-wrap items-baseline gap-x-2.5">
            <span className="chiffres text-[52px] leading-none font-black tracking-[-0.04em] text-rouge lg:text-[68px]">
              +{n(voyageursAnimes)}
            </span>
            <span className="text-[18px] font-extrabold lg:text-[20px]">voyageurs de plus</span>
          </p>
          <p className="text-[15px] leading-relaxed text-gris">
            {resume} {budget}
          </p>
        </section>

        {liste.length ? (
          <section aria-labelledby="lignes" className="flex flex-col gap-3">
            <h2 id="lignes" className="text-[19px] font-black tracking-tight">
              Ses lignes, dans l’ordre d’ouverture
            </h2>
            <ol className="flex flex-col">
              {liste.map((o) => {
                const ouverte = o.annee <= annee
                const actif = o.id === choisie
                return (
                  <li key={o.id}>
                    <button
                      type="button"
                      aria-pressed={actif}
                      onClick={() => setChoisie(actif ? null : o.id)}
                      className={clsx(
                        'flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left transition-[background-color,opacity] duration-300',
                        actif ? 'bg-sable' : 'hover:bg-sable/70',
                        ouverte ? 'opacity-100' : 'opacity-40',
                      )}
                    >
                      <span aria-hidden="true" className="h-2.5 w-7 shrink-0 rounded-full" style={{ background: couleurOuverture(o) }} />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="text-[15px] leading-tight font-extrabold">{o.nom}</span>
                        <span className="chiffres text-[12.5px] font-semibold text-gris">
                          {o.annee > fin ? `ouvre en ${o.annee}, après ${fin}` : `ouvre en ${o.annee}`}
                        </span>
                      </span>
                      <span className="chiffres text-[14.5px] font-extrabold whitespace-nowrap text-rouge">+{n(o.voyageurs)}</span>
                    </button>
                  </li>
                )
              })}
            </ol>
          </section>
        ) : null}

        {listeObjectifs.length ? (
          <section aria-labelledby="objectifs" className="flex flex-col gap-3">
            <h2 id="objectifs" className="text-[19px] font-black tracking-tight">
              Ses objectifs
            </h2>
            <ListeObjectifs liste={listeObjectifs} />
          </section>
        ) : null}

        <div className="flex flex-col gap-2">
          {comparable ? (
            <Bouton genre="encre" icone="carte" onClick={() => setComparer(true)}>
              Comparer avec mon réseau
            </Bouton>
          ) : null}
          <Bouton
            genre="contour"
            icone="fleche"
            onClick={() =>
              exigerAcces(() => {
                if (!aUnePartie) jeu.commencer(ville.id, libre)
                router.push(adresseAccueil(ville.id))
              }, ville.id)
            }
          >
            {aUnePartie ? 'Reprendre ma partie' : 'Commencer ma propre partie'}
          </Bouton>
        </div>

        <PiedPublication publication={publication} ville={ville.id} />
      </div>

      <AnimatePresence>
        {comparer ? (
          <Comparaison
            a={{ titre: publication.titre, sujet: 'ce réseau', ...partie }}
            b={{
              titre: jeu.ecran === 'bilan' ? 'Votre réseau' : 'Votre partie en cours',
              sujet: 'votre réseau',
              ville: jeu.ville,
              libre: jeu.libre,
              mandats: mandatsJoues(jeu.mandat),
              chantiers: jeu.chantiers,
              lignes: jeu.lignes,
              leviers: jeu.leviers,
            }}
            fermer={() => setComparer(false)}
          />
        ) : null}
      </AnimatePresence>
    </main>
  )
}

/** Ce qu'on dit d'une ligne mise en avant : son mode ou sa nature, son prix, son ouverture et ses voyageurs. */
function detailOuverture(o: ReturnType<typeof ouvertures>[number], partie: PartiePartagee) {
  const ligne = o.joueur ? partie.lignes.find((l) => l.id === o.id) : undefined
  const chantier = o.joueur ? undefined : partie.chantiers.find((c) => c.id === o.id)
  const projet = chantier ? PROJETS.get(chantier.id) : undefined
  const cout = ligne ? coutDeLigne(ligne) : projet && chantier ? resoudre(projet, chantier).cout : 0
  const nature = ligne
    ? `${ligne.estimation.km.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} km tracés`
    : projet
      ? projet.genre
      : ''
  return `${nature}, ${n(cout)} M€, ouvre en ${o.annee}, +${n(o.voyageurs)} voyageurs par jour`
}

/**
 * Les années de la construction : jouées une fois à l'arrivée sur la page, puis à la demande. Avec les animations réduites,
 * le réseau s'affiche fini d'emblée.
 */
function useConstruction(debut: number, fin: number) {
  const reduit = useReducedMotion()
  const [annee, setAnnee] = useState(reduit ? fin : debut)
  // L'année d'où repart la construction quand on la lance ; null quand elle est arrêtée.
  const [depart, setDepart] = useState<number | null>(reduit ? null : debut)
  useEffect(() => {
    if (depart === null) return
    // Une année dure un peu moins d'une demi-seconde, et la construction entière jamais plus de huit secondes.
    const parAn = Math.min(0.45, 8 / Math.max(1, fin - debut))
    const controle = animate(depart, fin + 0.999, {
      duration: (fin + 1 - depart) * parAn,
      ease: 'linear',
      delay: depart === debut ? 0.6 : 0,
      onUpdate: (v) => setAnnee(Math.min(fin, Math.floor(v))),
      onComplete: () => setDepart(null),
    })
    return () => controle.stop()
  }, [depart, debut, fin])
  return {
    annee,
    enLecture: depart !== null,
    lire: () => setDepart(annee >= fin ? debut : annee),
    arreter: () => setDepart(null),
    aller: (a: number) => {
      setDepart(null)
      setAnnee(a)
    },
  }
}

/**
 * La frise de la construction, en bas de la carte : l'année montrée, une pastille par ouverture dans la couleur de sa ligne,
 * et un curseur pour revenir à n'importe quelle année. Le bouton lance ou arrête la construction.
 */
function Frise({
  debut,
  fin,
  horizon,
  annee,
  enLecture,
  lire,
  arreter,
  aller,
  liste,
  choisir,
}: {
  debut: number
  fin: number
  horizon: number
  annee: number
  enLecture: boolean
  lire: () => void
  arreter: () => void
  aller: (annee: number) => void
  liste: ReturnType<typeof ouvertures>
  choisir: (id: string) => void
}) {
  const position = (a: number) => `${((a - debut) / Math.max(1, fin - debut)) * 100}%`
  return (
    <div className="absolute right-3 bottom-16 left-3 flex items-center gap-3 rounded-[22px] bg-white/95 p-2.5 pr-4 shadow-flotte backdrop-blur lg:right-6 lg:bottom-10 lg:left-6 lg:gap-4 lg:p-3 lg:pr-6">
      <button
        type="button"
        onClick={enLecture ? arreter : lire}
        aria-label={enLecture ? 'Arrêter la construction' : annee >= fin ? 'Revoir la construction' : 'Reprendre la construction'}
        className="grid size-11 shrink-0 place-items-center rounded-full bg-encre text-white hover:bg-black lg:size-12"
      >
        <Icone nom={enLecture ? 'pause' : annee >= fin ? 'rejouer' : 'lecture'} taille={18} epaisseur={2.4} />
      </button>
      <div className="flex w-[70px] shrink-0 flex-col leading-none lg:w-[84px]">
        <span className="chiffres text-[25px] font-black tracking-tight lg:text-[34px]" aria-live="off">
          {annee}
        </span>
        <span className="text-[11.5px] font-bold text-gris">
          {annee > horizon ? `après ${horizon}` : annee >= fin ? 'réseau fini' : 'en construction'}
        </span>
      </div>
      <div className="relative h-12 min-w-0 flex-1">
        {/* La ligne du temps, avec les ouvertures posées dessus. */}
        <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-trait" />
        <div className="absolute top-1/2 left-0 h-1 -translate-y-1/2 rounded-full bg-encre" style={{ width: position(annee) }} />
        {liste.map((o) => (
          <button
            key={o.id}
            type="button"
            onClick={() => {
              aller(o.annee)
              choisir(o.id)
            }}
            title={`${o.nom}, ${o.annee}`}
            aria-label={`${o.nom}, qui ouvre en ${o.annee}`}
            className="absolute top-1/2 z-10 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgb(0_0_0/0.12)] transition-transform hover:scale-150"
            style={{ left: position(o.annee), background: o.annee <= annee ? couleurOuverture(o) : '#fff' }}
          />
        ))}
        <input
          type="range"
          min={debut}
          max={fin}
          step={1}
          value={annee}
          onChange={(e) => aller(Number(e.target.value))}
          aria-label="Année montrée sur la carte"
          className="frise absolute inset-0 h-full w-full cursor-pointer appearance-none bg-transparent"
        />
        <div className="chiffres pointer-events-none absolute right-0 -bottom-1 left-0 flex justify-between text-[11px] font-bold text-muet">
          <span>{debut}</span>
          <span>{fin}</span>
        </div>
      </div>
    </div>
  )
}

/** Ce que l'image d'un réseau écrit à côté de sa carte. */
type ChiffresImage = { voyageurs: number; equilibre: boolean; projetsRetenus: number; avecTrace: number }

/** Les trois gestes d'un visiteur : soutenir le réseau, le reprendre pour sa propre partie, le partager. */
function Gestes({
  publication,
  partie,
  aUnePartie,
  fin,
  image,
  quitter,
}: {
  publication: Publication
  partie: PartiePartagee
  aUnePartie: boolean
  fin: number
  image: ChiffresImage
  quitter: () => void
}) {
  const jeu = useJeu()
  const ville = VILLES[partie.ville]
  const [soutiens, setSoutiens] = useState(publication.soutiens)
  // Ce que ce navigateur sait du réseau : la page ne s'affiche qu'une fois le réseau lu, dans le navigateur.
  const [soutenu, setSoutenu] = useState(() => soutiensLocaux().has(publication.id))
  const estAuteur = profilLocal()?.id === publication.auteur?.id
  const [envoi, setEnvoi] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [confirmer, setConfirmer] = useState(false)
  const [partageOuvert, setPartageOuvert] = useState(false)

  const basculer = async () => {
    setEnvoi(true)
    setMessage(null)
    try {
      const r = await soutenir(publication.id, !soutenu)
      setSoutiens(r.soutiens)
      setSoutenu(r.soutenu)
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Le soutien n’a pas été enregistré. Réessayez dans un instant.')
    } finally {
      setEnvoi(false)
    }
  }

  const reprendre = () =>
    exigerAcces(() => {
      jeu.reprendre(partie, { id: publication.id, titre: publication.titre, pseudo: publication.auteur?.pseudo ?? '' })
      // La reprise compte pour le réseau publié ; si le serveur ne répond pas, la partie commence quand même.
      void compterReprise(publication.id).catch(() => {})
      quitter()
    }, ville.id)

  const adresse = () => `${window.location.origin}/reseau/${publication.id}`
  const copier = async () => {
    try {
      await navigator.clipboard.writeText(adresse())
      setMessage('Lien copié. Qui l’ouvre verra ce réseau se construire, année par année.')
    } catch {
      setMessage('La copie n’a pas fonctionné. Vous pouvez copier l’adresse de la page.')
    }
    setPartageOuvert(false)
  }
  const envoyer = async () => {
    try {
      await navigator.share({ url: adresse(), title: `${publication.titre}, un réseau ${ville.reseau} en ${fin}` })
    } catch {
      // Partage annulé.
    }
    setPartageOuvert(false)
  }
  const telecharger = async () => {
    const c = image
    setPartageOuvert(false)
    setMessage('Préparation de l’image')
    const traces = new Map(
      partie.chantiers.flatMap((ch) => {
        const trace = PROJETS.get(ch.id)?.trace
        return trace ? [[trace, couleurProjet(ch.id, ch)] as [string, string]] : []
      }),
    )
    const lignesTracees = partie.lignes.length
    const contenu = [
      ville.catalogue ? `${c.projetsRetenus} projet${c.projetsRetenus > 1 ? 's' : ''} sur ${c.avecTrace}` : '',
      lignesTracees ? `${lignesTracees} ligne${lignesTracees > 1 ? 's' : ''} tracée${lignesTracees > 1 ? 's' : ''}` : '',
    ]
      .filter(Boolean)
      .join(', ')
    setMessage(
      await partagerImage(
        {
          ville,
          annee: fin,
          voyageurs: c.voyageurs,
          contenu,
          equilibre: c.equilibre,
          libre: partie.libre,
          traces,
          lignes: partie.lignes.map((l) => ({ arrets: l.arrets, couleur: couleurLigne(l.mode, l.couleur) })),
          adresse: window.location.host,
        },
        window.innerWidth < 1024 ? 'story' : 'paysage',
        publication.titre,
      ),
    )
  }

  return (
    <>
      <div className="flex flex-col gap-2.5">
        {confirmer ? (
          <div role="group" aria-labelledby="remplacer" className="flex flex-col gap-3 rounded-2xl bg-sable p-4">
            <p id="remplacer" className="text-[14.5px] leading-relaxed">
              Votre partie en cours sera remplacée par ce réseau, et vous ne pourrez pas la récupérer.
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <Bouton genre="rouge" onClick={reprendre}>
                Remplacer ma partie
              </Bouton>
              <Bouton genre="contour" onClick={() => setConfirmer(false)}>
                Garder ma partie
              </Bouton>
            </div>
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={() => (aUnePartie ? setConfirmer(true) : reprendre())}
              className="flex min-h-14 items-center justify-between gap-3 rounded-full bg-rouge pr-5 pl-6 text-[16px] font-extrabold text-white hover:bg-rouge-fonce"
            >
              Reprendre ce réseau pour ma partie
              <Icone nom="fleche" taille={19} epaisseur={2.3} />
            </button>
            <div className="grid grid-cols-2 gap-2">
              {estAuteur ? (
                <span className="chiffres flex min-h-12 items-center justify-center gap-2 rounded-full bg-sable px-4 text-[14.5px] font-extrabold">
                  <Icone nom="valider" taille={17} epaisseur={2.6} />
                  {n(soutiens)} soutien{soutiens > 1 ? 's' : ''}
                </span>
              ) : (
                <button
                  type="button"
                  aria-pressed={soutenu}
                  disabled={envoi}
                  onClick={() => void basculer()}
                  className={clsx(
                    'flex min-h-12 items-center justify-center gap-2 rounded-full px-4 text-[14.5px] font-extrabold transition-colors disabled:opacity-60',
                    soutenu
                      ? 'bg-rouge-pale text-rouge-fonce'
                      : 'bg-white text-encre shadow-[inset_0_0_0_1.5px_var(--color-trait)] hover:shadow-[inset_0_0_0_1.5px_var(--color-muet)]',
                  )}
                >
                  <motion.span
                    key={String(soutenu)}
                    initial={{ scale: soutenu ? 0.4 : 1 }}
                    animate={{ scale: 1 }}
                    transition={{ type: 'spring', stiffness: 500, damping: 18 }}
                  >
                    <Icone nom="valider" taille={17} epaisseur={2.8} />
                  </motion.span>
                  {soutenu ? 'Soutenu' : 'Soutenir'}
                  {soutiens > 0 ? <span className="chiffres rounded-full bg-black/7 px-2 py-0.5 text-[13px]">{n(soutiens)}</span> : null}
                </button>
              )}
              <div className="relative">
                <button
                  type="button"
                  aria-expanded={partageOuvert}
                  onClick={() => setPartageOuvert(!partageOuvert)}
                  className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-encre px-4 text-[14.5px] font-extrabold text-white hover:bg-black"
                >
                  <Icone nom="partager" taille={17} epaisseur={2.4} />
                  Partager
                </button>
                <AnimatePresence>
                  {partageOuvert ? (
                    <motion.div
                      initial={{ opacity: 0, y: -6, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -6, scale: 0.97 }}
                      transition={{ duration: 0.16 }}
                      className="absolute top-full right-0 z-20 mt-2 flex w-[250px] flex-col rounded-2xl bg-white p-1.5 shadow-[0_10px_30px_rgb(0_0_0/0.16)]"
                    >
                      <button
                        type="button"
                        onClick={() => void copier()}
                        className="flex min-h-11 items-center gap-2.5 rounded-xl px-3 text-left text-[14px] font-extrabold hover:bg-sable"
                      >
                        <Icone nom="partager" taille={16} />
                        Copier le lien
                      </button>
                      {typeof navigator !== 'undefined' && 'share' in navigator ? (
                        <button
                          type="button"
                          onClick={() => void envoyer()}
                          className="flex min-h-11 items-center gap-2.5 rounded-xl px-3 text-left text-[14px] font-extrabold hover:bg-sable"
                        >
                          <Icone nom="lettre" taille={16} />
                          Envoyer le lien
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => void telecharger()}
                        className="flex min-h-11 items-center gap-2.5 rounded-xl px-3 text-left text-[14px] font-extrabold hover:bg-sable"
                      >
                        <Icone nom="telecharger" taille={16} />
                        Télécharger l’image
                      </button>
                    </motion.div>
                  ) : null}
                </AnimatePresence>
              </div>
            </div>
          </>
        )}
        <p aria-live="polite" className="text-[13.5px] font-semibold text-gris empty:hidden">
          {message ?? ''}
        </p>
      </div>
    </>
  )
}
