// How long the first plan usually takes to build, by the number of files the student gave (every
// exam's files that did not fail to read). The file count is what the browser knows without the
// server, and reading and analysing the files is the long part of the job.
// These ranges are an estimate (S58, 30.11.2026), not a measurement: S59, or real timings of
// generate_plan, replaces them here, in one place.
export const BUILD_MINUTES = [
  { fromFiles: 6, min: 5, max: 10 },
  { fromFiles: 3, min: 3, max: 6 },
  { fromFiles: 1, min: 2, max: 4 },
  { fromFiles: 0, min: 1, max: 2 },
] as const

export interface BuildRange {
  min: number
  max: number
}

export function buildMinutes(files: number): BuildRange {
  // The last row starts at 0 files, so only a negative count finds nothing: it reads as no file.
  const row = BUILD_MINUTES.find((r) => files >= r.fromFiles) ?? BUILD_MINUTES[3]
  return { min: row.min, max: row.max }
}
