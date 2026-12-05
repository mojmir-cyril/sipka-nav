import {
  DESTINATION,
  NAV_DEFAULTS,
  API_ENDPOINTS,
  SAMPLE_WALK_ROUTE,
  DEFAULT_UNLOCK_AT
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
import {
  DEFAULT_ARROW_DESIGN,
  getArrowDesign,
  resolveArrowDesignId
} from './arrow-designs.js';
import { createRerouteController, ensureRouteEndsAtDestination } from './reroute.js';
import { createCountdownController, parseUnlockTimestamp } from './countdown.js';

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
const simOffrouteBtn = document.getElementById('sim-offroute-btn');
const simFinishBtn = document.getElementById('sim-finish-btn');
const simHeadingSlider = document.getElementById('sim-heading-slider');
const simHeadingVal = document.getElementById('sim-heading-val');

const demoControls = document.getElementById('demo-controls');
const demoReplayBtn = document.getElementById('demo-replay-btn');

const query = new URLSearchParams(window.location.search);
const isSim = query.get('sim') === '1';
const isDemoArrival = query.get('demo') === 'arrival';
const isDemoCountdown = query.get('demo') === 'countdown';
const unlockParam = query.get('unlock');

let activeRoute = null;
let arrivalRadiusM = NAV_DEFAULTS.arrivalRadiusM;
let currentArrowDesign = resolveArrowDesignId(query.get('d'));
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
let rerouteVersion = 0;
let whisperRestoreTimer = null;
let onSimRouteRecalculated = null;
let isCountdownLocked = false;
let navigationStarted = false;

const rerouteCtrl = createRerouteController();
const celebration = createCelebrationController(celebrationScreen, fireworksCanvas);

function getSecretMapState() {
  return {
    route: activeRoute,
    destination: { lat: DESTINATION.lat, lng: DESTINATION.lng },
    arrivalRadiusM,
    arrowDesign: currentArrowDesign,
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
  designStripEl: document.getElementById('secret-design-strip'),
  onSelectDesign: (id) => applyArrowDesign(id),
  getState: getSecretMapState
});

function applyArrowDesign(designId) {
  const design = getArrowDesign(designId);
  currentArrowDesign = design.id;
  arrowRotator.innerHTML = design.renderSvg('nav');

  const rootStyle = document.documentElement.style;
  rootStyle.setProperty('--bg-deep', design.theme.bgDeep);
  rootStyle.setProperty('--bg-outer', design.theme.bgOuter);
  rootStyle.setProperty('--glow-rgb', design.theme.glowRgb);
  rootStyle.setProperty('--aura-rgb', design.theme.auraRgb);
  rootStyle.setProperty('--accent-dot', design.theme.dotColor);

  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.setAttribute('content', design.theme.bgDeep);
  }

  secretMap.update(getSecretMapState());
}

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
  if (whisperRestoreTimer) {
    clearTimeout(whisperRestoreTimer);
    whisperRestoreTimer = null;
  }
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

