// Evidence for #82 only (lives on the evidence branch): the editor's weight section as the host draws it,
// old tree (KeyValue) against the new one (WeightLine), with the numbers from the live probe in #69.
import { defineFixture } from '../../../component-fixtures/component-fixture'
import type { PluginDeclarativeNode } from '../../../../../shared/plugins/declarative/plugin-declarative-catalog'
import { PluginDeclarativeView } from './PluginDeclarativeView'

const node = (type: string, props: object, ...children: (PluginDeclarativeNode | string)[]) =>
  ({ type, props, children }) as unknown as PluginDeclarativeNode

const MEASURED = 'Measured (plugins)'
const ESTIMATED = 'Estimated (MCP, about 3,000 per server)'

const line = (label: string, value: string, strong = false) =>
  node(
    'Box',
    { direction: 'row', justify: 'between', align: 'start', gap: 'sm' },
    node(
      'Box',
      { grow: true, shrink: true },
      node('Text', { weight: strong ? 'semibold' : 'regular', muted: !strong }, label)
    ),
    node('Box', { shrink: false }, node('Text', { weight: strong ? 'semibold' : 'regular' }, value))
  )

const before = node(
  'Stack',
  { gap: 'sm' },
  node('Heading', { level: 2 }, 'Before (KeyValue)'),
  node('Progress', { label: 'Total weight', value: 40 }),
  node(
    'Row',
    { justify: 'between', align: 'center' },
    node('Text', { weight: 'semibold' }, 'Total weight'),
    node('Text', { weight: 'semibold' }, '24,637')
  ),
  node('KeyValue', {
    items: [
      { label: MEASURED, value: '637' },
      { label: ESTIMATED, value: '24,000' }
    ]
  })
)

const after = node(
  'Stack',
  { gap: 'sm' },
  node('Heading', { level: 2 }, 'After (WeightLine)'),
  node('Progress', { label: 'Total weight', value: 40 }),
  line('Total weight', '24,637', true),
  line(MEASURED, '637'),
  line(ESTIMATED, '24,000'),
  node('Text', { size: 'xs', muted: true }, 'Still measuring (at least):'),
  line('Total weight', 'At least 124,637', true),
  line(MEASURED, 'At least 100,637'),
  line(ESTIMATED, '24,000')
)

const view = (tree: PluginDeclarativeNode) => (
  <div className="flex flex-col gap-6 p-3">
    <PluginDeclarativeView tree={before} onEvent={() => {}} />
    <PluginDeclarativeView tree={tree} onEvent={() => {}} />
  </div>
)

export const weight320 = defineFixture({ width: 320, render: () => view(after) })
export const weight480 = defineFixture({ width: 480, render: () => view(after) })
