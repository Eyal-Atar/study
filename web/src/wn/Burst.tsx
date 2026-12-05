import { WnCheckIcon } from '../ui/icons/wn'
import { BG, BURST, cx, ROW_CHECK, TEXT } from './surfaces'

// The mark of "done" (Done.dc.html): a lime circle of 88px that grows in, a black check that is
// drawn into it, and six small shapes that fly out from its middle and fade. The classes that move
// are those of motion.css; a student who asked for less motion sees the circle and its check at
// once, and no shapes. It is decoration: the title beside it says the word.
// The circle is a sibling of the shapes, not their parent, and nothing here sets --delay above it:
// .wn-pop waits for an inherited --delay, and this circle must start at once.
export function Burst() {
  return (
    <div aria-hidden="true" className="relative size-22">
      {BURST.map((shape) => (
        <div key={shape.className} className={cx('wn-fly absolute start-9 top-9 rounded-full', BG[shape.color], shape.className)} />
      ))}
      <div className={cx('wn-pop absolute inset-0 flex items-center justify-center rounded-full', BG[ROW_CHECK.bg], TEXT[ROW_CHECK.icon])}>
        {/* The stroke's dash is inherited by the path of the icon, so the class on the icon draws its line. */}
        <WnCheckIcon size={40} strokeWidth={2.4} className="wn-draw" />
      </div>
    </div>
  )
}
