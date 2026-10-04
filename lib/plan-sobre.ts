import type { LayerSpecification, StyleSpecification } from 'maplibre-gl'

import PLAN_OSM from './plan-osm.json'

/**
 * Le plan de la carte du jeu tel que le montrent les aperçus des réseaux publiés et les images et vidéos à partager :
 * sans ses écritures (noms de rues, numéros de routes), illisibles à cette taille, et voilé de blanc pour que les
 * couleurs du réseau ressortent par-dessus. Les couches du réseau se posent après lui.
 */
const PLAN = PLAN_OSM as unknown as Pick<StyleSpecification, 'glyphs' | 'sprite' | 'sources'> & { layers: LayerSpecification[] }

export const PLAN_SOBRE: Pick<StyleSpecification, 'sprite' | 'sources'> & { layers: LayerSpecification[] } = {
  sprite: PLAN.sprite,
  sources: PLAN.sources,
  layers: [
    ...PLAN.layers.filter((c) => c.type !== 'symbol'),
    { id: 'voile', type: 'background', paint: { 'background-color': '#fff', 'background-opacity': 0.35 } },
  ],
}

/** La couleur du fond du plan, pour ce qui s'affiche avant lui. */
export const FOND_PLAN = '#f2efe9'
