// DOM helpers of the solar-system panel. Text always goes in as text or an attribute, never as markup.
const SVG_NS = 'http://www.w3.org/2000/svg'
const ROLE_COLOURS = 5

type Child = Node | string | null | undefined | false

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  for (const [name, value] of Object.entries(attrs)) {
    node.setAttribute(name, value)
  }
  for (const child of children) {
    if (child !== null && child !== undefined && child !== false) {
      node.append(child)
    }
  }
  return node
}

export function svg(tag: string, attrs: Record<string, string | number> = {}): SVGElement {
  const node = document.createElementNS(SVG_NS, tag)
  for (const [name, value] of Object.entries(attrs)) {
    node.setAttribute(name, String(value))
  }
  return node
}

export function button(label: string, onClick: () => void, className = '', disabled = false) {
  const node = el('button', { type: 'button', class: className }, label)
  node.disabled = disabled
  node.addEventListener('click', onClick)
  return node
}

export const shorten = (text: string, max: number): string =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text

export const roleClass = (index: number): string => `role-${index % ROLE_COLOURS}`
