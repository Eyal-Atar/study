// @vitest-environment node
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'
import type { PluginOption, UserConfig } from 'vite'
import config from './vite.config.ts'
import { SHOTS_PORT } from './port.ts'

const here = path.dirname(fileURLToPath(import.meta.url))
const web = path.dirname(here)

function pluginNames(plugins: PluginOption[] | undefined): string[] {
  return (plugins ?? []).flat(Infinity as 1).flatMap((p) => (p !== null && typeof p === 'object' && 'name' in p ? [p.name] : []))
}

const resolved: UserConfig = config

it('roots the harness in web/shots', () => {
  expect(resolved.root).toBe(here)
})

it('builds outside the product dist', () => {
  const outDir = path.resolve(web, resolved.build?.outDir ?? '')
  expect(outDir.startsWith(path.join(web, 'dist'))).toBe(false)
  expect(resolved.build?.emptyOutDir).toBe(true)
})

it('has no PWA plugin', () => {
  const names = pluginNames(resolved.plugins)
  expect(names.length).toBeGreaterThan(0)
  expect(names.filter((n) => n.startsWith('vite-plugin-pwa'))).toEqual([])
})

it('replaces vitest and Testing Library with the stubs', () => {
  const aliases = resolved.resolve?.alias
  if (!Array.isArray(aliases)) throw new Error('resolve.alias is not a list')
  const target = (name: string) => (aliases as { find: RegExp; replacement: string }[]).find((a) => a.find.test(name))?.replacement
  expect(target('vitest')).toBe(path.join(here, 'app/stubs/vitest.ts'))
  expect(target('@testing-library/react')).toBe(path.join(here, 'app/stubs/rtl.ts'))
  expect(target('vitest/config')).toBeUndefined()
})

it('previews on 127.0.0.1 at the harness port only', () => {
  expect(resolved.preview).toMatchObject({ host: '127.0.0.1', port: SHOTS_PORT, strictPort: true })
})

it('reads no env file', () => {
  const envDir = resolved.envDir
  if (typeof envDir !== 'string') throw new Error('envDir is not set')
  expect(fs.readdirSync(envDir).filter((f) => f.startsWith('.env'))).toEqual([])
})

it('lets the gallery of the new kit into this build', () => {
  expect(resolved.define).toEqual({ 'import.meta.env.VITE_GALLERY': '"1"' })
})
