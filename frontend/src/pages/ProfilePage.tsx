import React, { useState, useCallback, useEffect, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { QRCodeSVG } from 'qrcode.react';
import { User, LogOut, Pencil, Camera, Check, X } from 'lucide-react';
import { useWallet } from '../hooks/useWallet';
import { useTheme } from '../hooks/useTheme';
import { useProfile, validateDisplayName } from '../hooks/useProfile';
import { useToast } from '../hooks/useToast';
import { useOnboarding } from '../context/OnboardingContext';
import { CopyButton } from '../components/common/CopyButton';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { WalletQRCode } from '../components/wallet/WalletQRCode';
import { SkeletonText } from '../components/common/Skeleton';
import {
  AvatarCropModal,
  validateAvatarFile,
} from '../components/profile/AvatarCropModal';
import styles from './ProfilePage.module.css';

// ── helpers ──────────────────────────────────────────────────────────────────

function truncateAddress(addr: string): string {
  if (addr.length <= 12) return addr;
  return `${addr.slice(0, 6)}…${addr.slice(-6)}`;
}

function statusBadgeClass(status: string): string {
  if (status === 'completed') return styles.badgeCompleted;
  if (status === 'running') return styles.badgeRunning;
  if (status === 'failed') return styles.badgeFailed;
  return styles.badgePending;
}

// ── Toggle switch ─────────────────────────────────────────────────────────────

interface ToggleSwitchProps {
  id: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  sub?: string;
  disabled?: boolean;
}

const ToggleSwitch: React.FC<ToggleSwitchProps> = ({
  id,
  checked,
  onChange,
  label,
  sub,
  disabled,
}) => (
  <div className={styles.toggleRow}>
    <label htmlFor={id} className={styles.toggleLabel}>
      {label}
      {sub && <span className={styles.toggleSub}>{sub}</span>}
    </label>
    <span className={styles.toggle}>
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        disabled={disabled}
        aria-label={label}
      />
      <span className={styles.toggleTrack} />
    </span>
  </div>
);

// ── ProfilePage ──────────────────────────────────────────────────────────────

const ProfilePage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { address, connected, disconnect } = useWallet();
  const { mode, setMode } = useTheme();
  const { showToast } = useToast();
  const onboarding = useOnboarding();

  const {
    stats,
    displayName,
    avatarUrl,
    notificationPrefs,
    loadingStats,
    savingPrefs,
    savingProfile,
    profileError,
    validationErrors,
    updateNotificationPref,
    saveProfile,
    clearProfileErrors,
  } = useProfile(address ?? null);

  const [showQR, setShowQR] = useState(false);
  const [showDisconnectConfirm, setShowDisconnectConfirm] = useState(false);

  // Editable profile state
  const [isEditingName, setIsEditingName] = useState(false);
  const [draftName, setDraftName] = useState(displayName);
  const [draftAvatar, setDraftAvatar] = useState<string | null>(avatarUrl);
  const [inlineNameError, setInlineNameError] = useState<string | null>(null);
  const [inlineAvatarError, setInlineAvatarError] = useState<string | null>(null);
  const [cropSource, setCropSource] = useState<{ url: string; mimeType: string } | null>(null);
  const [pendingNavigation, setPendingNavigation] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Keep draft synced when profile loads from server/cache
  useEffect(() => {
    setDraftName(displayName);
  }, [displayName]);

  useEffect(() => {
    setDraftAvatar(avatarUrl);
  }, [avatarUrl]);

  const hasUnsavedChanges =
    (isEditingName && draftName.trim() !== displayName) || draftAvatar !== avatarUrl;

  // Prompt browser tab close / reload when unsaved changes exist
  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedChanges]);

  // Redirect if wallet not connected
  useEffect(() => {
    if (!connected) navigate('/wallet', { replace: true });
  }, [connected, navigate]);

  const handleGuardedNavigate = useCallback(
    (to: string, event?: React.MouseEvent) => {
      if (hasUnsavedChanges) {
        event?.preventDefault();
        setPendingNavigation(to);
      }
    },
    [hasUnsavedChanges]
  );

  const handleConfirmLeave = useCallback(() => {
    const dest = pendingNavigation;
    setPendingNavigation(null);
    setIsEditingName(false);
    setDraftName(displayName);
    setDraftAvatar(avatarUrl);
    if (dest) navigate(dest);
  }, [pendingNavigation, displayName, avatarUrl, navigate]);

  const handleDisconnect = useCallback(() => {
    disconnect();
    showToast('Wallet disconnected', 'info');
    navigate('/wallet', { replace: true });
  }, [disconnect, navigate, showToast]);

  const handleStartEditName = () => {
    setDraftName(displayName);
    setInlineNameError(null);
    clearProfileErrors();
    setIsEditingName(true);
  };

  const handleCancelEditName = () => {
    setDraftName(displayName);
    setInlineNameError(null);
    clearProfileErrors();
    setIsEditingName(false);
  };

  const handleSaveProfile = async (event?: React.FormEvent) => {
    event?.preventDefault();
    const err = isEditingName ? validateDisplayName(draftName) : null;
    if (err) {
      setInlineNameError(err);
      return;
    }
    setInlineNameError(null);
    const ok = await saveProfile({
      displayName: isEditingName ? draftName : undefined,
      avatarUrl: draftAvatar !== avatarUrl ? draftAvatar : undefined,
    });
    if (ok) {
      setIsEditingName(false);
      showToast('Profile updated', 'success');
    }
  };

  const handleAvatarFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const fileErr = validateAvatarFile(file);
    if (fileErr) {
      setInlineAvatarError(fileErr);
      return;
    }

    setInlineAvatarError(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCropSource({ url: reader.result, mimeType: file.type });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCropConfirm = (croppedDataUrl: string) => {
    setDraftAvatar(croppedDataUrl);
    setCropSource(null);
    setInlineAvatarError(null);
  };

  if (!address) return null;

  const truncated = truncateAddress(address);
  const displayedNameError = inlineNameError ?? validationErrors.displayName ?? null;
  const displayedAvatarError = inlineAvatarError ?? validationErrors.avatar ?? null;

  // Recent tasks pulled from localStorage optimistic cache
  const recentTasks: Array<{ taskId: string; prompt: string; status: string }> = [];
  try {
    const raw = localStorage.getItem('pending_tasks');
    if (raw) {
      const parsed = JSON.parse(raw) as Array<{
        taskId: string;
        prompt: string;
        status: string;
      }>;
      recentTasks.push(...parsed.slice(0, 5));
    }
  } catch {
    // ignore
  }

  return (
    <main className={styles.page} data-testid="profile-page">
      {/* ── Header ── */}
      <div className={styles.header}>
        <User size={22} aria-hidden="true" />
        <h1 className={styles.pageTitle}>{t('nav.profile', 'Profile')}</h1>
      </div>

      {/* ── Editable Identity (Avatar + Display Name) ── */}
      <section className={styles.panel} aria-label="Profile identity">
        <p className={styles.sectionTitle}>Identity</p>
        <form
          className={styles.identityCard}
          onSubmit={handleSaveProfile}
          data-testid="profile-identity-form"
        >
          <div className={styles.avatarColumn}>
            <div className={styles.avatarFrame} data-testid="profile-avatar-preview">
              {draftAvatar ? (
                <img
                  src={draftAvatar}
                  alt={displayName ? `${displayName} avatar` : 'Profile avatar'}
                  className={styles.avatarImage}
                />
              ) : (
                <User size={34} aria-hidden="true" className={styles.avatarPlaceholderIcon} />
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png"
              className={styles.hiddenFileInput}
              onChange={handleAvatarFileChange}
              aria-label="Upload avatar image"
              data-testid="avatar-file-input"
            />
            <button
              type="button"
              className={styles.uploadAvatarBtn}
              onClick={() => fileInputRef.current?.click()}
              data-testid="upload-avatar-btn"
            >
              <Camera size={14} aria-hidden="true" />
              Upload avatar
            </button>
            <span className={styles.avatarHint}>JPEG or PNG, max 2 MB</span>
            {displayedAvatarError && (
              <p className={styles.fieldError} role="alert" data-testid="avatar-error">
                {displayedAvatarError}
              </p>
            )}
          </div>

          <div className={styles.identityFields}>
            <div className={styles.fieldGroup}>
              <label htmlFor="profile-display-name" className={styles.addressLabel}>
                Display Name
              </label>

              {isEditingName ? (
                <div className={styles.inlineEditRow}>
                  <input
                    id="profile-display-name"
                    type="text"
                    className={styles.nameInput}
                    value={draftName}
                    onChange={(e) => {
                      setDraftName(e.target.value);
                      if (inlineNameError) setInlineNameError(null);
                    }}
                    placeholder="Enter display name"
                    maxLength={50}
                    aria-invalid={Boolean(displayedNameError)}
                    aria-describedby={displayedNameError ? 'display-name-error' : undefined}
                    data-testid="display-name-input"
                  />
                  <button
                    type="submit"
                    className={styles.saveBtn}
                    disabled={savingProfile}
                    data-testid="save-profile-btn"
                  >
                    <Check size={14} aria-hidden="true" />
                    {savingProfile ? 'Saving…' : 'Save'}
                  </button>
                  <button
                    type="button"
                    className={styles.cancelEditBtn}
                    onClick={handleCancelEditName}
                    disabled={savingProfile}
                    data-testid="cancel-edit-name-btn"
                  >
                    <X size={14} aria-hidden="true" />
                    Cancel
                  </button>
                </div>
              ) : (
                <div className={styles.displayNameRow}>
                  <span
                    className={styles.displayNameValue}
                    data-testid="display-name-value"
                  >
                    {displayName || 'Unnamed Explorer'}
                  </span>
                  <button
                    type="button"
                    className={styles.editInlineBtn}
                    onClick={handleStartEditName}
                    aria-label="Edit display name"
                    data-testid="edit-display-name-btn"
                  >
                    <Pencil size={13} aria-hidden="true" />
                    Edit
                  </button>
                </div>
              )}

              {displayedNameError && (
                <p
                  id="display-name-error"
                  className={styles.fieldError}
                  role="alert"
                  data-testid="display-name-error"
                >
                  {displayedNameError}
                </p>
              )}
            </div>

            {draftAvatar !== avatarUrl && !isEditingName && (
              <div className={styles.pendingAvatarActions}>
                <button
                  type="submit"
                  className={styles.saveBtn}
                  disabled={savingProfile}
                  data-testid="save-avatar-btn"
                >
                  <Check size={14} aria-hidden="true" />
                  {savingProfile ? 'Saving…' : 'Save avatar'}
                </button>
                <button
                  type="button"
                  className={styles.cancelEditBtn}
                  onClick={() => setDraftAvatar(avatarUrl)}
                  disabled={savingProfile}
                >
                  Discard
                </button>
              </div>
            )}

            {profileError && !displayedNameError && (
              <p className={styles.fieldError} role="alert" data-testid="profile-save-error">
                {profileError}
              </p>
            )}
          </div>
        </form>
      </section>

      {/* ── Wallet address card ── */}
      <section className={styles.panel} aria-label={t('profile.wallet', 'Wallet')}>
        <p className={styles.sectionTitle}>{t('profile.wallet', 'Wallet')}</p>
        <div className={styles.addressCard}>
          <button
            className={styles.qrThumb}
            onClick={() => setShowQR(true)}
            aria-label="Open QR code modal"
            type="button"
          >
            <QRCodeSVG
              value={address}
              size={56}
              bgColor="transparent"
              fgColor="#f1f5f9"
              level="M"
            />
          </button>

          <div className={styles.addressInfo}>
            <span className={styles.addressLabel}>{t('profile.publicKey', 'Public Key')}</span>
            <div className={styles.addressRow}>
              <span className={styles.addressText}>{truncated}</span>
              <CopyButton text={address} label="Copy" iconSize={14} />
            </div>
            {stats && (
              <>
                <span className={styles.ageMeta}>
                  Account age: {stats.accountAgeDays} days
                </span>
                <span className={styles.tasksMeta}>
                  {stats.totalTasksSubmitted} tasks submitted
                </span>
              </>
            )}
          </div>
        </div>
      </section>

      {/* ── Stats grid ── */}
      <section className={styles.panel} aria-label={t('profile.stats', 'Stats')}>
        <p className={styles.sectionTitle}>{t('profile.stats', 'Stats')}</p>
        {loadingStats ? (
          <SkeletonText lines={2} />
        ) : (
          <div className={styles.statsGrid}>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>{t('profile.xlmSpent', 'XLM Spent')}</span>
              <span className={styles.statValue}>
                {stats ? stats.totalXLMSpent.toFixed(2) : '—'}
              </span>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>{t('profile.successRate', 'Success Rate')}</span>
              <span className={styles.statValue}>
                {stats ? `${stats.successRate.toFixed(0)}%` : '—'}
              </span>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>{t('profile.avgCost', 'Avg Cost')}</span>
              <span className={styles.statValue}>
                {stats ? `${stats.averageTaskCostXLM.toFixed(2)} XLM` : '—'}
              </span>
            </div>
            <div className={styles.statCard}>
              <span className={styles.statLabel}>{t('profile.topAgent', 'Top Agent')}</span>
              <span className={styles.statValue}>
                {stats?.favoriteCapability ?? '—'}
              </span>
            </div>
          </div>
        )}
      </section>

      {/* ── Recent tasks ── */}
      <section className={styles.panel} aria-label={t('profile.recentTasks', 'Recent Tasks')}>
        <p className={styles.sectionTitle}>{t('profile.recentTasks', 'Recent Tasks')}</p>
        {loadingStats ? (
          <SkeletonText lines={3} />
        ) : recentTasks.length > 0 ? (
          <ul className={styles.taskList} role="list">
            {recentTasks.map((taskItem) => (
              <li key={taskItem.taskId} className={styles.taskItem}>
                <span className={styles.taskPrompt} title={taskItem.prompt}>
                  {taskItem.prompt}
                </span>
                <span className={`${styles.taskBadge} ${statusBadgeClass(taskItem.status)}`}>
                  {taskItem.status}
                </span>
                <Link
                  to={`/tasks/${taskItem.taskId}`}
                  className={styles.taskLink}
                  aria-label={`View task ${taskItem.taskId}`}
                >
                  {t('common.view', 'View')} →
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)' }}>
            {t('profile.noRecentTasks', 'No recent tasks.')}{' '}
            <Link to="/tasks/new" style={{ color: 'var(--accent)' }}>
              {t('profile.submitOne', 'Submit one')}
            </Link>
          </p>
        )}
        <Link
          to="/tasks"
          style={{
            display: 'inline-block',
            marginTop: '0.75rem',
            fontSize: '0.8125rem',
            color: 'var(--accent)',
            textDecoration: 'none',
          }}
          onClick={(e) => handleGuardedNavigate('/tasks', e)}
        >
          {t('profile.viewAllTasks', 'View all tasks →')}
        </Link>
      </section>

      {/* ── Notification preferences ── */}
      <section className={styles.panel} aria-label={t('profile.notifications', 'Notifications')}>
        <p className={styles.sectionTitle}>{t('profile.notifications', 'Notifications')}</p>
        <div className={styles.toggleList}>
          <ToggleSwitch
            id="notif-task-completed"
            checked={notificationPrefs.task_completed}
            onChange={(v) => updateNotificationPref('task_completed', v)}
            label={t('profile.taskCompleted', 'Task completed')}
            sub={t('profile.taskCompletedSub', 'Notify when a task finishes successfully')}
            disabled={savingPrefs}
          />
          <ToggleSwitch
            id="notif-payment-received"
            checked={notificationPrefs.payment_received}
            onChange={(v) => updateNotificationPref('payment_received', v)}
            label={t('profile.paymentReceived', 'Payment received')}
            sub={t('profile.paymentReceivedSub', 'Notify when XLM is credited to your wallet')}
            disabled={savingPrefs}
          />
          <ToggleSwitch
            id="notif-agent-failed"
            checked={notificationPrefs.agent_failed}
            onChange={(v) => updateNotificationPref('agent_failed', v)}
            label={t('profile.agentFailed', 'Agent failed')}
            sub={t('profile.agentFailedSub', 'Notify when a DAG node encounters an error')}
            disabled={savingPrefs}
          />
        </div>
      </section>

      {/* ── App preferences ── */}
      <section className={styles.panel} aria-label={t('profile.preferences', 'Preferences')}>
        <p className={styles.sectionTitle}>{t('profile.preferences', 'Preferences')}</p>
        <div className={styles.toggleList}>
          <div className={styles.toggleRow}>
            <label htmlFor="pref-theme" className={styles.toggleLabel}>
              {t('profile.theme', 'Theme')}
            </label>
            <select
              id="pref-theme"
              className={styles.prefSelect}
              value={mode}
              onChange={(e) => setMode(e.target.value as 'light' | 'dark' | 'system')}
              aria-label={t('profile.theme', 'Theme')}
            >
              <option value="system">{t('profile.themeSystem', 'System')}</option>
              <option value="dark">{t('profile.themeDark', 'Dark')}</option>
              <option value="light">{t('profile.themeLight', 'Light')}</option>
            </select>
          </div>

          <div className={styles.toggleRow}>
            <label htmlFor="pref-language" className={styles.toggleLabel}>
              {t('profile.language', 'Language')}
            </label>
            <select
              id="pref-language"
              className={styles.prefSelect}
              value={i18n.resolvedLanguage ?? i18n.language}
              onChange={(e) => {
                const lng = e.target.value;
                try {
                  localStorage.setItem('ainet_locale', lng);
                } catch {
                  // ignore storage errors
                }
                void i18n.changeLanguage(lng);
              }}
              aria-label={t('profile.language', 'Language')}
              data-testid="profile-language-switcher"
            >
              <option value="en">English</option>
              <option value="es">Español</option>
              <option value="zh">中文</option>
            </select>
          </div>

          {/* Onboarding Tour */}
          <div className={styles.toggleRow}>
            <div className={styles.toggleLabel}>
              Onboarding Tour
              <span className={styles.toggleSub}>
                Replay the guided walkthrough for dashboard metrics, tasks, agents, and wallet
              </span>
            </div>
            <button
              type="button"
              className={styles.tourBtn}
              onClick={handleRestartTour}
              data-testid="restart-onboarding-tour-btn"
            >
              <Compass size={15} aria-hidden="true" />
              Restart tour
            </button>
          </div>
        </div>
      </section>

      {/* ── Danger zone ── */}
      <section className={`${styles.panel} ${styles.dangerZone}`} aria-label={t('profile.dangerZone', 'Danger Zone')}>
        <p className={`${styles.sectionTitle} ${styles.dangerTitle}`}>{t('profile.dangerZone', 'Danger Zone')}</p>
        <button
          className={styles.disconnectBtn}
          onClick={() => setShowDisconnectConfirm(true)}
          type="button"
        >
          <LogOut size={15} aria-hidden="true" />
          {t('profile.disconnectWallet', 'Disconnect Wallet')}
        </button>
      </section>

      {/* ── Modals ── */}
      {cropSource && (
        <AvatarCropModal
          imageSrc={cropSource.url}
          mimeType={cropSource.mimeType}
          onConfirm={handleCropConfirm}
          onCancel={() => setCropSource(null)}
        />
      )}

      {showQR && <WalletQRCode publicKey={address} onClose={() => setShowQR(false)} />}

      {pendingNavigation && (
        <ConfirmDialog
          open={Boolean(pendingNavigation)}
          title="Leave page?"
          description="You have unsaved profile changes. Are you sure you want to leave without saving?"
          confirmLabel="Leave page"
          cancelLabel="Stay"
          onConfirm={handleConfirmLeave}
          onCancel={() => setPendingNavigation(null)}
        />
      )}

      {showDisconnectConfirm && (
        <ConfirmDialog
          open={showDisconnectConfirm}
          title={t('profile.disconnectWallet', 'Disconnect Wallet')}
          description={t('profile.disconnectDescription', 'You are about to disconnect your Stellar wallet from ai-net.')}
          consequence={t('profile.disconnectConsequence', 'Any pending task payments will be cancelled and cannot be recovered.')}
          confirmLabel={t('common.disconnect', 'Disconnect')}
          cancelLabel={t('profile.keepConnected', 'Keep Connected')}
          onConfirm={handleDisconnect}
          onCancel={() => setShowDisconnectConfirm(false)}
        />
      )}
    </main>
  );
};

export default ProfilePage;
