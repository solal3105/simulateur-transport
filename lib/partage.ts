'use client'

import { useState } from 'react'

import { fabriquerImage, fabriquerVideo, VideoImpossible, type Affiche, type Format } from './studio'

/**
 * Remettre au joueur l'image ou la vidéo de son réseau : sur un téléphone, le menu de partage, d'où il la publie
 * directement ; ailleurs, un téléchargement.
 */

export type Fichier = 'image' | 'video'

const NOMS: Record<Fichier, { nom: string; prete: string; telechargee: string; extension: string }> = {
  image: { nom: 'l’image', prete: 'Votre image est prête.', telechargee: 'Image téléchargée', extension: 'png' },
  video: { nom: 'la vidéo', prete: 'Votre vidéo est prête.', telechargee: 'Vidéo téléchargée', extension: 'mp4' },
}

/** Le format qui convient à l'écran : une story sur un téléphone, un paysage sur un ordinateur. */
export const formatDeLEcran = (): Format => (window.innerWidth < 1024 ? 'story' : 'paysage')

const telecharger = (blob: Blob, nom: string) => {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nom
  a.click()
  // Le téléchargement d'une grosse vidéo démarre après le clic : l'adresse reste valable le temps qu'il commence.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/**
 * Fabrique l'image ou la vidéo d'un réseau et la remet au joueur. `message` dit où en est la fabrication puis ce qui
 * s'est passé ; `envoyer` existe quand le téléphone demande un nouveau toucher pour ouvrir son menu de partage, la
 * fabrication ayant pris trop de temps.
 */
export function useFabrique(titre: string) {
  const [etat, setEtat] = useState<{ message: string | null; occupe: boolean; envoyer?: () => void }>({ message: null, occupe: false })

  const partager = async (fichier: File, quoi: Fichier) => {
    try {
      await navigator.share({ files: [fichier], title: titre })
      setEtat({ message: null, occupe: false })
    } catch (e) {
      // Un menu de partage refermé sans rien choisir ne demande rien de plus.
      if (e instanceof DOMException && e.name === 'AbortError') return setEtat({ message: null, occupe: false })
      if (e instanceof DOMException && e.name === 'NotAllowedError')
        return setEtat({ message: NOMS[quoi].prete, occupe: false, envoyer: () => void partager(fichier, quoi) })
      telecharger(fichier, fichier.name)
      setEtat({ message: NOMS[quoi].telechargee, occupe: false })
    }
  }

  const lancer = async (quoi: Fichier, affiche: Affiche, format: Format) => {
    if (etat.occupe) return
    setEtat({ message: `Préparation de ${NOMS[quoi].nom}`, occupe: true })
    try {
      let fait = -1
      const blob =
        quoi === 'image'
          ? await fabriquerImage(affiche, format)
          : await fabriquerVideo(affiche, format, (part) => {
              const pourcent = Math.floor(part * 100)
              if (pourcent === fait) return
              fait = pourcent
              setEtat({ message: `Préparation de la vidéo : ${pourcent} %`, occupe: true })
            })
      const nom = `reseau-${affiche.partie.ville}-${affiche.fin}-${format}.${NOMS[quoi].extension}`
      const fichier = new File([blob], nom, { type: blob.type })
      if (window.matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [fichier] })) return await partager(fichier, quoi)
      telecharger(blob, nom)
      setEtat({ message: NOMS[quoi].telechargee, occupe: false })
    } catch (e) {
      setEtat({
        message:
          e instanceof VideoImpossible
            ? 'Ce navigateur ne sait pas fabriquer de vidéo. Essayez avec une version récente de Chrome, Edge, Safari ou Firefox.'
            : `Nous n’avons pas pu préparer ${NOMS[quoi].nom}. Réessayez dans un instant.`,
        occupe: false,
      })
    }
  }

  return { ...etat, lancer, effacer: () => setEtat((e) => (e.occupe ? e : { message: null, occupe: false })) }
}
