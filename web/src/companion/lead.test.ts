import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import { planKey, reviewKey, todayKey } from '../board/api'
import type { Block, Plan, Review, Today } from '../board/types'
import { makeBlock } from '../test/boardFixtures'
import { LEAD_FRESH_MS, pickLead, readLead } from './lead'

const done = [makeBlock({ state: 'done' })]
const skipped = [makeBlock({ state: 'skipped' }), makeBlock({ state: 'skipped' })]
const base = { readOnly: false, reviewCount: undefined, unplacedCount: undefined, todayBlocks: undefined }

describe('pickLead', () => {
  it('orders review, report, day', () => {
    expect(pickLead({ ...base, reviewCount: 2, unplacedCount: 1, todayBlocks: done })).toEqual({ kind: 'review', count: 2 })
    expect(pickLead({ ...base, reviewCount: 0, unplacedCount: 3, todayBlocks: done })).toEqual({ kind: 'report', count: 3 })
    expect(pickLead({ ...base, reviewCount: 0, unplacedCount: 0, todayBlocks: done })).toEqual({ kind: 'day' })
  })
  it('readOnly leaves only the day', () => {
    expect(pickLead({ ...base, readOnly: true, reviewCount: 2, unplacedCount: 1, todayBlocks: done })).toEqual({ kind: 'day' })
    expect(pickLead({ ...base, readOnly: true, reviewCount: 2, unplacedCount: 1 })).toBeNull()
  })
  it('a day of only skipped blocks is null', () => {
    expect(pickLead({ ...base, todayBlocks: skipped })).toBeNull()
  })
  it('no blocks is null', () => {
    expect(pickLead({ ...base, todayBlocks: [] })).toBeNull()
  })
  it('an unfinished day is null', () => {
    expect(pickLead({ ...base, todayBlocks: [...done, makeBlock({ state: 'upcoming' })] })).toBeNull()
  })
  it('all undefined is null', () => {
    expect(pickLead(base)).toBeNull()
  })
})

