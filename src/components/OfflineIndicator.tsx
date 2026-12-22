import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[calc(70px+env(safe-area-inset-bottom))] lg:bottom-4 left-1/2 -translate-x-1/2 lg:left-4 lg:translate-x-0 z-[70] flex items-center gap-2 rounded-full lg:rounded-lg bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-lg whitespace-nowrap"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline Mode — Changes saved locally</span>
    </div>
  );
};
