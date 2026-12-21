import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ConfirmDialog } from './ConfirmDialog';

const defaultProps = {
  isOpen: true,
  title: 'Cancel Task',
  description: 'Are you sure you want to cancel this task?',
  consequence: 'Your task will be cancelled and a refund processed within 24h.',
  confirmLabel: 'Confirm Cancel',
  onConfirm: vi.fn(),
  onCancel: vi.fn(),
};

describe('ConfirmDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders nothing when closed', () => {
    render(<ConfirmDialog {...defaultProps} isOpen={false} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByTestId('confirm-dialog')).toBeNull();
  });

  it('renders dialog with title and description when open', () => {
    render(<ConfirmDialog {...defaultProps} />);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Cancel Task')).toBeInTheDocument();
    expect(screen.getByText('Are you sure you want to cancel this task?')).toBeInTheDocument();
    expect(
      screen.getByText('Your task will be cancelled and a refund processed within 24h.'),
    ).toBeInTheDocument();
  });

  it('renders both Cancel and Confirm buttons', () => {
    render(<ConfirmDialog {...defaultProps} />);
    expect(screen.getByTestId('confirm-dialog-cancel')).toBeInTheDocument();
    expect(screen.getByTestId('confirm-dialog-confirm')).toBeInTheDocument();
    expect(screen.getByTestId('confirm-dialog-confirm')).toHaveTextContent('Confirm Cancel');
  });

  it('calls onCancel when Cancel button is clicked', () => {
    render(<ConfirmDialog {...defaultProps} />);
    fireEvent.click(screen.getByTestId('confirm-dialog-cancel'));
    expect(defaultProps.onCancel).toHaveBeenCalledTimes(1);
    expect(defaultProps.onConfirm).not.toHaveBeenCalled();
  });

  it('calls onConfirm when Confirm button is clicked', () => {
    render(<ConfirmDialog {...defaultProps} />);
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));
    expect(defaultProps.onConfirm).toHaveBeenCalledTimes(1);
  });

  it('calls onCancel when Escape key is pressed', () => {
    render(<ConfirmDialog {...defaultProps} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(defaultProps.onCancel).toHaveBeenCalledTimes(1);
    expect(defaultProps.onConfirm).not.toHaveBeenCalled();
  });

  it('calls onConfirm when Enter key is pressed', () => {
    render(<ConfirmDialog {...defaultProps} />);
    fireEvent.keyDown(document, { key: 'Enter' });
    expect(defaultProps.onConfirm).toHaveBeenCalledTimes(1);
    expect(defaultProps.onCancel).not.toHaveBeenCalled();
  });

  it('calls onCancel when overlay backdrop is clicked', () => {
    render(<ConfirmDialog {...defaultProps} />);
    // The overlay is the parent element of the dialog
    const dialog = screen.getByRole('dialog');
    fireEvent.click(dialog.parentElement!);
    expect(defaultProps.onCancel).toHaveBeenCalledTimes(1);
  });

  it('does NOT call onCancel when clicking inside dialog', () => {
    render(<ConfirmDialog {...defaultProps} />);
    const dialog = screen.getByRole('dialog');
    fireEvent.click(dialog);
    expect(defaultProps.onCancel).not.toHaveBeenCalled();
  });

  it('supports the legacy `open` prop alias', () => {
    const { rerender } = render(<ConfirmDialog {...defaultProps} open={false} />);
    expect(screen.queryByRole('dialog')).toBeNull();

    rerender(<ConfirmDialog {...defaultProps} open />);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('uses default labels when none are provided', () => {
    render(<ConfirmDialog {...defaultProps} confirmLabel={undefined} cancelLabel={undefined} />);
    expect(screen.getByTestId('confirm-dialog-confirm')).toHaveTextContent('Confirm');
    expect(screen.getByTestId('confirm-dialog-cancel')).toHaveTextContent('Cancel');
  });

  it('uses custom cancelLabel when provided', () => {
    render(<ConfirmDialog {...defaultProps} cancelLabel="Keep Task" />);
    expect(screen.getByTestId('confirm-dialog-cancel')).toHaveTextContent('Keep Task');
  });

  it('renders without consequence section when not provided', () => {
    render(<ConfirmDialog {...defaultProps} consequence={undefined} />);
    expect(
      screen.queryByText('Your task will be cancelled and a refund processed within 24h.'),
    ).toBeNull();
  });

  it('has correct ARIA attributes', () => {
    render(<ConfirmDialog {...defaultProps} />);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAttribute('aria-labelledby');
    expect(dialog).toHaveAttribute('aria-describedby');
  });

  it('does not fire callbacks after the dialog closes', () => {
    const { rerender } = render(<ConfirmDialog {...defaultProps} />);
    rerender(<ConfirmDialog {...defaultProps} isOpen={false} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.keyDown(document, { key: 'Enter' });
    expect(defaultProps.onCancel).not.toHaveBeenCalled();
    expect(defaultProps.onConfirm).not.toHaveBeenCalled();
  });

  describe('high-risk typing gate', () => {
    const highRiskProps = {
      ...defaultProps,
      risk: 'high' as const,
      confirmString: 'DEREGISTER',
    };

    it('disables the confirm button until the exact string is typed', () => {
      render(<ConfirmDialog {...highRiskProps} />);
      const confirmButton = screen.getByTestId('confirm-dialog-confirm');
      const input = screen.getByTestId('confirm-dialog-input') as HTMLInputElement;

      expect(confirmButton).toBeDisabled();

      fireEvent.change(input, { target: { value: 'WRONG' } });
      expect(confirmButton).toBeDisabled();

      fireEvent.change(input, { target: { value: 'DEREGISTER' } });
      expect(confirmButton).not.toBeDisabled();
    });

    it('does not confirm via Enter while the gate is locked', () => {
      render(<ConfirmDialog {...highRiskProps} />);
      fireEvent.keyDown(document, { key: 'Enter' });
      expect(defaultProps.onConfirm).not.toHaveBeenCalled();

      const input = screen.getByTestId('confirm-dialog-input');
      fireEvent.change(input, { target: { value: 'DEREGISTER' } });
      fireEvent.keyDown(document, { key: 'Enter' });
      expect(defaultProps.onConfirm).toHaveBeenCalledTimes(1);
    });
  });

  it('does not confirm via Enter while focus is inside a textarea', () => {
    render(
      <ConfirmDialog {...defaultProps}>
        <textarea data-testid="confirm-dialog-extra-textarea" />
      </ConfirmDialog>,
    );
    const textarea = screen.getByTestId('confirm-dialog-extra-textarea');
    fireEvent.keyDown(textarea, { key: 'Enter' });
    expect(defaultProps.onConfirm).not.toHaveBeenCalled();
  });

  it('renders extra children content inside the dialog body', () => {
    render(
      <ConfirmDialog {...defaultProps}>
        <label htmlFor="cancel-reason">Reason</label>
      </ConfirmDialog>,
    );
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('Reason');
  });
});
