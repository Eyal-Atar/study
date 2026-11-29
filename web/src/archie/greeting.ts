// Archi says hello once for each load of the app (S41): whoever shows the greeting reads this at
// its first render and marks it in an effect, so StrictMode's second render reads the same answer.
let greeted = false
export const hasGreeted = (): boolean => greeted
export const markGreeted = (): void => {
  greeted = true
}
// For tests.
export const resetGreeting = (): void => {
  greeted = false
}
