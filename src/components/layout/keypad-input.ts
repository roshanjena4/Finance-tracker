/** Pure editing rules for the number keypad (NumberKeypad.tsx). */
export type KeypadMode = 'decimal' | 'numeric';

/** The text after pressing a key, or null when the key would make the value invalid. */
export function applyKey(
  value: string,
  selection: { start: number; end: number },
  key: string,
  mode: KeypadMode,
  maxLength = -1,
): { value: string; caret: number } | null {
  const start = Math.min(selection.start, value.length);
  const end = Math.min(Math.max(selection.end, start), value.length);
  if (key === 'backspace') {
    if (start !== end) return { value: value.slice(0, start) + value.slice(end), caret: start };
    if (start === 0) return null;
    return { value: value.slice(0, start - 1) + value.slice(end), caret: start - 1 };
  }
  if (key === '.' && mode === 'numeric') return null;
  const next = value.slice(0, start) + key + value.slice(end);
  if (maxLength > 0 && next.length > maxLength) return null;
  if (mode === 'decimal') {
    const plain = next.replace(/,/g, '');
    const parts = plain.split('.');
    if (parts.length > 2) return null;
    if ((parts[1]?.length ?? 0) > 2) return null;
  }
  return { value: next, caret: start + key.length };
}
