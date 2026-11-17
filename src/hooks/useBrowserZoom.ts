import { useEffect, useState } from 'react';

export type ZoomTier = 'zoomed-out' | 'standard' | 'zoomed-in' | 'compact';

export interface BrowserZoomState {
  viewportWidth: number;
  viewportHeight: number;
  devicePixelRatio: number;
  visualScale: number;
  estimatedZoomPercent: number;
  zoomTier: ZoomTier;
}

function getResponsiveLayoutMetrics(
  viewportWidth: number,
  viewportHeight: number,
  devicePixelRatio: number,
  visualScale: number
): {
  zoomTier: ZoomTier;
  estimatedZoomPercent: number;
  containerMaxWidth: string;
  gutterX: string;
  gutterY: string;
  sectionGap: string;
  cardPad: string;
  scannerFrameSize: string;
} {
  // Determine zoom tier from CSS viewport dimensions + visual scale
  let zoomTier: ZoomTier = 'standard';
  if (viewportWidth < 768 || viewportHeight < 500) {
    zoomTier = 'compact';
  } else if (viewportWidth < 1024 || viewportHeight < 640) {
    zoomTier = 'zoomed-in';
  } else if (viewportWidth >= 1800) {
    zoomTier = 'zoomed-out';
  } else {
    zoomTier = 'standard';
  }

  // Estimate effective browser zoom % relative to a baseline ~1440px CSS width
  // and DPR signals (capped safely for display & scaling utilities)
  const rawEstimate =
    viewportWidth >= 1800
      ? Math.round((1440 / viewportWidth) * 100)
      : viewportWidth < 1024
      ? Math.round((1280 / viewportWidth) * 100)
      : Math.round(visualScale * 100);
  const estimatedZoomPercent = Math.max(33, Math.min(300, rawEstimate));

  // Container width scales up gracefully when zoomed out so side margins stay balanced,
  // and stretches cleanly with safe gutters when zoomed in.
  let containerMaxWidth = 'min(95vw, 1380px)';
  if (viewportWidth >= 2500) {
    containerMaxWidth = 'min(93vw, 2240px)';
  } else if (viewportWidth >= 2000) {
    containerMaxWidth = 'min(94vw, 1920px)';
  } else if (viewportWidth >= 1700) {
    containerMaxWidth = 'min(94vw, 1680px)';
  } else if (viewportWidth >= 1440) {
    containerMaxWidth = 'min(95vw, 1480px)';
  } else if (viewportWidth < 768) {
    containerMaxWidth = '100%';
  }

  // Fluid spacing scales proportionally with viewport & zoom percentage
  const gutterX =
    zoomTier === 'zoomed-out'
      ? 'clamp(1.25rem, 2.2vw, 2.75rem)'
      : zoomTier === 'compact'
      ? '0.75rem'
      : 'clamp(1rem, 1.8vw, 1.75rem)';

  const gutterY =
    zoomTier === 'zoomed-out'
      ? 'clamp(1.25rem, 1.8dvh, 2rem)'
      : zoomTier === 'compact'
      ? '0.75rem'
      : 'clamp(1rem, 1.5dvh, 1.5rem)';

  const sectionGap =
    zoomTier === 'zoomed-out'
      ? 'clamp(1.25rem, 1.6vw, 2rem)'
      : zoomTier === 'compact'
      ? '0.875rem'
      : 'clamp(1rem, 1.4vw, 1.5rem)';

  const cardPad =
    zoomTier === 'zoomed-out'
      ? 'clamp(1rem, 1.2vw, 1.5rem)'
      : zoomTier === 'compact'
      ? '0.875rem'
      : '1rem';

  // Camera viewfinder scales safely inside available viewport height & width at any zoom
  const scannerFrameSize =
    zoomTier === 'compact'
      ? 'clamp(210px, min(52dvh, 88vw), 420px)'
      : zoomTier === 'zoomed-in'
      ? 'clamp(260px, min(56dvh, 84vw), 520px)'
      : zoomTier === 'zoomed-out'
      ? 'clamp(440px, min(62dvh, 72vw), 780px)'
      : 'clamp(320px, min(58dvh, 84vw), 600px)';

  // Keep reference to DPR to avoid unused variable warning while remaining reactive
  void devicePixelRatio;

  return {
    zoomTier,
    estimatedZoomPercent,
    containerMaxWidth,
    gutterX,
    gutterY,
    sectionGap,
    cardPad,
    scannerFrameSize,
  };
}

