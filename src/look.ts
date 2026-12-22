// The app's look on this phone: 'strict' (the default, no attribute) or 'sensuel'.
// Stored in localStorage only: never in the encrypted state, never in a link, wiped with the rest.
export type Style = 'strict' | 'sensuel'
const KEY = 'bm-style'
export const getStyle = (): Style => (localStorage.getItem(KEY) === 'sensuel' ? 'sensuel' : 'strict')
export function applyStyle() {
  if (getStyle() === 'sensuel') document.documentElement.dataset.style = 'sensuel'
  else delete document.documentElement.dataset.style
}
export function setStyle(s: Style) {
  if (s === 'sensuel') localStorage.setItem(KEY, s)
  else localStorage.removeItem(KEY)
  applyStyle()
}
