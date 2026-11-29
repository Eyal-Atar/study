// Browser stand-in for vitest (shots/vite.config.ts aliases it): the test fakes only call vi.fn(impl).
// This folder is also the harness's envDir, so it holds no .env file.
type Fn = (...args: never[]) => unknown

export const vi = {
  fn: <F extends Fn>(impl?: F): F => impl ?? ((() => undefined) as unknown as F),
}

export type Mock<F extends Fn = Fn> = F
