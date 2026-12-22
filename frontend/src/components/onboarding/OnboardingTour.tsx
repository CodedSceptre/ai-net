import { useOnboarding } from '../../context/OnboardingContext';
import {
  TOUR_ACTIONS,
  TOUR_EVENTS,
  TOUR_STATUS,
} from '../../hooks/useOnboardingTour';
import styles from './OnboardingTour.module.css';

/**
 * Dependency-free onboarding tooltip.
 *
 * Renders the current step of the tour described by useOnboardingTour — a dim
 * backdrop with a single accessible tooltip card (title, copy, progress,
 * Skip / Back / Next actions). Replaces the previous react-joyride mount so
 * the tour ships without an extra runtime dependency.
 */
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
    <div className={styles.overlay} data-testid="onboarding-tour">
      <button
        type="button"
        className={styles.backdrop}
        aria-label="Skip onboarding tour"
        onClick={() => emit(TOUR_ACTIONS.CLOSE)}
        data-modal-backdrop="true"
      />
      <div
        className={styles.tooltip}
        role="dialog"
        aria-modal="true"
        aria-label={`${step.title} — step ${tour.stepIndex + 1} of ${tour.steps.length}`}
      >
        <strong className={styles.tooltipTitle}>{step.title}</strong>
        <p className={styles.tooltipBody}>{step.content}</p>
        <p className={styles.tooltipTarget} aria-hidden="true">
          {targetLabel}
        </p>
        <div className={styles.controls}>
          <span aria-live="polite">
            {tour.stepIndex + 1} of {tour.steps.length}
          </span>
          <button type="button" onClick={() => emit(TOUR_ACTIONS.CLOSE)}>
            Skip
          </button>
          <button type="button" disabled={tour.stepIndex === 0} onClick={() => emit(TOUR_ACTIONS.PREV)}>
            Back
          </button>
          <button type="button" onClick={() => emit(TOUR_ACTIONS.NEXT)}>
            {isLastStep ? 'Finish' : 'Next'}
          </button>
        </div>
      </div>
    </div>
  );
}
