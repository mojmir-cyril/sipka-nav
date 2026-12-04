import { formatDistance } from './geo.js';
import { ARROW_DESIGNS } from './arrow-designs.js';

const LEAFLET_CSS_URL = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
const LEAFLET_JS_URL = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';

let leafletPromise = null;

/**
 * Pure multi-tap detector for hidden gestures (e.g. 5 rapid taps).
 * Does not touch DOM APIs so it can be unit-tested in Node.
 */
export function createMultiTapDetector({
  requiredTaps = 5,
  maxIntervalMs = 650,
  maxTotalMs = 2200,
  onTrigger
} = {}) {
  let taps = [];

  function reset() {
    taps = [];
  }

  function registerTap(nowMs = Date.now()) {
    if (taps.length > 0 && nowMs - taps[taps.length - 1] > maxIntervalMs) {
      taps = [];
    }
    taps.push(nowMs);
    taps = taps.filter((t) => nowMs - t <= maxTotalMs);

    if (taps.length >= requiredTaps) {
      taps = [];
      onTrigger?.();
      return true;
    }
    return false;
  }

  return { registerTap, reset };
}

/**
 * Splits a polyline route into walked and remaining parts at current progress.
 */
export function splitRouteAtProgress(route, navState) {
  if (!Array.isArray(route) || route.length < 2) {
    return {
      walked: [],
      remaining: Array.isArray(route) ? route.map((p) => ({ lat: p.lat, lng: p.lng })) : []
    };
  }

  if (
    !navState ||
    !navState.projectedPoint ||
    !Number.isInteger(navState.segIdx)
  ) {
    return {
      walked: [],
      remaining: route.map((p) => ({ lat: p.lat, lng: p.lng }))
    };
  }

  const segIdx = Math.max(0, Math.min(route.length - 2, navState.segIdx));
  const splitPt = {
    lat: navState.projectedPoint.lat,
    lng: navState.projectedPoint.lng
  };

  const walked = [
    ...route.slice(0, segIdx + 1).map((p) => ({ lat: p.lat, lng: p.lng })),
    splitPt
  ];
  const remaining = [
    splitPt,
    ...route.slice(segIdx + 1).map((p) => ({ lat: p.lat, lng: p.lng }))
  ];

  return { walked, remaining };
}

/**
 * Projects geographic points into a 2D SVG viewBox preserving aspect ratio with north up.
 */
export function projectPointsToSvgBox(points, width = 320, height = 420, padding = 28) {
  if (!Array.isArray(points) || points.length === 0) {
    return [];
  }

  const meanLat = points.reduce((sum, p) => sum + p.lat, 0) / points.length;
  const cosLat = Math.max(0.01, Math.cos((meanLat * Math.PI) / 180));

  const planar = points.map((p) => ({
    x: p.lng * cosLat,
    y: p.lat
  }));

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of planar) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }

  const spanX = maxX - minX;
  const spanY = maxY - minY;

  if (spanX < 1e-12 && spanY < 1e-12) {
    return points.map(() => ({ x: width / 2, y: height / 2 }));
  }

  const availW = Math.max(1, width - 2 * padding);
  const availH = Math.max(1, height - 2 * padding);

  let scale;
  if (spanX < 1e-12) {
    scale = availH / spanY;
  } else if (spanY < 1e-12) {
    scale = availW / spanX;
  } else {
    scale = Math.min(availW / spanX, availH / spanY);
  }

  const projW = spanX * scale;
  const projH = spanY * scale;
  const offsetX = (width - projW) / 2;
  const offsetY = (height - projH) / 2;

  return planar.map((p) => ({
    x: offsetX + (p.x - minX) * scale,
    y: offsetY + (maxY - p.y) * scale
  }));
}

function ensureLeafletLoaded() {
  if (typeof window !== 'undefined' && typeof window.L !== 'undefined') {
    return Promise.resolve(window.L);
  }
  if (leafletPromise) {
    return leafletPromise;
  }

  leafletPromise = new Promise((resolve, reject) => {
    if (typeof document === 'undefined') {
      reject(new Error('DOM unavailable'));
      return;
    }

    if (!document.querySelector(`link[href="${LEAFLET_CSS_URL}"]`)) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = LEAFLET_CSS_URL;
      link.crossOrigin = '';
      document.head.appendChild(link);
    }

    let settled = false;
    const timeoutId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      leafletPromise = null;
      reject(new Error('Leaflet load timeout'));
    }, 8000);

    const script = document.createElement('script');
    script.src = LEAFLET_JS_URL;
    script.crossOrigin = '';
    script.async = true;

    script.onload = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      if (typeof window.L !== 'undefined') {
        resolve(window.L);
      } else {
        leafletPromise = null;
        reject(new Error('Leaflet global missing'));
      }
    };

    script.onerror = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      leafletPromise = null;
      reject(new Error('Leaflet script failed to load'));
    };

    document.head.appendChild(script);
  });

  return leafletPromise;
}

