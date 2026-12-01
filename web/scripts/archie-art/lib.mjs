// Shared pieces of Archie's vector art: the palette, the paper helpers and the head.
// Everything is flat cut paper: a shape, and under it the same shape a few pixels lower in a
// dark tone, which reads as the shadow one sheet throws on the next. No SVG filters: WebKit
// rasterises filtered content of an <img> at 1x, which is the blur this art replaces.

export const C = {
  skin: '#dba77c',
  skinLight: '#e8bb93',
  skinShade: '#c48a61',
  skinDeep: '#a96f4b',
  hair: '#f6f1e8',
  hairShade: '#e2d8c6',
  hairDeep: '#cbbfa9',
  gold: '#e2a93a',
  goldLight: '#f3cd6c',
  goldDeep: '#b9822a',
  tan: '#bd8f5a',
  tanLight: '#cfa670',
  tanDeep: '#99703f',
  brown: '#7d4b2b',
  brownDeep: '#5d3620',
  rust: '#a5562d',
  rustLight: '#bb6b3a',
  ochre: '#cb9340',
  clay: '#b6633d',
  clayDeep: '#8e4629',
  clayLight: '#cb7b52',
  ink: '#4a2c1a',
  paper: '#ecdcb6',
  paperShade: '#d6c08f',
  sand: '#ead9b8',
  sandShade: '#d9c39a',
  wood: '#7a4c2c',
  woodLight: '#93603a',
  woodDeep: '#5a361f',
  stone: '#8d8a84',
  stoneDeep: '#6f6c67',
  iron: '#4d3a30',
  ironLight: '#6a5245',
  straw: '#cfae72',
  strawDeep: '#b08f55',
}

const SHADOW = '#2e1a0c'

const attrs = (o) =>
  Object.entries(o)
    .filter(([, v]) => v !== undefined && v !== null && v !== false)
    .map(([k, v]) => ` ${k}="${String(v)}"`)
    .join('')

// One sheet of paper. `sh` is how far its shadow falls (0 for a sheet on the outer edge of the
// figure, whose shadow would land on the page).
export function p(d, fill, { sh = 3, so = 0.2, ...rest } = {}) {
  const shadow = sh ? `<path d="${d}" fill="${SHADOW}" opacity="${so}" transform="translate(0 ${sh})"/>` : ''
  return `${shadow}<path d="${d}" fill="${fill}"${attrs(rest)}/>`
}

// A drawn line (a crease, a closed eye).
export function line(d, stroke, width, rest = {}) {
  return `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"${attrs(rest)}/>`
}

export function g(content, transform, rest = {}) {
  return `<g${attrs({ transform, ...rest })}>${content}</g>`
}

export function ellipse(cx, cy, rx, ry, fill, rest = {}) {
  return `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}"${attrs(rest)}/>`
}

const LEAF = 'M0 0C5 -7 17 -8 25 0C17 7 5 7 0 0Z'

function leaf(x, y, angle, scale, fill) {
  return `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${scale})"><path d="${LEAF}" fill="${SHADOW}" opacity=".22" transform="translate(0 2.4)"/><path d="${LEAF}" fill="${fill}"/><path d="M2 0H21" stroke="${C.goldDeep}" stroke-width="1.1" opacity=".5" fill="none"/></g>`
}

// One branch of the laurel wreath, on the left of the head, from behind the ear up to the brow;
// the right one is its mirror, and the top of the bald head stays bare between them.
function wreathBranch() {
  const leaves = [
    [-46, -12, -118, 0.62, C.goldDeep],
    [-48, -20, -70, 0.7, C.gold],
    [-46, -29, -104, 0.66, C.goldLight],
    [-44, -34, -52, 0.72, C.gold],
    [-39, -44, -84, 0.66, C.goldDeep],
    [-36, -47, -34, 0.74, C.goldLight],
    [-28, -55, -62, 0.64, C.gold],
    [-25, -56, -14, 0.7, C.goldDeep],
    [-16, -60, -8, 0.56, C.goldLight],
  ]
  return leaves.map((l) => leaf(...l)).join('')
}

