export interface DiffToken {
  type: 'equal' | 'delete' | 'insert';
  text: string;
}

const VIETNAMESE_DIACRITICS_REGEX =
  /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;

export function containsVietnamese(text: string): boolean {
  if (!text || !text.trim()) return false;
  return VIETNAMESE_DIACRITICS_REGEX.test(text);
}

function tokenize(text: string): string[] {
  return text.match(/\S+|\s+/g) || [];
}

function coalesce(tokens: DiffToken[]): DiffToken[] {
  const result: DiffToken[] = [];
  for (const token of tokens) {
    if (!token.text) continue;
    const prev = result[result.length - 1];
    if (prev && prev.type === token.type) {
      prev.text += token.text;
    } else {
      result.push({ ...token });
    }
  }
  return result;
}

export function computeWordDiff(original: string, improved: string): DiffToken[] {
  const origTrimmed = original.trim();
  const impTrimmed = improved.trim();

  if (!origTrimmed && !impTrimmed) return [];
  if (!origTrimmed) return [{ type: 'insert', text: improved }];
  if (!impTrimmed) return [{ type: 'delete', text: original }];
  if (original === improved) return [{ type: 'equal', text: original }];

  const a = tokenize(original);
  const b = tokenize(improved);
  const m = a.length;
  const n = b.length;

  // Guard against extremely large texts to keep UI instant
  if (m * n > 250000) {
    return [
      { type: 'delete', text: original },
      { type: 'insert', text: improved },
    ];
  }

  const dp: Uint32Array[] = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1));

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const raw: DiffToken[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      raw.push({ type: 'equal', text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      raw.push({ type: 'delete', text: a[i] });
      i++;
    } else {
      raw.push({ type: 'insert', text: b[j] });
      j++;
    }
  }
  while (i < m) {
    raw.push({ type: 'delete', text: a[i++] });
  }
  while (j < n) {
    raw.push({ type: 'insert', text: b[j++] });
  }

  return coalesce(raw);
}
