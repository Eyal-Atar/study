import { C, fist, head, line, p, svg } from './lib.mjs'

// flow: kneeling on the sand, raking it. The ripples of the motion layer are drawn around the
// head of the rake (17% / 84%), and the dots of a thought rise beside his head (from 54% / 13%).
export const WIDTH = 634
export const HEIGHT = 506

const tines = Array.from({ length: 6 }, (_, i) => {
  const x = 74 + i * 13
  const y = 407 + i * 4.6
  return `M${x} ${y.toFixed(1)}l-5 17`
}).join('')

export function flow() {
  const body = [
    // The sand, and the lines already raked into it.
    p('M18 412C18 360 150 324 330 324C502 324 618 358 618 406C618 454 500 484 320 484C150 484 18 462 18 412Z', 'url(#sand)', { sh: 0 }),
    line('M36 396C76 372 150 372 196 400M30 428C60 452 150 462 214 440M52 380C96 358 160 360 208 384M150 462C196 470 244 466 280 452', C.sandShade, 3.2),
    // The foot behind him, in its sandal.
    p('M500 344C528 332 560 350 574 386C580 404 568 418 550 414C528 404 510 380 500 344Z', 'url(#skin)', { sh: 3 }),
    line('M516 350C530 366 548 372 566 366M528 392C540 384 554 384 566 392', C.brown, 6),
    // The arm that reaches for the rake, behind the body.
    p('M300 160C266 196 226 244 190 282L228 326C276 296 322 256 356 214Z', 'url(#tanDeep)', { sh: 0 }),
    // The legs, folded under him.
    p('M246 420C236 380 268 332 330 302L484 250C524 282 546 340 524 400C504 432 442 446 380 448C318 450 258 446 246 420Z', 'url(#tan)', { sh: 4 }),
    p('M246 420C238 384 264 340 316 310C320 360 340 410 380 448C318 450 258 446 246 420Z', 'url(#tanDeep)', { sh: 0, opacity: 0.75 }),
    line('M350 330C400 350 450 352 500 336', C.tanDeep, 4, { opacity: 0.5 }),
    // The back and the chest, leaning forward.
    p('M298 156C336 102 420 96 462 132C504 172 524 252 512 334C472 364 400 372 340 352C332 292 318 222 298 156Z', 'url(#tan)', { sh: 4 }),
    // The dark vest over his shoulder.
    p('M330 112C370 92 424 100 454 126C446 194 404 264 352 306L326 284C352 232 352 172 330 112Z', 'url(#brown)', { sh: 4 }),
    p('M352 108L376 102C394 160 380 230 340 290L330 282C362 226 370 166 352 108Z', C.brownDeep, { sh: 0, opacity: 0.7 }),
    head({ x: 262, y: 100, scale: 1.2, tilt: -14, turn: -0.7, eyes: 'down', beard: 0.74 }),
    // The rake: handle, head, tines.
    line('M196 292L112 414', C.wood, 8),
    line(tines, C.woodDeep, 5),
    line('M70 404L144 430', C.wood, 10),
    // The hand on the rake.
    fist({ x: 184, y: 306, angle: 150, scale: 1.25 }),
    // The near arm, its hand on his knee.
    p('M428 196C452 236 446 298 404 334L350 318C372 282 382 240 380 198Z', 'url(#tan)', { sh: 4 }),
    line('M408 220C420 250 416 290 396 316', C.tanDeep, 4, { opacity: 0.5 }),
    p('M324 338C328 322 352 314 374 320C390 326 394 342 388 356C384 368 376 374 368 370C362 378 352 378 348 370C340 376 332 372 330 364C322 360 320 348 324 338Z', 'url(#skin)', { sh: 3 }),
    line('M348 370C350 360 350 350 348 342M368 370C370 360 370 350 366 342M330 364C334 356 334 348 332 342', C.skinShade, 1.6),
  ].join('')
  return svg(WIDTH, HEIGHT, body)
}
