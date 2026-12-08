// Lightweight, zero-dependency syntax tokenizer for Lontar Web code blocks.

const LANG_KEYWORDS = {
  js: new Set([
    'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger',
    'default', 'delete', 'do', 'else', 'export', 'extends', 'false', 'finally', 'for',
    'from', 'function', 'if', 'import', 'in', 'instanceof', 'let', 'new', 'null', 'of',
    'return', 'static', 'super', 'switch', 'this', 'throw', 'true', 'try', 'typeof',
    'undefined', 'var', 'void', 'while', 'with', 'yield', 'interface', 'type', 'enum',
    'implements', 'private', 'protected', 'public', 'readonly', 'as', 'satisfies',
  ]),
  rust: new Set([
    'as', 'async', 'await', 'break', 'const', 'continue', 'crate', 'dyn', 'else', 'enum',
    'extern', 'false', 'fn', 'for', 'if', 'impl', 'in', 'let', 'loop', 'match', 'mod',
    'move', 'mut', 'pub', 'ref', 'return', 'self', 'Self', 'static', 'struct', 'super',
    'trait', 'true', 'type', 'unsafe', 'use', 'where', 'while', 'Some', 'None', 'Ok', 'Err',
  ]),
  python: new Set([
    'and', 'as', 'assert', 'async', 'await', 'break', 'class', 'continue', 'def', 'del',
    'elif', 'else', 'except', 'False', 'finally', 'for', 'from', 'global', 'if', 'import',
    'in', 'is', 'lambda', 'None', 'nonlocal', 'not', 'or', 'pass', 'raise', 'return',
    'True', 'try', 'while', 'with', 'yield', 'match', 'case',
  ]),
  kotlin: new Set([
    'abstract', 'actual', 'annotation', 'as', 'break', 'by', 'catch', 'class', 'companion',
    'const', 'constructor', 'continue', 'crossinline', 'data', 'do', 'else', 'enum',
    'expect', 'external', 'false', 'final', 'finally', 'for', 'fun', 'get', 'if', 'import',
    'in', 'infix', 'init', 'inline', 'inner', 'interface', 'internal', 'is', 'lateinit',
    'noinline', 'null', 'object', 'open', 'operator', 'out', 'override', 'package',
    'private', 'protected', 'public', 'reified', 'return', 'sealed', 'set', 'super',
    'suspend', 'tailrec', 'this', 'throw', 'true', 'try', 'typealias', 'val', 'var',
    'vararg', 'when', 'where', 'while',
  ]),
  c_like: new Set([
    'auto', 'bool', 'break', 'case', 'catch', 'char', 'class', 'const', 'continue',
    'default', 'delete', 'do', 'double', 'else', 'enum', 'explicit', 'extern', 'false',
    'final', 'float', 'for', 'func', 'go', 'goto', 'if', 'implements', 'import', 'in',
    'int', 'interface', 'long', 'map', 'namespace', 'new', 'nil', 'null', 'override',
    'package', 'private', 'protected', 'public', 'range', 'return', 'select', 'short',
    'signed', 'sizeof', 'static', 'struct', 'super', 'switch', 'template', 'this',
    'throw', 'throws', 'true', 'try', 'type', 'typedef', 'typename', 'unsigned', 'using',
    'var', 'virtual', 'void', 'volatile', 'while',
  ]),
  shell: new Set([
    'if', 'then', 'else', 'elif', 'fi', 'for', 'do', 'done', 'while', 'until', 'case',
    'esac', 'in', 'function', 'return', 'local', 'export', 'unset', 'readonly', 'shift',
    'exit', 'break', 'continue', 'echo', 'printf', 'cd', 'pwd', 'set', 'sudo', 'curl',
    'git', 'npm', 'npx', 'cargo', 'python3', 'node', 'true', 'false',
  ]),
  sql: new Set([
    'SELECT', 'FROM', 'WHERE', 'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE',
    'CREATE', 'ALTER', 'DROP', 'TABLE', 'INDEX', 'VIEW', 'JOIN', 'LEFT', 'RIGHT', 'INNER',
    'OUTER', 'ON', 'AS', 'AND', 'OR', 'NOT', 'NULL', 'IS', 'IN', 'LIKE', 'ORDER', 'BY',
    'GROUP', 'HAVING', 'LIMIT', 'OFFSET', 'DISTINCT', 'UNION', 'ALL', 'PRIMARY', 'KEY',
    'FOREIGN', 'REFERENCES', 'DEFAULT', 'TRUE', 'FALSE', 'BEGIN', 'COMMIT', 'ROLLBACK',
    'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'COUNT', 'SUM', 'AVG', 'MIN', 'MAX',
  ]),
};

