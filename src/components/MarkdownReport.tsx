import type {ReactNode} from 'react';
import {AlphaGenomeModeBadge} from './AlphaGenomeModeBadge';
import type {AlphaGenomeMode} from '../types';

interface MarkdownReportProps {
  markdown: string;
}

type Block =
  | {type: 'heading'; level: number; text: string}
  | {type: 'blockquote'; lines: string[]}
  | {type: 'table'; headers: string[]; rows: string[][]}
  | {type: 'ul'; items: string[]}
  | {type: 'ol'; items: string[]}
  | {type: 'hr'}
  | {type: 'paragraph'; text: string};

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('-')) return false;
  const cells = splitTableRow(trimmed);
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

function parseBlocks(markdown: string): Block[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({type: 'hr'});
      i += 1;
      continue;
    }

    // Headings
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.*)$/);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length,
        text: headingMatch[2].trim(),
      });
      i += 1;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push({type: 'blockquote', lines: quoteLines});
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
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        rows.push(splitTableRow(lines[i]));
        i += 1;
      }
      blocks.push({type: 'table', headers, rows});
      continue;
    }

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*+]\s+/, ''));
        i += 1;
      }
      blocks.push({type: 'ul', items});
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push({type: 'ol', items});
      continue;
    }

    // Paragraph
    const paraLines: string[] = [trimmed];
    i += 1;
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,4}\s+|>\s?|[-*+]\s+|\d+\.\s+|(-{3,}|\*{3,}|_{3,})$)/.test(lines[i].trim()) &&
      !(lines[i].includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    blocks.push({type: 'paragraph', text: paraLines.join(' ')});
  }

  return blocks;
}

function isAgModeToken(token: string): token is AlphaGenomeMode {
  return token === 'live' || token === 'cache' || token === 'fallback_no_key';
}

function renderInline(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const tokenRe = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let keyCounter = 0;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIdx) {
      nodes.push(text.slice(lastIdx, match.index));
    }
    const token = match[0];
    if (token.startsWith('`') && token.endsWith('`')) {
      const inner = token.slice(1, -1);
      if (isAgModeToken(inner)) {
        nodes.push(<AlphaGenomeModeBadge key={keyCounter++} mode={inner} />);
      } else {
        nodes.push(
          <code
            key={keyCounter++}
            className="bg-slate-100 px-1 py-0.5 font-mono text-[12px] text-slate-800"
          >
            {inner}
          </code>,
        );
      }
    } else if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={keyCounter++} className="font-semibold text-slate-900">
          {renderInline(token.slice(2, -2))}
        </strong>,
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em key={keyCounter++} className="italic">
          {renderInline(token.slice(1, -1))}
        </em>,
      );
    }
    lastIdx = match.index + token.length;
  }

  if (lastIdx < text.length) {
    nodes.push(text.slice(lastIdx));
  }

  return nodes;
}

export function MarkdownReport({markdown}: MarkdownReportProps) {
  const blocks = parseBlocks(markdown);

  return (
    <div className="space-y-5 text-sm leading-relaxed text-slate-700">
      {blocks.map((block, idx) => {
        switch (block.type) {
          case 'heading': {
            if (block.level === 1) {
              return (
                <h3
                  key={idx}
                  className="text-lg font-semibold tracking-tight text-slate-900"
                >
                  {renderInline(block.text)}
                </h3>
              );
            }
            if (block.level === 2) {
              return (
                <h4
                  key={idx}
                  className="border-b border-slate-200 pb-1.5 pt-2 text-sm font-semibold tracking-tight text-slate-900"
                >
                  {renderInline(block.text)}
                </h4>
              );
            }
            return (
              <h5
                key={idx}
                className="pt-1 text-xs font-semibold text-slate-800"
              >
                {renderInline(block.text)}
              </h5>
            );
          }

          case 'blockquote': {
            const joined = block.lines.join(' ');
            const isDisclaimer = /research use only/i.test(joined);
            return (
              <blockquote
                key={idx}
                className={`border px-4 py-3 text-xs leading-relaxed ${
                  isDisclaimer
                    ? 'border-amber-200 bg-amber-50/80 font-medium text-amber-950'
                    : 'border-slate-200 bg-slate-50 text-slate-700'
                }`}
              >
                {renderInline(joined)}
              </blockquote>
            );
          }

          case 'table':
            return (
              <div
                key={idx}
                className="overflow-x-auto border border-slate-200 bg-white"
              >
                <table className="min-w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-700">
                      {block.headers.map((h, hIdx) => (
                        <th
                          key={hIdx}
                          scope="col"
                          className="px-3.5 py-2.5 whitespace-nowrap"
                        >
                          {renderInline(h)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 align-top">
                    {block.rows.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-slate-50/70">
                        {block.headers.map((_, cIdx) => {
                          const cellVal = row[cIdx] ?? '';
                          const trimmed = cellVal.trim();
                          return (
                            <td
                              key={cIdx}
                              className="px-3.5 py-2.5 leading-relaxed text-slate-700 tabular-nums"
                            >
                              {isAgModeToken(trimmed) ? (
                                <AlphaGenomeModeBadge mode={trimmed} />
                              ) : (
                                renderInline(cellVal)
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );

          case 'ul':
            return (
              <ul key={idx} className="list-disc space-y-1.5 pl-5 text-sm text-slate-700">
                {block.items.map((item, iIdx) => (
                  <li key={iIdx}>{renderInline(item)}</li>
                ))}
              </ul>
            );

          case 'ol':
            return (
              <ol key={idx} className="list-decimal space-y-1.5 pl-5 text-sm text-slate-700">
                {block.items.map((item, iIdx) => (
                  <li key={iIdx}>{renderInline(item)}</li>
                ))}
              </ol>
            );

          case 'hr':
            return <hr key={idx} className="border-slate-200" />;

          case 'paragraph': {
            const isDisclaimer = /research use only\. not a clinical diagnosis\./i.test(
              block.text,
            );
            return (
              <p
                key={idx}
                className={
                  isDisclaimer
                    ? 'border border-amber-200 bg-amber-50/70 px-4 py-2.5 text-xs font-medium text-amber-950'
                    : 'text-sm leading-relaxed text-slate-700'
                }
              >
                {renderInline(block.text)}
              </p>
            );
          }
        }
      })}
    </div>
  );
}
