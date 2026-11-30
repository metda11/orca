/** A ticket answers "am I still the newest?"; `settle` says its request is over. */
export type GateTicket = (() => boolean) & { settle(): void }

/** Hands out tickets; only the newest ticket may apply its answer, so a slow reply cannot overwrite a newer one. */
export type LatestGate = {
  begin(): GateTicket
  /** True while the newest ticket's request has not settled, so a poller can skip its tick. */
  busy(): boolean
}

export function createLatestGate(): LatestGate {
  let latest = 0
  let settled = true
  return {
    begin() {
      latest += 1
      settled = false
      const number = latest
      const ticket = (() => number === latest) as GateTicket
      ticket.settle = () => {
        if (number === latest) {
          settled = true
        }
      }
      return ticket
    },
    busy: () => !settled
  }
}
