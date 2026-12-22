import { useCallback, useState } from 'react';

export const TOUR_COMPLETED_KEY = 'ainet_tour_completed';

/**
 * Local tour event vocabulary. These mirror the callbacks the previous
 * react-joyride integration emitted, so consumers (and tests) keep working
 * without a third-party tour dependency.
 */
export const TOUR_ACTIONS = {
  NEXT: 'next',
  PREV: 'prev',
  CLOSE: 'close',
} as const;

export const TOUR_EVENTS = {
  STEP_AFTER: 'step-after',
} as const;

export const TOUR_STATUS = {
  RUNNING: 'running',
  FINISHED: 'finished',
  SKIPPED: 'skipped',
} as const;

export type TourAction = (typeof TOUR_ACTIONS)[keyof typeof TOUR_ACTIONS];
export type TourEvent = (typeof TOUR_EVENTS)[keyof typeof TOUR_EVENTS];
export type TourStatus = (typeof TOUR_STATUS)[keyof typeof TOUR_STATUS];

export interface TourStep {
  target: string;
  title: string;
  content: string;
}

export interface TourCallbackProps {
  action?: TourAction | string;
  index?: number;
  status?: TourStatus | string;
  type?: TourEvent | string;
}

const steps: TourStep[] = [
  { target: '#btn-connect-wallet, #wallet-pubkey-display', title: 'Wallet', content: 'Connect your Freighter wallet to get started' },
  { target: '[data-tour-nav="/agents"]', title: 'Agent browser', content: 'Browse available AI agents and their capabilities' },
  { target: '[data-tour-nav="/tasks/new"]', title: 'New task', content: 'Submit a new task prompt with a budget for agents to complete' },
  { target: '#tour-dashboard-metrics', title: 'Dashboard metrics', content: 'Track your overall activity, spending, and agent performance' },
  { target: '.notification-bell-btn', title: 'Notifications', content: 'Get notified when tasks complete or payments are received' },
  { target: '[data-tour-nav="/payments"]', title: 'Payment history', content: 'Review your full transaction history and export receipts' },
];

function shouldStart() {
  try {
    return localStorage.getItem(TOUR_COMPLETED_KEY) === null;
  } catch {
    return true;
  }
}

export function useOnboardingTour() {
  const [run, setRun] = useState(shouldStart);
  const [stepIndex, setStepIndex] = useState(0);
  const [session, setSession] = useState(0);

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

  const stopTour = useCallback(() => {
    setRun(false);
    try {
      localStorage.setItem(TOUR_COMPLETED_KEY, 'true');
    } catch {
      // The tour remains stopped for the current session.
    }
  }, []);

  const handleEvent = useCallback(
    ({ action, index, status, type }: TourCallbackProps) => {
      const currentIndex = typeof index === 'number' ? index : stepIndex;
      const finished =
        type === TOUR_EVENTS.STEP_AFTER &&
        action === TOUR_ACTIONS.NEXT &&
        currentIndex === steps.length - 1;

      if (
        finished ||
        status === TOUR_STATUS.FINISHED ||
        status === TOUR_STATUS.SKIPPED ||
        action === TOUR_ACTIONS.CLOSE
      ) {
        stopTour();
        return;
      }

      if (type === TOUR_EVENTS.STEP_AFTER) {
        const direction = action === TOUR_ACTIONS.PREV ? -1 : 1;
        setStepIndex(
          Math.max(0, Math.min(steps.length - 1, currentIndex + direction)),
        );
      }
    },
    [stepIndex, stopTour],
  );

  return { run, stepIndex, session, startTour, steps, handleEvent };
}