const EYES = {
  // Closed in a smile: two arcs that rise in the middle, and the creases beside them.
  smile: (x, sx) => line(`M${x - 9} -1Q${x} -11 ${x + 9} -1`, C.ink, 3.2) + line(`M${x + sx * 13} -6l${sx * 5} -3M${x + sx * 13.5} -1h${sx * 5.5}`, C.skinDeep, 1.3, { opacity: 0.7 }),
  // Closed in calm: two arcs that hang.
  calm: (x) => line(`M${x - 9} -5Q${x} 1 ${x + 9} -5`, C.ink, 3),
  // Looking down at his work: a heavy lid.
  down: (x) => line(`M${x - 9} -5Q${x} -1 ${x + 9} -5`, C.ink, 3) + line(`M${x - 7} -9Q${x} -12 ${x + 7} -9`, C.skinDeep, 1.4, { opacity: 0.6 }),
}

// The beard: sideburns down the cheeks, a long body cut in tufts, a point.
const BEARD =
  'M-45 -8C-49 14 -48 40 -42 58L-46 62C-40 72 -35 84 -31 94L-35 97C-28 104 -22 114 -18 124L-21 127C-14 132 -8 140 -5 148L-7 151C-3 153 -1 157 0 162C1 157 3 153 7 151L5 148C8 140 14 132 21 127L18 124C22 114 28 104 35 97L31 94C35 84 40 72 46 62L42 58C48 40 49 14 45 -8C42 6 37 16 30 22C20 20 8 20 0 26C-8 20 -20 20 -30 22C-37 16 -42 6 -45 -8Z'
const BEARD_MID = 'M-33 32C-35 54 -30 78 -21 96L-24 100C-16 108 -8 122 -3 136L0 144L3 136C8 122 16 108 24 100L21 96C30 78 35 54 33 32C22 40 -22 40 -33 32Z'
const BEARD_CORE = 'M-15 42C-16 70 -9 98 0 122C9 98 16 70 15 42C7 47 -7 47 -15 42Z'
const MOUSTACHE = 'M0 19C-7 13 -20 13 -29 21C-34 25 -37 31 -38 37C-28 37 -12 35 0 27C12 35 28 37 38 37C37 31 34 25 29 21C20 13 7 13 0 19Z'

