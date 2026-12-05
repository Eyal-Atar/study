// Throws the error again outside the code that caught it, so a broken callback does not break the
// action around it and still reaches the console and the error reporting.
export function rethrowLater(error: unknown): void {
  setTimeout(() => {
    throw error
  }, 0)
}
