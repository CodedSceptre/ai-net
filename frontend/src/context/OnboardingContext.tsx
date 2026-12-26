import { createContext, useContext, type ReactNode } from 'react';
import { WalletContext } from './WalletContext';
import { useOnboardingTour } from '../hooks/useOnboardingTour';

const OnboardingContext = createContext<ReturnType<typeof useOnboardingTour> | null>(null);

export function OnboardingProvider({ children }: { children: ReactNode }) {
  const wallet = useContext(WalletContext);
  const tour = useOnboardingTour({
    isWalletConnected: wallet ? wallet.connected : true,
  });
  return <OnboardingContext.Provider value={tour}>{children}</OnboardingContext.Provider>;
}

export function useOnboarding() {
  return useContext(OnboardingContext);
}
