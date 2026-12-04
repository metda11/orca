// Fork (#105): a cold Vite dependency scan and Tailwind's source scan can block the fixture server's event
// loop for minutes on Windows (measured: about ten), so the server gets a long ready budget and waiting
// clients outlast it by one blocked stretch (measured up to six minutes).
export const SERVER_READY_BUDGET_MS = 20 * 60_000
export const SERVER_START_TIMEOUT_MS = SERVER_READY_BUDGET_MS + 10 * 60_000