// The head, about 100 wide, drawn around the point between his eyes.
// turn: -1 (he looks to the left of the picture) to 1; it slides the face across the skull and
// hides the far ear. eyes: 'smile' | 'calm' | 'down'. mouth: an open laugh under the moustache.
// beard: how long the beard is (1 is the full length, 162 under the eyes).
export function head({ x, y, scale = 1, tilt = 0, turn = 0, eyes = 'calm', mouth = false, beard = 1 }) {
  const f = turn * 9 // how far the features slide
  const earL = turn <= 0.4
  const earR = turn >= -0.4
  const side = (sx) =>
    // The white hair at the side of the head, behind the ear: tufts of a warmer paper, so they
    // read on a light surface.
    p(
      `M${sx * 38} -30C${sx * 50} -32 ${sx * 56} -18 ${sx * 54} -4L${sx * 58} -2C${sx * 59} 10 ${sx * 57} 22 ${sx * 53} 30L${sx * 55} 34C${sx * 52} 42 ${sx * 47} 46 ${sx * 42} 44L${sx * 40} -4Z`,
      C.hairShade,
      { sh: 0 },
    ) + line(`M${sx * 50} -16C${sx * 53} -4 ${sx * 52} 14 ${sx * 48} 30`, C.hairDeep, 1.8, { opacity: 0.7 })
  const ear = (sx) => ellipse(sx * 45, -2, 7.5, 12, C.skinShade) + ellipse(sx * 45.6, -1.5, 3.4, 6.5, C.skinDeep, { opacity: 0.55 })
  const brow = (sx) => {
    const bx = sx * 20 + f
    // Long and bushy, drooping at the outer end.
    return p(
      `M${bx - sx * 14} -15C${bx - sx * 8} -24 ${bx + sx * 8} -25 ${bx + sx * 17} -15C${bx + sx * 20} -11 ${bx + sx * 21} -6 ${bx + sx * 19} -4C${bx + sx * 14} -12 ${bx + sx * 2} -15 ${bx - sx * 13} -10Z`,
      C.hair,
      { sh: 1.6, so: 0.25 },
    )
  }
  const inner = [
    side(-1),
    side(1),
    earL ? ear(-1) : '',
    earR ? ear(1) : '',
    // The skull: a tall bald dome, narrowing to the jaw.
    p('M-43 -2C-46 -44 -27 -68 0 -68C27 -68 46 -44 43 -2C43 22 35 40 22 52H-22C-35 40 -43 22 -43 -2Z', 'url(#skin)', { sh: 0 }),
    ellipse(-12 + f, -46, 19, 11, C.skinLight, { opacity: 0.5 }),
    // The lines of his forehead.
    g(line('M-15 -37Q0 -41 15 -37M-11 -29Q0 -32 11 -29', C.skinShade, 1.5, { opacity: 0.75 }), `translate(${f} 0)`),
    g(wreathBranch(), `translate(${f * 0.35} 0)`),
    g(wreathBranch(), `translate(${f * 0.35} 0) scale(-1 1)`),
    // Cheeks.
    ellipse(-25 + f, 9, 9, 6, '#d98666', { opacity: 0.38 }),
    ellipse(25 + f, 9, 9, 6, '#d98666', { opacity: 0.38 }),
    // The beard: three sheets, each smaller.
    g(
      p(BEARD, 'url(#hair)', { sh: 4, so: 0.2 }) + p(BEARD_MID, C.hairShade, { sh: 0, opacity: 0.7 }) + p(BEARD_CORE, C.hair, { sh: 0, opacity: 0.95 }),
      `translate(${f * 0.8} 0) scale(1 ${beard})`,
    ),
    mouth
      ? g(
          `<path d="M-16 27Q0 50 16 27Q0 31 -16 27Z" fill="#6a2d1b"/><path d="M-13 28.5Q0 33 13 28.5Q0 38 -13 28.5Z" fill="#fbf7ef"/>`,
          `translate(${f} 0)`,
        )
      : '',
    g(p(MOUSTACHE, C.hair, { sh: 2.4, so: 0.24 }) + line('M-27 31C-17 30 -7 27 0 22C7 27 17 30 27 31', C.hairShade, 1.6), `translate(${f} 0)`),
    // The nose: long, with a rounded tip.
    g(
      `<path d="M0 -10C-3 2 -9 12 -8 17C-5 22 5 22 8 17C9 12 3 2 0 -10Z" fill="${C.skinShade}"/>` + ellipse(-1.5, 14, 3.4, 2.4, C.skinLight, { opacity: 0.6 }),
      `translate(${f * 1.15} 0)`,
    ),
    brow(-1),
    brow(1),
    EYES[eyes](-20 + f, -1),
    EYES[eyes](20 + f, 1),
  ].join('')
  return g(inner, `translate(${x} ${y}) rotate(${tilt}) scale(${scale})`)
}

// A hand: a mitten of paper with a thumb, drawn pointing up from the wrist at (0, 0), about 40
// wide. Rotate and mirror it into place.
export function hand({ x, y, angle = 0, scale = 1, flip = false, open = false }) {
  const shape = open
    ? p('M-15 4C-18 -12 -17 -30 -12 -44C-9 -50 -4 -48 -4 -42L-3 -52C-2 -60 6 -60 6 -52L7 -48C8 -56 15 -55 15 -47L15 -38C17 -44 23 -42 22 -35L18 -8C17 0 14 6 10 8H-10Z', 'url(#skin)', { sh: 2.5 }) +
      p('M-14 -6C-22 -12 -28 -22 -27 -28C-24 -32 -18 -26 -13 -18Z', C.skin, { sh: 0 }) +
      line('M-4 -40V-22M7 -44V-22M15 -36V-20', C.skinShade, 1.6)
    : p('M-16 6C-20 -8 -19 -24 -10 -32C0 -38 14 -36 19 -26C23 -16 20 -4 16 6Z', 'url(#skin)', { sh: 2.5 }) +
      p('M-15 -6C-23 -10 -27 -19 -24 -24C-19 -27 -13 -22 -10 -15Z', C.skin, { sh: 0 }) +
      line('M-6 -30C-4 -22 -4 -16 -6 -10M4 -33C6 -24 6 -17 4 -11M13 -29C14 -22 14 -16 12 -10', C.skinShade, 1.5)
  return g(shape, `translate(${x} ${y}) rotate(${angle}) scale(${flip ? -scale : scale} ${scale})`)
}

