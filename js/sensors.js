import { normalizeAngle } from './geo.js';

export function needsCompassPermission() {
  return (
    typeof DeviceOrientationEvent !== 'undefined' &&
    typeof DeviceOrientationEvent.requestPermission === 'function'
  );
}

function getScreenOrientationAngle() {
  if (typeof window === 'undefined') return 0;
  if (window.screen?.orientation && Number.isFinite(window.screen.orientation.angle)) {
    return window.screen.orientation.angle;
  }
  if (Number.isFinite(window.orientation)) {
    return Number(window.orientation);
  }
  return 0;
}

export function createSensorManager({ onHeading, onPosition, onGpsError }) {
  let watchId = null;
  let wakeLock = null;
  let orientationStarted = false;
  let hasMagnetometer = false;

  // Circular EMA smoothing state (sin, cos)
  let smoothSin = null;
  let smoothCos = null;
  const EMA_ALPHA = 0.22;

  function pushHeading(rawDeg, source) {
    const rad = (normalizeAngle(rawDeg) * Math.PI) / 180;
    const s = Math.sin(rad);
    const c = Math.cos(rad);

    if (smoothSin === null || smoothCos === null) {
      smoothSin = s;
      smoothCos = c;
    } else {
      smoothSin = EMA_ALPHA * s + (1 - EMA_ALPHA) * smoothSin;
      smoothCos = EMA_ALPHA * c + (1 - EMA_ALPHA) * smoothCos;
    }

    const smoothed = normalizeAngle((Math.atan2(smoothSin, smoothCos) * 180) / Math.PI);
    onHeading?.(smoothed, source);
  }

  function handleOrientation(event, isAbsoluteEvent) {
    let rawHeading = null;

    if (typeof event.webkitCompassHeading === 'number' && Number.isFinite(event.webkitCompassHeading)) {
      rawHeading = event.webkitCompassHeading;
    } else if (typeof event.alpha === 'number' && Number.isFinite(event.alpha)) {
      if (isAbsoluteEvent || event.absolute === true) {
        rawHeading = 360 - event.alpha + getScreenOrientationAngle();
      } else if (!hasMagnetometer) {
        // Fallback when browser only emits relative deviceorientation
        rawHeading = 360 - event.alpha + getScreenOrientationAngle();
      }
    }

    if (rawHeading !== null) {
      hasMagnetometer = true;
      pushHeading(rawHeading, 'compass');
    }
  }

  const onAbsoluteOrient = (e) => handleOrientation(e, true);
  const onStandardOrient = (e) => handleOrientation(e, false);

  function startCompassListeners() {
    if (orientationStarted || typeof window === 'undefined') return;
    orientationStarted = true;
    if ('ondeviceorientationabsolute' in window) {
      window.addEventListener('deviceorientationabsolute', onAbsoluteOrient, { passive: true });
    }
    window.addEventListener('deviceorientation', onStandardOrient, { passive: true });
  }

  function startGeolocation() {
    if (watchId !== null || typeof navigator === 'undefined' || !navigator.geolocation) {
      if (typeof navigator !== 'undefined' && !navigator.geolocation) {
        onGpsError?.(new Error('Geolokace není v tomto prohlížeči dostupná.'));
      }
      return;
    }

    watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude, accuracy, speed, heading } = pos.coords;
        onPosition?.({
          lat: latitude,
          lng: longitude,
          accuracy: Number.isFinite(accuracy) ? accuracy : 999,
          speed: Number.isFinite(speed) ? speed : null,
          heading: Number.isFinite(heading) ? heading : null
        });

        // GPS course fallback if device lacks magnetometer
        if (
          !hasMagnetometer &&
          Number.isFinite(speed) &&
          speed > 0.8 &&
          Number.isFinite(heading)
        ) {
          pushHeading(heading, 'gps');
        }
      },
      (err) => {
        onGpsError?.(err);
      },
      {
        enableHighAccuracy: true,
        maximumAge: 1000,
        timeout: 12000
      }
    );
  }

  async function requestWakeLock() {
    if (typeof navigator === 'undefined' || !navigator.wakeLock) return;
    try {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => {
        wakeLock = null;
      });
    } catch {
      // Ignore Wake Lock failure (low battery mode / unsupported browser)
    }
  }

  const handleVisibility = () => {
    if (document.visibilityState === 'visible' && !wakeLock) {
      requestWakeLock();
    }
  };

  async function start({ fromUserGesture = false } = {}) {
    if (fromUserGesture && needsCompassPermission()) {
      try {
        const res = await DeviceOrientationEvent.requestPermission();
        if (res === 'granted') {
          startCompassListeners();
        }
      } catch {
        // Compass permission denied or unsupported; GPS heading fallback remains active
      }
    } else if (!needsCompassPermission()) {
      startCompassListeners();
    }

    startGeolocation();
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibility);
      requestWakeLock();
    }
  }

  function stop() {
    if (watchId !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchId);
      watchId = null;
    }
    if (orientationStarted && typeof window !== 'undefined') {
      window.removeEventListener('deviceorientationabsolute', onAbsoluteOrient);
      window.removeEventListener('deviceorientation', onStandardOrient);
      orientationStarted = false;
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibility);
    }
    if (wakeLock) {
      wakeLock.release().catch(() => {});
      wakeLock = null;
    }
  }

  return {
    start,
    stop,
    hasCompassReading: () => hasMagnetometer
  };
}
