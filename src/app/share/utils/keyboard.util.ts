const NON_TEXT_INPUT_TYPES = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'hidden',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
]);

export function isTextEditableElement(el: EventTarget | null | undefined): boolean {
  if (!(el instanceof Element)) {
    return false;
  }
  if (el instanceof HTMLTextAreaElement) {
    return !el.disabled && !el.readOnly;
  }
  if (el instanceof HTMLInputElement) {
    const type = (el.type || 'text').toLowerCase();
    return !el.disabled && !el.readOnly && !NON_TEXT_INPUT_TYPES.has(type);
  }
  if (el instanceof HTMLElement) {
    if (el.isContentEditable) {
      return true;
    }
    const attr = el.getAttribute('contenteditable');
    if (attr === '' || attr === 'true' || attr === 'plaintext-only') {
      return true;
    }
  }
  return false;
}

export function getDeepActiveElement(): Element | null {
  let active: Element | null = document.activeElement;
  while (active && active.shadowRoot && active.shadowRoot.activeElement) {
    active = active.shadowRoot.activeElement;
  }
  return active;
}

export function isEditableKeyboardEvent(event: KeyboardEvent): boolean {
  if (event.isComposing) {
    return true;
  }
  const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
  for (const node of path) {
    if (isTextEditableElement(node)) {
      return true;
    }
  }
  if (isTextEditableElement(event.target)) {
    return true;
  }
  return isTextEditableElement(getDeepActiveElement());
}

export function hasBlockingOverlay(): boolean {
  return !!document.querySelector(
    'easy-dialog, context-menu, .cdk-overlay-pane, .img-lightbox-backdrop, .ant-modal-wrap, .aud-backdrop, .md-reader-overlay-host'
  );
}
