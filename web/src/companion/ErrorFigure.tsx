import { Archie } from '../archie/Archie'
import { useArchiInContent } from './contentArchi'

// Archi above a whole-screen error: the `figure` of an ErrorState. He is in the content, so the
// anchor stays away while he is (one Archi on the screen, S58: contentArchi.ts).
export function ErrorFigure() {
  useArchiInContent()
  return (
    // The width of a card illustration.
    <div className="w-[160px]">
      <Archie mood="flow" size="card" decorative />
    </div>
  )
}
