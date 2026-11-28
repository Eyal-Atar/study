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
  const NOW = 10_000_000
  const review = (n: number): Review => ({ blocks: Array.from({ length: n }, () => makeBlock({ status: 'planned' })) })
  const plan = (n: number) => ({ unplaced: Array.from({ length: n }, () => ({})), blocks: [] as Block[] }) as unknown as Plan
  const today = (blocks: Block[]) => ({ blocks }) as unknown as Today

  it('counts fresh data', () => {
    const qc = new QueryClient()
    qc.setQueryData(reviewKey('u'), review(2), { updatedAt: NOW - 1000 })
    expect(readLead(qc, 'u', false, NOW)).toEqual({ kind: 'review', count: 2 })
    expect(qc.isFetching()).toBe(0)
  })
  it('counts only planned blocks of the review', () => {
    const qc = new QueryClient()
    qc.setQueryData(reviewKey('u'), { blocks: [makeBlock({ status: 'planned' }), makeBlock({ status: 'done' })] }, { updatedAt: NOW })
    expect(readLead(qc, 'u', false, NOW)).toEqual({ kind: 'review', count: 1 })
  })
  it('reads the report and the day', () => {
    const qc = new QueryClient()
    qc.setQueryData(planKey('u'), plan(1), { updatedAt: NOW })
    expect(readLead(qc, 'u', false, NOW)).toEqual({ kind: 'report', count: 1 })
    const qc2 = new QueryClient()
    qc2.setQueryData(todayKey('u'), today(done), { updatedAt: NOW })
    expect(readLead(qc2, 'u', false, NOW)).toEqual({ kind: 'day' })
  })
  it('ignores data older than the fresh window', () => {
    const qc = new QueryClient()
    qc.setQueryData(reviewKey('u'), review(2), { updatedAt: NOW - LEAD_FRESH_MS - 60_000 })
    expect(readLead(qc, 'u', false, NOW)).toBeNull()
  })
  it('data exactly LEAD_FRESH_MS old is still fresh; a millisecond older is not', () => {
    expect(LEAD_FRESH_MS).toBe(300_000)
    const edge = new QueryClient()
    edge.setQueryData(reviewKey('u'), review(2), { updatedAt: NOW - 300_000 })
    expect(readLead(edge, 'u', false, NOW)).toEqual({ kind: 'review', count: 2 })
    const past = new QueryClient()
    past.setQueryData(reviewKey('u'), review(2), { updatedAt: NOW - 300_001 })
    expect(readLead(past, 'u', false, NOW)).toBeNull()
  })
  it('is null for an empty cache and for no user', () => {
    expect(readLead(new QueryClient(), 'u', false, NOW)).toBeNull()
    const qc = new QueryClient()
    qc.setQueryData(reviewKey(null), review(2), { updatedAt: NOW })
    expect(readLead(qc, null, false, NOW)).toBeNull()
  })
})
