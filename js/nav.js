import {
  DESTINATION,
  NAV_DEFAULTS,
  API_ENDPOINTS,
  SAMPLE_WALK_ROUTE
} from './config.js';
import {
  haversineDistance,
  initialBearing,
  shortestAngleDelta,
  formatDistance,
  parseRouteHash,
  computeNavigationState
} from './geo.js';
import { createSensorManager, needsCompassPermission } from './sensors.js';
import { createCelebrationController } from './celebration.js';
import { createMultiTapDetector, createSecretMapController } from './secret-map.js';

const navScreen = document.getElementById('nav-screen');
const arrowRotator = document.getElementById('arrow-rotator');
const distanceReadout = document.getElementById('distance-readout');
const statusWhisper = document.getElementById('status-whisper');
const statusText = document.getElementById('status-text');
const sensorPrompt = document.getElementById('sensor-prompt');
const celebrationScreen = document.getElementById('celebration-screen');
const fireworksCanvas = document.getElementById('fireworks-canvas');

const simHud = document.getElementById('sim-hud');
const simStepLabel = document.getElementById('sim-step-label');
const simToggleBtn = document.getElementById('sim-toggle-btn');
const simSpeedBtn = document.getElementById('sim-speed-btn');
const simFinishBtn = document.getElementById('sim-finish-btn');
const simHeadingSlider = document.getElementById('sim-heading-slider');
const simHeadingVal = document.getElementById('sim-heading-val');

const demoControls = document.getElementById('demo-controls');
const demoReplayBtn = document.getElementById('demo-replay-btn');

const query = new URLSearchParams(window.location.search);
const isSim = query.get('sim') === '1';
const isDemoArrival = query.get('demo') === 'arrival';

let activeRoute = null;
let arrivalRadiusM = NAV_DEFAULTS.arrivalRadiusM;
let lastSegIdx = 0;
let userPos = null;
let userAccuracyM = null;
let lastNavState = null;
let deviceHeading = 0;
let targetArrowAngle = 0;
let displayArrowAngle = 0;
let arrowVelocity = 0;
let targetWarmGlow = 0;
let hasArrived = false;
let autoRouteFetched = false;

const celebration = createCelebrationController(celebrationScreen, fireworksCanvas);

function getSecretMapState() {
  return {
    route: activeRoute,
    destination: { lat: DESTINATION.lat, lng: DESTINATION.lng },
    arrivalRadiusM,
    userPos,
    accuracyM: userAccuracyM,
    headingDeg: deviceHeading,
    navState: lastNavState
  };
}

const secretMap = createSecretMapController({
  overlayEl: document.getElementById('secret-map-overlay'),
  mapCanvasEl: document.getElementById('secret-map-canvas'),
  fallbackEl: document.getElementById('secret-map-fallback'),
  loadingEl: document.getElementById('secret-map-loading'),
  statsEl: document.getElementById('secret-map-stats'),
  closeTopBtn: document.getElementById('secret-map-close-top'),
  backBtn: document.getElementById('secret-map-back-btn'),
  locateBtn: document.getElementById('secret-map-locate-btn'),
  fitBtn: document.getElementById('secret-map-fit-btn'),
  getState: getSecretMapState
});

function hideWhisper() {
  statusWhisper.classList.add('hidden');
}

function setWhisper(text) {
  statusText.textContent = text;
  statusWhisper.classList.remove('hidden');
}

function triggerArrival() {
  if (hasArrived) return;
  hasArrived = true;
  secretMap.close();
  navScreen.classList.add('hidden');
  sensorPrompt.classList.add('hidden');
  celebrationScreen.classList.remove('hidden');
  celebration.start();
}

async function silentGeocodeDestination() {
  for (const q of DESTINATION.searchQueries) {
    try {
      const url = `${API_ENDPOINTS.nominatim}?format=jsonv2&limit=1&countrycodes=cz&q=${encodeURIComponent(q)}`;
      const res = await fetch(url, { headers: { Accept: 'application/json' } });
      if (!res.ok) continue;
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        const lat = Number(data[0].lat);
        const lng = Number(data[0].lon);
        if (Number.isFinite(lat) && Number.isFinite(lng)) {
          return { lat, lng };
        }
      }
    } catch {
      // Ignore network/offline errors and try fallback
    }
  }
  return { lat: DESTINATION.lat, lng: DESTINATION.lng };
}

