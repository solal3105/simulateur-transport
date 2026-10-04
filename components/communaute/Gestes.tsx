'use client'

import { clsx } from 'clsx'
import { AnimatePresence, motion } from 'motion/react'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { exigerAcces } from '@/lib/acces'
import { compterReprise, soutenir, soutiensLocaux, useProfilLocal, type ReseauPublie } from '@/lib/communaute'
import { n } from '@/lib/format'
import { lirePartie, type PartiePartagee } from '@/lib/lien'
import { useJeu } from '@/lib/store'
import { adresseAccueil } from '@/lib/villes'

import { Icone } from '../ui'

/**
 * Les gestes qu'on fait sur un réseau publié, depuis sa page comme depuis la liste : le soutenir, le reprendre pour sa
 * propre partie, le partager.
 */

/** Le soutien d'un réseau, affiché aussitôt : si le serveur ne l'enregistre pas, le bouton revient en arrière et le dit. */
export function useSoutien(id: string, depart: number, auteur: string | undefined) {
  const [etat, setEtat] = useState(() => ({ soutiens: depart, soutenu: soutiensLocaux().has(id) }))
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const moi = useProfilLocal()?.id
  const basculer = async () => {
    if (envoi) return
    const avant = etat
    const oui = !avant.soutenu
    setEtat({ soutenu: oui, soutiens: Math.max(0, avant.soutiens + (oui ? 1 : -1)) })
    setEnvoi(true)
    setErreur(null)
    try {
      const r = await soutenir(id, oui)
      setEtat({ soutiens: r.soutiens, soutenu: r.soutenu })
    } catch (e) {
      setEtat(avant)
      setErreur(e instanceof Error ? e.message : 'Le soutien n’a pas été enregistré. Réessayez dans un instant.')
    } finally {
      setEnvoi(false)
    }
  }
  // On ne soutient pas son propre réseau.
  return { ...etat, estAuteur: Boolean(moi) && moi === auteur, envoi, erreur, basculer }
}

/**
 * Reprendre un réseau publié pour sa partie : le jeu s'ouvre sur ce réseau et la reprise lui est comptée. Une partie en
 * cours dans ce navigateur serait perdue, donc on demande d'abord confirmation.
 */
export function useReprise(reseau: { id: string; titre: string; pseudo: string }, charger: () => Promise<PartiePartagee | null>) {
  const router = useRouter()
  const aUnePartie = useJeu((s) => s.chantiers.length + s.lignes.length > 0)
  const [confirmer, setConfirmer] = useState(false)
  const [chargement, setChargement] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)

  const lancer = async () => {
    setConfirmer(false)
    setChargement(true)
    setErreur(null)
    try {
      const partie = await charger()
      if (!partie) throw new Error('Réseau illisible')
      exigerAcces(() => {
        useJeu.getState().reprendre(partie, reseau)
        // Si le serveur ne répond pas, la partie commence quand même.
        void compterReprise(reseau.id).catch(() => {})
        router.push(adresseAccueil(partie.ville))
      }, partie.ville)
    } catch {
      setErreur('Nous n’arrivons pas à ouvrir ce réseau pour l’instant. Réessayez dans un instant.')
    } finally {
      setChargement(false)
    }
  }

  return {
    confirmer,
    chargement,
    erreur,
    demander: () => (aUnePartie ? setConfirmer(true) : void lancer()),
    remplacer: () => void lancer(),
    garder: () => setConfirmer(false),
  }
}

/** L'adresse publique d'un réseau publié. */
export const adresseReseau = (id: string) => `${window.location.origin}/reseau/${id}`

/**
 * Les boutons d'un réseau dans la liste : le soutenir, le reprendre, partager son lien. Sur un téléphone, le partage
 * ouvre le menu du téléphone ; ailleurs, le lien est copié. `sombre` les pose sur un fond foncé.
 */
