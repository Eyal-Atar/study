import { QueryClient } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { StrictMode } from 'react'
import { describe, expect, it } from 'vitest'
import { AppProviders } from '../app/AppProviders'
import { en } from '../i18n/en'
import { COMPLETED_AT, examFixture, meFixture } from '../test/onboardingFixtures'
import type { Material } from '../onboarding/types'
import { createFakeApi, type ApiCall, type FakeApi } from '../test/fakeApi'
import { createFakeAuth, fakeSession } from '../test/fakeAuth'
import { createFakeStorage } from '../test/fakeStorage'
import { ToastRegion } from '../ui/toast'
import { MaterialsSection } from './MaterialsSection'
import { taskItem } from '../test/analysisFixtures'

const t = en.exam.materials
const kinds = en.onboardingMaterials.kinds
const POLL = { timeout: 4000 }

function material(overrides: Partial<Material> = {}): Material {
  return {
    id: 'm1',
    exam_id: 'e1',
    filename: 'מבחן 2024.pdf',
    kind: 'past_exam',
    mime: 'application/pdf',
    size_bytes: 1000,
    page_count: 3,
    scanned_pages: 0,
    ingest_status: 'ready',
    ingest_error: null,
    warnings: [],
    created_at: '2026-11-16T08:00:00Z',
    ingested_at: '2026-11-16T08:01:00Z',
    ...overrides,
  }
}

function server({ aiTasks, materials = () => [material()] }: { aiTasks: boolean; materials?: () => Material[] }) {
  const state = { kind: 'past_exam' as Material['kind'] }
  const fake = createFakeApi()
    .on('GET /me', meFixture({ onboarding_completed_at: COMPLETED_AT }))
    .on('GET /exams', [examFixture()])
    .on('GET /exams/e1/tasks', aiTasks ? [taskItem()] : [])
    .on('GET /exams/e1/materials', () => materials().map((m) => (m.id === 'm1' ? { ...m, kind: state.kind } : m)))
    .on('PATCH /materials/m1', (call: ApiCall) => {
      state.kind = (call.body as { kind: Material['kind'] }).kind
      return material({ kind: state.kind })
    })
  return fake
}

function setup(fake: FakeApi) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const auth = createFakeAuth(fakeSession({ id: 'user-a' }))
  const view = render(
    <StrictMode>
      <AppProviders auth={auth.client} api={fake.api} storage={createFakeStorage().client} queryClient={queryClient}>
        <MaterialsSection examId="e1" />
        <ToastRegion />
      </AppProviders>
    </StrictMode>,
  )
  return { user: userEvent.setup(), unmount: view.unmount }
}

const sectionButton = () => screen.findByRole('button', { name: new RegExp(`^${t.title}`) })

// The materials are open from the start (S34): this waits for the files to be listed.
async function openSection() {
  await screen.findByText(t.count(1))
  expect(await sectionButton()).toHaveAttribute('aria-expanded', 'true')
}

async function chooseKind(user: ReturnType<typeof userEvent.setup>, label: string) {
  await user.click(await screen.findByRole('button', { name: new RegExp(t.kindLabel('מבחן 2024.pdf')) }))
  await user.click(await screen.findByRole('option', { name: label }))
}

