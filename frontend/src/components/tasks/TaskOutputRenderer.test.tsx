import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect } from 'vitest';
import {
  DEFAULT_LINES_PER_PAGE,
  TaskOutputRenderer,
  detectOutputFormat,
  paginateLines,
} from './TaskOutputRenderer';

const markdownOutput = `# Report

- first
- second

[docs](https://example.com)
`;

const jsonOutput = JSON.stringify({ taskId: 'task-1', status: 'completed' }, null, 2);

describe('detectOutputFormat', () => {
  it('classifies valid JSON payloads as json', () => {
    expect(detectOutputFormat(jsonOutput)).toBe('json');
    expect(detectOutputFormat('["a", "b"]')).toBe('json');
  });

  it('does not classify brace-only payloads as json', () => {
    expect(detectOutputFormat('{ not json }')).not.toBe('json');
  });

  it('classifies markdown structure as markdown', () => {
    expect(detectOutputFormat(markdownOutput)).toBe('markdown');
    expect(detectOutputFormat('plain sentence without structure')).toBe('text');
  });

  it('falls back to text for empty payloads', () => {
    expect(detectOutputFormat('')).toBe('text');
    expect(detectOutputFormat('   ')).toBe('text');
  });
});

describe('paginateLines', () => {
  it('returns a single page for short outputs', () => {
    expect(paginateLines('one\ntwo')).toEqual(['one\ntwo']);
    expect(paginateLines('a\nb\nc', 500)).toHaveLength(1);
  });

  it('chunks at the requested page size', () => {
    const output = Array.from({ length: 7 }, (_, index) => `line-${index}`).join('\n');
    expect(paginateLines(output, 3)).toHaveLength(3);
    expect(paginateLines(output, 3)[0]).toBe('line-0\nline-1\nline-2');
    expect(paginateLines(output, 3)[2]).toBe('line-6');
  });

  it('paginates at 500 lines by default', () => {
    const output = Array.from({ length: DEFAULT_LINES_PER_PAGE + 1 }, (_, i) => `l${i}`).join('\n');
    expect(paginateLines(output)).toHaveLength(2);
  });

  it('returns an empty page for empty output', () => {
    expect(paginateLines('')).toEqual(['']);
  });
});

describe('TaskOutputRenderer', () => {
  it('renders the detected format badge and default rendered view', () => {
    render(<TaskOutputRenderer output={markdownOutput} />);
    expect(screen.getByTestId('task-output-renderer')).toHaveAttribute('data-format', 'markdown');
    expect(screen.getByTestId('task-output-tab-rendered')).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByTestId('task-output-markdown')).toBeInTheDocument();
  });

  it('switches to the raw view when the Raw tab is clicked', async () => {
    const user = userEvent.setup();
    render(<TaskOutputRenderer output={jsonOutput} />);
    await user.click(screen.getByTestId('task-output-tab-raw'));
    expect(screen.getByTestId('task-output-raw')).toBeInTheDocument();
    expect(screen.getByTestId('task-output-raw').textContent).toContain('"status": "completed"');
  });

  it('exposes a copy-to-clipboard control for the full output', () => {
    render(<TaskOutputRenderer output={markdownOutput} />);
    expect(screen.getByTestId('copy-button')).toBeInTheDocument();
  });

  it('paginates long outputs with previous and next controls', async () => {
    const user = userEvent.setup();
    const output = Array.from({ length: 10 }, (_, index) => `line-${index}`).join('\n');
    render(<TaskOutputRenderer output={output} linesPerPage={4} />);

    expect(screen.getByText('Page 1 of 3')).toBeInTheDocument();
    expect(screen.getByTestId('task-output-prev-page')).toBeDisabled();

    await user.click(screen.getByTestId('task-output-next-page'));
    expect(screen.getByText('Page 2 of 3')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('task-output-next-page'));
    expect(screen.getByTestId('task-output-next-page')).toBeDisabled();
    expect(screen.getByTestId('task-output-prev-page')).not.toBeDisabled();
  });

  it('renders the empty placeholder when there is no output', () => {
    render(<TaskOutputRenderer output="" />);
    expect(screen.getByTestId('task-output-empty')).toBeInTheDocument();
  });
});
