// The port of the harness server, read by the runner and by vite.config.ts. SHOTS_PORT changes it; empty means 4258.
const raw = process.env.SHOTS_PORT
export const SHOTS_PORT = Number(raw === undefined || raw === '' ? 4258 : raw)
if (!Number.isInteger(SHOTS_PORT) || SHOTS_PORT < 1 || SHOTS_PORT > 65535) {
  console.error(`SHOTS_PORT must be a whole port number from 1 to 65535 (got "${raw ?? ''}")`)
  process.exit(2)
}
