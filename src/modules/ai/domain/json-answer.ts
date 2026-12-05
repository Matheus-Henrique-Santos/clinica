/**
 * Models sometimes wrap JSON in prose or code fences. Takes the first
 * balanced JSON object in the text, or null when there is none.
 */
export function extractJson(text: string): Record<string, unknown> | null {
  // Try every "{" so prose like "Formato {campos}:" before the JSON is skipped.
  for (
    let start = text.indexOf('{');
    start >= 0;
    start = text.indexOf('{', start + 1)
  ) {
    const value = parseObjectAt(text, start);
    if (value) return value;
  }
  return null;
}

function parseObjectAt(
  text: string,
  start: number,
): Record<string, unknown> | null {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) {
      try {
        const value: unknown = JSON.parse(text.slice(start, i + 1));
        return value && typeof value === 'object' && !Array.isArray(value)
          ? (value as Record<string, unknown>)
          : null;
      } catch {
        return null;
      }
    }
  }
  return null;
}
