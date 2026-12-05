import type { Block } from '../board/types'

export type NextState = 'task' | 'missed' | 'simulation' | 'day_done'

// A block with its length and the days from today to its exam.
export type NextBlock = Block & { minutes: number; days_to_exam: number }

export interface WeekDay {
  date: string
  done: number
}

// GET /next.
export interface Next {
  state: NextState
  date: string
  // null only in day_done.
  block: NextBlock | null
  // The block after `block` today; null in day_done.
  then: NextBlock | null
  // Only in missed: where "move to later today" starts the block; null if it cannot.
  move_to: string | null
  today: { total: number; done: number }
  // Sunday to Saturday of today's study day.
  week: { days: WeekDay[]; done: number }
}