async function silentFetchPedestrianRoute(from, to) {
  const coords = `${from.lng},${from.lat};${to.lng},${to.lat}`;
  for (const base of API_ENDPOINTS.footRouters) {
    try {
      const url = `${base}/${coords}?overview=full&geometries=geojson`;
      const res = await fetch(url);
      if (!res.ok) continue;
      const data = await res.json();
      const raw = data?.routes?.[0]?.geometry?.coordinates;
      if (Array.isArray(raw) && raw.length >= 2) {
        return raw.map(([lng, lat]) => ({ lat, lng }));
      }
    } catch {
      // Try next router
    }
  }
  return null;
}

function updateNavigationFrame() {
  if (hasArrived || !userPos) return;

  let navState;
  if (activeRoute && activeRoute.length >= 2) {
    navState = computeNavigationState(userPos, activeRoute, lastSegIdx, {
      arrivalRadiusM
    });
    lastSegIdx = navState.segIdx;
  } else {
    const dest = activeRoute?.[0] ?? { lat: DESTINATION.lat, lng: DESTINATION.lng };
    const dist = haversineDistance(userPos, dest);
    navState = {
      targetPoint: dest,
      targetBearing: initialBearing(userPos, dest),
      remainingMeters: dist,
      arrived: dist <= arrivalRadiusM
    };
  }

  lastNavState = navState;
  distanceReadout.textContent = formatDistance(navState.remainingMeters);

  // Warm background glow under 120 m
  const glow = Math.max(0, Math.min(1, 1 - navState.remainingMeters / 120));
  if (Math.abs(glow - targetWarmGlow) > 0.02) {
    targetWarmGlow = glow;
    document.documentElement.style.setProperty('--warm-glow', glow.toFixed(3));
  }

  arrowRotator.classList.toggle('near-pulse', navState.remainingMeters <= 35);

  const relativeAngle = navState.targetBearing - deviceHeading;
  targetArrowAngle = relativeAngle;

  secretMap.update(getSecretMapState());

  if (navState.arrived) {
    triggerArrival();
  }
}

// 60fps damped angular spring loop for butter-smooth arrow rotation
let lastFrameTime = performance.now();
function animateArrow(now) {
  const dt = Math.min(0.05, (now - lastFrameTime) / 1000);
  lastFrameTime = now;

  if (!hasArrived) {
    const diff = shortestAngleDelta(displayArrowAngle, targetArrowAngle);
    const stiffness = 140;
    const damping = 22;
    const accel = stiffness * diff - damping * arrowVelocity;
    arrowVelocity += accel * dt;
    displayArrowAngle = displayArrowAngle + arrowVelocity * dt;
    arrowRotator.style.transform = `rotate3d(0, 0, 1, ${displayArrowAngle.toFixed(2)}deg)`;
  }

  requestAnimationFrame(animateArrow);
}

function initRouteFromHash() {
  const parsed = parseRouteHash(window.location.hash);
  if (parsed && parsed.points.length >= 2) {
    activeRoute = parsed.points;
    arrivalRadiusM = parsed.arrivalRadiusM;
    return true;
  }
  return false;
}

// --- Simulator Mode (?sim=1) ---
function runSimulator() {
  if (!activeRoute || activeRoute.length < 2) {
    activeRoute = SAMPLE_WALK_ROUTE.map((p) => ({ ...p }));
  }

  userAccuracyM = 6;
  simHud.classList.remove('hidden');
  setWhisper('Simulátor trasy');

  // Pre-compute cumulative distances along activeRoute
  const cumDist = [0];
  for (let i = 0; i < activeRoute.length - 1; i++) {
    cumDist.push(cumDist[i] + haversineDistance(activeRoute[i], activeRoute[i + 1]));
  }
  const totalLen = cumDist[cumDist.length - 1];

  let walkedMeters = 0;
  let paused = false;
  let speedMul = 2;
  let lastTick = performance.now();

  const interpolateAt = (distM) => {
    const clamped = Math.max(0, Math.min(totalLen, distM));
    for (let i = 0; i < cumDist.length - 1; i++) {
      if (clamped <= cumDist[i + 1] || i === cumDist.length - 2) {
        const segLen = Math.max(0.01, cumDist[i + 1] - cumDist[i]);
        const t = (clamped - cumDist[i]) / segLen;
        return {
          lat: activeRoute[i].lat + t * (activeRoute[i + 1].lat - activeRoute[i].lat),
          lng: activeRoute[i].lng + t * (activeRoute[i + 1].lng - activeRoute[i].lng)
        };
      }
    }
    return { ...activeRoute[activeRoute.length - 1] };
  };

  simToggleBtn.addEventListener('click', () => {
    paused = !paused;
    simToggleBtn.textContent = paused ? 'Pokračovat' : 'Pauza';
  });

  const speeds = [1, 2, 4, 8];
  let speedIdx = 1;
  simSpeedBtn.addEventListener('click', () => {
    speedIdx = (speedIdx + 1) % speeds.length;
    speedMul = speeds[speedIdx];
    simSpeedBtn.textContent = `${speedMul}×`;
  });

  simFinishBtn.addEventListener('click', () => {
    walkedMeters = totalLen;
    userPos = interpolateAt(walkedMeters);
    updateNavigationFrame();
  });

  simHeadingSlider.addEventListener('input', () => {
    deviceHeading = Number(simHeadingSlider.value);
    simHeadingVal.textContent = `${deviceHeading}°`;
    updateNavigationFrame();
  });

  const simTick = (now) => {
    const dt = Math.min(0.1, (now - lastTick) / 1000);
    lastTick = now;
    if (!hasArrived && !paused) {
      walkedMeters = Math.min(totalLen, walkedMeters + dt * 16 * speedMul);
      userPos = interpolateAt(walkedMeters);
      simStepLabel.textContent = `Simulátor · ${Math.round((walkedMeters / Math.max(1, totalLen)) * 100)} %`;
      updateNavigationFrame();
    }
    if (!hasArrived) {
      requestAnimationFrame(simTick);
    }
  };

  userPos = interpolateAt(0);
  updateNavigationFrame();
  requestAnimationFrame(simTick);
}

