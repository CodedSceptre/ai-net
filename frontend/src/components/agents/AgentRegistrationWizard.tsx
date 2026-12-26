/**
 * AgentRegistrationWizard
 *
 * 4-step guided form for registering a new agent on-chain.
 * Steps: Identity → Capabilities → Pricing → Review & Submit
 *
 * Per-step validation via react-hook-form + Zod.
 * Draft auto-saved to localStorage after each step.
 */
import React, { useState, useEffect, useCallback } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { motion, AnimatePresence } from 'framer-motion';
import { Bot, Wrench, DollarSign, ClipboardCheck, CheckCircle, AlertCircle } from 'lucide-react';
import {
  identitySchema,
  capabilitiesSchema,
  pricingSchema,
  type IdentityFormValues,
  type CapabilitiesFormValues,
  type PricingFormValues,
  type AgentRegistrationDraft,
  DRAFT_STORAGE_KEY,
} from '../../schemas/agentRegistration';
import { RegistrationStepper, type StepDef } from './RegistrationStepper';
import { useAgentRegistration } from '../../hooks/useAgentRegistration';
import styles from './AgentRegistrationWizard.module.css';

const STEPS: StepDef[] = [
  { label: 'Identity', description: 'Name & endpoint' },
  { label: 'Capabilities', description: 'What it does' },
  { label: 'Pricing', description: 'Cost model' },
  { label: 'Review', description: 'Confirm & submit' },
];

const CAPABILITY_OPTIONS = [
  { value: 'research', label: '🔬 Research' },
  { value: 'coding', label: '💻 Coding' },
  { value: 'risk', label: '⚠️ Risk Analysis' },
  { value: 'design', label: '🎨 Design' },
  { value: 'report', label: '📄 Report' },
  { value: 'audit', label: '🔍 Audit' },
];

const PAYMENT_MODELS = [
  { value: 'per_task', label: 'Per Task', description: 'Charged once per completed task' },
  { value: 'subscription', label: 'Subscription', description: 'Monthly flat-rate access' },
  { value: 'free', label: 'Free', description: 'No charge to callers' },
] as const;

function loadDraft(): AgentRegistrationDraft {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (raw) return JSON.parse(raw) as AgentRegistrationDraft;
  } catch {
    // ignore corrupt draft
  }
  return { identity: {}, capabilities: {}, pricing: {} };
}

function saveDraft(draft: Partial<AgentRegistrationDraft>): void {
  try {
    const existing = loadDraft();
    localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify({ ...existing, ...draft }));
  } catch {
    // ignore storage errors
  }
}

export interface AgentRegistrationWizardProps {
  walletAddress: string;
  onSuccess?: (txHash: string) => void;
  onCancel?: () => void;
}

