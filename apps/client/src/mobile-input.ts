export interface MobileInputHost {
  isRotated: () => boolean
  open: (target: HTMLInputElement) => boolean
  close: (refocusTarget?: boolean) => void
}

declare global {
  interface Window {
    __luluMobileInput?: MobileInputHost
  }
}

const NON_TEXT_TYPES = new Set([
  'range', 'checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'hidden', 'image', 'color',
])

function isEditableInput(el: EventTarget | null): el is HTMLInputElement {
  if (!el || !(el instanceof (el as Node).ownerDocument!.defaultView!.HTMLInputElement)) return false
  if (el.disabled || el.readOnly) return false
  return !NON_TEXT_TYPES.has((el.type || 'text').toLowerCase())
}

function labelFor(input: HTMLInputElement) {
  const aria = input.getAttribute('aria-label')?.trim()
  if (aria) return aria
  const labelText = input.labels?.[0]?.textContent?.trim()
  if (labelText) return labelText
  const rowText = input.closest('.field-row')?.firstElementChild?.textContent?.trim()
  if (rowText) return rowText
  return input.placeholder || '输入内容'
}

function nextEditableInForm(input: HTMLInputElement): HTMLInputElement | undefined {
  const form = input.form
  if (!form) return undefined
  const items = Array.from(form.elements).filter(isEditableInput)
  const idx = items.indexOf(input)
  return idx >= 0 ? items[idx + 1] : undefined
}

function applyValue(target: HTMLInputElement, value: string) {
  const win = target.ownerDocument.defaultView
  if (!win) return
  const setter = Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value')?.set
  setter?.call(target, value)
  target.dispatchEvent(new win.Event('input', { bubbles: true }))
}

export function attachMobileInputHost(
  isRotated: () => boolean,
  onOpenChange: (open: boolean) => void,
): MobileInputHost {
  const overlay = document.createElement('div')
  overlay.className = 'ime-overlay'
  overlay.hidden = true
  overlay.setAttribute('role', 'dialog')
  overlay.setAttribute('aria-modal', 'true')
  overlay.setAttribute('aria-label', '快捷输入')

  const sheet = document.createElement('div')
  sheet.className = 'ime-sheet'

  const header = document.createElement('div')
  header.className = 'ime-header'
  const label = document.createElement('span')
  label.className = 'ime-label'
  const closeBtn = document.createElement('button')
  closeBtn.type = 'button'
  closeBtn.className = 'ime-close'
  closeBtn.setAttribute('aria-label', '关闭输入')
  closeBtn.textContent = '×'
  header.append(label, closeBtn)

  const inputRow = document.createElement('div')
  inputRow.className = 'ime-input-row'
  const field = document.createElement('input')
  field.className = 'ime-field'
  const eyeBtn = document.createElement('button')
  eyeBtn.type = 'button'
  eyeBtn.className = 'ime-eye'
  eyeBtn.hidden = true
  inputRow.append(field, eyeBtn)

  const actions = document.createElement('div')
  actions.className = 'ime-actions'
  const nextBtn = document.createElement('button')
  nextBtn.type = 'button'
  nextBtn.className = 'ime-btn ime-next'
  nextBtn.textContent = '下一项'
  nextBtn.hidden = true
  const doneBtn = document.createElement('button')
  doneBtn.type = 'button'
  doneBtn.className = 'ime-btn ime-done'
  doneBtn.textContent = '完成'
  actions.append(nextBtn, doneBtn)

  sheet.append(header, inputRow, actions)
  overlay.append(sheet)
  document.body.append(overlay)

  let activeTarget: HTMLInputElement | undefined
  let isPasswordField = false
  let passwordVisible = false
  let composing = false
  let disconnectTimer: number | undefined

  const syncViewport = () => {
    if (overlay.hidden) return
    const vv = window.visualViewport
    if (vv) {
      overlay.style.top = `${vv.offsetTop}px`
      overlay.style.left = `${vv.offsetLeft}px`
      overlay.style.width = `${vv.width}px`
      overlay.style.height = `${vv.height}px`
      overlay.style.bottom = 'auto'
      overlay.style.right = 'auto'
    } else {
      overlay.style.top = '0'
      overlay.style.left = '0'
      overlay.style.width = '100%'
      overlay.style.height = '100%'
    }
  }

  const updateEye = () => {
    eyeBtn.hidden = !isPasswordField
    if (!isPasswordField) return
    field.type = passwordVisible ? 'text' : 'password'
    eyeBtn.textContent = passwordVisible ? '隐藏' : '显示'
    eyeBtn.setAttribute('aria-label', passwordVisible ? '隐藏密码' : '显示密码')
  }

  const close = (refocusTarget = false) => {
    const previous = activeTarget
    if (!activeTarget && overlay.hidden) return
    activeTarget = undefined
    composing = false
    clearInterval(disconnectTimer)
    disconnectTimer = undefined
    overlay.hidden = true
    field.blur()
    onOpenChange(false)
    if (refocusTarget && previous?.isConnected) {
      previous.focus()
    }
  }

  const open = (target: HTMLInputElement) => {
    if (!isRotated() || !isEditableInput(target)) return false
    if (activeTarget === target && !overlay.hidden) {
      field.focus({ preventScroll: true })
      return true
    }
    activeTarget = target
    composing = false
    const rawType = (target.type || 'text').toLowerCase()
    const hasPasswordToggle = Boolean(
      target.name === 'password' || target.id === 'password' || rawType === 'password',
    )
    isPasswordField = hasPasswordToggle
    passwordVisible = hasPasswordToggle && rawType !== 'password'

    const text = labelFor(target)
    label.textContent = text
    field.setAttribute('aria-label', text)
    field.type = isPasswordField
      ? (passwordVisible ? 'text' : 'password')
      : rawType === 'number'
        ? 'text'
        : rawType
    field.inputMode = target.inputMode || (rawType === 'number' ? 'numeric' : rawType === 'url' ? 'url' : 'text')
    field.placeholder = target.placeholder
    field.autocomplete = (target.autocomplete || 'off') as AutoFill
    field.autocapitalize = target.autocapitalize || 'none'
    field.spellcheck = target.spellcheck
    if (target.maxLength > 0) field.maxLength = target.maxLength
    else field.removeAttribute('maxlength')

    const next = nextEditableInForm(target)
    nextBtn.hidden = !next
    field.enterKeyHint = next ? 'next' : target.form ? 'go' : 'done'
    doneBtn.textContent = next ? '完成' : target.form ? '确认' : '完成'
    updateEye()

    field.value = target.value
    overlay.hidden = false
    onOpenChange(true)
    syncViewport()
    field.focus({ preventScroll: true })
    try {
      const end = field.value.length
      field.setSelectionRange(end, end)
    } catch {
      // Some input types do not support selection ranges.
    }

    clearInterval(disconnectTimer)
    disconnectTimer = window.setInterval(() => {
      if (!activeTarget || !activeTarget.isConnected || activeTarget.disabled) close()
    }, 250)
    return true
  }

  const syncFromField = () => {
    const target = activeTarget
    if (!target || !target.isConnected) {
      close()
      return
    }
    applyValue(target, field.value)
    if (!composing) {
      queueMicrotask(() => {
        if (activeTarget === target && !composing && target.value !== field.value) {
          field.value = target.value
        }
      })
    }
  }

  field.addEventListener('compositionstart', () => {
    composing = true
  })
  field.addEventListener('compositionend', () => {
    composing = false
    syncFromField()
  })
  field.addEventListener('input', syncFromField)
  field.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      close()
      return
    }
    if (e.key === 'Enter' && !composing) {
      e.preventDefault()
      const target = activeTarget
      if (!target) return
      const next = nextEditableInForm(target)
      if (next) {
        open(next)
      } else {
        const form = target.form
        close()
        form?.requestSubmit()
      }
    }
  })

  eyeBtn.addEventListener('pointerdown', (e) => e.preventDefault())
  eyeBtn.addEventListener('click', () => {
    passwordVisible = !passwordVisible
    updateEye()
    field.focus({ preventScroll: true })
  })

  nextBtn.addEventListener('pointerdown', (e) => e.preventDefault())
  nextBtn.addEventListener('click', () => {
    const next = activeTarget && nextEditableInForm(activeTarget)
    if (next) open(next)
  })

  doneBtn.addEventListener('pointerdown', (e) => e.preventDefault())
  doneBtn.addEventListener('click', () => {
    const target = activeTarget
    const form = target?.form
    const shouldSubmit = Boolean(form && !nextEditableInForm(target!))
    close()
    if (shouldSubmit) form?.requestSubmit()
  })

  closeBtn.addEventListener('click', () => close())
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) close()
  })

  window.visualViewport?.addEventListener('resize', syncViewport)
  window.visualViewport?.addEventListener('scroll', syncViewport)
  window.addEventListener('resize', syncViewport)

  const host: MobileInputHost = { isRotated, open, close }
  window.__luluMobileInput = host
  return host
}

