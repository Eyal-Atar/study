import type { Badge, BadgeGroup, Progress } from './types'

export const GROUPS: BadgeGroup[] = ['first', 'blocks', 'streak', 'level', 'xp']

// Where the user stands on what the group counts (the server's rules, plan decision 4).
export function currentFor(group: BadgeGroup, progress: Progress): number {
  switch (group) {
    case 'first':
    case 'blocks':
      return progress.blocks_done
    case 'streak':
      return progress.streak.longest
    case 'level':
      return progress.level
    case 'xp':
      return progress.total_xp
  }
}

// The first badge not yet earned in each group (the server's order), with how far the user is
// towards it, never more than its threshold. A group that is all earned gives nothing.
export function nextBadges(progress: Progress): { badge: Badge; current: number }[] {
  const next: { badge: Badge; current: number }[] = []
  for (const group of GROUPS) {
    const badge = progress.badges.find((b) => b.group === group && !b.earned)
    if (badge === undefined) continue
    next.push({ badge, current: Math.min(currentFor(group, progress), badge.threshold) })
  }
  return next.slice(0, 5)
}
