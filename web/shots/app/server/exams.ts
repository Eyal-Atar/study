import type { ExamTask } from '../../../src/exam/types'
import type { Exam } from '../../../src/onboarding/types'
import type { FakeApi } from '../../../src/test/fakeApi'

// Four exams of the semester, nearest first by date (the screen sorts them itself). Hebrew names, like
// the prototype's: user content, which checks the BiDi isolation.
export const EXAMS: Exam[] = [
  exam({ id: 'e2', name: 'אלגוריתמים', exam_date: '2026-12-15', difficulty: 4, color_index: 1 }),
  exam({ id: 'e1', name: 'הסתברות', exam_date: '2026-12-02', difficulty: 3, color_index: 0 }),
  exam({ id: 'e3', name: 'שפת C', exam_date: '2027-01-12', difficulty: 3, color_index: 2 }),
  exam({ id: 'e4', name: 'פיתוח משחקים (Unity)', exam_date: '2027-01-28', difficulty: 2, color_index: 3 }),
]

function exam(overrides: Pick<Exam, 'id' | 'name' | 'exam_date' | 'difficulty' | 'color_index'>): Exam {
  return { created_at: '2026-11-16T08:00:00Z', sitting: 1, state: 'active', closed_at: null, first_exam_date: null, first_grade: null, ...overrides }
}

function task(examId: string, n: number, title: string, minutes: number, status: ExamTask['status']): ExamTask {
  return {
    id: `${examId}-t${String(n)}`,
    exam_id: examId,
    title,
    kind: 'learn',
    estimated_minutes: minutes,
    focus: 5,
    depends_on_task_id: null,
    status,
    source: 'ai',
    created_at: '2026-11-16T08:00:00Z',
    topic_id: null,
    material_id: null,
    position: n,
    reason: null,
  }
}

// Each exam's tasks: their done minutes give the progress bar on the list.
export const TASKS: Record<string, ExamTask[]> = {
  e1: [
    task('e1', 1, 'מרחב הסתברות', 60, 'done'),
    task('e1', 2, 'הסתברות מותנית', 90, 'done'),
    task('e1', 3, 'משתנים מקריים', 120, 'todo'),
    task('e1', 4, 'תוחלת ושונות', 90, 'todo'),
  ],
  e2: [task('e2', 1, 'מיון וחיפוש', 90, 'done'), task('e2', 2, 'גרפים', 120, 'todo'), task('e2', 3, 'תכנון דינמי', 120, 'todo')],
  e3: [task('e3', 1, 'מצביעים', 60, 'todo'), task('e3', 2, 'הקצאת זיכרון', 60, 'todo')],
  e4: [],
}

// GET /exams and what the /exams screen reads besides it.
export function examsRoutes(fake: FakeApi): void {
  fake.on('GET /exams', EXAMS)
  fake.on({ method: 'GET', path: /^\/exams\/[^/]+\/tasks$/ }, (call: { path: string }) => TASKS[call.path.split('/')[2] ?? ''] ?? [])
}