describe('MaterialsSection', () => {
  it('lists the exam files under its heading, with each file kind', async () => {
    setup(server({ aiTasks: false }))
    // The heading is the button of the section, with the number of files as its summary.
    expect(await screen.findByRole('heading', { level: 2, name: new RegExp(`^${t.title}`) })).toBeInTheDocument()
    expect(await screen.findByText(t.count(1))).toBeInTheDocument()
    // The name without its extension; the type is in the subtitle, where the kind's text would be.
    const row = (await screen.findByText('מבחן 2024')).closest('li')
    if (row === null) throw new Error('no row')
    expect(await within(row).findByRole('button', { name: new RegExp(t.kindLabel('מבחן 2024.pdf')) })).toHaveTextContent(
      kinds.past_exam,
    )
    expect(within(row).getByText('PDF.')).toBeInTheDocument()
    expect(within(row).getByRole('button', { name: en.onboardingMaterials.deleteNamed('מבחן 2024.pdf') })).toBeInTheDocument()
    // The section has the only heading: the list inside brings none of its own.
    expect(screen.getAllByRole('heading')).toHaveLength(1)
  })

  // S58 X2: the name has the whole width of the row; the status and the kind are a second line, and
  // a note (a warning) is under both, as wide as the row.
  it('a file row is two lines: the name with the delete button, then the status with the kind, and its note under both', async () => {
    setup(server({ aiTasks: false, materials: () => [material({ warnings: ['pages_truncated'] })] }))
    const name = await screen.findByText('מבחן 2024')
    const row = name.closest('li')
    if (row === null) throw new Error('no row')
    const kind = await within(row).findByRole('button', { name: new RegExp(t.kindLabel('מבחן 2024.pdf')) })
    const nameRow = row.querySelector('[data-part="name-row"]')
    const metaRow = row.querySelector('[data-part="meta-row"]')
    expect(nameRow).toContainElement(name)
    expect(nameRow).toContainElement(within(row).getByRole('button', { name: en.onboardingMaterials.deleteNamed('מבחן 2024.pdf') }))
    expect(nameRow).not.toContainElement(kind)
    expect(metaRow).toContainElement(kind)
    expect(metaRow).toHaveTextContent('PDF.')
    expect(name).toHaveClass('user-text-truncate')
    const note = within(row).getByText(en.codes.pages_truncated)
    expect(nameRow).not.toContainElement(note)
    expect(metaRow).not.toContainElement(note)
    // After both rows in the order of the page, and not inside either.
    expect(metaRow?.compareDocumentPosition(note) ?? 0).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  // Fix round 1: the two lines are for a phone. From md the row is one line again (jsdom has no
  // media queries, so the classes are checked): the name row gives its parts to the line, and the
  // delete button goes last, after the status and the kind.
  it('from md the file row is one line, with the delete button last', async () => {
    setup(server({ aiTasks: false }))
    const row = (await screen.findByText('מבחן 2024')).closest('li')
    if (row === null) throw new Error('no row')
    const nameRow = row.querySelector('[data-part="name-row"]')
    expect(nameRow).toHaveClass('md:contents')
    expect(nameRow?.parentElement).toHaveClass('flex-col', 'md:flex-row')
    const remove = within(row).getByRole('button', { name: en.onboardingMaterials.deleteNamed('מבחן 2024.pdf') })
    expect(remove.parentElement).toHaveClass('md:order-last')
    // The meta row gives its two parts to the line as well, in fixed columns: 7rem for the status and
    // 11rem for the select, so they line up from row to row.
    const meta = row.querySelector('[data-part="meta-row"]')
    expect(meta).toHaveClass('md:contents')
    expect(meta?.children[0]).toHaveClass('md:w-28', 'md:flex-none')
    expect(meta?.children[1]).toHaveClass('md:w-44')
  })

  it('is open for every exam, analyzed or not, with the files and their number in view', async () => {
    const first = setup(server({ aiTasks: false }))
    expect(await sectionButton()).toHaveAttribute('aria-expanded', 'true')
    first.unmount()

    setup(server({ aiTasks: true }))
    await screen.findByText(t.count(1))
    expect(await sectionButton()).toHaveAttribute('aria-expanded', 'true')
    expect(await screen.findByRole('button', { name: new RegExp(t.kindLabel('מבחן 2024.pdf')) })).toBeInTheDocument()
  })

  it('remembers what the user chose: a section they closed stays closed', async () => {
    const { user } = setup(server({ aiTasks: false }))
    const button = await sectionButton()
    await waitFor(() => {
      expect(button).toHaveAttribute('aria-expanded', 'true')
    })
    await user.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'false')
  })

  it('says how many files there are: none, one, several', () => {
    expect(t.count(0)).toBe('No files')
    expect(t.count(1)).toBe('1 file')
    expect(t.count(3)).toBe('3 files')
  })

  it('a kind change sends PATCH, shows the new kind, and hints at a reanalysis when the exam has AI tasks', async () => {
    const fake = server({ aiTasks: true })
    const { user } = setup(fake)
    await openSection()
    await chooseKind(user, kinds.summary)

    await waitFor(() => {
      expect(fake.calls('PATCH', '/materials/m1').map((c) => c.body)).toEqual([{ kind: 'summary' }])
    })
    expect(await screen.findByRole('status')).toHaveTextContent(t.reanalyzeHint)
    expect(screen.getByRole('button', { name: new RegExp(t.kindLabel('מבחן 2024.pdf')) })).toHaveTextContent(
      kinds.summary,
    )
    // Review Focus 3: the hint is outside the section, so closing the section does not hide it.
    await user.click(await sectionButton())
    expect(await sectionButton()).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('status')).toBeVisible()
  })

  it('without AI tasks a kind change needs no hint: the build button covers it', async () => {
    const fake = server({ aiTasks: false })
    const { user } = setup(fake)
    await chooseKind(user, kinds.solution)
    await waitFor(() => {
      expect(fake.calls('PATCH', '/materials/m1')).toHaveLength(1)
    })
    expect(await screen.findByText(t.kindSaved)).toBeInTheDocument()
    expect(screen.queryByText(t.reanalyzeHint)).not.toBeInTheDocument()
  })

  it('a new file that becomes ready hints at a reanalysis when the exam has AI tasks', async () => {
    const file = { ready: false }
    const fake = server({
      aiTasks: true,
      materials: () => [material({ ingest_status: file.ready ? 'ready' : 'processing' })],
    })
    setup(fake)
    await openSection()
    expect(await screen.findByText(en.onboardingMaterials.processing)).toBeInTheDocument()
    expect(screen.queryByText(t.reanalyzeHint)).not.toBeInTheDocument()
    file.ready = true
    expect(await screen.findByText(t.reanalyzeHint, {}, POLL)).toBeInTheDocument()
  })
})
