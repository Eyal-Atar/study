// The command line of `npm run shots`.

export type Choice<T extends string> = T | 'both'

export interface ShotArgs {
  // Part of a scene id; '' shoots every scene.
  match: string
  viewport: Choice<'phone' | 'desktop'>
  build: boolean
  workers: number
  // Also a grey copy of each shot, for the hierarchy check.
  grey: boolean
  // S29 Task 5: walk each scene with Tab (keys.ts), or shoot it with text at 200% (zoom.ts), instead of the usual shots.
  keys: boolean
  zoom: boolean
}

export const USAGE = 'usage: npm run shots -- [--filter <text>] [--viewport phone|desktop|both] [--no-build] [--workers <n>] [--grey] [--keys | --zoom]'

function oneOf<T extends string>(flag: string, value: string, allowed: readonly T[]): T {
  if (!(allowed as readonly string[]).includes(value)) throw new Error(`${flag} must be ${allowed.join(', ')} (got "${value}")`)
  return value as T
}

export function parseArgs(argv: readonly string[]): ShotArgs {
  const args: ShotArgs = { match: '', viewport: 'both', build: true, workers: 4, grey: false, keys: false, zoom: false }
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i] ?? ''
    if (flag === '--no-build' || flag === '--grey' || flag === '--keys' || flag === '--zoom') {
      if (flag === '--grey') args.grey = true
      else if (flag === '--keys') args.keys = true
      else if (flag === '--zoom') args.zoom = true
      else args.build = false
      continue
    }
    const value = argv[i + 1]
    if (!['--filter', '--viewport', '--workers'].includes(flag)) throw new Error(`unknown option ${flag}`)
    if (value === undefined || value.startsWith('--')) throw new Error(`${flag} needs a value`)
    i++
    if (flag === '--filter') args.match = value
    else if (flag === '--viewport') args.viewport = oneOf(flag, value, ['phone', 'desktop', 'both'] as const)
    else {
      const workers = Number(value)
      if (!Number.isInteger(workers) || workers < 1) throw new Error(`--workers must be a whole number of 1 or more (got "${value}")`)
      args.workers = workers
    }
  }
  if (args.keys && args.zoom) throw new Error('--keys and --zoom are separate runs: give one of them')
  return args
}