async function maybeRecalculateOffRoute(navState) {
  if (hasArrived || !userPos || !activeRoute || activeRoute.length < 2) return;
  const shouldReroute = rerouteCtrl.evaluate({
    offRouteDist: navState.offRouteDist,
    directDistToDest: navState.directDistToDest,
    arrivalRadiusM,
    accuracyM: userAccuracyM
  });
  if (!shouldReroute) return;

  rerouteCtrl.markStarted();
  const reqVersion = ++rerouteVersion;
  const dest = activeRoute[activeRoute.length - 1];
  const origin = { ...userPos };

  if (whisperRestoreTimer) {
    clearTimeout(whisperRestoreTimer);
    whisperRestoreTimer = null;
  }
  setWhisper('Přepočítávám trasu…');

  const apiRoute = await silentFetchPedestrianRoute(origin, dest);
  if (hasArrived || reqVersion !== rerouteVersion) {
    rerouteCtrl.reset();
    return;
  }

  if (apiRoute && apiRoute.length >= 2) {
    const nextRoute = ensureRouteEndsAtDestination(apiRoute, dest);
    activeRoute = nextRoute;
    lastSegIdx = 0;
    rerouteCtrl.markSucceeded();
    onSimRouteRecalculated?.(nextRoute);
    updateNavigationFrame();
    secretMap.update(getSecretMapState(), { force: true });

    setWhisper('Trasa přepočítána');
    whisperRestoreTimer = setTimeout(() => {
      whisperRestoreTimer = null;
      if (isSim) {
        setWhisper('Simulátor trasy');
      } else {
        hideWhisper();
      }
    }, 2600);
  } else {
    rerouteCtrl.markFailed();
    if (isSim) {
      setWhisper('Simulátor trasy');
    } else {
      hideWhisper();
    }
  }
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
  } else {
    maybeRecalculateOffRoute(navState);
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
    const targetDesign =
      parsed.arrowDesign !== DEFAULT_ARROW_DESIGN
        ? parsed.arrowDesign
        : (query.get('d') || parsed.arrowDesign);
    applyArrowDesign(targetDesign);
    return true;
  }
  applyArrowDesign(query.get('d'));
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

  let cumDist = [];
  let totalLen = 0;
  const rebuildSimTrack = (route) => {
    cumDist = [0];
    for (let i = 0; i < route.length - 1; i++) {
      cumDist.push(cumDist[i] + haversineDistance(route[i], route[i + 1]));
    }
    totalLen = cumDist[cumDist.length - 1];
  };
  rebuildSimTrack(activeRoute);

  let walkedMeters = 0;
  let paused = false;
  let speedMul = 2;
  let simDetourOffset = null;
  let lastTick = performance.now();

  const interpolateBaseAt = (distM) => {
    const clamped = Math.max(0, Math.min(totalLen, distM));
    for (let i = 0; i < cumDist.length - 1; i++) {
      if (clamped <= cumDist[i + 1] || i === cumDist.length - 2) {
        const segLen = Math.max(0.01, cumDist[i + 1] - cumDist[i]);
        const t = (clamped - cumDist[i]) / segLen;
        return {
          segIdx: i,
          lat: activeRoute[i].lat + t * (activeRoute[i + 1].lat - activeRoute[i].lat),
          lng: activeRoute[i].lng + t * (activeRoute[i + 1].lng - activeRoute[i].lng)
        };
      }
    }
    const last = activeRoute[activeRoute.length - 1];
    return { segIdx: Math.max(0, activeRoute.length - 2), lat: last.lat, lng: last.lng };
  };

  const interpolateAt = (distM) => {
    const base = interpolateBaseAt(distM);
    if (!simDetourOffset) {
      return { lat: base.lat, lng: base.lng };
    }
    return {
      lat: base.lat + simDetourOffset.dLat,
      lng: base.lng + simDetourOffset.dLng
    };
  };

  onSimRouteRecalculated = (newRoute) => {
    simDetourOffset = null;
    if (simOffrouteBtn) simOffrouteBtn.textContent = 'Odchylka';
    walkedMeters = 0;
    rebuildSimTrack(newRoute);
    userPos = interpolateAt(0);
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

  simOffrouteBtn?.addEventListener('click', () => {
    if (simDetourOffset) {
      simDetourOffset = null;
      simOffrouteBtn.textContent = 'Odchylka';
      userPos = interpolateAt(walkedMeters);
      updateNavigationFrame();
      secretMap.update(getSecretMapState(), { force: true });
      return;
    }

    const base = interpolateBaseAt(walkedMeters);
    const a = activeRoute[base.segIdx];
    const b = activeRoute[Math.min(activeRoute.length - 1, base.segIdx + 1)];
    const segBearingDeg = haversineDistance(a, b) > 0.5 ? initialBearing(a, b) : 0;
    const perpRad = ((segBearingDeg + 90) * Math.PI) / 180;
    const offsetM = 75;
    const metersPerDegLat = 111320;
    const metersPerDegLng = Math.max(1000, 111320 * Math.cos((base.lat * Math.PI) / 180));

    simDetourOffset = {
      dLat: (Math.cos(perpRad) * offsetM) / metersPerDegLat,
      dLng: (Math.sin(perpRad) * offsetM) / metersPerDegLng
    };
    simOffrouteBtn.textContent = 'Zpět na trasu';
    userPos = interpolateAt(walkedMeters);
    simStepLabel.textContent = 'Simulátor · mimo trasu';
    updateNavigationFrame();
    secretMap.update(getSecretMapState(), { force: true });
  });

  simFinishBtn.addEventListener('click', () => {
    simDetourOffset = null;
    if (simOffrouteBtn) simOffrouteBtn.textContent = 'Odchylka';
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
      const stepSpeed = simDetourOffset ? 1.4 : 16 * speedMul;
      walkedMeters = Math.min(totalLen, walkedMeters + dt * stepSpeed);
      userPos = interpolateAt(walkedMeters);
      simStepLabel.textContent = simDetourOffset
        ? 'Simulátor · mimo trasu'
        : `Simulátor · ${Math.round((walkedMeters / Math.max(1, totalLen)) * 100)} %`;
      updateNavigationFrame();
    } else if (!hasArrived && simDetourOffset) {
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
      if (!rerouteCtrl.isInFlight() && !whisperRestoreTimer) {
        hideWhisper();
      }

      // Fallback when opened without #r=...: silently resolve destination & walking route
      if (!hasPresetRoute && !autoRouteFetched) {
        autoRouteFetched = true;
        const dest = await silentGeocodeDestination();
        const apiRoute = await silentFetchPedestrianRoute(userPos, dest);
        activeRoute = ensureRouteEndsAtDestination(apiRoute ?? [userPos, dest], dest);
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
    if (!hasArrived && !isDemoArrival && !isCountdownLocked) {
      secretMap.open();
    }
  }
});

distanceReadout.addEventListener('click', () => {
  if (!hasArrived && !isDemoArrival && !isCountdownLocked) {
    secretTapDetector.registerTap();
  }
});

window.addEventListener('keydown', (e) => {
  if (hasArrived || isDemoArrival || isCountdownLocked) return;
  if (e.key !== 'm' && e.key !== 'M') return;
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  secretMap.toggle();
});

function startNavigationExperience(hasPresetRoute) {
  if (navigationStarted) return;
  navigationStarted = true;
  isCountdownLocked = false;
  navScreen.classList.remove('hidden');

  if (isSim) {
    runSimulator();
  } else {
    runLiveNavigation(hasPresetRoute);
  }
}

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
    rerouteVersion++;
    rerouteCtrl.reset();
    initRouteFromHash();
    lastSegIdx = 0;
    if (!isCountdownLocked) {
      updateNavigationFrame();
      secretMap.update(getSecretMapState(), { force: true });
    }
  });

  let unlockAtMs;
  if (isDemoCountdown) {
    unlockAtMs = Date.now() + 20_000;
  } else if (unlockParam !== null) {
    unlockAtMs = parseUnlockTimestamp(unlockParam, null);
  } else if (isSim) {
    unlockAtMs = null;
  } else {
    unlockAtMs = parseUnlockTimestamp(DEFAULT_UNLOCK_AT);
  }

  if (unlockAtMs !== null && Date.now() < unlockAtMs) {
    isCountdownLocked = true;
    createCountdownController({
      screenEl: document.getElementById('countdown-screen'),
      triggerEl: document.getElementById('countdown-trigger'),
      timeEl: document.getElementById('countdown-time'),
      targetLabelEl: document.getElementById('countdown-target-label'),
      speechFeedbackEl: document.getElementById('countdown-speech-feedback'),
      unlockAtMs,
      onUnlock: () => startNavigationExperience(hasPresetRoute)
    });
  } else {
    startNavigationExperience(hasPresetRoute);
  }
}
