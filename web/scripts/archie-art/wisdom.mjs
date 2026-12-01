import { C, ellipse, fist, head, line, p, svg } from './lib.mjs'

// wisdom: at a low table, writing on a scroll with a brush. The ink line of the motion layer is
// written from 45% / 70% of the frame (just right of the brush tip), and the smoke rises from
// the incense burner at the right end of the table (its top is at 86% / 60%).
export const WIDTH = 892
export const HEIGHT = 630

export function wisdom() {
  const body = [
    // The robe that shows under the table.
    p('M300 548H612C604 590 556 612 456 614C356 612 308 590 300 548Z', 'url(#brownDeep)', { sh: 0 }),
    // The torso behind the table.
    p('M446 236C404 232 366 244 338 264C292 296 262 350 250 420H680C672 350 644 298 600 266C566 244 494 234 446 236Z', 'url(#tan)', { sh: 0 }),
    p('M400 246L446 380L500 246Z', C.tanLight, { sh: 0 }),
    // The sash over his left shoulder.
    p('M506 240L606 270C600 336 536 396 440 420H350C440 386 498 322 506 240Z', 'url(#brown)', { sh: 4 }),
    p('M528 248L552 255C540 324 486 384 404 420H376C460 384 516 322 528 248Z', C.brownDeep, { sh: 0, opacity: 0.7 }),
    // The sleeve of the arm that writes, and of the arm that rests.
    p('M338 264C292 296 262 350 254 410H378C390 372 392 340 384 312Z', 'url(#tanDeep)', { sh: 4 }),
    p('M600 266C644 298 672 350 678 410H536C534 372 546 336 566 310Z', 'url(#tan)', { sh: 4 }),
    head({ x: 444, y: 130, scale: 1.38, tilt: -5, turn: -0.5, eyes: 'down', beard: 0.76 }),
    // The table: top, apron, legs.
    p('M60 392H832L868 520H24Z', 'url(#wood)', { sh: 0 }),
    line('M90 420H800M70 470H826', C.woodDeep, 2, { opacity: 0.3 }),
    p('M24 520H868V554H24Z', C.woodDeep, { sh: 0 }),
    p('M64 554H104V630H64ZM788 554H828V630H788Z', C.wood, { sh: 0 }),
    p('M24 520H868V528H24Z', C.woodLight, { sh: 0, opacity: 0.6 }),
    // The scroll, rolled at both ends.
    p('M262 404H666L686 498H242Z', 'url(#paper)', { sh: 4 }),
    p('M238 398C252 390 270 396 272 410L262 500C256 510 236 510 232 498Z', C.paperShade, { sh: 3 }),
    p('M690 398C676 390 658 396 656 410L666 500C672 510 692 510 696 498Z', C.paperShade, { sh: 3 }),
    line('M246 404L240 498M682 404L688 498', '#b89a62', 2),
    // What he has drawn: a triangle in its circle, and a star.
    `<g fill="none" stroke="${C.ink}" stroke-width="1.8" stroke-linejoin="round" opacity=".8"><ellipse cx="596" cy="450" rx="40" ry="33"/><path d="M596 417L630 468H562Z"/><path d="M596 483L564 434H628Z"/><path d="M300 478L330 426L360 478Z"/><path d="M330 426V478"/></g>`,
    // The ink bowl and the stones.
    p('M148 420C150 456 244 456 246 420Z', 'url(#brown)', { sh: 4 }),
    ellipse(197, 420, 49, 13, C.brownDeep),
    ellipse(197, 421, 40, 9, '#2c1a10'),
    p('M84 462C86 448 130 446 138 460C136 472 90 474 84 462Z', C.stone, { sh: 3 }),
    p('M124 484C128 470 172 470 178 482C176 494 130 496 124 484Z', C.stoneDeep, { sh: 3 }),
    p('M66 490C70 478 108 478 114 488C112 498 72 500 66 490Z', '#9d9a93', { sh: 3 }),
    p('M676 420C680 406 716 404 722 418C720 430 682 432 676 420Z', C.stoneDeep, { sh: 3 }),
    // The incense burner.
    line('M742 468L736 484M794 468L800 484', C.iron, 7),
    p('M728 430C728 414 808 414 808 430C808 458 792 474 768 474C744 474 728 458 728 430Z', 'url(#iron)', { sh: 4 }),
    p('M742 420C746 396 790 396 794 420C784 428 752 428 742 420Z', C.ironLight, { sh: 2 }),
    ellipse(768, 396, 8, 6, C.iron),
    line('M754 446L768 436L782 446', C.ochre, 2.5),
    // The hand that rests on the scroll.
    p('M492 400C500 384 540 376 580 384C598 388 606 398 600 408C594 416 580 418 566 416L520 422C502 422 488 412 492 400Z', 'url(#skin)', { sh: 3 }),
    line('M508 404C510 410 510 416 508 421M528 402C531 408 531 414 529 420M548 400C551 406 551 412 549 418M568 398C571 404 571 410 569 415', C.skinShade, 1.6),
    // The brush, and the hand that holds it.
    line('M326 268L374 414', C.wood, 7),
    line('M370 402L376 420', C.ochre, 9),
    p('M368 420L384 414L394 450Z', C.ink, { sh: 0 }),
    fist({ x: 346, y: 344, angle: 30, scale: 1.35 }),
  ].join('')
  return svg(WIDTH, HEIGHT, body)
}
