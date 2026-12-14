'use client';

import { useEffect } from 'react';
import { syncOutbox } from '@/lib/offline-sync';

export function PwaRegistrar() {
  useEffect(() => {
    if (typeof window === 'undefined') return;

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
        // Non-fatal in unsupported/private environments
      });
    }

    const handleOnline = () => {
      void syncOutbox();
    };

    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  return null;
}
