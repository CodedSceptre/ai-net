import React from 'react';
import { Check } from 'lucide-react';
import styles from './RegistrationStepper.module.css';

export interface StepDef {
  label: string;
  description?: string;
}

interface RegistrationStepperProps {
  steps: StepDef[];
  currentStep: number; // 0-indexed
}

type StepState = 'completed' | 'active' | 'upcoming';

function getState(index: number, current: number): StepState {
  if (index < current) return 'completed';
  if (index === current) return 'active';
  return 'upcoming';
}

export const RegistrationStepper: React.FC<RegistrationStepperProps> = ({
  steps,
  currentStep,
}) => (
  <nav aria-label="Registration progress" className={styles.stepper}>
    <ol className={styles.stepList}>
      {steps.map((step, index) => {
        const state = getState(index, currentStep);
        return (
          <li key={step.label} className={`${styles.step} ${styles[state]}`}>
            <div className={styles.stepIndicator} aria-hidden="true">
              {state === 'completed' ? (
                <Check size={14} strokeWidth={3} />
              ) : (
                <span className={styles.stepNumber}>{index + 1}</span>
              )}
            </div>
            {index < steps.length - 1 && (
              <div
                className={`${styles.connector} ${state === 'completed' ? styles.connectorFilled : ''}`}
                aria-hidden="true"
              />
            )}
            <div className={styles.stepMeta}>
              <span
                className={styles.stepLabel}
                aria-current={state === 'active' ? 'step' : undefined}
              >
                {step.label}
              </span>
              {step.description && (
                <span className={styles.stepDescription}>{step.description}</span>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  </nav>
);
