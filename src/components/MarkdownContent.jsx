import { useState } from 'react';
import { tr } from '../core/i18n.js';

function isSafeHttpUrl(raw) {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function renderInlineNodes(text, keyPrefix = 'in') {
  const tokenRegex =
    /(`[^`\n]+`|\*\*[^*\n]+?\*\*|__[^_\n]+?__|\[[^\]\n]+\]\([^)\s]+\)|\*[^*\n]+?\*)/g;
  const parts = [];
  let lastIndex = 0;
  let match;
  let idx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    const key = `${keyPrefix}-${idx}`;
    idx += 1;

    if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code key={key} className="inline-code">
          {token.slice(1, -1)}
        </code>
      );
    } else if (
      (token.startsWith('**') && token.endsWith('**')) ||
      (token.startsWith('__') && token.endsWith('__'))
    ) {
      parts.push(<strong key={key}>{renderInlineNodes(token.slice(2, -2), `${key}-b`)}</strong>);
    } else if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
      parts.push(<em key={key}>{token.slice(1, -1)}</em>);
    } else if (token.startsWith('[')) {
      const mid = token.indexOf('](');
      const label = token.slice(1, mid);
      const href = token.slice(mid + 2, -1);
      if (isSafeHttpUrl(href)) {
        parts.push(
          <a key={key} href={href} target="_blank" rel="noopener noreferrer" className="md-link">
            {label}
          </a>
        );
      } else {
        parts.push(token);
      }
    } else {
      parts.push(token);
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

function splitTopLevelBlocks(text) {
  const blocks = [];
  const fenceRegex = /```([a-zA-Z0-9_+-]*)\n?([\s\S]*?)```/g;
  let lastIdx = 0;
  let match;

  while ((match = fenceRegex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      blocks.push({ type: 'markdown', content: text.slice(lastIdx, match.index) });
    }
    blocks.push({
      type: 'code',
      lang: match[1] || 'text',
      content: match[2].replace(/\n$/, ''),
    });
    lastIdx = match.index + match[0].length;
  }

  // Handle unclosed opening fence while actively streaming
  const tail = text.slice(lastIdx);
  if (tail) {
    const openFence = tail.match(/```([a-zA-Z0-9_+-]*)\n?([\s\S]*)$/);
    if (openFence && openFence.index !== undefined) {
      const before = tail.slice(0, openFence.index);
      if (before) blocks.push({ type: 'markdown', content: before });
      blocks.push({
        type: 'code',
        lang: openFence[1] || 'text',
        content: openFence[2],
      });
    } else {
      blocks.push({ type: 'markdown', content: tail });
    }
  }
  return blocks;
}

function parseTableRow(line) {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

function isTableSeparator(line) {
  return /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?$/.test(line.trim());
}

function MarkdownProseChunk({ content, keyBase }) {
  const lines = content.split('\n');
  const elements = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    if (/^(---|\*\*\*|___)$/.test(trimmed)) {
      elements.push(<hr key={`${keyBase}-hr-${i}`} className="md-hr" />);
      i += 1;
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const Tag = `h${Math.min(4, level + 1)}`;
      elements.push(
        <Tag key={`${keyBase}-h-${i}`} className={`md-heading md-h${level}`}>
          {renderInlineNodes(headingMatch[2], `${keyBase}-hi-${i}`)}
        </Tag>
      );
      i += 1;
      continue;
    }

    if (trimmed.startsWith('>')) {
      const quoteLines = [];
      const start = i;
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      elements.push(
        <blockquote key={`${keyBase}-bq-${start}`} className="md-blockquote">
          {quoteLines.map((ql, qIdx) => (
            <p key={qIdx}>{renderInlineNodes(ql, `${keyBase}-bqi-${start}-${qIdx}`)}</p>
          ))}
        </blockquote>
      );
      continue;
    }

    if (
      line.includes('|') &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1])
    ) {
      const headers = parseTableRow(lines[i]);
      const start = i;
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
        rows.push(parseTableRow(lines[i]));
        i += 1;
      }
      elements.push(
        <div key={`${keyBase}-tbl-${start}`} className="md-table-wrap">
          <table className="md-table">
            <thead>
              <tr>
                {headers.map((h, hIdx) => (
                  <th key={hIdx}>{renderInlineNodes(h, `${keyBase}-th-${start}-${hIdx}`)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rIdx) => (
                <tr key={rIdx}>
                  {headers.map((_, cIdx) => (
                    <td key={cIdx}>
                      {renderInlineNodes(row[cIdx] || '', `${keyBase}-td-${start}-${rIdx}-${cIdx}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    if (/^[-*+]\s+/.test(trimmed)) {
      const items = [];
      const start = i;
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*+]\s+/, ''));
        i += 1;
      }
      elements.push(
        <ul key={`${keyBase}-ul-${start}`} className="md-list">
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineNodes(item, `${keyBase}-uli-${start}-${idx}`)}</li>
          ))}
        </ul>
      );
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items = [];
      const start = i;
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      elements.push(
        <ol key={`${keyBase}-ol-${start}`} className="md-list md-ol">
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineNodes(item, `${keyBase}-oli-${start}-${idx}`)}</li>
          ))}
        </ol>
      );
      continue;
    }

    const paraLines = [];
    const start = i;
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,4}\s+|[-*+]\s+|\d+\.\s+|>\s?|---|\*\*\*|___)/.test(lines[i].trim()) &&
      !(lines[i].includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }
    elements.push(
      <p key={`${keyBase}-p-${start}`} className="md-p">
        {renderInlineNodes(paraLines.join('\n'), `${keyBase}-pi-${start}`)}
      </p>
    );
  }

  return <>{elements}</>;
}

function CodeFenceBlock({ lang, content, language }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard failures in restricted contexts.
    }
  };

  return (
    <div className="msg-code-wrap">
      <div className="msg-code-bar">
        <span className="msg-code-lang">{lang || 'code'}</span>
        <button type="button" className="msg-code-copy" onClick={handleCopy}>
          {copied ? tr(language, 'copiedBtn') : tr(language, 'copyCodeBtn')}
        </button>
      </div>
      <pre className="msg-code-block">
        <code>{content}</code>
      </pre>
    </div>
  );
}

export default function MarkdownContent({ text, thinking = '', streaming = false, language = 'id' }) {
  const blocks = splitTopLevelBlocks(String(text || ''));

  return (
    <div className="msg-content">
      {thinking ? (
        <details className="thinking-disclosure" open={streaming && !text}>
          <summary className="thinking-summary">
            {streaming && !text ? tr(language, 'thinkingStreaming') : tr(language, 'thinkingLabel')}
          </summary>
          <div className="thinking-body">{thinking}</div>
        </details>
      ) : null}

      {blocks.map((block, idx) =>
        block.type === 'code' ? (
          <CodeFenceBlock key={idx} lang={block.lang} content={block.content} language={language} />
        ) : (
          <MarkdownProseChunk key={idx} content={block.content} keyBase={`b-${idx}`} />
        )
      )}

      {streaming ? <span className="stream-cursor" aria-hidden="true" /> : null}
    </div>
  );
}
