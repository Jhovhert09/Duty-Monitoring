/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { AdminPortal } from './components/AdminPortal';
import { ScannerStation } from './components/ScannerStation';
import { useBrowserZoom } from './hooks/useBrowserZoom';

export default function App() {
  useBrowserZoom();

  const [view, setView] = useState<'scanner' | 'admin'>(() => {
    // Check if directly loaded with admin route or hash
    if (typeof window !== 'undefined') {
      const path = window.location.pathname;
      const hash = window.location.hash;
      if (path === '/osc-admin-access' || hash === '#osc-admin-access') {
        return 'admin';
      }
    }
    return 'scanner';
  });

  // Track URL route changes
  useEffect(() => {
    const handleLocationChange = () => {
      const path = window.location.pathname;
      const hash = window.location.hash;
      if (path === '/osc-admin-access' || hash === '#osc-admin-access') {
        setView('admin');
      } else if (path === '/' && !hash) {
        setView('scanner');
      }
    };

    window.addEventListener('popstate', handleLocationChange);
    window.addEventListener('hashchange', handleLocationChange);
    return () => {
      window.removeEventListener('popstate', handleLocationChange);
      window.removeEventListener('hashchange', handleLocationChange);
    };
  }, []);

  const openAdminPortal = () => {
    setView('admin');
    try {
      window.history.pushState({}, '', '#osc-admin-access');
    } catch {
      // fallback
    }
  };

  const returnToScannerStation = () => {
    setView('scanner');
    try {
      window.history.pushState({}, '', '/');
    } catch {
      // fallback
    }
  };

  // Allow admin portal to trigger instant simulation on scanner station
  const handleSimulateScanFromAdmin = (payload: string) => {
    returnToScannerStation();
    setTimeout(() => {
      window.dispatchEvent(new CustomEvent('osc-scan-trigger', { detail: payload }));
    }, 200);
  };

  return (
    <div className="w-full min-h-[100dvh] bg-neutral-950 font-sans overflow-x-hidden">
      {view === 'scanner' ? (
        <ScannerStation onOpenAdmin={openAdminPortal} />
      ) : (
        <AdminPortal
          onBackToScanner={returnToScannerStation}
          onSimulateScanFromAdmin={handleSimulateScanFromAdmin}
        />
      )}
    </div>
  );
}
