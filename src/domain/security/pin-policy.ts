/** The PIN is exactly 6 digits (product decision, 14 December 2026). */
export const PIN_LENGTH = 6;

export type PinProblem = 'length' | 'digits' | 'repeated' | 'sequence';

/**
 * Checks a new PIN. Rejects the guesses tried first by anyone holding the phone:
 * one digit repeated (111111) and straight runs (123456, 987654).
 */
export function checkNewPin(pin: string): PinProblem | null {
  if (!/^\d*$/.test(pin)) return 'digits';
  if (pin.length !== PIN_LENGTH) return 'length';
  if (/^(\d)\1+$/.test(pin)) return 'repeated';
  const digits = Array.from({ length: pin.length }, (_, i) => Number(pin.charAt(i)));
  const steps = digits.slice(1).map((d, i) => d - (digits[i] ?? 0));
  if (steps.every((s) => s === 1) || steps.every((s) => s === -1)) return 'sequence';
  return null;
}

export const PIN_PROBLEM_TEXT: Record<PinProblem, string> = {
  length: `Use exactly ${String(PIN_LENGTH)} digits.`,
  digits: 'Use digits only.',
  repeated: 'Avoid one digit repeated. Choose a PIN that is harder to guess.',
  sequence: 'Avoid a straight run of digits. Choose a PIN that is harder to guess.',
};

export function isPinFormat(pin: string): boolean {
  return new RegExp(`^\\d{${String(PIN_LENGTH)}}$`).test(pin);
}
