import { C, ellipse, head, line, p, svg } from './lib.mjs'

// rest: sitting on a straw mat with a cup of tea in both hands, a second cup on the mat to the
// left and the iron teapot to the right. Steam rises from the cup in his hands (its mouth is at
// 51.5% / 44.5%) and from the cup on the mat (22% / 78%).
export const WIDTH = 900
export const HEIGHT = 599

const slats = Array.from({ length: 8 }, (_, i) => {
  const y = 448 + i * 17
  const inset = 96 - ((y - 432) / 148) * 72
  return `M${inset.toFixed(0)} ${y}H${(900 - inset).toFixed(0)}`
}).join('')

export function rest() {
  const body = [
    // The mat.
    p('M96 432H804L880 584H20Z', 'url(#straw)', { sh: 0 }),
    line(slats, C.strawDeep, 1.6, { opacity: 0.55 }),
    line('M250 432L212 584M650 432L688 584', C.strawDeep, 5, { opacity: 0.7 }),
    p('M20 584H880L884 596H16Z', C.strawDeep, { sh: 0 }),
    // The crossed legs.
    p('M258 474C276 424 360 402 466 400C572 402 664 424 692 474C704 514 664 544 600 548H346C282 544 246 514 258 474Z', 'url(#tan)', { sh: 4 }),
    p('M258 474C272 432 340 408 430 402C390 440 360 500 352 548H346C282 544 246 514 258 474Z', 'url(#tanDeep)', { sh: 0, opacity: 0.8 }),
    line('M380 520C440 496 520 490 590 506', C.tanDeep, 4, { opacity: 0.6 }),
    // The foot and its sandal.
    p('M560 516C578 504 612 502 632 510C638 520 630 530 614 534C594 538 570 534 560 516Z', 'url(#skin)', { sh: 3 }),
    line('M584 506C592 514 596 524 594 534M606 504C614 512 618 522 616 532', C.brown, 4),
    line('M624 512C628 517 628 523 625 528', C.skinShade, 1.6),
    // The torso.
    p('M466 198C428 196 394 206 368 226C328 258 306 330 304 420H632C630 330 608 258 568 226C542 206 504 196 466 198Z', 'url(#tan)', { sh: 0 }),
    // The dark of the inner robe between his arms.
    p('M388 330H548V436H388Z', 'url(#brownDeep)', { sh: 0 }),
    p('M388 376H548V398H388Z', C.brown, { sh: 0 }),
    // The collar and the sash over his left shoulder.
    p('M420 204L466 330L512 204Z', C.tanLight, { sh: 0 }),
    p('M516 204L570 228C590 290 580 364 548 420L500 400C522 340 524 270 516 204Z', 'url(#brown)', { sh: 4 }),
    p('M532 212L552 220C562 290 550 356 524 410L508 404C528 344 536 276 532 212Z', C.tanDeep, { sh: 0, opacity: 0.9 }),
    // The wide sleeves, each with its band at the cuff.
    p('M368 226C322 262 296 336 304 404C336 440 400 442 432 410L444 322C426 314 410 296 404 270Z', 'url(#tan)', { sh: 4 }),
    p('M420 312C428 318 438 322 446 322L434 410C426 418 416 424 406 428C410 390 414 350 420 312Z', 'url(#ochre)', { sh: 0 }),
    p('M568 226C614 262 640 336 630 404C598 440 534 442 502 410L490 322C508 314 524 296 530 270Z', 'url(#tan)', { sh: 4 }),
    p('M514 312C506 318 496 322 488 322L500 410C508 418 518 424 528 428C524 390 520 350 514 312Z', 'url(#ochre)', { sh: 0 }),
    line('M340 300C330 340 330 380 340 412M594 300C604 340 604 380 594 412', C.tanDeep, 4, { opacity: 0.5 }),
    // The cup, in both hands.
    p('M438 268H492L486 314C482 322 448 322 444 314Z', 'url(#clay)', { sh: 0 }),
    ellipse(465, 268, 27, 7, C.clayDeep),
    ellipse(465, 269, 22, 4.6, '#6d3a22'),
    p('M404 306C406 288 424 278 442 284L448 318C440 330 420 332 408 324Z', 'url(#skin)', { sh: 3 }),
    p('M526 306C524 288 506 278 488 284L482 318C490 330 510 332 522 324Z', 'url(#skin)', { sh: 3 }),
    p('M434 318C450 326 480 326 496 318C498 334 482 342 465 342C448 342 432 334 434 318Z', C.skinLight, { sh: 2 }),
    line('M414 298C422 300 430 304 436 310M516 298C508 300 500 304 494 310', C.skinShade, 1.6),
    // The cup on the mat.
    line('M230 486C254 482 256 512 226 514', C.clayDeep, 7),
    p('M166 474H234C234 506 224 528 200 528C176 528 166 506 166 474Z', 'url(#clay)', { sh: 4 }),
    ellipse(200, 474, 34, 9, C.clayDeep),
    ellipse(200, 475, 28, 6, '#6d3a22'),
    // The small cup beside the teapot.
    p('M654 506H706C706 530 698 544 680 544C662 544 654 530 654 506Z', 'url(#tanDeep)', { sh: 4 }),
    ellipse(680, 506, 26, 7, C.brown),
    // The teapot: its handle, spout, body and lid.
    line('M748 462C740 392 838 392 832 462', C.iron, 8),
    p('M736 484C716 480 706 464 700 450L714 446C722 460 732 468 746 470Z', 'url(#iron)', { sh: 3 }),
    p('M726 494C726 462 754 446 790 446C826 446 852 462 852 494C852 524 826 540 790 540C754 540 726 524 726 494Z', 'url(#iron)', { sh: 5 }),
    p('M752 456C760 446 820 446 828 456C820 464 760 464 752 456Z', C.ironLight, { sh: 2 }),
    ellipse(790, 446, 9, 6, C.iron),
    line('M744 500C760 516 820 516 836 500', C.ironLight, 3, { opacity: 0.6 }),
    head({ x: 466, y: 106, scale: 1.2, eyes: 'calm', beard: 0.84 }),
  ].join('')
  return svg(WIDTH, HEIGHT, body)
}
