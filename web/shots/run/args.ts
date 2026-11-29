// The command line of `npm run shots`.

export type Choice<T extends string> = T | 'both'

export interface ShotArgs {
  // Part of a scene id; '' shoots every scene.
  match: string
  theme: Choice<'day' | 'dusk'>
  viewport: Choice<'phone' | 'desktop'>
  build: boolean
  workers: number
  // Also a grey copy of each shot, for the hierarchy check.
  grey: boolean
}

export const USAGE = 'usage: npm run shots -- [--filter <text>] [--theme day|dusk|both] [--viewport phone|desktop|both] [--no-build] [--workers <n>] [--grey]'

function oneOf<T extends string>(flag: string, value: string, allowed: readonly T[]): T {
  if (!(allowed as readonly string[]).includes(value)) throw new Error(`${flag} must be ${allowed.join(', ')} (got "${value}")`)
  return value as T
}

export function parseArgs(argv: readonly string[]): ShotArgs {
  const args: ShotArgs = { match: '', theme: 'both', viewport: 'both', build: true, workers: 4, grey: false }
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i] ?? ''
    if (flag === '--no-build' || flag === '--grey') {
      if (flag === '--grey') args.grey = true
      else args.build = false
      continue
    }
    const value = argv[i + 1]
    if (!['--filter', '--theme', '--viewport', '--workers'].includes(flag)) throw new Error(`unknown option ${flag}`)
    if (value === undefined || value.startsWith('--')) throw new Error(`${flag} needs a value`)
    i++
    if (flag === '--filter') args.match = value
    else if (flag === '--theme') args.theme = oneOf(flag, value, ['day', 'dusk', 'both'] as const)
    else if (flag === '--viewport') args.viewport = oneOf(flag, value, ['phone', 'desktop', 'both'] as const)
    else {
      const workers = Number(value)
      if (!Number.isInteger(workers) || workers < 1) throw new Error(`--workers must be a whole number of 1 or more (got "${value}")`)
      args.workers = workers
    }
  }
  return args
}