// A closed hand, seen from the back: knuckles on the right, the thumb folded over in front. About
// 44 wide, drawn around its middle.
export function fist({ x, y, angle = 0, scale = 1, flip = false }) {
  const shape =
    p('M-18 4C-22 -8 -16 -20 -4 -22C2 -24 6 -22 8 -19C12 -22 18 -19 19 -14C24 -13 26 -6 23 -1C26 4 23 11 18 12C16 18 8 21 2 19C-8 22 -16 16 -18 4Z', 'url(#skin)', { sh: 2.5 }) +
    line('M8 -19C4 -12 4 -6 7 -1M19 -14C14 -9 13 -3 15 2M23 -1C18 2 16 7 17 12', C.skinShade, 1.5) +
    p('M-15 -4C-9 -12 2 -11 5 -3C2 3 -7 4 -13 2Z', C.skinLight, { sh: 1.2, so: 0.18 })
  return g(shape, `translate(${x} ${y}) rotate(${angle}) scale(${flip ? -scale : scale} ${scale})`)
}

// The golden stone he finds: a faceted piece of gold paper.
export function goldStone(x, y, r, angle = 0) {
  const s = r / 30
  return g(
    p('M-27 6C-31 -8 -22 -22 -8 -26C4 -30 20 -26 27 -14C33 -4 30 14 20 22C8 30 -8 28 -18 22C-23 18 -26 12 -27 6Z', C.gold, { sh: 3 }) +
      `<path d="M-22 0C-22 -12 -12 -22 2 -23C-6 -16 -12 -8 -13 6Z" fill="${C.goldLight}"/>` +
      `<path d="M2 -23C12 -22 22 -16 25 -6C16 -10 8 -10 0 -6Z" fill="#f8dc8a" opacity=".8"/>` +
      `<path d="M2 12C12 10 22 2 26 -6C30 6 24 18 12 24C4 26 -4 24 -10 20Z" fill="${C.goldDeep}" opacity=".5"/>` +
      ellipse(-9, -12, 5, 2.6, '#fff6d2', { opacity: 0.85, transform: 'rotate(-35 -9 -12)' }),
    `translate(${x} ${y}) rotate(${angle}) scale(${s})`,
  )
}

const grad = (id, a, b, x2 = 1, y2 = 1) =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="${x2}" y2="${y2}"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`

const DEFS = [
  grad('skin', C.skinLight, C.skin),
  grad('hair', '#fbf8f1', C.hairShade, 0.3, 1),
  grad('tan', C.tanLight, C.tan),
  grad('tanDeep', C.tan, C.tanDeep),
  grad('brown', '#8a5531', C.brown),
  grad('brownDeep', C.brown, C.brownDeep),
  grad('rust', C.rustLight, C.rust),
  grad('ochre', '#d9a652', C.ochre),
  grad('clay', C.clayLight, C.clay),
  grad('wood', C.woodLight, C.wood, 0, 1),
  grad('paper', '#f3e6c6', C.paper),
  grad('sand', '#f1e3c6', C.sand, 0, 1),
  grad('iron', C.ironLight, C.iron),
  grad('straw', '#dabb82', C.straw, 0, 1),
].join('')

export function svg(width, height, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"><defs>${DEFS}</defs>${body}</svg>\n`
}