const EXT_MAP = {
  rust: 'rs',
  rs: 'rs',
  javascript: 'js',
  js: 'js',
  jsx: 'jsx',
  typescript: 'ts',
  ts: 'ts',
  tsx: 'tsx',
  python: 'py',
  py: 'py',
  kotlin: 'kt',
  kt: 'kt',
  java: 'java',
  go: 'go',
  golang: 'go',
  c: 'c',
  cpp: 'cpp',
  'c++': 'cpp',
  csharp: 'cs',
  cs: 'cs',
  swift: 'swift',
  php: 'php',
  ruby: 'rb',
  rb: 'rb',
  bash: 'sh',
  sh: 'sh',
  zsh: 'sh',
  shell: 'sh',
  powershell: 'ps1',
  ps1: 'ps1',
  json: 'json',
  yaml: 'yaml',
  yml: 'yml',
  toml: 'toml',
  xml: 'xml',
  html: 'html',
  svg: 'svg',
  css: 'css',
  scss: 'scss',
  sql: 'sql',
  markdown: 'md',
  md: 'md',
  mermaid: 'mmd',
  diff: 'diff',
  patch: 'patch',
  tex: 'tex',
  latex: 'tex',
};

export function getFileExtensionForLang(lang) {
  const norm = String(lang || '').trim().toLowerCase();
  return EXT_MAP[norm] || 'txt';
}

function resolveLangFamily(lang) {
  const l = String(lang || '').trim().toLowerCase();
  if (['diff', 'patch'].includes(l)) return 'diff';
  if (['json', 'jsonc'].includes(l)) return 'json';
  if (['yaml', 'yml', 'toml'].includes(l)) return 'config';
  if (['html', 'xml', 'svg'].includes(l)) return 'markup';
  if (['css', 'scss', 'less'].includes(l)) return 'css';
  if (['sql', 'postgres', 'sqlite', 'mysql'].includes(l)) return 'sql';
  if (['bash', 'sh', 'zsh', 'shell', 'fish', 'powershell', 'ps1'].includes(l)) return 'shell';
  if (['python', 'py', 'ruby', 'rb'].includes(l)) return 'python';
  if (['rust', 'rs'].includes(l)) return 'rust';
  if (['kotlin', 'kt', 'kts'].includes(l)) return 'kotlin';
  if (['js', 'jsx', 'ts', 'tsx', 'javascript', 'typescript', 'mjs', 'cjs'].includes(l)) return 'js';
  if (['java', 'go', 'golang', 'c', 'cpp', 'c++', 'h', 'hpp', 'cs', 'csharp', 'swift', 'php', 'dart'].includes(l)) {
    return 'c_like';
  }
  return 'generic';
}

function tokenizeDiff(code) {
  const tokens = [];
  const lines = code.split('\n');
  lines.forEach((line, idx) => {
    const suffix = idx < lines.length - 1 ? '\n' : '';
    if (line.startsWith('+++') || line.startsWith('---') || line.startsWith('@@')) {
      tokens.push({ type: 'diff-meta', text: line + suffix });
    } else if (line.startsWith('+')) {
      tokens.push({ type: 'diff-add', text: line + suffix });
    } else if (line.startsWith('-')) {
      tokens.push({ type: 'diff-del', text: line + suffix });
    } else {
      tokens.push({ type: 'plain', text: line + suffix });
    }
  });
  return tokens;
}

function pushToken(tokens, type, text) {
  if (!text) return;
  const last = tokens[tokens.length - 1];
  if (last && last.type === type) {
    last.text += text;
  } else {
    tokens.push({ type, text });
  }
}

