/** Hands out tickets; only the newest ticket may apply its answer, so a slow reply cannot overwrite a newer one. */
export type LatestGate = {
  begin(): () => boolean
}

export function createLatestGate(): LatestGate {
  let latest = 0
  return {
    begin() {
      latest += 1
      const ticket = latest
      return () => ticket === latest
    }
  }
}
