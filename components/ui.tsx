'use client'

import { clsx } from 'clsx'
import Link from 'next/link'
import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode, type Ref } from 'react'

import { MARQUE } from '@/lib/villes'

const TRACES = {
  fleche: 'M5 12h14M13 6l6 6-6 6',
  retour: 'M19 12H5M11 6l-6 6 6 6',
  fermer: 'M6 6l12 12M18 6L6 18',
  valider: 'M5 12.5l4.5 4.5L19 7',
  poubelle: 'M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4.5h6V7',
  pieces:
    'M3 7c0 1.4 2.7 2.6 6 2.6s6-1.2 6-2.6-2.7-2.6-6-2.6S3 5.6 3 7zM3 7v4c0 1.4 2.7 2.6 6 2.6s6-1.2 6-2.6V7M9 16.2c0 1.4 2.7 2.6 6 2.6s6-1.2 6-2.6v-4c0-1.4-2.7-2.6-6-2.6',
  drapeau: 'M5 21V4M5 4h11l-2 4 2 4H5',
  voyageurs:
    'M9 11.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5M17 11.4a2.4 2.4 0 1 0 0-4.8 2.4 2.4 0 0 0 0 4.8zM16 14.2c2.3.2 4 1.8 4.5 4.8',
  horloge: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM12 7.5V12l3 2',
  tram: 'M8 4h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM6 11h12M9 20l-1.5 1.5M15 20l1.5 1.5M10 2h4',
  metro: 'M8 3.5h8a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3v-8a3 3 0 0 1 3-3zM8.5 14l1.5-6 2 4 2-4 1.5 6M8 20.5l-1.5 1M16 20.5l1.5 1',
  bus: 'M7 4h10a2.5 2.5 0 0 1 2.5 2.5v8A2.5 2.5 0 0 1 17 17H7a2.5 2.5 0 0 1-2.5-2.5v-8A2.5 2.5 0 0 1 7 4zM4.5 11h15M8 20v-3M16 20v-3',
  cable: 'M3 5l18 4M12 7v4M9 11h6a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2zM7 15h10',
  bateau: 'M4 15l2 5h12l2-5zM12 4v11M12 5l6 7H12',
  cle: 'M14.5 4.5a4 4 0 0 0 5 5l-9.5 9.5a2.1 2.1 0 0 1-3-3z',
  partager: 'M12 3v12M7 8l5-5 5 5M5 14v6h14v-6',
  rejouer: 'M4 12a8 8 0 1 0 2.4-5.7L4 8.5M4 3.5v5h5',
  lecture: 'M7 4.5v15l12-7.5z',
  pause: 'M8 5v14M16 5v14',
  // Une ligne qui revient à son départ : un anneau, et la flèche qui le referme.
  boucle: 'M17 7.5A7 7 0 1 0 19 12M19 4v4h-4',
  loi: 'M4 20h16M6 17V9M10 17V9M14 17V9M18 17V9M3 9l9-5 9 5z',
  moins: 'M6 12h12',
  plus: 'M6 12h12M12 6v12',
  main: 'M9 11V5.5a1.5 1.5 0 0 1 3 0V10M12 9.5a1.5 1.5 0 0 1 3 0V11M15 10.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-.7a5 5 0 0 1-4-2l-3.1-4.2a1.5 1.5 0 0 1 2.3-1.9L9 15',
  liste: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  carte: 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14',
  points: 'M5 12h.01M12 12h.01M19 12h.01',
  poignee: 'M9 5.5h.01M15 5.5h.01M9 12h.01M15 12h.01M9 18.5h.01M15 18.5h.01',
  calques: 'M12 3l9 5-9 5-9-5zM3 12.5l9 5 9-5M3 16.5l9 5 9-5',
  loupe: 'M10.5 17.5a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM15.5 15.5L20 20',
  maison: 'M4 10.5L12 4l8 6.5M6 9v10.5h4.5V14h3v5.5H18V9',
  burger: 'M4 7h16M4 12h16M4 17h16',
  trace:
    'M6 20.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM18 8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM8.5 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.5',
  crayon: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  annuler: 'M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  telecharger: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8h.01',
  lettre: 'M4.5 5.5h15A1.5 1.5 0 0 1 21 7v10a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17V7a1.5 1.5 0 0 1 1.5-1.5zM3.5 6.5l8.5 6.5 8.5-6.5',
  bug: 'M9 8.5h6a3 3 0 0 1 3 3V14a6 6 0 0 1-12 0v-2.5a3 3 0 0 1 3-3zM9.5 8.5L8 5.5M14.5 8.5l1.5-3M6 12.5H3M18 12.5h3M6.4 16.5L4 18M17.6 16.5L20 18M12 11.5V20',
  ampoule: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.7.5 1 1.3 1 2.1h5c0-.8.3-1.6 1-2.1A6 6 0 0 0 12 3z',
} as const

