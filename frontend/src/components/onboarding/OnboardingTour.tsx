import { useEffect, useRef, type KeyboardEvent, type MouseEvent as ReactMouseEvent, type MutableRefObject } from 'react';
import Joyride, { type TooltipRenderProps } from 'react-joyride';
import { useOnboarding } from '../../context/OnboardingContext';
import {
  TOUR_ACTIONS,
  TOUR_EVENTS,
  TOUR_STATUS,
} from '../../hooks/useOnboardingTour';
import styles from './OnboardingTour.module.css';

function TourTooltip({
  index,
  size,
  isLastStep,
  step,
  tooltipProps,
  backProps,
  primaryProps,
  skipProps,
}: TooltipRenderProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    dialogRef.current?.focus();
  }, [index]);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      skipProps.onClick?.(event as unknown as ReactMouseEvent<HTMLElement>);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      primaryProps.onClick?.(event as unknown as ReactMouseEvent<HTMLElement>);
    } else if (event.key === 'ArrowLeft' && index > 0) {
      event.preventDefault();
      backProps.onClick?.(event as unknown as ReactMouseEvent<HTMLElement>);
    }
  };

  return (
    <div
      {...tooltipProps}
      ref={(node) => {
        dialogRef.current = node;
        if (typeof tooltipProps.ref === 'function') {
          tooltipProps.ref(node);
        } else if (tooltipProps.ref && 'current' in tooltipProps.ref) {
          (tooltipProps.ref as MutableRefObject<HTMLDivElement | null>).current = node;
        }
      }}
      role="dialog"
      aria-modal="false"
      aria-labelledby="onboarding-tour-step-title"
      aria-describedby="onboarding-tour-step-content"
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      className={styles.tooltip}
      data-testid="onboarding-tour-tooltip"
    >
      <div className={styles.srOnly} role="status" aria-live="polite" aria-atomic="true">
        Step {index + 1} of {size}: {step.title}. {step.content}
      </div>
      <strong id="onboarding-tour-step-title" className={styles.title}>
        {step.title}
      </strong>
      <p id="onboarding-tour-step-content" className={styles.content}>
        {step.content}
      </p>
      <div className={styles.controls}>
        <span aria-live="polite" data-testid="onboarding-tour-progress">
          {index + 1} of {size}
        </span>
        <button
          {...skipProps}
          type="button"
          className={styles.skipButton}
          data-testid="onboarding-tour-skip"
        >
          Skip tour
        </button>
        <button
          {...backProps}
          type="button"
          disabled={index === 0}
          className={styles.navButton}
          data-testid="onboarding-tour-back"
        >
          Back
        </button>
        <button
          {...primaryProps}
          type="button"
          className={styles.primaryButton}
          data-testid="onboarding-tour-next"
        >
          {isLastStep ? 'Finish' : 'Next'}
        </button>
      </div>
    </div>
  );
}

export default function OnboardingTour() {
  const tour = useOnboarding();
  if (!tour || !tour.run) return null;

  const step = tour.steps[tour.stepIndex];
  if (!step) return null;

  const isLastStep = tour.stepIndex === tour.steps.length - 1;
  const targetLabel = step.target.split(',')[0].trim();

  const emit = (action: string) =>
    tour.handleEvent({
      action,
      index: tour.stepIndex,
      status: TOUR_STATUS.RUNNING,
      type: TOUR_EVENTS.STEP_AFTER,
    });

  return (
    <>
      <div
        className={styles.srOnly}
        role="status"
        aria-live="polite"
        aria-atomic="true"
        data-testid="onboarding-tour-live-region"
      >
        {tour.announcement}
      </div>
      <Joyride
        key={tour.session}
        run={tour.run}
        stepIndex={tour.stepIndex}
        steps={tour.steps}
        callback={tour.handleEvent}
        tooltipComponent={TourTooltip}
        continuous
        showSkipButton
        disableOverlayClose
        spotlightClicks
        styles={{
          options: { zIndex: 1500 },
          overlay: { pointerEvents: 'none' },
        }}
      />
    </>
  );
}
