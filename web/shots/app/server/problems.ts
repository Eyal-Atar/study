import { problem } from '../../../src/test/fakeApi'

// A 404 that a scene means: an exam that is not there. It carries a detail, which is how services.ts tells it
// from the 404 that the fake API itself throws for a call no handler answers (that one has none, and is reported).
export function intendedNotFound() {
  return problem(404, 'not_found', { shots: 'intended' })
}
