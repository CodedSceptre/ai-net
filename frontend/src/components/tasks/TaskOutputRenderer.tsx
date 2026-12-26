/**
 * TaskOutputRenderer
 *
 * Production renderer for raw agent/task output strings (issue #952).
 *
 * Behaviour:
 *  - Auto-detects the payload format: markdown (rendered with react-markdown +
 *    remark-gfm), JSON (pretty-printed and syntax highlighted), or plain text
 *    (rendered in a scrollable <pre>).
 *  - A tab switcher toggles between the rendered view and the raw output.
 *  - A copy-to-clipboard button copies the full output regardless of view.
 *  - Outputs longer than `linesPerPage` (default 500) are paginated; the pager
 *    exposes Previous / Next controls and a live page indicator.
 */

import React, { useEffect, useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { vscDarkPlus } from 'react-syntax-highlighter/dist/esm/styles/prism';
import { Braces, FileCode2, FileText } from 'lucide-react';
import { CopyButton } from '../common/CopyButton';
import styles from './TaskOutputRenderer.module.css';

export type OutputFormat = 'markdown' | 'json' | 'text';
export type OutputView = 'rendered' | 'raw';

export const DEFAULT_LINES_PER_PAGE = 500;

export interface TaskOutputRendererProps {
  /** Raw output string produced by an agent node or task pipeline. */
  output: string;
  /** Optional heading shown next to the tab switcher. */
  title?: string;
  /** Initial tab; defaults to the rendered view. */
  defaultView?: OutputView;
  /** Maximum lines rendered per page (default 500). */
  linesPerPage?: number;
  className?: string;
}

const FORMAT_ICON: Record<OutputFormat, React.ReactNode> = {
  markdown: <FileText size={14} aria-hidden="true" />,
  json: <Braces size={14} aria-hidden="true" />,
  text: <FileCode2 size={14} aria-hidden="true" />,
};

const MARKDOWN_HINTS: RegExp[] = [
  /^#{1,6}\s+\S/m,
  /```/,
  /^\s*(?:[-*+]|\d+\.)\s+\S/m,
  /\|\s*-{3,}\s*\|/m,
  /\[[^\]]+\]\([^)]+\)/,
];

/**
 * detectOutputFormat — pure format classifier shared with unit tests.
 *
 * JSON wins when the payload parses; markdown is detected from common
 * structural markers; everything else falls back to plain text.
 */
export function detectOutputFormat(output: string): OutputFormat {
  const trimmed = output.trim();
  if (!trimmed) return 'text';

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      JSON.parse(trimmed);
      return 'json';
    } catch {
      // Fall through: braces alone do not make valid JSON.
    }
  }

  if (MARKDOWN_HINTS.some((pattern) => pattern.test(output))) {
    return 'markdown';
  }

  return 'text';
}

/** paginateLines — pure 500-line chunking helper shared with unit tests. */
export function paginateLines(
  output: string,
  linesPerPage = DEFAULT_LINES_PER_PAGE,
): string[] {
  if (!output) return [''];
  const lines = output.split('\n');
  if (lines.length <= linesPerPage) return [output];

  const pages: string[] = [];
  for (let index = 0; index < lines.length; index += linesPerPage) {
    pages.push(lines.slice(index, index + linesPerPage).join('\n'));
  }
  return pages;
}

function prettifyJson(output: string): string {
  try {
    return JSON.stringify(JSON.parse(output.trim()), null, 2);
  } catch {
    return output;
  }
}

function MarkdownView({ page }: { page: string }) {
  return (
    <div className={styles.markdownBody} data-testid="task-output-markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          code({ className, children, ...props }: any) {
            const match = /language-(\w+)/.exec(className || '');
            const code = String(children).replace(/\n$/, '');
            if (!match) {
              return (
                <code className={styles.inlineCode} {...props}>
                  {children}
                </code>
              );
            }
            return (
              <SyntaxHighlighter
                language={match[1]}
                style={vscDarkPlus}
                customStyle={{ margin: 0, padding: '12px', fontSize: '0.8rem' }}
              >
                {code}
              </SyntaxHighlighter>
            );
          },
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          a({ href, children }: any) {
            return (
              <a href={href} target="_blank" rel="noopener noreferrer">
                {children}
              </a>
            );
          },
        }}
      >
        {page}
      </ReactMarkdown>
    </div>
  );
}

function JsonView({ page }: { page: string }) {
  return (
    <SyntaxHighlighter
      language="json"
      style={vscDarkPlus}
      showLineNumbers
      customStyle={{ margin: 0, padding: '12px', fontSize: '0.8rem', background: 'transparent' }}
      data-testid="task-output-json"
    >
      {page.trimStart().startsWith('{') || page.trimStart().startsWith('[')
        ? prettifyJson(page)
        : page}
    </SyntaxHighlighter>
  );
}

function TextView({ page }: { page: string }) {
  return (
    <pre className={styles.pre} data-testid="task-output-text">
      {page}
    </pre>
  );
}

export const TaskOutputRenderer: React.FC<TaskOutputRendererProps> = ({
  output,
  title = 'Task output',
  defaultView = 'rendered',
  linesPerPage = DEFAULT_LINES_PER_PAGE,
  className,
}) => {
  const [view, setView] = useState<OutputView>(defaultView);
  const [pageIndex, setPageIndex] = useState(0);

  const format = useMemo(() => detectOutputFormat(output), [output]);
  const pages = useMemo(() => paginateLines(output, linesPerPage), [output, linesPerPage]);

  // Keep the pager in range whenever the payload or page size changes.
  useEffect(() => {
    setPageIndex((current) => Math.min(current, pages.length - 1));
  }, [pages.length]);

  if (!output || !output.trim()) {
    return (
      <div
        className={`${styles.empty} ${className ?? ''}`.trim()}
        data-testid="task-output-empty"
      >
        No output available yet.
      </div>
    );
  }

  const page = pages[Math.min(pageIndex, pages.length - 1)] ?? output;

  return (
    <section
      className={`${styles.wrapper} ${className ?? ''}`.trim()}
      aria-label={title}
      data-testid="task-output-renderer"
      data-format={format}
    >
      <header className={styles.header}>
        <div className={styles.headerLeft}>
          <h3 className={styles.title}>{title}</h3>
          <span className={styles.formatBadge}>
            {FORMAT_ICON[format]}
            <span>{format}</span>
          </span>
        </div>

        <div className={styles.headerRight}>
          <div className={styles.tabs} role="tablist" aria-label="Output view">
            <button
              type="button"
              role="tab"
              id="task-output-tab-rendered"
              aria-selected={view === 'rendered'}
              aria-controls="task-output-panel"
              className={`${styles.tab} ${view === 'rendered' ? styles.tabActive : ''}`}
              onClick={() => setView('rendered')}
              data-testid="task-output-tab-rendered"
            >
              Rendered
            </button>
            <button
              type="button"
              role="tab"
              id="task-output-tab-raw"
              aria-selected={view === 'raw'}
              aria-controls="task-output-panel"
              className={`${styles.tab} ${view === 'raw' ? styles.tabActive : ''}`}
              onClick={() => setView('raw')}
              data-testid="task-output-tab-raw"
            >
              Raw
            </button>
          </div>
          <CopyButton text={output} label="Copy output" copiedLabel="Copied!" />
        </div>
      </header>

      <div
        id="task-output-panel"
        role="tabpanel"
        aria-labelledby={`task-output-tab-${view}`}
        className={styles.body}
      >
        {view === 'raw' ? (
          <pre className={styles.pre} data-testid="task-output-raw">
            {page}
          </pre>
        ) : format === 'markdown' ? (
          <MarkdownView page={page} />
        ) : format === 'json' ? (
          <JsonView page={page} />
        ) : (
          <TextView page={page} />
        )}
      </div>

      {pages.length > 1 && (
        <footer className={styles.pager} aria-label="Output pagination">
          <button
            type="button"
            className={styles.pagerButton}
            onClick={() => setPageIndex((current) => Math.max(0, current - 1))}
            disabled={pageIndex === 0}
            aria-label="Previous output page"
            data-testid="task-output-prev-page"
          >
            Previous
          </button>
          <span className={styles.pageInfo} aria-live="polite">
            Page {pageIndex + 1} of {pages.length}
          </span>
          <button
            type="button"
            className={styles.pagerButton}
            onClick={() => setPageIndex((current) => Math.min(pages.length - 1, current + 1))}
            disabled={pageIndex === pages.length - 1}
            aria-label="Next output page"
            data-testid="task-output-next-page"
          >
            Next
          </button>
        </footer>
      )}
    </section>
  );
};

export default TaskOutputRenderer;
