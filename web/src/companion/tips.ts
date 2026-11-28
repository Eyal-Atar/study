import { dayOfYear } from '../calendar/archi'

// The tip shown today: one per day, and "Another tip" steps forward. Never outside 0..count-1.
export function tipIndex(date: string, step: number, count: number): number {
  if (count <= 0) return 0
  return (((dayOfYear(date) + step) % count) + count) % count
}
