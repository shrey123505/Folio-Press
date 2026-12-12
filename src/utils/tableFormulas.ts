/**
 * Lightweight Mini-Excel Table Formula Evaluator
 * Supports:
 * - =SUM(ABOVE), =AVERAGE(ABOVE), =COUNT(ABOVE), =MIN(ABOVE), =MAX(ABOVE)
 * - Ranges like =SUM(B2:B5), =AVERAGE(A2:D2), =COUNT(B2:B6), =MIN(B2:B5), =MAX(B2:B5)
 * - Cell references like =B2*C2, =(B2+C2)*0.18, =D5-D6
 * - Automatic numeric/currency parsing & formatting ($ / € / £ / ₹)
 * - Cycle detection so circular references safely show #CYCLE!
 */

export interface FormulaEvalResult {
  raw: string;
  isFormula: boolean;
  value: number | null;
  formatted: string;
  error?: string;
}

export interface CurrencyHint {
  symbol: string;
  decimals: number;
}

export function columnLettersToIndex(letters: string): number {
  let idx = 0;
  const upper = letters.toUpperCase();
  for (let i = 0; i < upper.length; i += 1) {
    idx = idx * 26 + (upper.charCodeAt(i) - 64);
  }
  return idx - 1;
}

export function parseCellRef(ref: string): { row: number; col: number } | null {
  const m = ref.trim().match(/^([A-Za-z]+)(\d+)$/);
  if (!m) return null;
  const col = columnLettersToIndex(m[1]);
  const row = parseInt(m[2], 10) - 1;
  if (row < 0 || col < 0) return null;
  return { row, col };
}

export function extractNumericValue(rawText: string): { num: number | null; currency: CurrencyHint | null } {
  const text = rawText.trim();
  if (!text) return { num: null, currency: null };

  const currencyMatch = text.match(/^([$€£₹])/);
  const symbol = currencyMatch ? currencyMatch[1] : '';

  // Match leading currency/sign + digits/commas/decimals (allows trailing units like "32 hrs" or "%")
  const numMatch = text.match(/^(?:[$€£₹]\s*)?(-?[\d,]+(?:\.\d+)?)/);
  if (!numMatch) return { num: null, currency: null };

  const cleaned = numMatch[1].replace(/,/g, '');
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) return { num: null, currency: null };

  const decPart = cleaned.split('.')[1];
  const decimals = symbol ? 2 : decPart ? Math.min(decPart.length, 4) : 0;

  return {
    num: parsed,
    currency: symbol ? { symbol, decimals } : null,
  };
}

export function formatFormulaNumber(num: number, currency: CurrencyHint | null): string {
  if (!Number.isFinite(num)) return '#ERR!';
  const rounded = Math.abs(num) < 1e-10 ? 0 : num;
  if (currency) {
    const absFormatted = Math.abs(rounded).toLocaleString('en-US', {
      minimumFractionDigits: currency.decimals,
      maximumFractionDigits: currency.decimals,
    });
    return `${rounded < 0 ? '-' : ''}${currency.symbol}${absFormatted}`;
  }
  const hasFraction = Math.abs(rounded - Math.round(rounded)) > 1e-9;
  return rounded.toLocaleString('en-US', {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  });
}

