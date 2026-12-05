import eureka from '../assets/archie/eureka.svg'
import flow from '../assets/archie/flow.svg'
import intentions from '../assets/archie/intentions.svg'
import joy from '../assets/archie/joy.svg'
import rest from '../assets/archie/rest.svg'
import wisdom from '../assets/archie/wisdom.svg'

export type ArchieMood = 'intentions' | 'eureka' | 'wisdom' | 'flow' | 'rest' | 'joy'

export interface MoodArt {
  // The drawing: one vector file, sharp at every width and on every screen.
  src: string
  // The size of the drawing (its viewBox), for the img's width and height (the browser reserves
  // the space before the file arrives). Every mood has its own proportions: the cut-out is as big
  // as the character and what he holds, with no sky around it.
  width: number
  height: number
  // The avatar: a square cut of the head and the top of the shoulders. x and size are fractions
  // of the width, y of the height; (x, y) is the top left corner of the square. The top and the
  // sides of the square lie in the transparent part of the cut-out beside the head; where a
  // shoulder reaches a side (he leans in intentions, wisdom and flow) and at the bottom, the
  // avatar fades out (archie.css), so no edge of the square shows.
  bust: { x: number; y: number; size: number }
}

// The six cut-outs, drawn as vector cut paper (the archie-art script that wrote the files is in
// git history, deleted in W01). The raster cuts of S39 they replace were enlarged from a 1024px
// sheet and blurred on every screen. Each
// keeps the frame of the cut it replaces and its props where they were, so the motion layer
// still lands on the spout, the stone, the cups and the rake. intentions, eureka, wisdom and joy
// are cut flat at the bottom: they stand on the lower edge of their box.
export const MOOD_ART: Record<ArchieMood, MoodArt> = {
  intentions: { src: intentions, width: 653, height: 645, bust: { x: 0.345, y: 0.003, size: 0.303 } },
  eureka: { src: eureka, width: 582, height: 543, bust: { x: 0.329, y: 0.013, size: 0.335 } },
  wisdom: { src: wisdom, width: 892, height: 630, bust: { x: 0.38, y: 0.037, size: 0.232 } },
  flow: { src: flow, width: 634, height: 506, bust: { x: 0.265, y: 0.014, size: 0.284 } },
  rest: { src: rest, width: 900, height: 599, bust: { x: 0.418, y: 0.022, size: 0.2 } },
  joy: { src: joy, width: 702, height: 654, bust: { x: 0.307, y: 0.026, size: 0.389 } },
}

export const ARCHIE_MOODS = Object.keys(MOOD_ART) as ArchieMood[]
