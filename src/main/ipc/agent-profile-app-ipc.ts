// Fork: the app:* IPC handlers of the agent profile picker, kept out of app.ts (an upstream file).
import { app, ipcMain } from 'electron'
import { answerAgentProfilePreflightIpc } from '../claude/agent-profile/agent-profile-preflight-request'
import {
  loadAgentProfileCatalog,
  resetDefaultAgentProfile
} from '../claude/agent-profile/agent-profile-catalog-service'
import {
  agentProfileSeedDirIn,
  setAgentProfileSeedDir
} from '../claude/agent-profile/agent-profile-seed-templates'
import { readProfilePaneBindings } from '../claude-usage/loadout/profile-run-registry'
import type { Store } from '../persistence/loading-store/store'
import { isFullTrustUIRenderer } from './ui'

export function registerAgentProfileAppHandlers(store: Store): void {
  setAgentProfileSeedDir(agentProfileSeedDirIn(app.getPath('userData')))
  ipcMain.handle('app:getAgentProfileRoot', (): string => app.getPath('userData'))
  ipcMain.handle('app:preflightAgentProfile', (event, request: unknown) =>
    answerAgentProfilePreflightIpc(event, request, store.getSettings())
  )

  ipcMain.handle('app:getAgentProfileCatalog', async (event) => {
    if (!isFullTrustUIRenderer(event.sender)) {
      throw new Error('Access denied: unauthorized sender')
    }
    return loadAgentProfileCatalog(store)
  })

  ipcMain.handle('app:getAgentProfilePaneBindings', async (event) => {
    if (!isFullTrustUIRenderer(event.sender)) {
      throw new Error('Access denied: unauthorized sender')
    }
    return readProfilePaneBindings(app.getPath('userData'))
  })

  ipcMain.handle('app:resetDefaultAgentProfile', async (event, id: unknown) => {
    if (!isFullTrustUIRenderer(event.sender)) {
      throw new Error('Access denied: unauthorized sender')
    }
    if (typeof id !== 'string') {
      return { ok: false, reason: 'unknown_default' }
    }
    return resetDefaultAgentProfile(store, id)
  })
}
