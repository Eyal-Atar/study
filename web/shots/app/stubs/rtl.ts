// Browser stand-in for @testing-library/react (shots/vite.config.ts aliases it): the fixtures import
// render(), but the harness never calls it.
export function render(): never {
  throw new Error('@testing-library/react is stubbed in the screenshot harness')
}
