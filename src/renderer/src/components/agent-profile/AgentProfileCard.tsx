import { useTranslate } from '@/i18n/use-translate'
import type { AgentProfileCardModel } from '../../../../shared/agent-profile/agent-profile-card'
import { AgentProfileWeightLines } from '../automations/authoring/AutomationAgentProfileWeight'

function Section({
  title,
  children
}: {
  title: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <section className="space-y-1">
      <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
      <div className="space-y-0.5 text-[13px] break-words">{children}</div>
    </section>
  )
}

/** What a profile is for, brings, switches off, weighs and permits; every fact comes from the view model. */
export function AgentProfileCard({
  model,
  weightUnavailable
}: {
  model: AgentProfileCardModel
  weightUnavailable: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const { brings, switchesOff, permissions } = model
  const bringsKnown = brings.plugins !== null && brings.mcpServers !== null
  const bringsNothing =
    bringsKnown &&
    brings.plugins?.length === 0 &&
    brings.mcpServers?.length === 0 &&
    brings.pluginDirs === 0 &&
    brings.model === null &&
    !brings.hasAppendSystemPrompt
  const purpose =
    model.description ??
    (model.name === null
      ? t('agentProfile.startPicker.noProfileHint', 'Claude starts with your usual settings.')
      : t('agentProfile.card.purposeNone', 'No description yet.'))
  const permissionFacts =
    permissions.mode !== null ||
    permissions.allowedTools.length > 0 ||
    permissions.disallowedTools.length > 0
  const switchesOffKnown = switchesOff.plugins !== null && switchesOff.mcp !== null
  const nothingOff =
    switchesOffKnown &&
    switchesOff.plugins?.length === 0 &&
    switchesOff.mcp?.length === 0 &&
    switchesOff.tools.length === 0

  return (
    <div className="space-y-3">
      <h2 className="text-sm font-semibold break-words">
        {model.name ?? t('agentProfile.startPicker.noProfile', 'No profile')}
      </h2>
      <Section title={t('agentProfile.card.purpose', 'What it is for')}>
        <p>{purpose}</p>
      </Section>
      <Section title={t('agentProfile.card.brings', 'What it brings')}>
        {brings.plugins?.map((plugin) => (
          <p key={plugin.id} title={plugin.description}>
            {/* Why: i18next picks a plural form by `count` only, so each count is its own part. */}
            {t(
              'agentProfile.card.bringsPluginParts',
              '{{name}}: {{skills}}, {{agents}}, {{commands}}',
              {
                name: plugin.name,
                skills: t('agentProfile.card.skillCount', '{{count}} skills', {
                  count: plugin.skills,
                  defaultValue_one: '{{count}} skill'
                }),
                agents: t('agentProfile.card.agentCount', '{{count}} agents', {
                  count: plugin.agents,
                  defaultValue_one: '{{count}} agent'
                }),
                commands: t('agentProfile.card.commandCount', '{{count}} commands', {
                  count: plugin.commands,
                  defaultValue_one: '{{count}} command'
                })
              }
            )}
          </p>
        ))}
        {brings.mcpServers?.map((name) => (
          <p key={name}>{t('agentProfile.card.bringsMcp', 'MCP server {{name}}', { name })}</p>
        ))}
        {brings.pluginDirs > 0 ? (
          <p>
            {t(
              'agentProfile.card.bringsPluginDirs',
              '{{count}} extra plugin folders (not measured)',
              {
                count: brings.pluginDirs,
                defaultValue_one: '{{count}} extra plugin folder (not measured)'
              }
            )}
          </p>
        ) : null}
        {brings.model ? (
          <p>{t('agentProfile.card.bringsModel', 'Model {{model}}', { model: brings.model })}</p>
        ) : null}
        {brings.hasAppendSystemPrompt ? (
          <p>{t('agentProfile.card.bringsSystemPrompt', 'Adds to the system prompt')}</p>
        ) : null}
        {bringsNothing ? (
          <p className="text-muted-foreground">
            {t('agentProfile.card.bringsNothing', "Nothing beyond Claude's defaults.")}
          </p>
        ) : null}
      </Section>
      <Section title={t('agentProfile.card.switchesOff', 'What it switches off')}>
        {!switchesOffKnown ? (
          <p className="text-muted-foreground">
            {t('agentProfile.card.switchesOffUnknown', 'Not known until the plugin list loads.')}
          </p>
        ) : null}
        {switchesOff.plugins?.length ? (
          <p>
            {t('agentProfile.card.switchesOffPlugins', 'Plugins off: {{plugins}}', {
              plugins: switchesOff.plugins.join(', ')
            })}
          </p>
        ) : null}
        {switchesOff.mcp?.length ? (
          <p>
            {t(
              'agentProfile.card.switchesOffStrictMcp',
              'Only its own MCP servers load; off: {{servers}}',
              { servers: switchesOff.mcp.join(', ') }
            )}
          </p>
        ) : null}
        {switchesOff.tools.length > 0 ? (
          <p>
            {t('agentProfile.card.switchesOffTools', 'Tools off: {{tools}}', {
              tools: switchesOff.tools.join(', ')
            })}
          </p>
        ) : null}
        {nothingOff ? (
          <p className="text-muted-foreground">
            {t('agentProfile.card.switchesOffNothing', 'Nothing.')}
          </p>
        ) : null}
      </Section>
      <Section title={t('agentProfile.card.weight', 'Context weight')}>
        <AgentProfileWeightLines weight={model.weight} unavailable={weightUnavailable} />
      </Section>
      <Section title={t('agentProfile.card.permissions', 'Permissions')}>
        {permissions.mode !== null ? (
          <p>
            {t('agentProfile.card.permissionMode', 'Mode: {{mode}}', { mode: permissions.mode })}
          </p>
        ) : null}
        {permissions.allowedTools.length > 0 ? (
          <p>
            {t('agentProfile.card.allowedTools', 'Allowed without asking: {{tools}}', {
              tools: permissions.allowedTools.join(', ')
            })}
          </p>
        ) : null}
        {permissions.disallowedTools.length > 0 ? (
          <p>
            {t('agentProfile.card.disallowedTools', 'Blocked: {{tools}}', {
              tools: permissions.disallowedTools.join(', ')
            })}
          </p>
        ) : null}
        {!permissionFacts && !permissions.note ? (
          <p className="text-muted-foreground">
            {t('agentProfile.card.permissionsDefault', "Claude's default permissions.")}
          </p>
        ) : null}
        {permissions.note ? (
          <p className="text-muted-foreground">
            {t('agentProfile.card.permissionsNote', 'Profile says: {{text}}', {
              text: permissions.note
            })}
          </p>
        ) : null}
      </Section>
      {model.unknownPlugins.length > 0 ? (
        <p className="text-[13px] break-words text-status-warning-text">
          {t('agentProfile.card.unknownPlugins', 'Not installed: {{plugins}}', {
            plugins: model.unknownPlugins.join(', ')
          })}
        </p>
      ) : null}
    </div>
  )
}
