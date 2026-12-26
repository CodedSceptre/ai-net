import { useTaskSubmit } from './useTaskSubmit';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

describe('useTaskSubmit', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('submits task successfully and returns taskId with DAG preview', async () => {
    const taskResponse = {
      taskId: 'task-123',
      dagPreview: {
        nodes: [{ id: 'n1', label: 'Research Agent' }],
        edges: [],
      },
      status: 'created',
    };

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => taskResponse,
    } as unknown as Response);

    const { result } = renderHook(() => useTaskSubmit());

    await act(async () => {
      await result.current.submitTask({
        prompt: 'Test prompt',
        maxBudgetXLM: 1,
        agentPreferences: ['research'],
      });
    });

    await waitFor(() => expect(result.current.status).toBe('success'));
    expect(result.current.data).toEqual(taskResponse);
    expect(result.current.error).toBeNull();
    expect(globalThis.fetch).toHaveBeenCalledWith('/api/tasks', expect.any(Object));
  });

  it('sets error state when task submission fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: false,
      statusText: 'Service Unavailable',
      text: async () => 'Service Unavailable',
    } as unknown as Response);

    const { result } = renderHook(() => useTaskSubmit());

    await act(async () => {
      await expect(
        result.current.submitTask({
          prompt: 'Test prompt',
          maxBudgetXLM: 1,
          agentPreferences: ['research'],
        }),
      ).rejects.toThrow('Task submission failed: Service Unavailable');
    });

    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.error).toBe('Task submission failed: Service Unavailable');
    expect(result.current.data).toBeNull();
  });

  it('sets lastPayload to the failed payload so the form can retry without re-entering data', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: false,
      statusText: 'Service Unavailable',
      text: async () => 'Service Unavailable',
    } as unknown as Response);

    const { result } = renderHook(() => useTaskSubmit());

    const payload = {
      prompt: 'Build a Stellar DEX integration',
      maxBudgetXLM: 2.5,
      agentPreferences: ['research', 'coding'] as const,
    };

    await act(async () => {
      await expect(result.current.submitTask(payload)).rejects.toThrow();
    });

    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.lastPayload).toEqual(payload);
  });

  it('preserves lastPayload across a 503 error so form field values are retained', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: false,
      statusText: 'Service Unavailable',
      text: async () => 'Service Unavailable',
    } as unknown as Response);

    const { result } = renderHook(() => useTaskSubmit());

    const payload = {
      prompt: 'Analyse risk exposure for XLM/USDC pool',
      maxBudgetXLM: 1.8,
      agentPreferences: ['risk', 'report'] as const,
    };

    await act(async () => {
      await expect(result.current.submitTask(payload)).rejects.toThrow();
    });

    await waitFor(() => expect(result.current.status).toBe('error'));

    // lastPayload matches the submitted values exactly, so the form can retry
    // without asking the user to re-enter anything.
    expect(result.current.lastPayload?.prompt).toBe(payload.prompt);
    expect(result.current.lastPayload?.maxBudgetXLM).toBe(payload.maxBudgetXLM);
    expect(result.current.lastPayload?.agentPreferences).toEqual(payload.agentPreferences);
  });

  it('reset() clears status back to idle, error, data, and lastPayload', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: false,
      statusText: 'Service Unavailable',
      text: async () => 'Service Unavailable',
    } as unknown as Response);

    const { result } = renderHook(() => useTaskSubmit());

    await act(async () => {
      await expect(
        result.current.submitTask({
          prompt: 'Test prompt',
          maxBudgetXLM: 1,
          agentPreferences: ['research'],
        }),
      ).rejects.toThrow();
    });

    await waitFor(() => expect(result.current.status).toBe('error'));
    expect(result.current.lastPayload).not.toBeNull();

    act(() => {
      result.current.reset();
    });

    await waitFor(() => expect(result.current.status).toBe('idle'));
    expect(result.current.error).toBeNull();
    expect(result.current.data).toBeNull();
    expect(result.current.lastPayload).toBeNull();
  });
});