export function tokenizeCode(code, lang = 'text') {
  const src = String(code || '');
  if (!src) return [];
  // Keep very large outputs responsive
  if (src.length > 60_000) return [{ type: 'plain', text: src }];

  const family = resolveLangFamily(lang);
  if (family === 'diff') return tokenizeDiff(src);

  const tokens = [];
  const len = src.length;
  const hashComments = family === 'python' || family === 'shell' || family === 'config';
  const dashComments = family === 'sql';
  const slashComments = !hashComments && !dashComments && family !== 'markup';
  const keywords =
    family === 'sql'
      ? LANG_KEYWORDS.sql
      : LANG_KEYWORDS[family] || LANG_KEYWORDS.js;

  let i = 0;
  while (i < len) {
    const ch = src[i];
    const next = src[i + 1] || '';

    // Line comments
    if (
      (slashComments && ch === '/' && next === '/') ||
      (hashComments && ch === '#') ||
      (dashComments && ch === '-' && next === '-')
    ) {
      let end = src.indexOf('\n', i);
      if (end === -1) end = len;
      pushToken(tokens, 'comment', src.slice(i, end));
      i = end;
      continue;
    }

    // Block comments /* ... */ or <!-- ... -->
    if ((slashComments || family === 'css') && ch === '/' && next === '*') {
      let end = src.indexOf('*/', i + 2);
      end = end === -1 ? len : end + 2;
      pushToken(tokens, 'comment', src.slice(i, end));
      i = end;
      continue;
    }
    if (family === 'markup' && src.startsWith('<!--', i)) {
      let end = src.indexOf('-->', i + 4);
      end = end === -1 ? len : end + 3;
      pushToken(tokens, 'comment', src.slice(i, end));
      i = end;
      continue;
    }

    // Strings ("...", '...', `...`)
    if (ch === '"' || ch === "'" || (ch === '`' && (family === 'js' || family === 'shell' || family === 'c_like'))) {
      // Rust lifetimes like 'a should not eat the whole line as a string
      if (family === 'rust' && ch === '\'' && /[a-zA-Z_]/.test(next) && src[i + 2] !== '\'') {
        let end = i + 2;
        while (end < len && /[a-zA-Z0-9_]/.test(src[end])) end += 1;
        pushToken(tokens, 'type', src.slice(i, end));
        i = end;
        continue;
      }
      const quote = ch;
      let end = i + 1;
      while (end < len) {
        if (src[end] === '\\') {
          end += 2;
          continue;
        }
        if (src[end] === quote) {
          end += 1;
          break;
        }
        if (src[end] === '\n' && quote !== '`') break;
        end += 1;
      }
      const strVal = src.slice(i, end);
      // JSON key detection: "key":
      if (family === 'json' && quote === '"') {
        let look = end;
        while (look < len && (src[look] === ' ' || src[look] === '\t')) look += 1;
        pushToken(tokens, src[look] === ':' ? 'attr' : 'string', strVal);
      } else {
        pushToken(tokens, 'string', strVal);
      }
      i = end;
      continue;
    }

    // Markup tags
    if (family === 'markup' && ch === '<') {
      const m = src.slice(i).match(/^<\/?[a-zA-Z][a-zA-Z0-9:_-]*/);
      if (m) {
        pushToken(tokens, 'keyword', m[0]);
        i += m[0].length;
        continue;
      }
    }

    // Decorators / annotations / Rust attributes (@Foo, #[...])
    if (ch === '@' && /[a-zA-Z_]/.test(next)) {
      let end = i + 2;
      while (end < len && /[a-zA-Z0-9_.]/.test(src[end])) end += 1;
      pushToken(tokens, 'attr', src.slice(i, end));
      i = end;
      continue;
    }

    // Numbers
    if (/[0-9]/.test(ch) && (i === 0 || !/[a-zA-Z0-9_$]/.test(src[i - 1]))) {
      const m = src.slice(i).match(/^(?:0x[0-9a-fA-F_]+|0b[01_]+|\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?)/);
      if (m) {
        pushToken(tokens, 'number', m[0]);
        i += m[0].length;
        continue;
      }
    }

    // Identifiers, keywords, types, functions
    if (/[a-zA-Z_$]/.test(ch)) {
      let end = i + 1;
      while (end < len && /[a-zA-Z0-9_$-]/.test(src[end]) && (family === 'css' || src[end] !== '-')) {
        end += 1;
      }
      const word = src.slice(i, end);
      const isSqlKw = family === 'sql' && keywords.has(word.toUpperCase());
      const isJsonKw = family === 'json' && (word === 'true' || word === 'false' || word === 'null');
      const isConfigKey =
        family === 'config' &&
        (src[end] === ':' || src[end] === '=' || (src[end] === ' ' && src[end + 1] === '='));

      if (isSqlKw || isJsonKw || (family !== 'json' && family !== 'markup' && keywords.has(word))) {
        pushToken(tokens, 'keyword', word);
      } else if (isConfigKey) {
        pushToken(tokens, 'attr', word);
      } else if (family === 'rust' && src[end] === '!') {
        pushToken(tokens, 'func', `${word}!`);
        end += 1;
      } else if (src[end] === '(') {
        pushToken(tokens, 'func', word);
      } else if (/^[A-Z][A-Za-z0-9_]*$/.test(word) && word.length > 1) {
        pushToken(tokens, 'type', word);
      } else {
        pushToken(tokens, 'plain', word);
      }
      i = end;
      continue;
    }

    pushToken(tokens, 'plain', ch);
    i += 1;
  }

  return tokens;
}
