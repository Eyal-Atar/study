import { C, ellipse, goldStone, hand, head, line, p, svg } from './lib.mjs'

// eureka: sitting cross-legged, facing us, one hand raised, the gold stone in the palm in his
// lap. The halo of the motion layer turns around 49.3% / 19.7% (his face), and the glow of the
// stone is at 49.5% / 74%.
export const WIDTH = 582
export const HEIGHT = 543

export function eureka() {
  const body = [
    // The lap: the robe over his crossed legs, cut flat at the bottom.
    p('M22 492C36 446 104 408 200 398H382C478 408 546 446 560 492C568 522 544 541 500 541H82C38 541 14 522 22 492Z', 'url(#rust)', { sh: 0 }),
    p('M22 492C36 448 100 412 190 400C150 436 122 486 112 541H82C38 541 14 522 22 492Z', 'url(#brown)', { sh: 0 }),
    p('M560 492C546 448 482 412 392 400C432 436 460 486 470 541H500C544 541 568 522 560 492Z', 'url(#brown)', { sh: 0 }),
    line('M150 470C210 444 300 440 380 462M190 512C250 492 330 492 400 510', C.brownDeep, 4, { opacity: 0.4 }),
    // The foot that shows.
    p('M356 470C380 452 424 446 448 454C456 464 446 474 428 478C404 484 374 484 356 470Z', 'url(#skin)', { sh: 3 }),
    line('M420 452C425 460 425 470 420 478M431 452C437 460 437 468 432 476M441 455C446 461 446 467 442 472', C.skinShade, 1.6),
    // The torso.
    p('M291 198C254 196 220 206 196 226C156 262 128 336 118 430H464C454 336 426 262 386 226C362 206 328 196 291 198Z', 'url(#brownDeep)', { sh: 0 }),
    // The inner robes at the chest.
    p('M232 204L291 400L350 204Z', 'url(#tanDeep)', { sh: 0 }),
    p('M252 204L291 356L330 204Z', 'url(#ochre)', { sh: 3 }),
    p('M270 204L291 312L312 204Z', 'url(#tan)', { sh: 3 }),
    // The lapels, crossing.
    p('M348 202L388 218C380 296 352 372 290 440L260 408C314 352 344 284 352 200Z', 'url(#rust)', { sh: 4 }),
    p('M362 208L378 214C368 290 340 362 282 426L272 414C326 356 358 288 370 206Z', C.ochre, { sh: 0, opacity: 0.85 }),
    p('M234 202L194 218C212 304 252 384 336 452H402C314 384 256 304 230 200Z', 'url(#rust)', { sh: 4 }),
    p('M220 208L206 214C228 298 270 378 356 452H380C294 382 238 300 214 206Z', C.ochre, { sh: 0, opacity: 0.9 }),
    // His left arm: the sleeve comes down and across to the lap.
    p('M386 226C436 262 476 336 482 406C456 438 396 452 336 442L330 400C376 396 404 372 410 330Z', 'url(#brown)', { sh: 4 }),
    line('M436 296C454 334 460 378 450 416', C.brownDeep, 4, { opacity: 0.45 }),
    // The palm, the stone in it, and the fingertips in front.
    p('M246 412C258 400 326 400 348 410C346 432 324 444 296 444C272 444 250 434 246 412Z', 'url(#skin)', { sh: 3 }),
    goldStone(288, 396, 25, 8),
    p('M250 414C268 408 314 408 336 414C330 430 262 432 250 414Z', C.skinLight, { sh: 0 }),
    line('M276 412V426M298 412V427M318 413V425', C.skinShade, 1.5),
    // His right arm: the sleeve falls from the raised forearm.
    p('M196 226C146 262 106 336 100 408C128 430 174 426 204 400C222 372 236 338 248 312L204 284C196 296 188 300 182 292Z', 'url(#brown)', { sh: 4 }),
    p('M196 292C212 280 244 296 252 314C244 332 230 346 218 352C200 340 190 316 196 292Z', 'url(#rust)', { sh: 3 }),
    line('M140 308C128 344 126 382 134 412', C.brownDeep, 4, { opacity: 0.45 }),
    hand({ x: 228, y: 312, angle: 6, scale: 1.25, open: true }),
    head({ x: 289, y: 108, scale: 1.3, eyes: 'smile', mouth: true, beard: 0.78 }),
  ].join('')
  return svg(WIDTH, HEIGHT, body)
}