export const AgentRegistrationWizard: React.FC<AgentRegistrationWizardProps> = ({
  walletAddress,
  onSuccess,
  onCancel,
}) => {
  const [step, setStep] = useState(0);
  const draft = loadDraft();

  const { status, txHash, error, estimatedGas, submit, reset } = useAgentRegistration();

  // ── Step 1: Identity ────────────────────────────────────────────────
  const identityForm = useForm<IdentityFormValues>({
    resolver: zodResolver(identitySchema),
    defaultValues: {
      name: draft.identity.name ?? '',
      description: draft.identity.description ?? '',
      version: draft.identity.version ?? '1.0.0',
      endpoint: draft.identity.endpoint ?? '',
      tags: draft.identity.tags ?? ([] as unknown as undefined),
    },
  });

  // ── Step 2: Capabilities ────────────────────────────────────────────
  const capForm = useForm<CapabilitiesFormValues>({
    resolver: zodResolver(capabilitiesSchema),
    defaultValues: {
      capabilities: draft.capabilities.capabilities ?? [],
    },
  });

  // ── Step 3: Pricing ─────────────────────────────────────────────────
  const pricingForm = useForm<PricingFormValues>({
    resolver: zodResolver(pricingSchema),
    defaultValues: {
      pricePerTask: draft.pricing.pricePerTask ?? 1,
      currency: draft.pricing.currency ?? 'XLM',
      paymentModel: draft.pricing.paymentModel ?? 'per_task',
    },
  });

  // Auto-advance on confirmed
  useEffect(() => {
    if (status === 'confirmed' && txHash) {
      onSuccess?.(txHash);
    }
  }, [status, txHash, onSuccess]);

  const handleIdentityNext = identityForm.handleSubmit((data) => {
    saveDraft({ identity: data });
    setStep(1);
  });

  const handleCapNext = capForm.handleSubmit((data) => {
    saveDraft({ capabilities: data });
    setStep(2);
  });

  const handlePricingNext = pricingForm.handleSubmit((data) => {
    saveDraft({ pricing: data });
    setStep(3);
  });

  const handleSubmit = useCallback(async () => {
    const identity = identityForm.getValues();
    const capabilities = capForm.getValues();
    const pricing = pricingForm.getValues();

    await submit({
      name: identity.name,
      description: identity.description,
      version: identity.version,
      endpoint: identity.endpoint,
      tags: Array.isArray(identity.tags) ? identity.tags : [],
      capabilities: capabilities.capabilities,
      pricePerTask: pricing.pricePerTask,
      currency: pricing.currency,
      paymentModel: pricing.paymentModel,
      walletAddress,
    });
  }, [identityForm, capForm, pricingForm, submit, walletAddress]);

  const handleReset = useCallback(() => {
    reset();
    identityForm.reset();
    capForm.reset();
    pricingForm.reset();
    setStep(0);
    try {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      // ignore
    }
  }, [reset, identityForm, capForm, pricingForm]);

  const identityValues = identityForm.watch();
  const capValues = capForm.watch();
  const pricingValues = pricingForm.watch();

  const isSubmitting = status === 'submitting' || status === 'polling';

  return (
    <div className={styles.wizard}>
      <RegistrationStepper steps={STEPS} currentStep={step} />

      <AnimatePresence mode="wait">
        {/* ── Step 0: Identity ── */}
        {step === 0 && (
          <motion.div
            key="identity"
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -24 }}
            transition={{ duration: 0.25 }}
            className={styles.stepPanel}
          >
            <div className={styles.stepHeader}>
              <Bot size={20} className={styles.stepIcon} aria-hidden />
              <h2 className={styles.stepTitle}>Agent Identity</h2>
            </div>

            <form onSubmit={handleIdentityNext} noValidate>
              <div className={styles.field}>
                <label htmlFor="name" className={styles.label}>
                  Name <span aria-hidden>*</span>
                </label>
                <input
                  id="name"
                  className={styles.input}
                  placeholder="My Research Agent"
                  aria-required="true"
                  aria-describedby="name-error"
                  {...identityForm.register('name')}
                />
                {identityForm.formState.errors.name && (
                  <span id="name-error" className={styles.error} role="alert">
                    {identityForm.formState.errors.name.message}
                  </span>
                )}
              </div>

              <div className={styles.field}>
                <label htmlFor="description" className={styles.label}>
                  Description <span aria-hidden>*</span>
                </label>
                <textarea
                  id="description"
                  className={styles.textarea}
                  rows={3}
                  placeholder="Describe what this agent does…"
                  aria-required="true"
                  aria-describedby="desc-error"
                  {...identityForm.register('description')}
                />
                {identityForm.formState.errors.description && (
                  <span id="desc-error" className={styles.error} role="alert">
                    {identityForm.formState.errors.description.message}
                  </span>
                )}
              </div>

              <div className={styles.row}>
                <div className={styles.field}>
                  <label htmlFor="version" className={styles.label}>
                    Version <span aria-hidden>*</span>
                  </label>
                  <input
                    id="version"
                    className={styles.input}
                    placeholder="1.0.0"
                    aria-required="true"
                    aria-describedby="version-error"
                    {...identityForm.register('version')}
                  />
                  {identityForm.formState.errors.version && (
                    <span id="version-error" className={styles.error} role="alert">
                      {identityForm.formState.errors.version.message}
                    </span>
                  )}
                </div>

                <div className={`${styles.field} ${styles.fieldGrow}`}>
                  <label htmlFor="endpoint" className={styles.label}>
                    Endpoint URL <span aria-hidden>*</span>
                  </label>
                  <input
                    id="endpoint"
                    type="url"
                    className={styles.input}
                    placeholder="https://my-agent.example.com"
                    aria-required="true"
                    aria-describedby="endpoint-error"
                    {...identityForm.register('endpoint')}
                  />
                  {identityForm.formState.errors.endpoint && (
                    <span id="endpoint-error" className={styles.error} role="alert">
                      {identityForm.formState.errors.endpoint.message}
                    </span>
                  )}
                </div>
              </div>

              <div className={styles.field}>
                <label htmlFor="tags" className={styles.label}>
                  Tags{' '}
                  <span className={styles.labelHint}>(comma-separated, optional)</span>
                </label>
                <input
                  id="tags"
                  className={styles.input}
                  placeholder="nlp, finance, multilingual"
                  {...identityForm.register('tags')}
                />
              </div>

              <div className={styles.actions}>
                {onCancel && (
                  <button type="button" className={styles.btnSecondary} onClick={onCancel}>
                    Cancel
                  </button>
                )}
                <button type="submit" className={styles.btnPrimary}>
                  Next: Capabilities →
                </button>
              </div>
            </form>
          </motion.div>
        )}

        {/* ── Step 1: Capabilities ── */}
        {step === 1 && (
          <motion.div
            key="capabilities"
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -24 }}
            transition={{ duration: 0.25 }}
            className={styles.stepPanel}
          >
            <div className={styles.stepHeader}>
              <Wrench size={20} className={styles.stepIcon} aria-hidden />
              <h2 className={styles.stepTitle}>Capabilities</h2>
            </div>

            <form onSubmit={handleCapNext} noValidate>
              <fieldset className={styles.fieldset}>
                <legend className={styles.label}>
                  Select capabilities <span aria-hidden>*</span>
                </legend>
                <div className={styles.capGrid}>
                  {CAPABILITY_OPTIONS.map((opt) => {
                    const selected = capForm.watch('capabilities') ?? [];
                    const checked = selected.includes(opt.value);
                    return (
                      <label
                        key={opt.value}
                        className={`${styles.capOption} ${checked ? styles.capOptionSelected : ''}`}
                      >
                        <input
                          type="checkbox"
                          value={opt.value}
                          className={styles.capCheckbox}
                          {...capForm.register('capabilities')}
                        />
                        <span>{opt.label}</span>
                      </label>
                    );
                  })}
                </div>
                {capForm.formState.errors.capabilities && (
                  <span className={styles.error} role="alert">
                    {capForm.formState.errors.capabilities.message}
                  </span>
                )}
              </fieldset>

              <div className={styles.actions}>
                <button
                  type="button"
                  className={styles.btnSecondary}
                  onClick={() => setStep(0)}
                >
                  ← Back
                </button>
                <button type="submit" className={styles.btnPrimary}>
                  Next: Pricing →
                </button>
              </div>
            </form>
          </motion.div>
        )}

        {/* ── Step 2: Pricing ── */}
        {step === 2 && (
          <motion.div
            key="pricing"
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -24 }}
            transition={{ duration: 0.25 }}
            className={styles.stepPanel}
          >
            <div className={styles.stepHeader}>
              <DollarSign size={20} className={styles.stepIcon} aria-hidden />
              <h2 className={styles.stepTitle}>Pricing</h2>
            </div>

            <form onSubmit={handlePricingNext} noValidate>
              <div className={styles.field}>
                <label htmlFor="paymentModel" className={styles.label}>
                  Payment model <span aria-hidden>*</span>
                </label>
                <div className={styles.modelGrid}>
                  {PAYMENT_MODELS.map((m) => {
                    const selected = pricingForm.watch('paymentModel');
                    return (
                      <label
                        key={m.value}
                        className={`${styles.modelOption} ${selected === m.value ? styles.modelOptionSelected : ''}`}
                      >
                        <input
                          type="radio"
                          value={m.value}
                          className={styles.modelRadio}
                          {...pricingForm.register('paymentModel')}
                        />
                        <span className={styles.modelLabel}>{m.label}</span>
                        <span className={styles.modelDesc}>{m.description}</span>
                      </label>
                    );
                  })}
                </div>
                {pricingForm.formState.errors.paymentModel && (
                  <span className={styles.error} role="alert">
                    {pricingForm.formState.errors.paymentModel.message}
                  </span>
                )}
              </div>

              <div className={styles.field}>
                <label htmlFor="pricePerTask" className={styles.label}>
                  Price per task (XLM) <span aria-hidden>*</span>
                </label>
                <input
                  id="pricePerTask"
                  type="number"
                  step="0.0001"
                  min="0.0001"
                  className={styles.input}
                  style={{ maxWidth: '12rem' }}
                  aria-describedby="price-error"
                  {...pricingForm.register('pricePerTask', { valueAsNumber: true })}
                />
                {pricingForm.formState.errors.pricePerTask && (
                  <span id="price-error" className={styles.error} role="alert">
                    {pricingForm.formState.errors.pricePerTask.message}
                  </span>
                )}
              </div>

              <div className={styles.actions}>
                <button
                  type="button"
                  className={styles.btnSecondary}
                  onClick={() => setStep(1)}
                >
                  ← Back
                </button>
                <button type="submit" className={styles.btnPrimary}>
                  Next: Review →
                </button>
              </div>
            </form>
          </motion.div>
        )}

        {/* ── Step 3: Review & Submit ── */}
        {step === 3 && (
          <motion.div
            key="review"
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -24 }}
            transition={{ duration: 0.25 }}
            className={styles.stepPanel}
          >
            <div className={styles.stepHeader}>
              <ClipboardCheck size={20} className={styles.stepIcon} aria-hidden />
              <h2 className={styles.stepTitle}>Review &amp; Submit</h2>
            </div>

            {status !== 'confirmed' && status !== 'failed' && (
              <>
                <dl className={styles.summary}>
                  <div className={styles.summaryRow}>
                    <dt>Name</dt>
                    <dd>{identityValues.name}</dd>
                  </div>
                  <div className={styles.summaryRow}>
                    <dt>Description</dt>
                    <dd>{identityValues.description}</dd>
                  </div>
                  <div className={styles.summaryRow}>
                    <dt>Version</dt>
                    <dd>{identityValues.version}</dd>
                  </div>
                  <div className={styles.summaryRow}>
                    <dt>Endpoint</dt>
                    <dd className={styles.mono}>{identityValues.endpoint}</dd>
                  </div>
                  {Array.isArray(identityValues.tags) && identityValues.tags.length > 0 && (
                    <div className={styles.summaryRow}>
                      <dt>Tags</dt>
                      <dd>{identityValues.tags.join(', ')}</dd>
                    </div>
                  )}
                  <div className={styles.summaryRow}>
                    <dt>Capabilities</dt>
                    <dd>
                      <div className={styles.pills}>
                        {capValues.capabilities?.map((c) => (
                          <span key={c} className={styles.pill}>
                            {c}
                          </span>
                        ))}
                      </div>
                    </dd>
                  </div>
                  <div className={styles.summaryRow}>
                    <dt>Payment model</dt>
                    <dd>{pricingValues.paymentModel}</dd>
                  </div>
                  <div className={styles.summaryRow}>
                    <dt>Price per task</dt>
                    <dd>
                      {pricingValues.pricePerTask} {pricingValues.currency}
                    </dd>
                  </div>
                  <div className={`${styles.summaryRow} ${styles.summaryGasFee}`}>
                    <dt>Estimated gas fee</dt>
                    <dd>{estimatedGas} XLM</dd>
                  </div>
                </dl>

                {error && (
                  <div className={styles.errorBanner} role="alert">
                    <AlertCircle size={16} aria-hidden />
                    {error}
                  </div>
                )}

                <div className={styles.actions}>
                  <button
                    type="button"
                    className={styles.btnSecondary}
                    onClick={() => setStep(2)}
                    disabled={isSubmitting}
                  >
                    ← Back
                  </button>
                  <button
                    type="button"
                    className={styles.btnPrimary}
                    onClick={handleSubmit}
                    disabled={isSubmitting}
                    aria-busy={isSubmitting}
                  >
                    {isSubmitting
                      ? status === 'polling'
                        ? 'Confirming…'
                        : 'Submitting…'
                      : 'Submit Registration'}
                  </button>
                </div>
              </>
            )}

            {status === 'confirmed' && txHash && (
              <div className={styles.successPanel} role="status">
                <CheckCircle size={40} className={styles.successIcon} aria-hidden />
                <h3 className={styles.successTitle}>Registration confirmed!</h3>
                <p className={styles.successBody}>
                  Your agent has been registered on-chain.
                </p>
                <p className={styles.txHash}>
                  Tx: <span className={styles.mono}>{txHash}</span>
                </p>
              </div>
            )}

            {status === 'failed' && (
              <div className={styles.failPanel} role="alert">
                <AlertCircle size={40} className={styles.failIcon} aria-hidden />
                <h3 className={styles.failTitle}>Registration failed</h3>
                <p className={styles.failBody}>{error}</p>
                <button
                  type="button"
                  className={styles.btnPrimary}
                  onClick={handleReset}
                >
                  Start over
                </button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default AgentRegistrationWizard;
