/** Aviso de alteração local (agenda o envio à nuvem). */
let listener: (() => void) | null = null
export function setLocalChangeListener(fn: (() => void) | null) {
  listener = fn
}
export function notifyLocalChange() {
  listener?.()
}
