import React, { useMemo, useState } from 'react';
import { Check, Copy, Printer } from 'lucide-react';

interface MarkdownRendererProps {
  content: string;
  className?: string;
  showActions?: boolean;
  titleForPrint?: string;
}

type BlockNode =
  | { type: 'heading'; level: number; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'blockquote'; lines: string[] }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'hr' };

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|') || !trimmed.includes('-')) return false;
  return /^\|?(\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?$/.test(trimmed);
}

function splitTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

function parseMarkdownBlocks(raw: string): BlockNode[] {
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const blocks: BlockNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    // Headings
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length,
        text: headingMatch[2].trim(),
      });
      i++;
      continue;
    }

    // GFM Table
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1])
    ) {
      const headers = splitTableRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim() !== '') {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push({ type: 'blockquote', lines: quoteLines });
      continue;
    }

    // Unordered list
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
        i++;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    // Ordered list
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+[.)]\s+/, ''));
        i++;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    // Paragraph (join contiguous plain lines)
    const paraLines: string[] = [trimmed];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,4}\s+|[-*•]\s+|\d+[.)]\s+|>\s?|-{3,})/.test(lines[i].trim()) &&
      !(lines[i].trim().includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    blocks.push({ type: 'paragraph', text: paraLines.join(' ') });
  }

  return blocks;
}

function renderInline(text: string): React.ReactNode[] {
  // Tokenize bold (**...**), inline code (`...`), and italic (*...*) safely without HTML parsing
  const tokens: React.ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      tokens.push(
        <strong key={keyIdx++} className="font-semibold text-[#111827] dark:text-slate-50">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      tokens.push(
        <code
          key={keyIdx++}
          className="px-1.5 py-0.5 rounded bg-[#F1F5F9] dark:bg-slate-800 border border-[#E5E7EB] dark:border-slate-700 font-mono text-[0.85em] text-[#1E3A8A] dark:text-sky-300"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      tokens.push(
        <em key={keyIdx++} className="italic text-[#374151] dark:text-slate-200">
          {token.slice(1, -1)}
        </em>,
      );
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }
  return tokens;
}

export const MarkdownRenderer: React.FC<MarkdownRendererProps> = ({
  content,
  className = '',
  showActions = true,
  titleForPrint,
}) => {
  const [copied, setCopied] = useState(false);
  const blocks = useMemo(() => parseMarkdownBlocks(content || ''), [content]);

  if (!content.trim()) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures in restricted iframes
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className={`space-y-3 ${className}`}>
      {showActions && (
        <div className="flex items-center justify-end gap-2 print:hidden">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-[#E5E7EB] dark:border-slate-700 bg-[#FAF9F6] dark:bg-slate-800 text-[11px] font-medium text-[#374151] dark:text-slate-200 hover:bg-[#F1F5F9] dark:hover:bg-slate-700 whitespace-nowrap"
          >
            {copied ? (
              <>
                <Check className="w-3 h-3 text-[#15803D] dark:text-emerald-400" />
                Copiado
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" />
                Copiar texto
              </>
            )}
          </button>
          {titleForPrint && (
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-[#E5E7EB] dark:border-slate-700 bg-[#FAF9F6] dark:bg-slate-800 text-[11px] font-medium text-[#374151] dark:text-slate-200 hover:bg-[#F1F5F9] dark:hover:bg-slate-700 whitespace-nowrap"
            >
              <Printer className="w-3 h-3" />
              Imprimir
            </button>
          )}
        </div>
      )}

      <div className="space-y-3 text-sm text-[#1F2937] dark:text-slate-200 leading-relaxed max-w-[74ch]">
        {blocks.map((block, idx) => {
          switch (block.type) {
            case 'hr':
              return (
                <hr
                  key={idx}
                  className="border-t border-[#E5E7EB] dark:border-slate-700 my-3"
                />
              );
            case 'heading': {
              const cls =
                block.level === 1
                  ? 'font-serif text-xl font-semibold text-[#111827] dark:text-slate-50 pt-2'
                  : block.level === 2
                    ? 'font-serif text-base sm:text-lg font-semibold text-[#1E3A8A] dark:text-sky-300 pt-2 border-b border-[#E5E7EB] dark:border-slate-800 pb-1'
                    : 'text-sm font-semibold text-[#111827] dark:text-slate-100 pt-1';
              return (
                <div key={idx} className={cls}>
                  {renderInline(block.text)}
                </div>
              );
            }
            case 'paragraph':
              return (
                <p key={idx} className="leading-relaxed">
                  {renderInline(block.text)}
                </p>
              );
            case 'ul':
              return (
                <ul key={idx} className="list-disc pl-5 space-y-1.5">
                  {block.items.map((item, itemIdx) => (
                    <li key={itemIdx} className="leading-relaxed">
                      {renderInline(item)}
                    </li>
                  ))}
                </ul>
              );
            case 'ol':
              return (
                <ol key={idx} className="list-decimal pl-5 space-y-1.5">
                  {block.items.map((item, itemIdx) => (
                    <li key={itemIdx} className="leading-relaxed">
                      {renderInline(item)}
                    </li>
                  ))}
                </ol>
              );
            case 'blockquote':
              return (
                <blockquote
                  key={idx}
                  className="pl-3.5 py-2 pr-3 rounded bg-[#F8FAFC] dark:bg-slate-800/70 border border-[#CBD5E1] dark:border-slate-700 text-xs sm:text-sm text-[#334155] dark:text-slate-200 italic space-y-1"
                >
                  {block.lines.map((line, lineIdx) => (
                    <p key={lineIdx}>{renderInline(line)}</p>
                  ))}
                </blockquote>
              );
            case 'table':
              return (
                <div
                  key={idx}
                  className="w-full overflow-x-auto rounded border border-[#E5E7EB] dark:border-slate-700 my-2"
                >
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#F1F5F9] dark:bg-slate-800 border-b border-[#E5E7EB] dark:border-slate-700 text-[#111827] dark:text-slate-100">
                        {block.headers.map((h, hIdx) => (
                          <th key={hIdx} className="py-2 px-3 font-semibold whitespace-nowrap">
                            {renderInline(h)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E7EB] dark:divide-slate-800 bg-white dark:bg-slate-900">
                      {block.rows.map((row, rIdx) => (
                        <tr
                          key={rIdx}
                          className="hover:bg-[#FAF9F6] dark:hover:bg-slate-800/60"
                        >
                          {block.headers.map((_, cIdx) => (
                            <td
                              key={cIdx}
                              className="py-2 px-3 align-top text-[#374151] dark:text-slate-200 leading-relaxed"
                            >
                              {renderInline(row[cIdx] ?? '—')}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            default:
              return null;
          }
        })}
      </div>
    </div>
  );
};
