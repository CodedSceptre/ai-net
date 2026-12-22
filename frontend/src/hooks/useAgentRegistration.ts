/**
 * useAgentRegistration
 *
 * Handles on-chain agent registration submission and status polling.
 * Submits the registration payload to the backend, then polls until
 * the transaction is confirmed or fails.
 */
import { useState, useCallback, useRef } from 'react';
import { apiClient } from '../services/api';

export type RegistrationStatus =
  | 'idle'
  | 'submitting'
  | 'polling'
  | 'confirmed'
  | 'failed';

export interface AgentRegistrationPayload {
  name: string;
  description: string;
  version: string;
  capabilities: string[];
  endpoint: string;
  tags: string[];
  pricePerTask: number;
  currency: string;
  paymentModel: string;
  walletAddress: string;
}

export interface RegistrationResult {
  txHash: string;
  agentId: string;
  status: 'confirmed' | 'failed';
  message?: string;
}

export interface UseAgentRegistrationResult {
  status: RegistrationStatus;
  txHash: string | null;
  error: string | null;
  estimatedGas: number;
  submit: (payload: AgentRegistrationPayload) => Promise<void>;
  reset: () => void;
}

/** Rough XLM gas estimate for a contract invocation on Stellar. */
const ESTIMATED_GAS_XLM = 0.00001;

const POLL_INTERVAL_MS = 2000;
const MAX_POLL_ATTEMPTS = 15;

export function useAgentRegistration(): UseAgentRegistrationResult {
  const [status, setStatus] = useState<RegistrationStatus>('idle');
  const [txHash, setTxHash] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollAttemptsRef = useRef(0);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current) {
      clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const pollStatus = useCallback(
    (hash: string) => {
      pollAttemptsRef.current += 1;
      if (pollAttemptsRef.current > MAX_POLL_ATTEMPTS) {
        stopPolling();
        setStatus('failed');
        setError('Registration confirmation timed out. Check your wallet for the transaction.');
        return;
      }

      pollTimerRef.current = setTimeout(async () => {
        try {
          const result = await apiClient.get<RegistrationResult>(
            `/api/agents/registration/${hash}/status`,
          );
          if (result.status === 'confirmed') {
            stopPolling();
            setStatus('confirmed');
          } else if (result.status === 'failed') {
            stopPolling();
            setStatus('failed');
            setError(result.message ?? 'Registration failed on-chain.');
          } else {
            pollStatus(hash);
          }
        } catch {
          pollStatus(hash);
        }
      }, POLL_INTERVAL_MS);
    },
    [stopPolling],
  );

  const submit = useCallback(
    async (payload: AgentRegistrationPayload) => {
      setStatus('submitting');
      setError(null);
      setTxHash(null);
      pollAttemptsRef.current = 0;

      try {
        const response = await apiClient.post<{ txHash: string }>(
          '/api/agents/register',
          payload,
        );
        const hash = response.txHash;
        setTxHash(hash);
        setStatus('polling');
        pollStatus(hash);
      } catch (err) {
        setStatus('failed');
        setError(err instanceof Error ? err.message : 'Registration request failed.');
      }
    },
    [pollStatus],
  );

  const reset = useCallback(() => {
    stopPolling();
    setStatus('idle');
    setTxHash(null);
    setError(null);
    pollAttemptsRef.current = 0;
  }, [stopPolling]);

  return {
    status,
    txHash,
    error,
    estimatedGas: ESTIMATED_GAS_XLM,
    submit,
    reset,
  };
}