export type NomIcone = keyof typeof TRACES

export function Icone({
  nom,
  taille = 20,
  epaisseur = 2,
  className,
}: {
  nom: NomIcone
  taille?: number
  epaisseur?: number
  className?: string
}) {
  return (
    <svg
      width={taille}
      height={taille}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={epaisseur}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={clsx('shrink-0', className)}
    >
      <path d={TRACES[nom]} />
    </svg>
  )
}

export const ICONE_MODE: Record<string, NomIcone> = {
  metro: 'metro',
  renovation: 'cle',
  tram: 'tram',
  bus: 'bus',
  cable: 'cable',
  fluvial: 'bateau',
}

type Genre = 'rouge' | 'encre' | 'blanc' | 'contour' | 'sable' | 'contourBlanc'

const GENRES: Record<Genre, string> = {
  rouge: 'bg-rouge text-white hover:bg-rouge-fonce',
  encre: 'bg-encre text-white hover:bg-black',
  blanc: 'bg-white text-rouge hover:bg-rouge-pale',
  contour: 'bg-white text-encre shadow-[inset_0_0_0_1.5px_var(--color-trait)] hover:shadow-[inset_0_0_0_1.5px_var(--color-muet)]',
  sable: 'bg-sable text-encre hover:bg-trait',
  contourBlanc: 'bg-transparent text-white shadow-[inset_0_0_0_1.5px_rgba(255,255,255,0.6)] hover:bg-white/10',
}

type Aspect = { genre?: Genre; icone?: NomIcone; iconeAGauche?: NomIcone; taille?: 'normal' | 'petit' | 'grand' }

const classesBouton = ({ genre = 'rouge', icone, taille = 'normal' }: Aspect) =>
  clsx(
    'inline-flex items-center gap-2.5 rounded-full font-extrabold transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-40',
    icone ? 'justify-between' : 'justify-center',
    taille === 'petit' && 'min-h-11 px-4 text-sm',
    taille === 'normal' && 'min-h-13 px-5 text-[15px]',
    taille === 'grand' && 'min-h-14 px-6 text-base',
    GENRES[genre],
  )

function Contenu({ icone, iconeAGauche, children }: Aspect & { children: ReactNode }) {
  return (
    <>
      {iconeAGauche ? <Icone nom={iconeAGauche} taille={18} /> : null}
      <span className="text-left">{children}</span>
      {icone ? <Icone nom={icone} taille={19} epaisseur={2.3} /> : null}
    </>
  )
}

export function Bouton({
  genre,
  icone,
  iconeAGauche,
  taille,
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & Aspect) {
  return (
    <button type="button" {...props} className={clsx(classesBouton({ genre, icone, taille }), className)}>
      <Contenu icone={icone} iconeAGauche={iconeAGauche}>
        {children}
      </Contenu>
    </button>
  )
}

/** Un lien vers une autre page, avec l'apparence d'un bouton : même taille, mêmes couleurs, mêmes icônes. */
export function BoutonLien({
  href,
  genre,
  icone,
  iconeAGauche,
  taille,
  className,
  children,
}: Aspect & { href: string; className?: string; children: ReactNode }) {
  return (
    <Link href={href} className={clsx(classesBouton({ genre, icone, taille }), className)}>
      <Contenu icone={icone} iconeAGauche={iconeAGauche}>
        {children}
      </Contenu>
    </Link>
  )
}

export function BoutonRond({
  label,
  icone,
  onClick,
  className,
  ref,
}: {
  label: string
  icone: NomIcone
  onClick: () => void
  className?: string
  ref?: Ref<HTMLButtonElement>
}) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      onClick={onClick}
      className={clsx(
        'grid size-11 shrink-0 place-items-center rounded-full bg-sable text-encre transition-colors hover:bg-trait',
        className,
      )}
    >
      <Icone nom={icone} taille={20} epaisseur={2.3} />
    </button>
  )
}

