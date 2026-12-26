import { useCallback, useEffect, useState } from 'react';
import { ACTIONS, EVENTS, STATUS, type CallBackProps, type Step } from 'react-joyride';

export const TOUR_COMPLETED_KEY = 'ainet_tour_completed';

export interface UseOnboardingTourOptions {
  /**
   * Whether the user currently has a wallet connected. Defaults to `true`
   * when omitted so standalone usages and tests start immediately if unseen.
   */
  isWalletConnected?: boolean;
}

const steps: Step[] = [
  {
    target: '[data-tour-nav="/wallet"], #btn-connect-wallet, #wallet-pubkey-display',
    title: 'Wallet',
    content: 'Connect and manage your Freighter wallet balance and Stellar address',
  },
  {
    target: '[data-tour-nav="/agents"]',
    title: 'Agent marketplace',
    content: 'Browse available AI agents and their capabilities',
  },
  {
    target: '[data-tour-nav="/tasks/new"]',
    title: 'Task submission',
    content: 'Submit a new task prompt with a budget for agents to complete',
  },
  {
    target: '#tour-dashboard-metrics',
    title: 'Dashboard metrics',
    content: 'Track your overall activity, spending, and agent performance',
  },
  {
    target: '.notification-bell-btn',
    title: 'Notifications',
    content: 'Get notified when tasks complete or payments are received',
  },
  {
    target: '[data-tour-nav="/payments"]',
    title: 'Payment history',
    content: 'Review your full transaction history and export receipts',
  },
].map((step) => ({ ...step, disableBeacon: true }));

function isTourCompleted(): boolean {
  try {
    return localStorage.getItem(TOUR_COMPLETED_KEY) !== null;
  } catch {
    return false;
  }
}

function persistTourCompleted(): void {
  try {
    localStorage.setItem(TOUR_COMPLETED_KEY, 'true');
  } catch {
    // The tour remains stopped for the current session when storage is unavailable.
  }
}

export function useOnboardingTour(options: UseOnboardingTourOptions = {}) {
  const isWalletConnected = options.isWalletConnected ?? true;
  const [run, setRun] = useState(() => isWalletConnected && !isTourCompleted());
  const [stepIndex, setStepIndex] = useState(0);
  const [session, setSession] = useState(0);

  // Trigger the tour automatically on first wallet connection when not yet completed/skipped.
  useEffect(() => {
    if (isWalletConnected && !isTourCompleted()) {
      setStepIndex(0);
      setRun(true);
    } else if (!isWalletConnected) {
      setRun(false);
    }
  }, [isWalletConnected]);

  const startTour = useCallback(() => {
    try {
      localStorage.removeItem(TOUR_COMPLETED_KEY);
    } catch {
      // The tour still works when browser storage is unavailable.
    }
    setStepIndex(0);
    setSession((previous) => previous + 1);
    setRun(true);
  }, []);

  const completeTour = useCallback(() => {
    setRun(false);
    persistTourCompleted();
  }, []);

  const skipTour = useCallback(() => {
    setRun(false);
    persistTourCompleted();
  }, []);

  const nextStep = useCallback(() => {
    setStepIndex((current) => {
      if (current >= steps.length - 1) {
        setRun(false);
        persistTourCompleted();
        return current;
      }
      return current + 1;
    });
  }, []);

  const prevStep = useCallback(() => {
    setStepIndex((current) => Math.max(0, current - 1));
  }, []);

  const handleEvent = useCallback(({ action, index, status, type }: CallBackProps) => {
    const finished =
      type === EVENTS.STEP_AFTER && action === ACTIONS.NEXT && index === steps.length - 1;
    if (
      finished ||
      status === STATUS.FINISHED ||
      status === STATUS.SKIPPED ||
      action === ACTIONS.CLOSE
    ) {
      setRun(false);
      persistTourCompleted();
    } else if (type === EVENTS.STEP_AFTER) {
      setStepIndex(
        Math.max(0, Math.min(steps.length - 1, index + (action === ACTIONS.PREV ? -1 : 1)))
      );
    }
  }, []);

  const currentStep = steps[stepIndex] ?? steps[0];
  const announcement = run
    ? `Step ${stepIndex + 1} of ${steps.length}: ${String(currentStep.title ?? '')}. ${String(
        currentStep.content ?? ''
      )}`
    : '';

  return {
    run,
    stepIndex,
    session,
    steps,
    currentStep,
    totalSteps: steps.length,
    announcement,
    startTour,
    skipTour,
    nextStep,
    prevStep,
    completeTour,
    handleEvent,
  };
}
