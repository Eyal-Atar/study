// The axe settings shared by the shots tool (Node) and the component tests (Vitest): no imports, so both can read it.
export const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] as const

// Page-level rules that cannot hold for a fragment rendered alone in a test.
export const AXE_FRAGMENT_OFF = ['region', 'page-has-heading-one', 'landmark-one-main'] as const