export function ActionsReseau({ reseau, sombre }: { reseau: ReseauPublie; sombre?: boolean }) {
  const soutien = useSoutien(reseau.id, reseau.soutiens, reseau.auteur?.id)
  const reprise = useReprise({ id: reseau.id, titre: reseau.titre, pseudo: reseau.auteur?.pseudo ?? '' }, () => lirePartie(reseau.partie))
  const [copie, setCopie] = useState(false)
  const [erreurPartage, setErreurPartage] = useState<string | null>(null)
  const message = soutien.erreur ?? reprise.erreur ?? erreurPartage

  const partager = async () => {
    setErreurPartage(null)
    const adresse = adresseReseau(reseau.id)
    if (typeof navigator.share === 'function' && window.matchMedia('(pointer: coarse)').matches) {
      try {
        await navigator.share({ url: adresse, title: reseau.titre })
      } catch {
        // Partage annulé.
      }
      return
    }
    try {
      await navigator.clipboard.writeText(adresse)
      setCopie(true)
      setTimeout(() => setCopie(false), 2200)
    } catch {
      setErreurPartage('La copie n’a pas fonctionné. Ouvrez le réseau pour copier son adresse.')
    }
  }

  const bouton =
    'flex min-h-10 items-center justify-center gap-1.5 rounded-full px-3.5 text-[13.5px] font-extrabold whitespace-nowrap transition-colors disabled:opacity-60'
  const neutre = sombre
    ? 'bg-white/12 text-white hover:bg-white/20'
    : 'bg-white text-encre shadow-[inset_0_0_0_1.5px_var(--color-trait)] hover:shadow-[inset_0_0_0_1.5px_var(--color-muet)]'
  const compte = (nombre: number) =>
    nombre > 0 ? (
      <span className={clsx('chiffres rounded-full px-1.5 py-px text-[12px]', sombre ? 'bg-white/15' : 'bg-black/6')}>{n(nombre)}</span>
    ) : null

  if (reprise.confirmer) {
    return (
      <div
        role="group"
        aria-labelledby={`remplacer-${reseau.id}`}
        className={clsx('relative z-10 flex flex-col gap-2.5 rounded-2xl p-3.5', sombre ? 'bg-white/10' : 'bg-sable')}
      >
        <p id={`remplacer-${reseau.id}`} className="text-[13.5px] leading-snug font-semibold">
          Votre partie en cours sera remplacée par ce réseau, et vous ne pourrez pas la récupérer.
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={reprise.remplacer} className={clsx(bouton, 'bg-rouge text-white hover:bg-rouge-fonce')}>
            Remplacer ma partie
          </button>
          <button type="button" onClick={reprise.garder} className={clsx(bouton, neutre)}>
            Garder ma partie
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="relative z-10 flex flex-col gap-2">
      <div className="flex items-center gap-2">
        {soutien.estAuteur ? (
          <span className={clsx(bouton, sombre ? 'bg-white/12 text-white' : 'bg-sable text-encre')}>
            <Icone nom="valider" taille={15} epaisseur={2.6} />
            {soutien.soutiens > 1 ? `${n(soutien.soutiens)} soutiens` : `${n(soutien.soutiens)} soutien`}
          </span>
        ) : (
          <button
            type="button"
            aria-pressed={soutien.soutenu}
            onClick={() => void soutien.basculer()}
            className={clsx(bouton, soutien.soutenu ? (sombre ? 'bg-white text-rouge' : 'bg-rouge-pale text-rouge-fonce') : neutre)}
          >
            <motion.span
              key={String(soutien.soutenu)}
              initial={{ scale: soutien.soutenu ? 0.4 : 1 }}
              animate={{ scale: 1 }}
              transition={{ type: 'spring', stiffness: 500, damping: 18 }}
              className="flex"
            >
              <Icone nom="valider" taille={15} epaisseur={2.8} />
            </motion.span>
            {soutien.soutenu ? 'Soutenu' : 'Soutenir'}
            {compte(soutien.soutiens)}
          </button>
        )}
        <button type="button" disabled={reprise.chargement} onClick={reprise.demander} className={clsx(bouton, neutre)}>
          <Icone nom="rejouer" taille={15} epaisseur={2.4} />
          Reprendre
          {compte(reseau.reprises)}
        </button>
        <div className="relative ml-auto">
          <button
            type="button"
            onClick={() => void partager()}
            aria-label="Partager le lien de ce réseau"
            className={clsx(bouton, neutre, 'w-10 px-0')}
          >
            <Icone nom={copie ? 'valider' : 'partager'} taille={16} epaisseur={2.4} />
          </button>
          <AnimatePresence>
            {copie ? (
              <motion.span
                role="status"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 4 }}
                className="absolute right-0 bottom-full mb-2 rounded-full bg-encre px-3 py-1.5 text-[12.5px] font-extrabold whitespace-nowrap text-white shadow-flotte"
              >
                Lien copié
              </motion.span>
            ) : null}
          </AnimatePresence>
        </div>
      </div>
      {message ? (
        <p role="status" className={clsx('text-[13px] leading-snug font-semibold', sombre ? 'text-white/85' : 'text-gris')}>
          {message}
        </p>
      ) : null}
    </div>
  )
}
