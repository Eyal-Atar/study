import { C, goldStone, head, line, p, svg } from './lib.mjs'

// joy: a bust, laughing, the gold stone held up in his left hand (the right of the picture).
// The stone sits at 84% / 51% of the frame, where the sparkles of the motion layer burst.
export const WIDTH = 702
export const HEIGHT = 654

export function joy() {
  const body = [
    // The outer robe: one wide dark sheet, cut flat at the bottom of the frame.
    p('M352 262C300 258 250 266 220 278C176 300 150 340 130 400C102 484 66 574 34 654H694C690 600 676 520 652 470C632 420 600 344 548 304C520 284 440 262 352 262Z', 'url(#brownDeep)', { sh: 0 }),
    // His right shoulder and arm, a lighter sheet with its folds.
    p('M222 280C178 302 152 342 132 402C104 484 68 574 36 654H262C240 560 222 420 250 288Z', 'url(#brown)', { sh: 0 }),
    p('M150 420C120 480 90 570 62 654H130C150 590 160 500 150 420Z', 'url(#rust)', { sh: 0, opacity: 0.8 }),
    line('M196 360C200 440 214 560 236 654', C.brownDeep, 5, { opacity: 0.45 }),
    // The inner robes at the chest: three sheets, one inside the other.
    p('M262 270L352 540L446 270Z', 'url(#tanDeep)', { sh: 0 }),
    p('M292 270L352 486L412 270Z', 'url(#ochre)', { sh: 3 }),
    p('M316 270L352 430L388 270Z', 'url(#tan)', { sh: 3 }),
    // The lapel of his left side, lying under the other.
    p('M432 264L496 286C476 392 424 486 330 580L296 536C368 462 416 370 432 264Z', 'url(#rust)', { sh: 4 }),
    p('M456 272L478 280C458 380 408 470 320 556L308 540C382 464 434 372 456 272Z', C.ochre, { sh: 0, opacity: 0.85 }),
    // The lapel of his right side, over it, and the wide sash it becomes.
    p('M268 264L208 288C246 404 326 524 462 654H556C418 540 316 400 268 264Z', 'url(#rust)', { sh: 5 }),
    p('M248 272L228 281C264 396 344 520 488 654H520C374 530 286 398 248 272Z', C.ochre, { sh: 0, opacity: 0.9 }),
    // The raised sleeve: it falls open from the wrist, dark inside.
    p('M520 654C512 590 520 520 548 462L636 462C668 516 688 590 694 654Z', 'url(#brown)', { sh: 0 }),
    p('M556 478C570 462 618 462 630 478C622 520 606 560 592 590C578 560 562 520 556 478Z', C.brownDeep, { sh: 0 }),
    line('M540 520C534 566 534 614 538 654M650 520C664 566 672 614 674 654', C.brownDeep, 4, { opacity: 0.45 }),
    // The forearm, the palm, the stone, and the fingers that close over it.
    p('M566 520C566 486 568 452 572 426H618C622 452 624 486 622 520C606 530 582 530 566 520Z', 'url(#skin)', { sh: 0 }),
    p('M548 400C544 376 552 356 566 350L624 350C636 362 640 384 636 404C632 426 620 440 596 442C572 442 554 428 548 400Z', 'url(#skin)', { sh: 3 }),
    goldStone(596, 338, 43, -12),
    // The thumb, on the near side of the stone.
    p('M548 398C540 380 540 360 548 346C554 338 564 342 564 352C562 366 562 382 566 396Z', C.skinLight, { sh: 2 }),
    // Four fingers, seen from their backs, wrapping the far side.
    p('M604 372C602 362 610 356 618 360C626 352 638 356 638 366C646 364 652 372 650 382C656 386 656 398 648 402C644 412 632 414 626 408C616 404 606 392 604 372Z', 'url(#skin)', { sh: 2.5 }),
    line('M618 361C616 370 618 380 624 388M638 367C636 376 638 386 642 392M650 383C648 390 648 396 650 400', C.skinShade, 1.8),
    head({ x: 352, y: 158, scale: 1.82, eyes: 'smile', mouth: true, beard: 0.88 }),
  ].join('')
  return svg(WIDTH, HEIGHT, body)
}
