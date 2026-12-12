export type SupportedCodeLanguage =
  | 'typescript'
  | 'javascript'
  | 'python'
  | 'html'
  | 'css'
  | 'json'
  | 'sql'
  | 'bash';

export const CODE_LANGUAGES: Array<{ id: SupportedCodeLanguage; label: string }> = [
  { id: 'typescript', label: 'TypeScript' },
  { id: 'javascript', label: 'JavaScript' },
  { id: 'python', label: 'Python' },
  { id: 'html', label: 'HTML' },
  { id: 'css', label: 'CSS' },
  { id: 'json', label: 'JSON' },
  { id: 'sql', label: 'SQL' },
  { id: 'bash', label: 'Bash' },
];

export interface CodeToken {
  type: 'plain' | 'keyword' | 'string' | 'comment' | 'number' | 'function' | 'property';
  text: string;
}

const KEYWORDS: Record<SupportedCodeLanguage, Set<string>> = {
  typescript: new Set([
    'const', 'let', 'var', 'function', 'return', 'if', 'else', 'for', 'while', 'import',
    'export', 'from', 'type', 'interface', 'async', 'await', 'new', 'class', 'extends',
    'implements', 'true', 'false', 'null', 'undefined', 'try', 'catch', 'throw', 'as', 'readonly',
  ]),
  javascript: new Set([
    'const', 'let', 'var', 'function', 'return', 'if', 'else', 'for', 'while', 'import',
    'export', 'from', 'async', 'await', 'new', 'class', 'extends', 'true', 'false', 'null',
    'undefined', 'try', 'catch', 'throw', 'switch', 'case', 'break',
  ]),
  python: new Set([
    'def', 'class', 'return', 'if', 'elif', 'else', 'for', 'in', 'while', 'import', 'from',
    'as', 'with', 'try', 'except', 'raise', 'True', 'False', 'None', 'and', 'or', 'not',
    'async', 'await', 'lambda', 'pass', 'yield',
  ]),
  html: new Set(['doctype', 'html', 'head', 'body', 'div', 'span', 'section', 'article', 'main', 'header', 'footer', 'script', 'style']),
  css: new Set(['display', 'flex', 'grid', 'color', 'background', 'margin', 'padding', 'border', 'font', 'position', 'width', 'height', 'important']),
  json: new Set(['true', 'false', 'null']),
  sql: new Set([
    'SELECT', 'FROM', 'WHERE', 'JOIN', 'LEFT', 'RIGHT', 'INNER', 'ON', 'GROUP', 'BY',
    'ORDER', 'LIMIT', 'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE', 'CREATE',
    'TABLE', 'AS', 'AND', 'OR', 'NOT', 'NULL', 'COUNT', 'SUM', 'AVG', 'DISTINCT',
  ]),
  bash: new Set(['if', 'then', 'else', 'fi', 'for', 'do', 'done', 'export', 'echo', 'cd', 'npm', 'npx', 'git', 'curl', 'set', 'exit']),
};

export function tokenizeCode(code: string, language: SupportedCodeLanguage): CodeToken[] {
  const tokens: CodeToken[] = [];
  const kwSet = KEYWORDS[language] ?? KEYWORDS.typescript;
  const isSql = language === 'sql';
  const hashComments = language === 'python' || language === 'bash';

  const regex = hashComments
    ? /(#[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g
    : /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|--[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_-]*\b)/g;

  let lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(code)) !== null) {
    if (m.index > lastIndex) {
      tokens.push({ type: 'plain', text: code.slice(lastIndex, m.index) });
    }
    const word = m[0];
    if (
      word.startsWith('//') ||
      word.startsWith('/*') ||
      (hashComments && word.startsWith('#')) ||
      (isSql && word.startsWith('--'))
    ) {
      tokens.push({ type: 'comment', text: word });
    } else if (word.startsWith('"') || word.startsWith("'") || word.startsWith('`')) {
      tokens.push({ type: 'string', text: word });
    } else if (/^\d/.test(word)) {
      tokens.push({ type: 'number', text: word });
    } else if (kwSet.has(isSql ? word.toUpperCase() : word)) {
      tokens.push({ type: 'keyword', text: word });
    } else if (code[regex.lastIndex] === '(') {
      tokens.push({ type: 'function', text: word });
    } else if (code[regex.lastIndex] === ':') {
      tokens.push({ type: 'property', text: word });
    } else {
      tokens.push({ type: 'plain', text: word });
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < code.length) {
    tokens.push({ type: 'plain', text: code.slice(lastIndex) });
  }
  return tokens;
}
