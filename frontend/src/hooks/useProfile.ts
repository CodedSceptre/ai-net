import { useState, useEffect, useCallback } from 'react';
import { apiClient } from '../services/api';

export interface NotificationPreferences {
  task_completed: boolean;
  payment_received: boolean;
  agent_failed: boolean;
}

export interface ProfileStats {
  totalXLMSpent: number;
  successRate: number;
  averageTaskCostXLM: number;
  favoriteCapability: string;
  totalTasksSubmitted: number;
  accountAgeDays: number;
  displayName?: string;
  avatarUrl?: string | null;
}

export interface ProfileValidationErrors {
  displayName?: string;
  avatar?: string;
}

export interface SaveProfilePayload {
  displayName?: string;
  avatarUrl?: string | null;
}

export interface UseProfileResult {
  stats: ProfileStats | null;
  displayName: string;
  avatarUrl: string | null;
  notificationPrefs: NotificationPreferences;
  loadingStats: boolean;
  errorStats: string | null;
  savingPrefs: boolean;
  savingProfile: boolean;
  profileError: string | null;
  validationErrors: ProfileValidationErrors;
  updateNotificationPref: (key: keyof NotificationPreferences, value: boolean) => Promise<void>;
  saveProfile: (payload: SaveProfilePayload) => Promise<boolean>;
  clearProfileErrors: () => void;
}

const DEFAULT_PREFS: NotificationPreferences = {
  task_completed: true,
  payment_received: true,
  agent_failed: true,
};

const DEFAULT_STATS: ProfileStats = {
  totalXLMSpent: 0,
  successRate: 0,
  averageTaskCostXLM: 0,
  favoriteCapability: '—',
  totalTasksSubmitted: 0,
  accountAgeDays: 0,
};

const DISPLAY_NAME_MIN = 2;
const DISPLAY_NAME_MAX = 50;

export function validateDisplayName(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.length < DISPLAY_NAME_MIN) {
    return `Display name must be at least ${DISPLAY_NAME_MIN} characters.`;
  }
  if (trimmed.length > DISPLAY_NAME_MAX) {
    return `Display name must be ${DISPLAY_NAME_MAX} characters or fewer.`;
  }
  if (!/^[\p{L}\p{N}\s._-]+$/u.test(trimmed)) {
    return 'Display name may only contain letters, numbers, spaces, dots, hyphens, and underscores.';
  }
  return null;
}

function profileCacheKey(walletAddress: string): string {
  return `ainet_profile_${walletAddress}`;
}

function readCachedProfile(walletAddress: string): { displayName?: string; avatarUrl?: string | null } {
  try {
    const raw = localStorage.getItem(profileCacheKey(walletAddress));
    if (!raw) return {};
    return JSON.parse(raw) as { displayName?: string; avatarUrl?: string | null };
  } catch {
    return {};
  }
}

