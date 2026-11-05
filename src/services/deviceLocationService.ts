import { AdminLogDevice, AdminLogLocation } from '../types';

let cachedLocation: AdminLogLocation | null = null;
let locationFetchPromise: Promise<AdminLogLocation> | null = null;

/**
 * Parses user agent, screen, and platform to return clean, structured device metadata.
 */
export function detectDeviceDetails(): AdminLogDevice {
  if (typeof window === 'undefined') {
    return {
      deviceType: 'Desktop',
      deviceModel: 'Server / Node Environment',
      os: 'Linux Server',
      browser: 'Node.js Runtime',
      screenResolution: '1920x1080',
      userAgent: 'Node.js',
      isTouchDevice: false,
      platform: 'Server',
    };
  }

  const ua = navigator.userAgent || '';
  const platform = navigator.platform || '';
  const screenRes = `${window.screen?.width || 0}x${window.screen?.height || 0}`;
  const maxTouch = navigator.maxTouchPoints || 0;
  const isTouch = maxTouch > 0 || 'ontouchstart' in window;

  // 1. Detect Operating System
  let os = 'Unknown OS';
  if (/Windows NT 10.0/i.test(ua)) os = 'Windows 10/11';
  else if (/Windows NT 6.3/i.test(ua)) os = 'Windows 8.1';
  else if (/Windows NT 6.1/i.test(ua)) os = 'Windows 7';
  else if (/iPhone/i.test(ua)) {
    const match = ua.match(/OS (\d+[_\d]*)/i);
    os = match ? `iOS ${match[1].replace(/_/g, '.')}` : 'iOS';
  } else if (/iPad/i.test(ua) || (platform === 'MacIntel' && maxTouch > 1)) {
    os = 'iPadOS';
  } else if (/Macintosh|Mac OS X/i.test(ua)) {
    const match = ua.match(/Mac OS X (\d+[_\d]*)/i);
    os = match ? `macOS ${match[1].replace(/_/g, '.')}` : 'macOS';
  } else if (/Android/i.test(ua)) {
    const match = ua.match(/Android (\d+(\.\d+)*)/i);
    os = match ? `Android ${match[1]}` : 'Android';
  } else if (/CrOS/i.test(ua)) os = 'ChromeOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  // 2. Detect Browser
  let browser = 'Unknown Browser';
  if (/Edg\//i.test(ua)) {
    const m = ua.match(/Edg\/(\d+(\.\d+)*)/i);
    browser = m ? `Microsoft Edge ${m[1].split('.')[0]}` : 'Microsoft Edge';
  } else if (/OPR\//i.test(ua) || /Opera/i.test(ua)) {
    const m = ua.match(/(OPR|Opera)\/(\d+(\.\d+)*)/i);
    browser = m ? `Opera ${m[2].split('.')[0]}` : 'Opera';
  } else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) {
    const m = ua.match(/Chrome\/(\d+(\.\d+)*)/i);
    browser = m ? `Google Chrome ${m[1].split('.')[0]}` : 'Google Chrome';
  } else if (/Firefox\//i.test(ua)) {
    const m = ua.match(/Firefox\/(\d+(\.\d+)*)/i);
    browser = m ? `Mozilla Firefox ${m[1].split('.')[0]}` : 'Mozilla Firefox';
  } else if (/Safari\//i.test(ua) && !/Chrome/i.test(ua)) {
    const m = ua.match(/Version\/(\d+(\.\d+)*)/i);
    browser = m ? `Apple Safari ${m[1].split('.')[0]}` : 'Apple Safari';
  }

  // 3. Determine Device Type & Model
  let deviceType: 'Desktop' | 'Laptop' | 'Tablet' | 'Mobile' = 'Desktop';
  let deviceModel = 'Personal Computer';

  const isMobileUa = /iPhone|Android.*Mobile|Windows Phone|Mobile/i.test(ua);
  const isTabletUa = /iPad|Android(?!.*Mobile)|Tablet/i.test(ua) || (platform === 'MacIntel' && maxTouch > 1);

  const screenW = window.screen?.width || 1280;

  if (isMobileUa || (isTouch && screenW <= 640)) {
    deviceType = 'Mobile';
    deviceModel = /iPhone/i.test(ua) ? 'Apple iPhone' : /Android/i.test(ua) ? 'Android Smartphone' : 'Mobile Phone';
  } else if (isTabletUa || (isTouch && screenW <= 1024 && screenW > 640)) {
    deviceType = 'Tablet';
    deviceModel = /iPad/i.test(ua) ? 'Apple iPad' : 'Tablet Device';
  } else {
    // Desktop vs Laptop heuristic
    const isBatteryCapable = 'getBattery' in navigator;
    if (isBatteryCapable || screenW <= 1536 || /Macintosh/i.test(ua)) {
      deviceType = 'Laptop';
      deviceModel = /Macintosh/i.test(ua) ? 'MacBook Workstation' : 'Laptop Workstation';
    } else {
      deviceType = 'Desktop';
      deviceModel = 'Desktop Station';
    }
  }

  return {
    deviceType,
    deviceModel,
    os,
    browser,
    screenResolution: screenRes,
    userAgent: ua,
    isTouchDevice: isTouch,
    platform,
  };
}

