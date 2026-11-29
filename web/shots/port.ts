// The port of the harness server, read by the runner and by vite.config.ts. SHOTS_PORT changes it; empty means 4258.
const raw = process.env.SHOTS_PORT
export const SHOTS_PORT = Number(raw === undefined || raw === '' ? 4258 : raw)