function writeCachedProfile(
  walletAddress: string,
  data: { displayName: string; avatarUrl: string | null }
): void {
  try {
    localStorage.setItem(profileCacheKey(walletAddress), JSON.stringify(data));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function useProfile(walletAddress: string | null): UseProfileResult {
  const [stats, setStats] = useState<ProfileStats | null>(null);
  const [displayName, setDisplayName] = useState<string>('');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);
  const [errorStats, setErrorStats] = useState<string | null>(null);
  const [notificationPrefs, setNotificationPrefs] =
    useState<NotificationPreferences>(DEFAULT_PREFS);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<ProfileValidationErrors>({});

  // Load stats, profile identity, and notification prefs when wallet address changes
  useEffect(() => {
    if (!walletAddress) {
      setStats(null);
      setDisplayName('');
      setAvatarUrl(null);
      return;
    }

    const cached = readCachedProfile(walletAddress);
    if (cached.displayName !== undefined) setDisplayName(cached.displayName);
    if (cached.avatarUrl !== undefined) setAvatarUrl(cached.avatarUrl);

    let cancelled = false;
    setLoadingStats(true);
    setErrorStats(null);

    Promise.all([
      apiClient
        .get<{ data: ProfileStats }>(`/api/wallets/${walletAddress}/profile`)
        .catch(() => null),
      apiClient
        .get<{ data: NotificationPreferences }>('/api/notifications/preferences')
        .catch(() => null),
    ])
      .then(([profileRes, prefsRes]) => {
        if (cancelled) return;
        const serverStats = (profileRes as unknown as { data?: ProfileStats } | null)?.data;
        if (serverStats) {
          setStats(serverStats);
          if (typeof serverStats.displayName === 'string') {
            setDisplayName(serverStats.displayName);
          }
          if (serverStats.avatarUrl !== undefined) {
            setAvatarUrl(serverStats.avatarUrl);
          }
        } else {
          setStats(DEFAULT_STATS);
        }

        const serverPrefs = (
          prefsRes as unknown as { data?: NotificationPreferences } | null
        )?.data;
        if (serverPrefs) {
          setNotificationPrefs(serverPrefs);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setErrorStats(err instanceof Error ? err.message : 'Failed to load profile');
          setStats(DEFAULT_STATS);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingStats(false);
      });

    return () => {
      cancelled = true;
    };
  }, [walletAddress]);

  const clearProfileErrors = useCallback(() => {
    setProfileError(null);
    setValidationErrors({});
  }, []);

  const saveProfile = useCallback(
    async (payload: SaveProfilePayload): Promise<boolean> => {
      if (!walletAddress) return false;

      const nextName =
        payload.displayName !== undefined ? payload.displayName.trim() : displayName;
      const nextAvatar =
        payload.avatarUrl !== undefined ? payload.avatarUrl : avatarUrl;

      const errors: ProfileValidationErrors = {};
      if (payload.displayName !== undefined) {
        const nameErr = validateDisplayName(nextName);
        if (nameErr) errors.displayName = nameErr;
      }

      if (Object.keys(errors).length > 0) {
        setValidationErrors(errors);
        setProfileError(null);
        return false;
      }

      const previousName = displayName;
      const previousAvatar = avatarUrl;

      // Optimistic update
      setValidationErrors({});
      setProfileError(null);
      setDisplayName(nextName);
      setAvatarUrl(nextAvatar);
      setSavingProfile(true);

      try {
        const response = await apiClient.put<{
          displayName?: string;
          avatarUrl?: string | null;
          data?: { displayName?: string; avatarUrl?: string | null };
        }>('/api/profile', {
          walletAddress,
          displayName: nextName,
          avatarUrl: nextAvatar,
        });

        const updated = response?.data ?? response;
        const confirmedName =
          typeof updated?.displayName === 'string' ? updated.displayName : nextName;
        const confirmedAvatar =
          updated?.avatarUrl !== undefined ? updated.avatarUrl : nextAvatar;

        setDisplayName(confirmedName);
        setAvatarUrl(confirmedAvatar);
        writeCachedProfile(walletAddress, {
          displayName: confirmedName,
          avatarUrl: confirmedAvatar,
        });
        return true;
      } catch (err: unknown) {
        // Revert optimistic update on failure
        setDisplayName(previousName);
        setAvatarUrl(previousAvatar);
        const message =
          err instanceof Error ? err.message : 'Failed to save profile changes.';
        setProfileError(message);
        if (payload.displayName !== undefined) {
          setValidationErrors({ displayName: message });
        }
        return false;
      } finally {
        setSavingProfile(false);
      }
    },
    [walletAddress, displayName, avatarUrl]
  );

  const updateNotificationPref = useCallback(
    async (key: keyof NotificationPreferences, value: boolean) => {
      const next = { ...notificationPrefs, [key]: value };
      setNotificationPrefs(next);
      setSavingPrefs(true);
      try {
        await apiClient.post('/api/notifications/preferences', next);
      } catch {
        setNotificationPrefs(notificationPrefs);
      } finally {
        setSavingPrefs(false);
      }
    },
    [notificationPrefs]
  );

  return {
    stats,
    displayName,
    avatarUrl,
    notificationPrefs,
    loadingStats,
    errorStats,
    savingPrefs,
    savingProfile,
    profileError,
    validationErrors,
    updateNotificationPref,
    saveProfile,
    clearProfileErrors,
  };
}