// Recursive-descent safe arithmetic expression evaluator (no eval/Function!)
function evalArithmeticExpression(expr: string): number {
  let pos = 0;
  const s = expr.replace(/\s+/g, '');

  function parseExpression(): number {
    let val = parseTerm();
    while (pos < s.length && (s[pos] === '+' || s[pos] === '-')) {
      const op = s[pos++];
      const rhs = parseTerm();
      val = op === '+' ? val + rhs : val - rhs;
    }
    return val;
  }

  function parseTerm(): number {
    let val = parseFactor();
    while (pos < s.length && (s[pos] === '*' || s[pos] === '/')) {
      const op = s[pos++];
      const rhs = parseFactor();
      if (op === '*') {
        val *= rhs;
      } else {
        if (rhs === 0) throw new Error('#DIV/0!');
        val /= rhs;
      }
    }
    return val;
  }

  function parseFactor(): number {
    if (s[pos] === '+') {
      pos += 1;
      return parseFactor();
    }
    if (s[pos] === '-') {
      pos += 1;
      return -parseFactor();
    }
    if (s[pos] === '(') {
      pos += 1;
      const val = parseExpression();
      if (s[pos] !== ')') throw new Error('#SYNTAX!');
      pos += 1;
      return val;
    }
    const start = pos;
    while (pos < s.length && /[\d.]/.test(s[pos])) {
      pos += 1;
    }
    if (start === pos) throw new Error('#ERR!');
    const num = Number(s.slice(start, pos));
    if (!Number.isFinite(num)) throw new Error('#ERR!');
    return num;
  }

  const result = parseExpression();
  if (pos < s.length) throw new Error('#SYNTAX!');
  return result;
}

/**
 * Evaluates all cells in a 2D string table matrix (row 0 = header or first row).
 * Returns a parallel 2D matrix of FormulaEvalResult.
 */
