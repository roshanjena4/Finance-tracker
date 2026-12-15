/**
 * Technical error text for test builds only.
 *
 * Normal builds never show error details (they could name internals). The debug APK built by
 * GitHub Actions sets VITE_SHOW_ERROR_DETAILS=true, so problems that only happen on a real phone
 * can be read off the screen and reported. Messages from the database plugin carry SQL text and
 * error codes, never the values bound to a statement.
 */
export const showErrorDetails = import.meta.env.VITE_SHOW_ERROR_DETAILS === 'true';

function messageOf(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && value !== null && 'message' in value) {
    const { message } = value;
    if (typeof message === 'string') return message;
  }
  try {
    return JSON.stringify(value);
  } catch {
    return 'Unknown error';
  }
}

/** The message of the error and of each error it wraps, outermost first. */
export function describeError(error: unknown): string {
  const parts: string[] = [];
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current !== undefined && current !== null; depth++) {
    if (current instanceof Error) {
      parts.push(`${current.name}: ${current.message}`);
      current = current.cause;
    } else {
      parts.push(messageOf(current));
      break;
    }
  }
  return parts.join('\n← ');
}