// --- Real Mobile Sensor Mode ---
function runLiveNavigation(hasPresetRoute) {
  const sensors = createSensorManager({
    onHeading(headingDeg) {
      deviceHeading = headingDeg;
      if (!userPos) {
        secretMap.update(getSecretMapState());
      } else {
        updateNavigationFrame();
      }
    },
    async onPosition(pos) {
      const firstFix = userPos === null;
      if (pos.accuracy > 120 && !firstFix) return;
      userPos = { lat: pos.lat, lng: pos.lng };
      userAccuracyM = Number.isFinite(pos.accuracy) ? pos.accuracy : null;
      hideWhisper();

      // Fallback when opened without #r=...: silently resolve destination & walking route
      if (!hasPresetRoute && !autoRouteFetched) {
        autoRouteFetched = true;
        const dest = await silentGeocodeDestination();
        const apiRoute = await silentFetchPedestrianRoute(userPos, dest);
        activeRoute = apiRoute ?? [userPos, dest];
        secretMap.update(getSecretMapState(), { force: true });
      }

      updateNavigationFrame();
    },
    onGpsError(err) {
      if (err?.code === 1) {
        setWhisper('Povolte prosím polohu (GPS)');
      } else {
        setWhisper('Čekám na signál GPS…');
      }
    }
  });

  if (needsCompassPermission()) {
    sensorPrompt.classList.remove('hidden');
    const activateFromTap = async () => {
      sensorPrompt.classList.add('hidden');
      await sensors.start({ fromUserGesture: true });
    };
    sensorPrompt.addEventListener('click', activateFromTap, { once: true });
    sensorPrompt.addEventListener('touchend', activateFromTap, { once: true });
  } else {
    sensors.start({ fromUserGesture: false });
  }
}

// --- Secret Map Trigger (5x rapid taps on distance readout, or 'M' key) ---
const secretTapDetector = createMultiTapDetector({
  requiredTaps: 5,
  maxIntervalMs: 650,
  maxTotalMs: 2200,
  onTrigger: () => {
    if (!hasArrived && !isDemoArrival) {
      secretMap.open();
    }
  }
});

distanceReadout.addEventListener('click', () => {
  if (!hasArrived && !isDemoArrival) {
    secretTapDetector.registerTap();
  }
});

window.addEventListener('keydown', (e) => {
  if (hasArrived || isDemoArrival) return;
  if (e.key !== 'm' && e.key !== 'M') return;
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  secretMap.toggle();
});

// --- Bootstrap ---
requestAnimationFrame(animateArrow);

if (isDemoArrival) {
  demoControls.classList.remove('hidden');
  demoReplayBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    celebration.replay();
  });
  triggerArrival();
} else {
  const hasPresetRoute = initRouteFromHash();
  window.addEventListener('hashchange', () => {
    initRouteFromHash();
    lastSegIdx = 0;
    updateNavigationFrame();
    secretMap.update(getSecretMapState(), { force: true });
  });

  if (isSim) {
    runSimulator();
  } else {
    runLiveNavigation(hasPresetRoute);
  }
}