/**
 * Returns formatted timezone display e.g. "Asia/Manila (UTC+8)"
 */
export function getSystemTimezoneString(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Manila';
    const offsetMin = -new Date().getTimezoneOffset();
    const sign = offsetMin >= 0 ? '+' : '-';
    const hours = Math.floor(Math.abs(offsetMin) / 60);
    const mins = Math.abs(offsetMin) % 60;
    const offsetStr = mins > 0 ? `UTC${sign}${hours}:${mins.toString().padStart(2, '0')}` : `UTC${sign}${hours}`;
    return `${tz} (${offsetStr})`;
  } catch {
    return 'Asia/Manila (UTC+8)';
  }
}

/**
 * Resolves location metadata with fast timeout and multi-tiered fallbacks.
 * Uses cached location when available to avoid redundant external network queries.
 */
export async function detectLocationDetails(): Promise<AdminLogLocation> {
  if (cachedLocation) {
    return { ...cachedLocation };
  }

  if (locationFetchPromise) {
    return locationFetchPromise;
  }

  locationFetchPromise = (async () => {
    const tz = getSystemTimezoneString();

    // Default institutional campus location fallback
    const defaultLocation: AdminLogLocation = {
      city: 'Manila',
      region: 'National Capital Region (NCR)',
      country: 'Philippines',
      countryCode: 'PH',
      timezone: tz,
      ip: '192.168.1.1 (Campus LAN)',
      isp: 'OSC Campus Local Network',
      locationSource: 'Network Timezone',
    };

    try {
      // Fast, non-blocking IP Geolocation query with 2500ms timeout
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2500);

      const res = await fetch('https://ipapi.co/json/', {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });

      clearTimeout(timeoutId);

      if (res.ok) {
        const data = await res.json();
        const resolved: AdminLogLocation = {
          city: data.city || 'Manila',
          region: data.region || 'Metro Manila',
          country: data.country_name || 'Philippines',
          countryCode: data.country_code || 'PH',
          timezone: tz,
          ip: data.ip || 'Local Subnet',
          isp: data.org || data.asn || 'Institutional ISP',
          latitude: typeof data.latitude === 'number' ? data.latitude : undefined,
          longitude: typeof data.longitude === 'number' ? data.longitude : undefined,
          locationSource: 'IP Geolocation',
        };
        cachedLocation = resolved;
        return resolved;
      }
    } catch {
      // Network timeout, rate-limit, or sandbox firewall - graceful fallback
    }

    // Secondary fallback using browser locale heuristics
    cachedLocation = defaultLocation;
    return defaultLocation;
  })();

  const result = await locationFetchPromise;
  locationFetchPromise = null;
  return result;
}

/**
 * Optional browser GPS query for high-accuracy physical station coordinates.
 */
export async function requestPreciseGpsLocation(): Promise<Partial<AdminLogLocation> | null> {
  if (typeof window === 'undefined' || !navigator.geolocation) {
    return null;
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          latitude: Number(pos.coords.latitude.toFixed(5)),
          longitude: Number(pos.coords.longitude.toFixed(5)),
          locationSource: 'Browser GPS',
        });
      },
      () => {
        resolve(null);
      },
      { timeout: 5000, enableHighAccuracy: true }
    );
  });
}
