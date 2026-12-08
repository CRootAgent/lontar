import test from 'node:test';
import assert from 'node:assert/strict';
import { getFileExtensionForLang, tokenizeCode } from '../src/core/syntaxHighlight.js';

test('tokenizeCode highlights Rust keywords, strings, comments, numbers, and macros', () => {
  const sample = `// greeting\npub fn main() {\n    let count = 42;\n    println!("Halo {}", count);\n}`;
  const tokens = tokenizeCode(sample, 'rust');
  assert.equal(tokens.map((t) => t.text).join(''), sample);
  assert.ok(tokens.some((t) => t.type === 'comment' && t.text.includes('greeting')));
  assert.ok(tokens.some((t) => t.type === 'keyword' && t.text === 'pub'));
  assert.ok(tokens.some((t) => t.type === 'keyword' && t.text === 'fn'));
  assert.ok(tokens.some((t) => t.type === 'number' && t.text === '42'));
  assert.ok(tokens.some((t) => t.type === 'func' && t.text === 'println!'));
  assert.ok(tokens.some((t) => t.type === 'string' && t.text === '"Halo {}"'));
});

test('tokenizeCode highlights diff lines and JSON keys accurately', () => {
  const diff = `@@ -1,2 +1,2 @@\n-old\n+new`;
  const diffTokens = tokenizeCode(diff, 'diff');
  assert.equal(diffTokens.map((t) => t.text).join(''), diff);
  assert.ok(diffTokens.some((t) => t.type === 'diff-meta'));
  assert.ok(diffTokens.some((t) => t.type === 'diff-del'));
  assert.ok(diffTokens.some((t) => t.type === 'diff-add'));

  const json = `{"model": "llama", "ok": true, "tokens": 120}`;
  const jsonTokens = tokenizeCode(json, 'json');
  assert.equal(jsonTokens.map((t) => t.text).join(''), json);
  assert.ok(jsonTokens.some((t) => t.type === 'attr' && t.text === '"model"'));
  assert.ok(jsonTokens.some((t) => t.type === 'string' && t.text === '"llama"'));
  assert.ok(jsonTokens.some((t) => t.type === 'keyword' && t.text === 'true'));
  assert.ok(jsonTokens.some((t) => t.type === 'number' && t.text === '120'));
});

test('getFileExtensionForLang maps common languages and falls back to txt', () => {
  assert.equal(getFileExtensionForLang('rust'), 'rs');
  assert.equal(getFileExtensionForLang('tsx'), 'tsx');
  assert.equal(getFileExtensionForLang('kotlin'), 'kt');
  assert.equal(getFileExtensionForLang('mermaid'), 'mmd');
  assert.equal(getFileExtensionForLang('unknownlang'), 'txt');
});
