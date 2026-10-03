'use client'

import { clsx } from 'clsx'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { profilLocal, retirer, signaler, soutenir, soutiensLocaux, type Motif } from '@/lib/communaute'
import { de, n } from '@/lib/format'
import { useJeu } from '@/lib/store'
import { adresseReseaux, type IdVille } from '@/lib/villes'

import { Bouton, Icone } from '../ui'

/** Ce qu'on sait d'un réseau publié, en plus de la partie elle-même. */
export interface Publication {
  id: string
  titre: string
  intention: string | null
  auteur: { id: string; pseudo: string } | null
  soutiens: number
  reprises: number
  creeLe: string
  source: { id: string; titre: string; pseudo: string } | null
}

const date = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })

/** En bas de la page : signaler un réseau, ou le retirer quand on en est l'auteur. */
export function PiedPublication({ publication, ville }: { publication: Publication; ville: IdVille }) {
  const router = useRouter()
  const [ouvert, setOuvert] = useState<'signaler' | 'retirer' | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [envoi, setEnvoi] = useState(false)
  const estAuteur = profilLocal()?.id === publication.auteur?.id

  const envoyerSignalement = async (motif: Motif) => {
    setEnvoi(true)
    try {
      await signaler(publication.id, motif)
      setOuvert(null)
      setMessage('Merci. Au troisième signalement, un réseau est masqué en attendant une vérification.')
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Le signalement n’a pas été envoyé.')
    } finally {
      setEnvoi(false)
    }
  }

  const retirerReseau = async () => {
    setEnvoi(true)
    try {
      await retirer(publication.id)
      // La partie qui avait publié ce réseau peut le publier à nouveau.
      if (useJeu.getState().publie === publication.id) useJeu.setState({ publie: null })
      router.push(adresseReseaux(ville))
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Le retrait n’a pas abouti.')
      setEnvoi(false)
    }
  }

  return (
    <div className="flex flex-col gap-3 border-t border-trait pt-4">
      {ouvert === 'signaler' ? (
        <div className="flex flex-col gap-2.5">
          <p className="text-[14px] font-extrabold">Pourquoi signalez-vous ce réseau ?</p>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['propos', 'Son titre ou sa phrase sont déplacés'],
                ['triche', 'Son score me paraît truqué'],
                ['autre', 'Une autre raison'],
              ] as const
            ).map(([motif, libelle]) => (
              <Bouton key={motif} genre="contour" taille="petit" disabled={envoi} onClick={() => void envoyerSignalement(motif)}>
                {libelle}
              </Bouton>
            ))}
            <Bouton genre="sable" taille="petit" onClick={() => setOuvert(null)}>
              Ne pas signaler
            </Bouton>
          </div>
        </div>
      ) : ouvert === 'retirer' ? (
        <div className="flex flex-col gap-2.5">
          <p className="text-[14px] leading-relaxed">
            Ce réseau disparaîtra des réseaux publiés, et son lien ne mènera plus nulle part. Vous ne pourrez pas le récupérer.
          </p>
          <div className="flex flex-wrap gap-2">
            <Bouton genre="rouge" taille="petit" disabled={envoi} onClick={() => void retirerReseau()}>
              Retirer mon réseau
            </Bouton>
            <Bouton genre="contour" taille="petit" onClick={() => setOuvert(null)}>
              Le garder
            </Bouton>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-[13.5px] font-bold text-gris">
          <Link href={adresseReseaux(ville)} className="underline underline-offset-3">
            Voir les réseaux publiés
          </Link>
          {estAuteur ? (
            <button type="button" onClick={() => setOuvert('retirer')} className="underline underline-offset-3">
              Retirer ce réseau
            </button>
          ) : (
            <button type="button" onClick={() => setOuvert('signaler')} className="underline underline-offset-3">
              Signaler ce réseau
            </button>
          )}
        </div>
      )}
      <p aria-live="polite" className="text-[13.5px] leading-relaxed text-gris empty:hidden">
        {message ?? ''}
      </p>
    </div>
  )
}