export function installMobileInputBridge() {
  if (window === window.top) return () => {}
  let host: MobileInputHost | undefined
  try {
    host = window.parent.__luluMobileInput
  } catch {
    return () => {}
  }
  if (!host) return () => {}

  let lastTapTarget: HTMLInputElement | undefined
  let lastTapTime = 0

  const openFor = (target: HTMLInputElement, event: Event) => {
    if (!host!.isRotated()) return
    event.preventDefault()
    event.stopPropagation()
    target.blur()
    host!.open(target)
  }

  const onPointerDown = (event: PointerEvent) => {
    const resolved = isEditableInput(event.target)
      ? event.target
      : event.target instanceof Element
        ? event.target.closest('label')?.control ?? null
        : null
    if (isEditableInput(resolved)) {
      lastTapTarget = resolved
      lastTapTime = performance.now()
    }
  }

  const onClick = (event: MouseEvent) => {
    if (isEditableInput(event.target)) openFor(event.target, event)
  }

  const onFocusIn = (event: FocusEvent) => {
    if (
      isEditableInput(event.target) &&
      event.target === lastTapTarget &&
      performance.now() - lastTapTime < 500
    ) {
      openFor(event.target, event)
    }
  }

  const onPageHide = () => host!.close()

  document.addEventListener('pointerdown', onPointerDown, true)
  document.addEventListener('click', onClick, true)
  document.addEventListener('focusin', onFocusIn, true)
  window.addEventListener('pagehide', onPageHide)
  return () => {
    document.removeEventListener('pointerdown', onPointerDown, true)
    document.removeEventListener('click', onClick, true)
    document.removeEventListener('focusin', onFocusIn, true)
    window.removeEventListener('pagehide', onPageHide)
    host!.close()
  }
}
