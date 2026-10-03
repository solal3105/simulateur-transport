// Copie de lib/courbe.ts, faite par scripts/fonction-communaute.mjs : ne pas modifier ici.
/**
 * La courbe qu'un métro dessine entre ses stations. Ce module ne dépend de rien : la carte s'en sert pour dessiner, et le
 * calcul du prix pour mesurer combien la ligne serpente (lib/modele.ts).
 */
const MY = 111320

/** L'écart visé entre deux points d'une courbe dessinée, en mètres : assez fin pour qu'on ne voie aucun angle. */
const PAS_COURBE = 20

/**
 * Une courbe lisse qui passe par chacun des points d'un tracé, au lieu d'une ligne brisée. En chaque point, la ligne
 * prend la direction qui partage l'angle entre le segment d'avant et celui d'après, puis s'arrondit jusqu'au point
 * suivant (courbe d'Hermite, dont l'élan vaut la longueur du segment). Entre deux stations à 800 m l'une de l'autre, un
 * angle droit devient un virage d'environ 250 m de rayon, un angle de 45° un virage de 500 m. Les stations restent sur
 * la ligne, et avec elles les correspondances.
 */
export function courbe(points: [number, number][], mx: number, boucle = false): [number, number][] {
  // Deux points confondus ne donnent aucune direction : on n'en garde qu'un.
  const p = points
    .map(([lon, lat]) => [lon * mx, lat * MY] as const)
    .filter((q, i, l) => i === 0 || Math.hypot(q[0] - l[i - 1]![0], q[1] - l[i - 1]![1]) > 0.5)
  const n = p.length
  if (n < 3) return boucle && points.length >= 3 ? [...points, points[0]!] : [...points]
  const rang = (i: number) => ((i % n) + n) % n
  const unite = (x: number, y: number): [number, number] => {
    const l = Math.hypot(x, y)
    return l > 1e-9 ? [x / l, y / l] : [0, 0]
  }
  const vers = (i: number, j: number) => unite(p[j]![0] - p[i]![0], p[j]![1] - p[i]![1])
  const directions = p.map((_, i): [number, number] => {
    // Une ligne ouverte part et finit dans la direction de son premier et de son dernier segment.
    if (!boucle && i === 0) return vers(0, 1)
    if (!boucle && i === n - 1) return vers(n - 2, n - 1)
    const avant = vers(rang(i - 1), i)
    const apres = vers(i, rang(i + 1))
    const milieu = unite(avant[0] + apres[0], avant[1] + apres[1])
    // Un demi-tour n'a pas de direction moyenne : la ligne garde celle d'où elle vient.
    return milieu[0] === 0 && milieu[1] === 0 ? avant : milieu
  })
  const sortie: [number, number][] = []
  const segments = boucle ? n : n - 1
  for (let i = 0; i < segments; i += 1) {
    const [a, b] = [p[i]!, p[rang(i + 1)]!]
    const [da, db] = [directions[i]!, directions[rang(i + 1)]!]
    const longueur = Math.hypot(b[0] - a[0], b[1] - a[1])
    const pas = Math.min(60, Math.max(2, Math.ceil(longueur / PAS_COURBE)))
    for (let k = 0; k < pas; k += 1) {
      const t = k / pas
      const [h00, h10, h01, h11] = [2 * t ** 3 - 3 * t ** 2 + 1, t ** 3 - 2 * t ** 2 + t, -2 * t ** 3 + 3 * t ** 2, t ** 3 - t ** 2]
      const x = h00 * a[0] + h10 * da[0] * longueur + h01 * b[0] + h11 * db[0] * longueur
      const y = h00 * a[1] + h10 * da[1] * longueur + h01 * b[1] + h11 * db[1] * longueur
      sortie.push([x / mx, y / MY])
    }
  }
  const fin = boucle ? p[0]! : p[n - 1]!
  sortie.push([fin[0] / mx, fin[1] / MY])
  return sortie
}
