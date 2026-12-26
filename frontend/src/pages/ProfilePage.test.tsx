import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import ProfilePage from './ProfilePage';

const { apiGet, apiPost, apiPut, showToast } = vi.hoisted(() => ({
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  apiPut: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('../services/api', () => ({
  apiClient: {
    get: apiGet,
    post: apiPost,
    put: apiPut,
  },
}));

vi.mock('../hooks/useWallet', () => ({
  useWallet: () => ({
    address: 'GBXV37U3P5SIH46YI77XQ6WPAUXF3C2EDTYO54PBYU11A7T5F2TY4S25',
    publicKey: 'GBXV37U3P5SIH46YI77XQ6WPAUXF3C2EDTYO54PBYU11A7T5F2TY4S25',
    connected: true,
    disconnect: vi.fn(),
  }),
}));

vi.mock('../hooks/useTheme', () => ({
  useTheme: () => ({
    mode: 'dark',
    setMode: vi.fn(),
  }),
}));

vi.mock('../hooks/useToast', () => ({
  useToast: () => ({
    showToast,
  }),
}));

function renderProfile() {
  return render(
    <MemoryRouter initialEntries={['/profile']}>
      <ProfilePage />
    </MemoryRouter>
  );
}

describe('ProfilePage — editable display name & avatar upload', () => {
  beforeEach(() => {
    localStorage.clear();
    apiGet.mockReset();
    apiPost.mockReset();
    apiPut.mockReset();
    showToast.mockReset();
    apiGet.mockResolvedValue({ data: null });
    apiPut.mockResolvedValue({ displayName: 'Alice Stellar', avatarUrl: null });
  });

  it('supports inline display name edit with optimistic update and PUT /api/profile', async () => {
    renderProfile();

    fireEvent.click(screen.getByTestId('edit-display-name-btn'));
    const input = screen.getByTestId('display-name-input');
    fireEvent.change(input, { target: { value: 'Alice Stellar' } });
    fireEvent.click(screen.getByTestId('save-profile-btn'));

    await waitFor(() => {
      expect(apiPut).toHaveBeenCalledWith(
        '/api/profile',
        expect.objectContaining({
          displayName: 'Alice Stellar',
        })
      );
    });

    expect(await screen.findByTestId('display-name-value')).toHaveTextContent('Alice Stellar');
  });

  it('shows inline validation error for too-short display names', async () => {
    renderProfile();

    fireEvent.click(screen.getByTestId('edit-display-name-btn'));
    fireEvent.change(screen.getByTestId('display-name-input'), { target: { value: 'A' } });
    fireEvent.click(screen.getByTestId('save-profile-btn'));

    expect(await screen.findByTestId('display-name-error')).toHaveTextContent(
      /at least 2 characters/i
    );
    expect(apiPut).not.toHaveBeenCalled();
  });

  it('validates avatar file type and size (JPEG/PNG <= 2 MB)', async () => {
    renderProfile();
    const fileInput = screen.getByTestId('avatar-file-input');

    const badTypeFile = new File(['hello'], 'doc.gif', { type: 'image/gif' });
    fireEvent.change(fileInput, { target: { files: [badTypeFile] } });
    expect(await screen.findByTestId('avatar-error')).toHaveTextContent(/JPEG or PNG/i);

    const bigBytes = new Uint8Array(2 * 1024 * 1024 + 10);
    const oversizedFile = new File([bigBytes], 'huge.png', { type: 'image/png' });
    fireEvent.change(fileInput, { target: { files: [oversizedFile] } });
    expect(await screen.findByTestId('avatar-error')).toHaveTextContent(/2 MB or smaller/i);
  });

  it('prompts Leave page? dialog when navigating away with unsaved changes', async () => {
    renderProfile();

    fireEvent.click(screen.getByTestId('edit-display-name-btn'));
    fireEvent.change(screen.getByTestId('display-name-input'), {
      target: { value: 'Unsaved Name' },
    });

    fireEvent.click(screen.getByText('View all tasks →'));

    expect(await screen.findByText('Leave page?')).toBeInTheDocument();
  });
});