export function evaluateTableMatrix(matrix: string[][]): FormulaEvalResult[][] {
  const rowCount = matrix.length;
  const cache = new Map<string, { num: number | null; currency: CurrencyHint | null; error?: string }>();
  const visiting = new Set<string>();

  const evalCell = (
    r: number,
    c: number
  ): { num: number | null; currency: CurrencyHint | null; error?: string } => {
    const key = `${r}:${c}`;
    if (cache.has(key)) return cache.get(key)!;
    if (r < 0 || r >= rowCount || c < 0 || c >= (matrix[r]?.length ?? 0)) {
      return { num: null, currency: null };
    }
    if (visiting.has(key)) {
      return { num: null, currency: null, error: '#CYCLE!' };
    }

    const raw = (matrix[r][c] ?? '').trim();
    if (!raw.startsWith('=')) {
      const parsed = extractNumericValue(raw);
      cache.set(key, parsed);
      return parsed;
    }

    visiting.add(key);
    let detectedCurrency: CurrencyHint | null = null;
    const recordCurrency = (hint: CurrencyHint | null) => {
      if (hint && !detectedCurrency) detectedCurrency = hint;
    };

    const collectRangeValues = (arg: string): { nums: number[]; error?: string } => {
      const upper = arg.trim().toUpperCase();
      if (upper === 'ABOVE') {
        const nums: number[] = [];
        for (let rr = r - 1; rr >= 0; rr -= 1) {
          const cellRaw = (matrix[rr]?.[c] ?? '').trim();
          // Skip non-numeric header row at top, collect numeric rows above
          const res = evalCell(rr, c);
          if (res.error) return { nums, error: res.error };
          if (res.num !== null) {
            recordCurrency(res.currency);
            nums.push(res.num);
          } else if (nums.length > 0 && cellRaw !== '') {
            // Stop scanning above when hitting a non-numeric label divider after numeric rows
            break;
          }
        }
        return { nums };
      }

      if (upper === 'LEFT') {
        const nums: number[] = [];
        for (let cc = c - 1; cc >= 0; cc -= 1) {
          const res = evalCell(r, cc);
          if (res.error) return { nums, error: res.error };
          if (res.num !== null) {
            recordCurrency(res.currency);
            nums.push(res.num);
          }
        }
        return { nums };
      }

      const nums: number[] = [];
      const parts = arg.split(',');
      for (const part of parts) {
        const trimmed = part.trim();
        if (!trimmed) continue;
        if (trimmed.includes(':')) {
          const [startStr, endStr] = trimmed.split(':');
          const startRef = parseCellRef(startStr);
          const endRef = parseCellRef(endStr);
          if (!startRef || !endRef) return { nums, error: '#REF!' };
          const rMin = Math.min(startRef.row, endRef.row);
          const rMax = Math.max(startRef.row, endRef.row);
          const cMin = Math.min(startRef.col, endRef.col);
          const cMax = Math.max(startRef.col, endRef.col);
          for (let rr = rMin; rr <= rMax; rr += 1) {
            for (let cc = cMin; cc <= cMax; cc += 1) {
              const res = evalCell(rr, cc);
              if (res.error) return { nums, error: res.error };
              if (res.num !== null) {
                recordCurrency(res.currency);
                nums.push(res.num);
              }
            }
          }
        } else {
          const ref = parseCellRef(trimmed);
          if (ref) {
            const res = evalCell(ref.row, ref.col);
            if (res.error) return { nums, error: res.error };
            if (res.num !== null) {
              recordCurrency(res.currency);
              nums.push(res.num);
            }
          } else {
            const lit = Number(trimmed);
            if (Number.isFinite(lit)) nums.push(lit);
          }
        }
      }
      return { nums };
    };

    try {
      let expr = raw.slice(1).trim();

      // Resolve aggregate functions: SUM(...), AVERAGE(...), AVG(...), COUNT(...), MIN(...), MAX(...)
      const fnRegex = /\b(SUM|AVERAGE|AVG|COUNT|MIN|MAX)\s*\(([^()]*)\)/gi;
      let guard = 0;
      while (fnRegex.test(expr) && guard < 12) {
        guard += 1;
        expr = expr.replace(fnRegex, (_match, fnNameRaw: string, argsStr: string) => {
          const fnName = fnNameRaw.toUpperCase();
          const { nums, error } = collectRangeValues(argsStr);
          if (error) throw new Error(error);
          if (fnName === 'COUNT') {
            detectedCurrency = null; // Counts are plain integers
            return String(nums.length);
          }
          if (nums.length === 0) return '0';
          if (fnName === 'SUM') {
            return String(nums.reduce((acc, v) => acc + v, 0));
          }
          if (fnName === 'AVERAGE' || fnName === 'AVG') {
            return String(nums.reduce((acc, v) => acc + v, 0) / nums.length);
          }
          if (fnName === 'MIN') {
            return String(Math.min(...nums));
          }
          if (fnName === 'MAX') {
            return String(Math.max(...nums));
          }
          return '0';
        });
      }

      // Replace individual cell references like B2, C3
      expr = expr.replace(/\b([A-Za-z]+\d+)\b/g, (token) => {
        const ref = parseCellRef(token);
        if (!ref) return token;
        const res = evalCell(ref.row, ref.col);
        if (res.error) throw new Error(res.error);
        recordCurrency(res.currency);
        return String(res.num ?? 0);
      });

      const computed = evalArithmeticExpression(expr);
      const output = { num: computed, currency: detectedCurrency };
      cache.set(key, output);
      visiting.delete(key);
      return output;
    } catch (err) {
      const msg = err instanceof Error && err.message.startsWith('#') ? err.message : '#ERR!';
      const out = { num: null, currency: null, error: msg };
      cache.set(key, out);
      visiting.delete(key);
      return out;
    }
  };

  return matrix.map((row, r) =>
    row.map((cell, c) => {
      const raw = (cell ?? '').trim();
      if (!raw.startsWith('=')) {
        return {
          raw: cell ?? '',
          isFormula: false,
          value: extractNumericValue(raw).num,
          formatted: cell ?? '',
        };
      }
      const res = evalCell(r, c);
      if (res.error || res.num === null) {
        return {
          raw,
          isFormula: true,
          value: null,
          formatted: res.error ?? '#ERR!',
          error: res.error ?? '#ERR!',
        };
      }
      return {
        raw,
        isFormula: true,
        value: res.num,
        formatted: formatFormulaNumber(res.num, res.currency),
      };
    })
  );
}
