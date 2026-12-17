/**
 * Global guard: numeric fields never keep prefixed zeros ("05" -> "5", "007.5" -> "7.5").
 * Applies to <input type="number"> and inputMode numeric/decimal fields.
 * Phone-style fields (type="tel", MoMo inputs) are left alone.
 * Runs in the capture phase so React's onChange already sees the cleaned value.
 */
const LEADING_ZEROS = /^(-?)0+(?=\d)/

function isNumericField(el: HTMLInputElement): boolean {
  if (el.type === 'number') return true
  const mode = el.inputMode
  return el.type === 'text' && (mode === 'numeric' || mode === 'decimal')
}

let installed = false

export function installStripLeadingZeros(): void {
  if (installed || typeof document === 'undefined') return
  installed = true

  const nativeSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set

  document.addEventListener(
    'input',
    (event) => {
      const el = event.target
      if (!(el instanceof HTMLInputElement) || !isNumericField(el)) return
      const raw = el.value
      if (!LEADING_ZEROS.test(raw)) return
      const cleaned = raw.replace(LEADING_ZEROS, '$1')
      const caret = el.type === 'number' ? null : el.selectionStart
      // Prototype setter bypasses React's value tracker so onChange still fires.
      if (nativeSetter) nativeSetter.call(el, cleaned)
      else el.value = cleaned
      if (caret !== null) {
        const pos = Math.max(0, caret - (raw.length - cleaned.length))
        el.setSelectionRange(pos, pos)
      }
    },
    true,
  )
}
