// How long the first plan takes to build, by the number of exams it analyses. Measured on
// 2 December 2026 (S61, api/eval/latency_eval.py): one analysis takes 20–35 seconds, and up
// to 3 run at once (S59, AI_PARALLEL_ANALYSES). Reading the files is negligible.
export const BUILD_TIME = [
  { fromExams: 7, minMinutes: 2, maxMinutes: 3 },
  { fromExams: 4, minMinutes: 1, maxMinutes: 2 },
  { fromExams: 0, minMinutes: 0, maxMinutes: 1 },
] as const;

export type BuildTime =
  { kind: "underMinute" } | { kind: "minutes"; min: number; max: number };

export function buildTime(exams: number): BuildTime {
  // The last row starts at 0 exams, so only a negative count finds nothing: it reads as no exam.
  const row = BUILD_TIME.find((r) => exams >= r.fromExams) ?? BUILD_TIME[2];
  return row.maxMinutes === 1
    ? { kind: "underMinute" }
    : { kind: "minutes", min: row.minMinutes, max: row.maxMinutes };
}