function readViewportState(): BrowserZoomState {
  if (typeof window === 'undefined') {
    return {
      viewportWidth: 1440,
      viewportHeight: 900,
      devicePixelRatio: 1,
      visualScale: 1,
      estimatedZoomPercent: 100,
      zoomTier: 'standard',
    };
  }

  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const devicePixelRatio = window.devicePixelRatio || 1;
  const visualScale = window.visualViewport?.scale || 1;
  const metrics = getResponsiveLayoutMetrics(
    viewportWidth,
    viewportHeight,
    devicePixelRatio,
    visualScale
  );

  return {
    viewportWidth,
    viewportHeight,
    devicePixelRatio,
    visualScale,
    estimatedZoomPercent: metrics.estimatedZoomPercent,
    zoomTier: metrics.zoomTier,
  };
}

function applyRootZoomVariables(state: BrowserZoomState) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const metrics = getResponsiveLayoutMetrics(
    state.viewportWidth,
    state.viewportHeight,
    state.devicePixelRatio,
    state.visualScale
  );

  root.dataset.zoomTier = metrics.zoomTier;
  root.style.setProperty('--zoom-container-max', metrics.containerMaxWidth);
  root.style.setProperty('--zoom-gutter-x', metrics.gutterX);
  root.style.setProperty('--zoom-gutter-y', metrics.gutterY);
  root.style.setProperty('--zoom-section-gap', metrics.sectionGap);
  root.style.setProperty('--zoom-card-pad', metrics.cardPad);
  root.style.setProperty('--scanner-frame-size', metrics.scannerFrameSize);
}

/**
 * Monitors browser zoom changes (Ctrl +/-, pinch zoom, DPR transitions, and viewport resizing)
 * and keeps CSS custom properties synchronized across the entire application.
 */
export function useBrowserZoom(): BrowserZoomState {
  const [zoomState, setZoomState] = useState<BrowserZoomState>(() => readViewportState());

  useEffect(() => {
    let dprMediaQuery: MediaQueryList | null = null;
    let rafId: number | null = null;

    const syncZoomMetrics = () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const next = readViewportState();
        applyRootZoomVariables(next);
        setZoomState((prev) => {
          if (
            prev.viewportWidth === next.viewportWidth &&
            prev.viewportHeight === next.viewportHeight &&
            prev.devicePixelRatio === next.devicePixelRatio &&
            prev.visualScale === next.visualScale &&
            prev.zoomTier === next.zoomTier
          ) {
            return prev;
          }
          return next;
        });
      });
    };

    const bindDprWatcher = () => {
      if (dprMediaQuery) {
        dprMediaQuery.removeEventListener('change', handleDprChange);
      }
      try {
        dprMediaQuery = window.matchMedia(
          `(resolution: ${window.devicePixelRatio}dppx)`
        );
        dprMediaQuery.addEventListener('change', handleDprChange);
      } catch {
        dprMediaQuery = null;
      }
    };

    const handleDprChange = () => {
      syncZoomMetrics();
      bindDprWatcher();
    };

    // Initial application
    const initial = readViewportState();
    applyRootZoomVariables(initial);
    setZoomState(initial);

    bindDprWatcher();
    window.addEventListener('resize', syncZoomMetrics, { passive: true });
    window.visualViewport?.addEventListener('resize', syncZoomMetrics);
    window.visualViewport?.addEventListener('scroll', syncZoomMetrics);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (dprMediaQuery) {
        dprMediaQuery.removeEventListener('change', handleDprChange);
      }
      window.removeEventListener('resize', syncZoomMetrics);
      window.visualViewport?.removeEventListener('resize', syncZoomMetrics);
      window.visualViewport?.removeEventListener('scroll', syncZoomMetrics);
    };
  }, []);

  return zoomState;
}
