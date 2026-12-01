// Writes Archie's six illustrations as SVG into src/assets/archie.
// Run from web/: node scripts/archie-art/build.mjs [--preview <dir>]
// --preview also writes compare.html into <dir>: every mood beside the old raster cut it
// replaces (docs/design/prototype/archie/cut), with the anchors of the motion layer marked.
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const out = resolve(here, '../../src/assets/archie')
const names = ['intentions', 'eureka', 'wisdom', 'flow', 'rest', 'joy']
const only = process.env.ARCHIE_ONLY?.split(',')

// The points of each frame the motion layer aims at (emitters.ts, motionLayer.tsx, archie.css),
// in percent: the art has to keep its props there.
const ANCHORS = {
  intentions: [[69.3, 63.7], [65.2, 75.2], [89.6, 75.2], [80, 71]],
  eureka: [[47.5, 18], [48.5, 71]],
  wisdom: [[82.6, 37]],
  flow: [[17, 84], [54.5, 13.5]],
  rest: [[49.9, 30], [20.6, 65]],
  joy: [[84, 51]],
}

const built = []
for (const name of names) {
  if (only && !only.includes(name)) continue
  let mod
  try {
    mod = await import(`./${name}.mjs`)
  } catch (error) {
    if (error.code === 'ERR_MODULE_NOT_FOUND') continue
    throw error
  }
  mkdirSync(out, { recursive: true })
  writeFileSync(join(out, `${name}.svg`), mod[name]())
  built.push([name, mod.WIDTH, mod.HEIGHT])
}

const previewAt = process.argv.indexOf('--preview')
if (previewAt > 0) {
  const dir = resolve(process.argv[previewAt + 1])
  mkdirSync(dir, { recursive: true })
  const old = resolve(here, '../../../docs/design/prototype/archie/cut')
  const rows = built
    .map(([name, w, h]) => {
      const dots = ANCHORS[name].map(([x, y]) => `<i style="left:${x}%;top:${y}%"></i>`).join('')
      const box = (inner) => `<div class="box" style="aspect-ratio:${w}/${h}">${inner}</div>`
      return `<section><h2>${name}</h2><div class="row">${box(`<img src="file://${old}/${name}.png">`)}${box(`<img src="file://${out}/${name}.svg">`)}${box(
        `<img src="file://${out}/${name}.svg"><img class="ghost" src="file://${old}/${name}.png">${dots}`,
      )}</div></section>`
    })
    .join('')
  writeFileSync(
    join(dir, 'compare.html'),
    `<!doctype html><meta charset="utf-8"><style>body{margin:16px;background:#f6f1e7;font:14px system-ui}h2{margin:8px 0}.row{display:flex;gap:16px}.box{position:relative;width:620px;background:#fbf8f2}.box img{position:absolute;inset:0;width:100%;height:100%}.ghost{opacity:.45}.box i{position:absolute;width:10px;height:10px;margin:-5px;border-radius:50%;background:#e0218a;border:2px solid #fff}</style>${rows}`,
  )
}
console.log(built.map(([name]) => name).join(' '))
