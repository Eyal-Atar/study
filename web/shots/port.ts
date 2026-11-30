// The port of the harness server, read by the runner and by vite.config.ts. SHOTS_PORT changes it; empty means 4258.
// An invalid value only throws from shotsPort(): the runner calls it first and turns the error into exit code 2,
// while a plain import (vitest, vite.config.ts) never exits the process.
export function shotsPort(raw: string | undefined): number {
  const port = Number(raw === undefined || raw === '' ? 4258 : raw)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`SHOTS_PORT must be a whole port number from 1 to 65535 (got "${raw ?? ''}")`)
  }
  return port
}

export const SHOTS_PORT = ((): number => {
  try {
    return shotsPort(process.env.SHOTS_PORT)
  } catch {
    return Number.NaN
  }
})()
