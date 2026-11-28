// The tier of the signed-in student (S40). Until billing exists (S20) everyone is on the free tier;
// a developer can try Pro locally by setting localStorage['archi.tier'] = 'pro'. useTier is the one
// place S20 replaces.
export type Tier = 'free' | 'pro'

export const DEV_TIER_KEY = 'archi.tier'

// dev is a parameter so the production behavior can be tested; in a real build Vite replaces
// import.meta.env.DEV with false and the branch is removed.
export function readTier(dev: boolean = import.meta.env.DEV): Tier {
  if (!dev) return 'free'
  try {
    return localStorage.getItem(DEV_TIER_KEY) === 'pro' ? 'pro' : 'free'
  } catch {
    return 'free'
  }
}

export function useTier(): Tier {
  return readTier()
}