describe('readLead', () => {
  // 1970-01-01, 02:46:40 in UTC: the day began 2 hours and 46 minutes ago.
  const NOW = 10_000_000
  const TZ = 'UTC'
  const MINUTE = 60_000
  const review = (n: number): Review => ({ blocks: Array.from({ length: n }, () => makeBlock({ status: 'planned' })) })
  const plan = (n: number) => ({ unplaced: Array.from({ length: n }, () => ({})), blocks: [] as Block[] }) as unknown as Plan
  const today = (blocks: Block[]) => ({ blocks }) as unknown as Today

  it('counts fresh data', () => {
    const qc = new QueryClient()
    qc.setQueryData(reviewKey('u'), review(2), { updatedAt: NOW - 1000 })
    expect(readLead(qc, 'u', false, NOW, TZ)).toEqual({ kind: 'review', count: 2 })
    expect(qc.isFetching()).toBe(0)
  })
  it('counts only planned blocks of the review', () => {
    const qc = new QueryClient()
    qc.setQueryData(reviewKey('u'), { blocks: [makeBlock({ status: 'planned' }), makeBlock({ status: 'done' })] }, { updatedAt: NOW })
    expect(readLead(qc, 'u', false, NOW, TZ)).toEqual({ kind: 'review', count: 1 })
  })
  it('reads the report and the day', () => {
    const qc = new QueryClient()
    qc.setQueryData(planKey('u'), plan(1), { updatedAt: NOW })
    expect(readLead(qc, 'u', false, NOW, TZ)).toEqual({ kind: 'report', count: 1 })
    const qc2 = new QueryClient()
    qc2.setQueryData(todayKey('u'), today(done), { updatedAt: NOW })
    expect(readLead(qc2, 'u', false, NOW, TZ)).toEqual({ kind: 'day' })
  })

  // S29 decision 11: a review that waits does not stop waiting after five minutes. What is left
  // from earlier, and what did not fit, stay true for the whole day they were read on.
  it('a review read 20 minutes ago, the same day, is still his first word', () => {
    const qc = new QueryClient()
    qc.setQueryData(reviewKey('u'), review(2), { updatedAt: NOW - 20 * MINUTE })
    expect(readLead(qc, 'u', false, NOW, TZ)).toEqual({ kind: 'review', count: 2 })
  })
  it('a plan read 20 minutes ago, the same day, still gives the report', () => {
    const qc = new QueryClient()
    qc.setQueryData(planKey('u'), plan(3), { updatedAt: NOW - 20 * MINUTE })
    expect(readLead(qc, 'u', false, NOW, TZ)).toEqual({ kind: 'report', count: 3 })
  })
  it('a review or a plan read yesterday is not trusted', () => {
    const qc = new QueryClient()
    qc.setQueryData(reviewKey('u'), review(2), { updatedAt: NOW - 180 * MINUTE })
    qc.setQueryData(planKey('u'), plan(1), { updatedAt: NOW - 180 * MINUTE })
    expect(readLead(qc, 'u', false, NOW, TZ)).toBeNull()
  })
  // A task skipped or an exam deleted away from the calendar only invalidates the review and the plan
  // (nothing refetches while no screen watches them), so the cached answer may already be resolved.
  it('an invalidated review or plan is not trusted, even the same day', async () => {
    const qc = new QueryClient()
    qc.setQueryData(reviewKey('u'), review(2), { updatedAt: NOW - MINUTE })
    qc.setQueryData(planKey('u'), plan(1), { updatedAt: NOW - MINUTE })
    await qc.invalidateQueries({ queryKey: reviewKey('u') })
    await qc.invalidateQueries({ queryKey: planKey('u') })
    expect(readLead(qc, 'u', false, NOW, TZ)).toBeNull()
  })
  it('the day is the one of the profile’s clock, not of the device or of UTC', () => {
    // 21:50 and 22:10 in UTC are one day there, and 23:50 and 00:10 in Jerusalem (UTC+2 in November).
    const before = Date.parse('2026-11-24T21:50:00Z')
    const after = Date.parse('2026-11-24T22:10:00Z')
    const qc = new QueryClient()
    qc.setQueryData(reviewKey('u'), review(2), { updatedAt: before })
    expect(readLead(qc, 'u', false, after, 'UTC')).toEqual({ kind: 'review', count: 2 })
    expect(readLead(qc, 'u', false, after, 'Asia/Jerusalem')).toBeNull()
  })

  // Today's blocks change by the minute (a block is marked done on another screen), so the summary
  // of the day keeps the short window.
  it('a finished day read 6 minutes ago is not his first word', () => {
    const qc = new QueryClient()
    qc.setQueryData(todayKey('u'), today(done), { updatedAt: NOW - 6 * MINUTE })
    expect(readLead(qc, 'u', false, NOW, TZ)).not.toEqual({ kind: 'day' })
    expect(readLead(qc, 'u', false, NOW, TZ)).toBeNull()
  })
  it('a finished day exactly LEAD_FRESH_MS old is still fresh; a millisecond older is not', () => {
    expect(LEAD_FRESH_MS).toBe(300_000)
    const edge = new QueryClient()
    edge.setQueryData(todayKey('u'), today(done), { updatedAt: NOW - 300_000 })
    expect(readLead(edge, 'u', false, NOW, TZ)).toEqual({ kind: 'day' })
    const past = new QueryClient()
    past.setQueryData(todayKey('u'), today(done), { updatedAt: NOW - 300_001 })
    expect(readLead(past, 'u', false, NOW, TZ)).toBeNull()
  })
  it('is null for an empty cache and for no user', () => {
    expect(readLead(new QueryClient(), 'u', false, NOW, TZ)).toBeNull()
    const qc = new QueryClient()
    qc.setQueryData(reviewKey(null), review(2), { updatedAt: NOW })
    expect(readLead(qc, null, false, NOW, TZ)).toBeNull()
  })
})
