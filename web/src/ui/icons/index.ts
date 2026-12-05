import {
  CheckMarkIcon,
  ClassIcon,
  FreeTimeIcon,
  NextSlotIcon,
  OfflineIcon,
  PickTimeIcon,
  PracticeExamIcon,
  WorkIcon,
} from './actions'
import { TeaCupIcon } from './teaCup'
import { EveningIcon, MorningIcon, NightIcon, NoonIcon } from './dayparts'
import type { IconComponent } from './Icon'
import {
  FinalReviewIcon,
  LearningIcon,
  PracticeIcon,
  RecallIcon,
  ReviewIcon,
  SimulationIcon,
  SimulationReviewIcon,
  TaskIcon,
} from './kinds'

export { createIcon } from './Icon'
export type { IconComponent, IconProps, IconType } from './Icon'
export * from './actions'
export * from './dayparts'
export * from './glyphs'
export * from './kinds'
export * from './maps'
export * from './teaCup'
export * from './wn'

/** Every icon drawn here, by name: for the tests. */
export const DRAWN_ICONS: Record<string, IconComponent> = {
  TeaCupIcon,
  MorningIcon,
  NoonIcon,
  EveningIcon,
  NightIcon,
  LearningIcon,
  PracticeIcon,
  ReviewIcon,
  SimulationIcon,
  SimulationReviewIcon,
  TaskIcon,
  RecallIcon,
  FinalReviewIcon,
  FreeTimeIcon,
  NextSlotIcon,
  PickTimeIcon,
  PracticeExamIcon,
  OfflineIcon,
  WorkIcon,
  ClassIcon,
  CheckMarkIcon,
}