export function Surtitre({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={clsx('text-xs font-extrabold tracking-[0.08em] text-muet uppercase', className)}>{children}</div>
}

/**
 * Un bloc qu'on déplie, le même partout dans le jeu : un titre, une phrase qui dit ce qu'il contient, et son contenu.
 * En grand dans les pages et les fiches ; en compact dans les panneaux, où la carte doit rester visible. Il s'ouvre
 * au toucher, ou quand celui qui l'affiche le décide (`ouvert`, avec `onChange` pour suivre le joueur).
 */
export function Deroulant({
  titre,
  resume,
  icone,
  taille = 'normal',
  ouvert,
  ouvertAuDepart = false,
  onChange,
  className,
  children,
}: {
  titre: ReactNode
  resume?: ReactNode
  icone?: NomIcone
  taille?: 'normal' | 'compact'
  ouvert?: boolean
  ouvertAuDepart?: boolean
  onChange?: (ouvert: boolean) => void
  className?: string
  children: ReactNode
}) {
  const [interne, setInterne] = useState(ouvertAuDepart)
  const deplie = ouvert ?? interne
  const compact = taille === 'compact'
  return (
    <details
      open={deplie}
      onToggle={(e) => {
        const v = e.currentTarget.open
        if (v === deplie) return
        setInterne(v)
        onChange?.(v)
      }}
      className={clsx('group rounded-2xl bg-white shadow-[inset_0_0_0_1.5px_var(--color-trait)]', className)}
    >
      <summary
        className={clsx(
          'flex cursor-pointer list-none items-center justify-between gap-3 rounded-2xl [&::-webkit-details-marker]:hidden',
          compact ? 'min-h-11 px-3 py-2' : 'min-h-12 px-4 py-2.5',
        )}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          {icone ? <Icone nom={icone} taille={compact ? 17 : 19} epaisseur={2.3} className="text-gris" /> : null}
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className={clsx('leading-tight font-extrabold', compact ? 'text-[13.5px]' : 'text-[14.5px]')}>{titre}</span>
            {resume ? <span className="text-[12px] leading-snug font-semibold text-gris">{resume}</span> : null}
          </span>
        </span>
        <Icone
          nom="plus"
          taille={compact ? 16 : 18}
          epaisseur={2.4}
          className="shrink-0 text-rouge transition-transform group-open:rotate-45"
        />
      </summary>
      <div className={clsx('flex flex-col', compact ? 'gap-3 px-3 pb-3' : 'gap-4 px-4 pb-5')}>{children}</div>
    </details>
  )
}

export function Pastille({
  icone,
  children,
  className,
  couleur,
}: {
  icone?: NomIcone
  children: ReactNode
  className?: string
  /** Couleur du mode de transport : la pastille la reprend en fond léger. */
  couleur?: string
}) {
  return (
    <span
      style={
        couleur
          ? { color: `color-mix(in srgb, ${couleur} 72%, black)`, background: `color-mix(in srgb, ${couleur} 12%, white)` }
          : undefined
      }
      className={clsx(
        'inline-flex items-center gap-1.5 self-start rounded-full bg-rouge-pale py-1 pr-2.5 pl-2 text-xs font-extrabold text-rouge-fonce',
        className,
      )}
    >
      {icone ? <Icone nom={icone} taille={15} epaisseur={2.3} /> : null}
      {children}
    </span>
  )
}

export function CarteChiffre({
  icone,
  valeur,
  unite,
  legende,
  accent,
}: {
  icone: NomIcone
  valeur: string
  unite?: string
  legende: string
  accent?: boolean
}) {
  return (
    <div className="flex flex-col gap-0.5 rounded-xl bg-sable px-2.5 py-2">
      <Icone nom={icone} taille={15} className="text-muet" />
      <div className={clsx('flex items-baseline gap-1 whitespace-nowrap', accent && 'text-rouge')}>
        <span className="chiffres text-[17px] font-black tracking-tight">{valeur}</span>
        {unite ? <span className="text-[11px] font-extrabold">{unite}</span> : null}
      </div>
      <div className="text-[11.5px] leading-snug text-gris">{legende}</div>
    </div>
  )
}

export type Segment = { montant: number; style: 'reserve' | 'fait' | 'report' | 'apercu' | 'manque' | 'libre' | 'levier' }

const SEGMENTS_ROUGE: Record<Segment['style'], string> = {
  reserve: 'bg-[repeating-linear-gradient(135deg,rgba(255,255,255,0.8)_0_3px,rgba(255,255,255,0.3)_3px_6px)]',
  fait: 'bg-white',
  report: 'bg-[repeating-linear-gradient(135deg,#fff_0_3px,rgba(255,255,255,0.45)_3px_6px)]',
  apercu: 'bg-encre',
  manque: 'bg-[repeating-linear-gradient(135deg,#1b1b1f_0_3px,rgba(27,27,31,0.45)_3px_6px)]',
  libre: 'bg-transparent',
  levier: 'bg-white/60',
}
const SEGMENTS_CLAIR: Record<Segment['style'], string> = {
  reserve: 'bg-[repeating-linear-gradient(135deg,#b9b5af_0_3px,#dad6d0_3px_6px)]',
  fait: 'bg-rouge',
  report: 'bg-[repeating-linear-gradient(135deg,var(--color-rouge)_0_3px,var(--color-rouge-moyen)_3px_6px)]',
  apercu: 'bg-encre',
  manque: 'bg-[repeating-linear-gradient(135deg,#1b1b1f_0_3px,var(--color-rouge)_3px_6px)]',
  libre: 'bg-transparent',
  levier: 'bg-rouge/45',
}

export function Jauge({
  segments,
  total,
  surRouge,
  hauteur = 12,
  label,
}: {
  segments: Segment[]
  total: number
  surRouge?: boolean
  hauteur?: number
  label: string
}) {
  const palette = surRouge ? SEGMENTS_ROUGE : SEGMENTS_CLAIR
  return (
    <div
      role="img"
      aria-label={label}
      className={clsx('flex gap-0.5 overflow-hidden rounded-md', surRouge ? 'bg-black/20' : 'bg-[#eeebe7]')}
      style={{ height: hauteur }}
    >
      {segments
        .filter((s) => s.montant > 0)
        .map((s, i) => (
          <div
            key={i}
            className={clsx('h-full transition-[width] duration-500 ease-[cubic-bezier(0.2,0.8,0.2,1)]', palette[s.style])}
            style={{ width: `${(s.montant / total) * 100}%` }}
          />
        ))}
    </div>
  )
}

/**
 * Le symbole du site : une nouvelle ligne, dans la couleur du réseau joué, croise à une station une ligne existante, en
 * gris, puis file vers le bord. Sur la couleur du réseau (`inverse`), le carré est blanc ; sur un fond clair, il est
 * noir. Hors de tout réseau, la nouvelle ligne est blanche sur le carré noir (app/icon.svg). Les images d'aperçu en ont
 * leur propre copie (lib/apercus.tsx) : toutes suivent ce dessin.
 */
export function Logo({ taille = 36, inverse }: { taille?: number; inverse?: boolean }) {
  return (
    <span className="block shrink-0 overflow-hidden" style={{ width: taille, height: taille, borderRadius: taille * 0.24 }}>
      <svg viewBox="0 0 100 100" width={taille} height={taille} aria-hidden className="block">
        <rect width="100" height="100" className={inverse ? 'fill-white' : 'fill-encre'} />
        <path d="M0 58H100" strokeWidth="10" stroke={inverse ? '#c4c2ba' : '#5a5953'} />
        <path d="M22 105V86L50 58L74 34H105" strokeWidth="13" strokeLinejoin="round" fill="none" className="stroke-rouge" />
        <circle cx="50" cy="58" r="10" strokeWidth="3.5" className="fill-white stroke-encre" />
      </svg>
    </span>
  )
}

/** Le nom du site sur deux lignes, tel qu'il s'écrit à côté du symbole ; la taille du texte vient de `className`. */
export function NomDuSite({ className }: { className?: string }) {
  const [premier, ...suite] = MARQUE.split(' ')
  return (
    <span className={clsx('flex flex-col leading-[0.9] font-black tracking-[-0.02em]', className)}>
      <span>{premier}</span>
      <span>{suite.join(' ')}</span>
    </span>
  )
}

/**
 * Une rangée qui défile sur téléphone garde son élément choisi en vue, sans faire bouger la page : à
 * poser sur la rangée, avec ce qui change le choix.
 */
export function useChoixVisible<T extends HTMLElement>(choix: unknown) {
  const rangee = useRef<T>(null)
  useEffect(() => {
    const r = rangee.current
    const choisi = r?.querySelector<HTMLElement>('[aria-checked="true"], [aria-current="page"]')
    if (r && choisi && r.scrollWidth > r.clientWidth) r.scrollLeft = choisi.offsetLeft - 24
  }, [choix])
  return rangee
}

/** Vrai sur un écran d'ordinateur, là où la partie passe à sa mise en page large (1024 pixels et plus). */
export function useGrandEcran() {
  const [grand, setGrand] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)')
    const maj = () => setGrand(mq.matches)
    maj()
    mq.addEventListener('change', maj)
    return () => mq.removeEventListener('change', maj)
  }, [])
  return grand
}
