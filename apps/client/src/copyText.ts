/** Puts text on the clipboard. A page opened over plain http, as on a home network, has no clipboard of its own: then the old way, then by hand. */
export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* Not allowed here. */ }
  const field = document.createElement('textarea');
  field.value = text; field.style.position = 'fixed'; field.style.opacity = '0';
  document.body.append(field); field.select();
  const copied = document.execCommand('copy');
  field.remove();
  if (!copied) window.prompt('Copy this:', text);
  return copied;
}