export function createSecretMapController({
  overlayEl,
  mapCanvasEl,
  fallbackEl,
  loadingEl,
  statsEl,
  closeTopBtn,
  backBtn,
  locateBtn,
  fitBtn,
  designStripEl,
  onSelectDesign,
  getState
}) {
  let isOpen = false;
  let historyPushed = false;
  let ignoringNextPopState = false;
  let usingFallback = false;

  let map = null;
  let walkedLayer = null;
  let remainingLayer = null;
  let lookaheadLayer = null;
  let startMarker = null;
  let destMarker = null;
  let destCircle = null;
  let accuracyCircle = null;
  let userMarker = null;

  let lastDrawTime = 0;
  let lastRouteRef = null;
  const designChips = [];

  function syncDesignStrip(activeId) {
    for (const { id, btn } of designChips) {
      const isActive = id === activeId;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-checked', isActive ? 'true' : 'false');
    }
  }

  function renderDesignStrip() {
    if (!designStripEl || typeof document === 'undefined') return;
    designStripEl.innerHTML = '';
    designChips.length = 0;

    for (const design of ARROW_DESIGNS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'secret-design-chip';
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', 'false');
      btn.setAttribute('aria-label', design.label);
      btn.title = design.label;
      btn.innerHTML = design.renderSvg('secret-chip');
      btn.addEventListener('click', () => {
        onSelectDesign?.(design.id);
        syncDesignStrip(design.id);
      });
      designStripEl.appendChild(btn);
      designChips.push({ id: design.id, btn });
    }
  }

  renderDesignStrip();

  function updateStats(state) {
    if (!statsEl) return;
    const navState = state?.navState;
    const parts = [];

    if (!state?.userPos) {
      parts.push('Čekám na GPS…');
    } else {
      if (navState && Number.isFinite(navState.remainingMeters)) {
        parts.push(formatDistance(navState.remainingMeters));
      }
      if (Number.isFinite(state.accuracyM) && state.accuracyM > 0) {
        parts.push(`GPS ±${Math.round(state.accuracyM)} m`);
      }
      if (navState && Number.isFinite(navState.offRouteDist) && navState.offRouteDist > 25) {
        parts.push(`Mimo trasu ${Math.round(navState.offRouteDist)} m`);
      }
    }

    statsEl.textContent = parts.join(' · ');
  }

  function updateHeadingCone(headingDeg) {
    if (!userMarker) return;
    const el = userMarker.getElement();
    if (!el) return;
    const cone = el.querySelector('.secret-user-cone');
    if (cone) {
      const deg = Number.isFinite(headingDeg) ? headingDeg : 0;
      cone.style.transform = `rotate(${deg.toFixed(1)}deg)`;
    }
  }

  function collectBoundsPoints(state) {
    const pts = [];
    if (Array.isArray(state?.route)) {
      for (const p of state.route) {
        if (Number.isFinite(p?.lat) && Number.isFinite(p?.lng)) {
          pts.push([p.lat, p.lng]);
        }
      }
    }
    if (state?.userPos && Number.isFinite(state.userPos.lat) && Number.isFinite(state.userPos.lng)) {
      pts.push([state.userPos.lat, state.userPos.lng]);
    }
    if (
      state?.destination &&
      Number.isFinite(state.destination.lat) &&
      Number.isFinite(state.destination.lng)
    ) {
      pts.push([state.destination.lat, state.destination.lng]);
    }
    return pts;
  }

  function fitAll() {
    if (!map || typeof window.L === 'undefined') return;
    const state = getState?.();
    const pts = collectBoundsPoints(state);
    if (pts.length >= 2) {
      map.fitBounds(window.L.latLngBounds(pts), {
        padding: [42, 42],
        maxZoom: 18
      });
    } else if (pts.length === 1) {
      map.setView(pts[0], 17);
    }
  }

  function locateUser() {
    if (!map) return;
    const state = getState?.();
    if (state?.userPos && Number.isFinite(state.userPos.lat) && Number.isFinite(state.userPos.lng)) {
      map.setView([state.userPos.lat, state.userPos.lng], Math.max(map.getZoom(), 17), {
        animate: true
      });
    } else {
      fitAll();
    }
  }

  function initLeafletMap(L) {
    if (map) return;
    map = L.map(mapCanvasEl, { zoomControl: true }).setView([49.19488, 16.63835], 16);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap'
    }).addTo(map);
  }

  function renderLeaflet(state) {
    if (!map || typeof window.L === 'undefined') return;
    const L = window.L;
    const route = Array.isArray(state?.route) ? state.route : [];
    const dest = route.length > 0 ? route[route.length - 1] : state?.destination;
    const arrivalRadiusM = Number.isFinite(state?.arrivalRadiusM) ? state.arrivalRadiusM : 18;
    const userPos = state?.userPos;
    const navState = state?.navState;

    const { walked, remaining } = splitRouteAtProgress(route, navState);

    if (walked.length >= 2) {
      const latlngs = walked.map((p) => [p.lat, p.lng]);
      if (!walkedLayer) {
        walkedLayer = L.polyline(latlngs, {
          color: '#94A3B8',
          weight: 4,
          dashArray: '5 6',
          opacity: 0.75
        }).addTo(map);
      } else {
        walkedLayer.setLatLngs(latlngs);
      }
    } else if (walkedLayer) {
      walkedLayer.remove();
      walkedLayer = null;
    }

    if (remaining.length >= 2) {
      const latlngs = remaining.map((p) => [p.lat, p.lng]);
      if (!remainingLayer) {
        remainingLayer = L.polyline(latlngs, {
          color: '#F59E0B',
          weight: 5.5,
          opacity: 0.95
        }).addTo(map);
      } else {
        remainingLayer.setLatLngs(latlngs);
      }
    } else if (remainingLayer) {
      remainingLayer.remove();
      remainingLayer = null;
    }

    if (route.length >= 2) {
      const start = route[0];
      if (!startMarker) {
        startMarker = L.circleMarker([start.lat, start.lng], {
          radius: 6,
          color: '#1E1712',
          weight: 2,
          fillColor: '#16A34A',
          fillOpacity: 1
        })
          .bindTooltip('Start', { direction: 'top' })
          .addTo(map);
      } else {
        startMarker.setLatLng([start.lat, start.lng]);
      }
    } else if (startMarker) {
      startMarker.remove();
      startMarker = null;
    }

    if (dest && Number.isFinite(dest.lat) && Number.isFinite(dest.lng)) {
      if (!destCircle) {
        destCircle = L.circle([dest.lat, dest.lng], {
          radius: arrivalRadiusM,
          color: '#E86F0C',
          weight: 1.5,
          dashArray: '4 4',
          fillColor: '#F59E0B',
          fillOpacity: 0.12
        }).addTo(map);
      } else {
        destCircle.setLatLng([dest.lat, dest.lng]);
        destCircle.setRadius(arrivalRadiusM);
      }

      if (!destMarker) {
        destMarker = L.circleMarker([dest.lat, dest.lng], {
          radius: 8,
          color: '#FFFFFF',
          weight: 2.5,
          fillColor: '#E86F0C',
          fillOpacity: 1
        })
          .bindTooltip('Cíl', { direction: 'top' })
          .addTo(map);
      } else {
        destMarker.setLatLng([dest.lat, dest.lng]);
      }
    }

    if (userPos && navState?.targetPoint) {
      const lookLatLngs = [
        [userPos.lat, userPos.lng],
        [navState.targetPoint.lat, navState.targetPoint.lng]
      ];
      if (!lookaheadLayer) {
        lookaheadLayer = L.polyline(lookLatLngs, {
          color: '#FFE69A',
          weight: 2.5,
          dashArray: '5 6',
          opacity: 0.85
        }).addTo(map);
      } else {
        lookaheadLayer.setLatLngs(lookLatLngs);
      }
    } else if (lookaheadLayer) {
      lookaheadLayer.remove();
      lookaheadLayer = null;
    }

    if (userPos && Number.isFinite(state?.accuracyM) && state.accuracyM > 0) {
      const accRadius = Math.min(120, state.accuracyM);
      if (!accuracyCircle) {
        accuracyCircle = L.circle([userPos.lat, userPos.lng], {
          radius: accRadius,
          color: '#38BDF8',
          weight: 1,
          opacity: 0.45,
          fillColor: '#38BDF8',
          fillOpacity: 0.14
        }).addTo(map);
      } else {
        accuracyCircle.setLatLng([userPos.lat, userPos.lng]);
        accuracyCircle.setRadius(accRadius);
      }
    } else if (accuracyCircle) {
      accuracyCircle.remove();
      accuracyCircle = null;
    }

    if (userPos) {
      if (!userMarker) {
        const deg = Number.isFinite(state?.headingDeg) ? state.headingDeg : 0;
        const icon = L.divIcon({
          className: 'secret-user-marker-wrap',
          html: `<div class="secret-user-marker"><div class="secret-user-cone" style="transform: rotate(${deg.toFixed(1)}deg)"></div><div class="secret-user-dot"></div></div>`,
          iconSize: [36, 36],
          iconAnchor: [18, 18]
        });
        userMarker = L.marker([userPos.lat, userPos.lng], {
          icon,
          interactive: false,
          zIndexOffset: 500
        }).addTo(map);
      } else {
        userMarker.setLatLng([userPos.lat, userPos.lng]);
        updateHeadingCone(state?.headingDeg);
      }
    } else if (userMarker) {
      userMarker.remove();
      userMarker = null;
    }
  }

  function renderSvgFallback(state) {
    if (!fallbackEl) return;
    const width = 320;
    const height = 420;
    const route = Array.isArray(state?.route) ? state.route : [];
    const dest = route.length > 0 ? route[route.length - 1] : state?.destination;
    const userPos = state?.userPos;
    const navState = state?.navState;

    const allGeo = [];
    route.forEach((p) => allGeo.push(p));
    if (dest) allGeo.push(dest);
    if (userPos) allGeo.push(userPos);

    if (allGeo.length === 0) {
      fallbackEl.innerHTML = '<p class="secret-fallback-label">Offline náhled trasy (bez mapy) — žádná data trasy</p>';
      return;
    }

    const projected = projectPointsToSvgBox(allGeo, width, height, 34);
    let cursor = 0;
    const routeProj = projected.slice(cursor, cursor + route.length);
    cursor += route.length;
    const destProj = dest ? projected[cursor++] : null;
    const userProj = userPos ? projected[cursor++] : null;

    const { walked, remaining } = splitRouteAtProgress(route, navState);
    const walkedProj =
      walked.length >= 2
        ? projectPointsToSvgBox(
            [...allGeo, ...walked],
            width,
            height,
            34
          ).slice(allGeo.length)
        : [];
    const remProj =
      remaining.length >= 2
        ? projectPointsToSvgBox(
            [...allGeo, ...remaining],
            width,
            height,
            34
          ).slice(allGeo.length)
        : routeProj;

    const toSvgPath = (pts) =>
      pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');

    const targetProj =
      userPos && navState?.targetPoint
        ? projectPointsToSvgBox([...allGeo, navState.targetPoint], width, height, 34)[allGeo.length]
        : null;

    const headingDeg = Number.isFinite(state?.headingDeg) ? state.headingDeg : 0;

    fallbackEl.innerHTML = `
      <div class="secret-fallback-label">Offline náhled trasy (bez mapy)</div>
      <svg class="secret-fallback-svg" viewBox="0 0 ${width} ${height}" aria-label="Schéma trasy a polohy">
        ${walkedProj.length >= 2 ? `<path d="${toSvgPath(walkedProj)}" fill="none" stroke="#94A3B8" stroke-width="4" stroke-dasharray="6 6" stroke-linecap="round" opacity="0.7" />` : ''}
        ${remProj.length >= 2 ? `<path d="${toSvgPath(remProj)}" fill="none" stroke="#F59E0B" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round" />` : ''}
        ${userProj && targetProj ? `<line x1="${userProj.x.toFixed(1)}" y1="${userProj.y.toFixed(1)}" x2="${targetProj.x.toFixed(1)}" y2="${targetProj.y.toFixed(1)}" stroke="#FFE69A" stroke-width="2.5" stroke-dasharray="5 5" />` : ''}
        ${routeProj.length >= 2 ? `<circle cx="${routeProj[0].x.toFixed(1)}" cy="${routeProj[0].y.toFixed(1)}" r="6" fill="#16A34A" stroke="#1E1712" stroke-width="2" />` : ''}
        ${destProj ? `<circle cx="${destProj.x.toFixed(1)}" cy="${destProj.y.toFixed(1)}" r="16" fill="#F59E0B" fill-opacity="0.16" stroke="#E86F0C" stroke-width="1.5" stroke-dasharray="4 4" /><circle cx="${destProj.x.toFixed(1)}" cy="${destProj.y.toFixed(1)}" r="8" fill="#E86F0C" stroke="#FFFFFF" stroke-width="2.5" />` : ''}
        ${userProj ? `<g transform="translate(${userProj.x.toFixed(1)}, ${userProj.y.toFixed(1)})"><polygon points="0,-20 9,-4 -9,-4" fill="#38BDF8" fill-opacity="0.45" transform="rotate(${headingDeg.toFixed(1)})" /><circle r="7.5" fill="#38BDF8" stroke="#FFFFFF" stroke-width="2.5" /></g>` : ''}
      </svg>
    `;
  }

  function update(state, { force = false } = {}) {
    if (!isOpen) return;
    const current = state ?? getState?.();
    updateStats(current);
    updateHeadingCone(current?.headingDeg);
    if (current?.arrowDesign) {
      syncDesignStrip(current.arrowDesign);
    }

    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const routeChanged = current?.route !== lastRouteRef;
    if (!force && !routeChanged && now - lastDrawTime < 150) {
      return;
    }

    lastDrawTime = now;
    lastRouteRef = current?.route ?? null;

    if (map && !usingFallback) {
      renderLeaflet(current);
    } else if (usingFallback) {
      renderSvgFallback(current);
    }
  }

  async function open() {
    if (isOpen || !overlayEl) return;
    isOpen = true;
    overlayEl.classList.remove('hidden');

    if (typeof window !== 'undefined' && window.history?.pushState) {
      window.history.pushState({ secretMapOpen: true }, '', window.location.href);
      historyPushed = true;
    }

    const initialState = getState?.();
    updateStats(initialState);
    if (initialState?.arrowDesign) {
      syncDesignStrip(initialState.arrowDesign);
    }

    if (!map && !usingFallback) {
      loadingEl?.classList.remove('hidden');
      fallbackEl?.classList.add('hidden');
      mapCanvasEl?.classList.remove('hidden');
    }

    try {
      const L = await ensureLeafletLoaded();
      if (!isOpen) return;
      usingFallback = false;
      loadingEl?.classList.add('hidden');
      fallbackEl?.classList.add('hidden');
      mapCanvasEl?.classList.remove('hidden');

      initLeafletMap(L);
      map.invalidateSize();
      if (typeof window !== 'undefined' && window.requestAnimationFrame) {
        window.requestAnimationFrame(() => {
          if (map && isOpen) map.invalidateSize();
        });
      }

      const freshState = getState?.();
      update(freshState, { force: true });
      fitAll();
    } catch {
      if (!isOpen) return;
      usingFallback = true;
      loadingEl?.classList.add('hidden');
      mapCanvasEl?.classList.add('hidden');
      fallbackEl?.classList.remove('hidden');
      renderSvgFallback(getState?.());
    }
  }

  function close({ fromPopState = false } = {}) {
    if (!isOpen) return;
    isOpen = false;
    overlayEl?.classList.add('hidden');

    if (!fromPopState && historyPushed) {
      historyPushed = false;
      ignoringNextPopState = true;
      window.history.back();
    } else {
      historyPushed = false;
    }
  }

  function toggle() {
    if (isOpen) {
      close();
    } else {
      open();
    }
  }

  closeTopBtn?.addEventListener('click', () => close());
  backBtn?.addEventListener('click', () => close());
  locateBtn?.addEventListener('click', () => locateUser());
  fitBtn?.addEventListener('click', () => fitAll());

  if (typeof window !== 'undefined') {
    window.addEventListener('popstate', () => {
      if (ignoringNextPopState) {
        ignoringNextPopState = false;
        return;
      }
      if (isOpen) {
        close({ fromPopState: true });
      }
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isOpen) {
        close();
      }
    });
  }

  return {
    open,
    close,
    toggle,
    update,
    isOpen: () => isOpen
  };
}
