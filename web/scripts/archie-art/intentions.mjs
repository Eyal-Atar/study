import { C, fist, g, head, line, p, svg } from './lib.mjs'

// intentions: standing, bent over a pot, watering the open book that grows in it. The drops of
// the motion layer fall from the end of the spout (71% / 63%), the sprouts grow from the rim of
// the pot (65% to 90%, 82% down), and pages lift off the book.
export const WIDTH = 653
export const HEIGHT = 645

const MAPLE = 'M12 1l2.5 5 4-2-1 5 5 1-4 4 2 4-5-1-1 6h-1l-1-6-5 1 2-4-4-4 5-1-1-5 4 2z'

// A closed book in the air: a cover and the edge of its pages.
function book(x, y, angle, scale = 1) {
  return g(
    p('M-30 -22H26C30 -22 32 -20 32 -16V22H-30Z', 'url(#brown)', { sh: 3 }) + p('M-24 -16H32V18H-24Z', 'url(#paper)', { sh: 0 }) + p('M-30 -22H-22V22H-30Z', C.brownDeep, { sh: 0 }) + line('M-16 -6H24M-16 4H24', C.paperShade, 1.6),
    `translate(${x} ${y}) rotate(${angle}) scale(${scale})`,
  )
}

export function intentions() {
  const body = [
    // The robe, from the shoulders to the ground.
    p('M252 172C200 182 150 222 120 292C96 352 100 442 96 522C90 572 76 612 64 645H362C356 562 372 472 374 402C382 322 374 242 352 192Z', 'url(#tan)', { sh: 0 }),
    // The dark wrap from the waist down, with its folds.
    p('M102 420C160 462 262 474 368 436C370 520 356 590 362 645H64C80 600 96 520 102 420Z', 'url(#brownDeep)', { sh: 0 }),
    p('M186 645C226 584 296 520 368 482V530C322 566 284 606 262 645Z', 'url(#tan)', { sh: 3 }),
    p('M286 645C308 612 338 580 366 560L364 645Z', 'url(#ochre)', { sh: 3 }),
    line('M110 500C150 540 170 590 172 645', '#3f2415', 4, { opacity: 0.5 }),
    p('M102 420C160 462 262 474 368 436L372 402C272 440 172 432 106 388Z', 'url(#brown)', { sh: 3 }),
    // The darker robe over his chest and shoulder.
    p('M214 190C254 172 322 180 352 198C372 258 376 330 368 402L334 436C302 380 252 280 214 190Z', 'url(#brown)', { sh: 4 }),
    line('M246 204C286 280 326 350 346 410', C.brownDeep, 4, { opacity: 0.5 }),
    head({ x: 318, y: 104, scale: 1.32, tilt: 12, turn: 0.6, eyes: 'down', beard: 0.72 }),
    // The jug: handle, body, mouth, spout.
    line('M300 336C268 344 256 384 272 418', C.clayDeep, 12),
    p('M262 404C260 354 300 322 344 320L402 334C424 364 422 424 396 458C370 488 310 488 282 458C268 442 262 424 262 404Z', 'url(#clay)', { sh: 5 }),
    p('M346 318L406 336L420 374L384 352C370 340 356 330 346 318Z', C.clayDeep, { sh: 0 }),
    p('M356 322L402 338L412 362L384 346C372 338 362 330 356 322Z', '#5e2c18', { sh: 0 }),
    line('M276 420C310 446 362 446 398 420', C.clayDeep, 4, { opacity: 0.6 }),
    p('M394 424C418 400 448 394 474 402L470 420C448 414 428 422 410 442Z', 'url(#clay)', { sh: 3 }),
    // The water.
    p('M464 404C476 418 482 448 480 482L471 482C471 452 467 428 457 414Z', '#8fb1ad', { sh: 0, opacity: 0.9 }),
    // The arm: the sleeve, its cuff, the hand on the handle.
    p('M172 222C132 262 98 332 112 402C142 432 202 442 244 420L256 352L296 332L280 290C254 302 222 300 200 290Z', 'url(#tanDeep)', { sh: 4 }),
    p('M268 294L296 332L258 352L246 420C240 423 234 426 228 428C232 380 244 330 268 294Z', 'url(#ochre)', { sh: 0 }),
    line('M140 300C128 340 128 380 140 410', C.brown, 4, { opacity: 0.4 }),
    fist({ x: 300, y: 332, angle: 20, scale: 1.3 }),
    // The pot.
    p('M432 536H604L590 645H446Z', 'url(#clay)', { sh: 0 }),
    p('M452 560H584L580 590H456Z', C.clayDeep, { sh: 0, opacity: 0.35 }),
    // The book that grows in it: the cover under the pages, and the pages fanned open.
    p('M408 510L518 534L628 510V522L518 546L408 522Z', 'url(#brown)', { sh: 3 }),
    p('M412 496C450 478 494 486 518 508V530C494 510 450 504 412 514Z', 'url(#paper)', { sh: 2 }),
    p('M624 496C586 478 542 486 518 508V530C542 510 586 504 624 514Z', 'url(#paper)', { sh: 2 }),
    line('M430 500C458 494 490 500 510 514M606 500C578 494 546 500 526 514M518 508V530', C.paperShade, 1.8),
    p('M420 522H616C620 522 622 526 622 530V540C622 544 620 546 616 546H420C416 546 414 544 414 540V530C414 526 416 522 420 522Z', 'url(#clay)', { sh: 4 }),
    // The books in the air.
    book(494, 318, -18, 0.95),
    book(570, 270, 16, 0.8),
    book(590, 372, -34, 1),
    // A maple leaf at his feet.
    g(p(MAPLE, C.rust, { sh: 0.6 }), 'translate(26 520) rotate(-14) scale(3)'),
  ].join('')
  return svg(WIDTH, HEIGHT, body)
}
