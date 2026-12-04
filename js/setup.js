import {
  DESTINATION,
  PUBLIC_BASE_URL,
  NAV_DEFAULTS,
  API_ENDPOINTS,
  PRESET_STARTS,
  SAMPLE_WALK_ROUTE
} from './config.js';
import {
  routeLength,
  formatDistance,
  formatDuration,
  simplifyRoute,
  serializeRouteHash
} from './geo.js';
import { renderQrToCanvas, renderQrToSvg } from './qr.js';
import {
  ARROW_DESIGNS,
  DEFAULT_ARROW_DESIGN,
  getArrowDesign
} from './arrow-designs.js';

const geocodeBadge = document.getElementById('geocode-badge');
const startSearchInput = document.getElementById('start-search-input');
const startSearchBtn = document.getElementById('start-search-btn');
const myLocationBtn = document.getElementById('my-location-btn');
const modeApiBtn = document.getElementById('mode-api-btn');
const modeManualBtn = document.getElementById('mode-manual-btn');
const undoPointBtn = document.getElementById('undo-point-btn');
const clearPointsBtn = document.getElementById('clear-points-btn');
const presetsContainer = document.getElementById('presets-container');
const mapStatusBanner = document.getElementById('map-status-banner');

const routeStatusPill = document.getElementById('route-status-pill');
const routeHint = document.getElementById('route-hint');
const routeAlternativesEl = document.getElementById('route-alternatives');

const qrCanvas = document.getElementById('qr-canvas');
const qrMetaPill = document.getElementById('qr-meta-pill');
const baseUrlInput = document.getElementById('base-url-input');
const radiusSlider = document.getElementById('radius-slider');
const radiusValueEl = document.getElementById('radius-value');
const arrowDesignPicker = document.getElementById('arrow-design-picker');
const arrowDesignLabel = document.getElementById('arrow-design-label');
const statLengthEl = document.getElementById('stat-length');
const statPointsEl = document.getElementById('stat-points');
const statCharsEl = document.getElementById('stat-chars');

const downloadPngBtn = document.getElementById('download-png-btn');
const downloadSvgBtn = document.getElementById('download-svg-btn');
const printCardBtn = document.getElementById('print-card-btn');
const copyLinkBtn = document.getElementById('copy-link-btn');
const simLink = document.getElementById('sim-link');

// Default public base URL: when live on HTTPS use current origin path, else GitHub Pages URL
const defaultPublicBase =
  window.location.protocol === 'https:'
    ? new URL('./', window.location.href).href
    : PUBLIC_BASE_URL;
baseUrlInput.value = defaultPublicBase;

let destPoint = { lat: DESTINATION.lat, lng: DESTINATION.lng };
let waypoints = []; // User-picked start + via points BEFORE destination
let mode = 'api'; // 'api' | 'manual'
let alternatives = []; // [{ label, points, distanceM, durationS }]
let selectedAltIndex = 0;
let activeRoutePoints = [...SAMPLE_WALK_ROUTE];
let arrivalRadiusM = NAV_DEFAULTS.arrivalRadiusM;
let selectedArrowDesign = DEFAULT_ARROW_DESIGN;
let currentShareUrl = `${defaultPublicBase}`;

// Leaflet map state (graceful if Leaflet CDN unavailable)
let map = null;
let destMarker = null;
let waypointMarkers = [];
let routeLayers = [];

function showMapBanner(msg) {
  mapStatusBanner.textContent = msg;
  mapStatusBanner.classList.remove('hidden');
}

function hideMapBanner() {
  mapStatusBanner.classList.add('hidden');
}

function normalizeBaseUrl(raw) {
  let clean = (raw || defaultPublicBase).trim();
  if (!clean.endsWith('/') && !clean.endsWith('.html')) {
    clean += '/';
  }
  return clean;
}

function buildFinalNavUrl() {
  const base = normalizeBaseUrl(baseUrlInput.value);
  const simplified = simplifyRoute(activeRoutePoints, NAV_DEFAULTS.simplifyToleranceM);
  const hash = serializeRouteHash(simplified, arrivalRadiusM, selectedArrowDesign);
  return {
    fullUrl: `${base}${hash}`,
    hash,
    simplifiedCount: simplified.length
  };
}

function updateQrDisplay() {
  const { fullUrl, hash, simplifiedCount } = buildFinalNavUrl();
  currentShareUrl = fullUrl;

  try {
    const qr = renderQrToCanvas(qrCanvas, fullUrl, {
      ecLevel: 'M',
      pixelSize: 320
    });
    qrMetaPill.textContent = `QR v${qr.version} · EC M`;
  } catch (err) {
    qrMetaPill.textContent = 'Trasa moc dlouhá';
    console.error(err);
  }

  const lenM = routeLength(activeRoutePoints);
  statLengthEl.textContent = lenM > 0 ? formatDistance(lenM) : '—';
  statPointsEl.textContent = String(simplifiedCount);
  statCharsEl.textContent = `${fullUrl.length} zn.`;
  simLink.href = `./index.html?sim=1${hash}`;
}

function renderAlternativesUi() {
  routeAlternativesEl.innerHTML = '';

  if (alternatives.length === 0) {
    routeStatusPill.textContent = mode === 'manual' ? 'Ruční trasa' : 'Ukázková trasa';
    return;
  }

  const active = alternatives[selectedAltIndex];
  routeStatusPill.textContent = `${formatDistance(active.distanceM)} pěšky`;

  alternatives.forEach((alt, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `alt-card${idx === selectedAltIndex ? ' selected' : ''}`;
    btn.innerHTML = `
      <div>
        <div class="alt-title">${alt.label}</div>
        <div class="alt-sub">${alt.sublabel}</div>
      </div>
      <div class="alt-metrics">
        <div>${formatDistance(alt.distanceM)}</div>
        <div class="alt-sub">${alt.durationS ? formatDuration(alt.durationS) : ''}</div>
      </div>
    `;
    btn.addEventListener('click', () => {
      selectedAltIndex = idx;
      activeRoutePoints = alt.points;
      renderMapOverlays();
      renderAlternativesUi();
      updateQrDisplay();
    });
    routeAlternativesEl.appendChild(btn);
  });
}

function renderMapOverlays() {
  if (!map || typeof L === 'undefined') return;

  waypointMarkers.forEach((m) => m.remove());
  waypointMarkers = [];
  routeLayers.forEach((l) => l.remove());
  routeLayers = [];

  // Draw unselected alternatives first (dashed)
  alternatives.forEach((alt, idx) => {
    if (idx === selectedAltIndex) return;
    const latlngs = alt.points.map((p) => [p.lat, p.lng]);
    const poly = L.polyline(latlngs, {
      color: '#8c7a6b',
      weight: 4,
      opacity: 0.6,
      dashArray: '7 7'
    }).addTo(map);
    poly.on('click', () => {
      selectedAltIndex = idx;
      activeRoutePoints = alt.points;
      renderMapOverlays();
      renderAlternativesUi();
      updateQrDisplay();
    });
    routeLayers.push(poly);
  });

  // Draw active route
  if (activeRoutePoints.length >= 2) {
    const latlngs = activeRoutePoints.map((p) => [p.lat, p.lng]);
    const activePoly = L.polyline(latlngs, {
      color: '#D97706',
      weight: 6,
      opacity: 0.92
    }).addTo(map);
    routeLayers.push(activePoly);
  }

  // Draw draggable start / via markers
  waypoints.forEach((wp, idx) => {
    const marker = L.circleMarker([wp.lat, wp.lng], {
      radius: idx === 0 ? 8 : 6,
      color: '#1E1712',
      weight: 2,
      fillColor: idx === 0 ? '#16A34A' : '#F59E0B',
      fillOpacity: 1
    })
      .bindTooltip(idx === 0 ? 'Start' : `Průchozí bod ${idx}`, { direction: 'top' })
      .addTo(map);
    waypointMarkers.push(marker);
  });
}

async function fetchWalkingAlternatives(viaList) {
  const fullChain = [...viaList, destPoint];
  const coordStr = fullChain.map((p) => `${p.lng},${p.lat}`).join(';');

  for (const base of API_ENDPOINTS.footRouters) {
    try {
      const url = `${base}/${coordStr}?alternatives=true&overview=full&geometries=geojson`;
      const res = await fetch(url);
      if (!res.ok) continue;
      const data = await res.json();
      if (data?.code === 'Ok' && Array.isArray(data.routes) && data.routes.length > 0) {
        return data.routes.map((r, i) => ({
          label: i === 0 ? 'Doporučená pěší trasa' : `Alternativa ${i + 1}`,
          sublabel: viaList.length > 1 ? `Přes ${viaList.length - 1} průchozí bod(y)` : 'Po chodnících a cestách (OSM)',
          points: r.geometry.coordinates.map(([lng, lat]) => ({ lat, lng })),
          distanceM: r.distance,
          durationS: r.duration
        }));
      }
    } catch {
      // Try fallback router
    }
  }
  return null;
}

async function recomputeRoute() {
  if (waypoints.length === 0) {
    alternatives = [];
    activeRoutePoints = [...SAMPLE_WALK_ROUTE];
    routeHint.textContent = 'Klikněte do mapy, vyhledejte adresu nebo zvolte rychlý start. Každé další kliknutí přidá průchozí bod.';
    renderMapOverlays();
    renderAlternativesUi();
    updateQrDisplay();
    return;
  }

  if (mode === 'manual') {
    const manualPoints = [...waypoints, destPoint];
    const dist = routeLength(manualPoints);
    alternatives = [
      {
        label: 'Ručně naklikaná trasa',
        sublabel: `${waypoints.length} vlastních bodů + cíl`,
        points: manualPoints,
        distanceM: dist,
        durationS: dist / 1.35
      }
    ];
    selectedAltIndex = 0;
    activeRoutePoints = manualPoints;
    routeHint.textContent = 'Kliknutím do mapy přidáte další vlastní bod. Trasa vede přímo mezi vašimi body.';
    renderMapOverlays();
    renderAlternativesUi();
    updateQrDisplay();
    return;
  }

  routeStatusPill.textContent = 'Hledám pěší trasu…';
  routeHint.textContent = 'Počítám pěší trasu po ulicích a chodnících…';
  const apiAlts = await fetchWalkingAlternatives(waypoints);

  if (apiAlts && apiAlts.length > 0) {
    alternatives = apiAlts;
    selectedAltIndex = 0;
    activeRoutePoints = apiAlts[0].points;
    routeHint.textContent =
      apiAlts.length > 1
        ? 'Vyberte si trasu, která se vám líbí nejvíc, nebo kliknutím do mapy přidejte průchozí bod.'
        : 'Kliknutím do mapy můžete přidat průchozí bod a trasu si upravit.';
    hideMapBanner();
  } else {
    const directPoints = [...waypoints, destPoint];
    const dist = routeLength(directPoints);
    alternatives = [
      {
        label: 'Přímá záložní trasa',
        sublabel: 'Routovací API nedostupné — body spojeny přímo',
        points: directPoints,
        distanceM: dist,
        durationS: dist / 1.35
      }
    ];
    selectedAltIndex = 0;
    activeRoutePoints = directPoints;
    routeHint.textContent = 'Routovací API se nepodařilo kontaktovat; body byly spojeny přímo (nebo přepněte na Ruční režim).';
  }

  renderMapOverlays();
  renderAlternativesUi();
  updateQrDisplay();
}

async function geocodeAddress(queryText) {
  const url = `${API_ENDPOINTS.nominatim}?format=jsonv2&limit=1&countrycodes=cz&q=${encodeURIComponent(queryText)}`;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) return null;
  const rows = await res.json();
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const lat = Number(rows[0].lat);
  const lng = Number(rows[0].lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng, displayName: rows[0].display_name };
}

async function resolveDestinationViaNominatim() {
  for (const q of DESTINATION.searchQueries) {
    try {
      const hit = await geocodeAddress(q);
      if (hit) {
        destPoint = { lat: hit.lat, lng: hit.lng };
        geocodeBadge.textContent = 'Ověřeno z mapy (OSM)';
        geocodeBadge.classList.add('ok');
        if (destMarker) {
          destMarker.setLatLng([destPoint.lat, destPoint.lng]);
        }
        if (map && waypoints.length === 0) {
          map.setView([destPoint.lat, destPoint.lng], 16);
        }
        if (waypoints.length > 0) {
          await recomputeRoute();
        }
        return;
      }
    } catch {
      // Ignore & try next query
    }
  }
}

function initMap() {
  if (typeof L === 'undefined') {
    showMapBanner('Mapové podklady (Leaflet) nejsou dostupné — použijte rychlý start nebo zadejte adresu.');
    return;
  }

  map = L.map('map-container', { zoomControl: true }).setView([destPoint.lat, destPoint.lng], 15);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap'
  }).addTo(map);

  const destIcon = L.divIcon({
    className: 'custom-dest-pin',
    html: '<div style="width:20px;height:20px;border-radius:50%;background:#E86F0C;border:3px solid #FFF;box-shadow:0 2px 8px rgba(0,0,0,0.4);"></div>',
    iconSize: [20, 20],
    iconAnchor: [10, 10]
  });

  destMarker = L.marker([destPoint.lat, destPoint.lng], {
    draggable: true,
    icon: destIcon
  })
    .bindTooltip('Cíl: Pancakes House (přetáhněte pro doladění)', { direction: 'top' })
    .addTo(map);

  destMarker.on('dragend', () => {
    const pos = destMarker.getLatLng();
    destPoint = { lat: pos.lat, lng: pos.lng };
    recomputeRoute();
  });

  map.on('click', (e) => {
    waypoints.push({ lat: e.latlng.lat, lng: e.latlng.lng });
    recomputeRoute();
  });
}

// Presets
PRESET_STARTS.forEach((preset) => {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'preset-chip';
  btn.textContent = preset.label;
  btn.title = preset.subtitle;
  btn.addEventListener('click', () => {
    waypoints = [{ lat: preset.lat, lng: preset.lng }];
    if (map) {
      map.fitBounds(
        [
          [preset.lat, preset.lng],
          [destPoint.lat, destPoint.lng]
        ],
        { padding: [45, 45] }
      );
    }
    recomputeRoute();
  });
  presetsContainer.appendChild(btn);
});

// Controls
startSearchBtn.addEventListener('click', async () => {
  const q = startSearchInput.value.trim();
  if (!q) return;
  const fullQ = q.toLowerCase().includes('brno') ? q : `${q}, Brno`;
  startSearchBtn.disabled = true;
  startSearchBtn.textContent = 'Hledám…';
  try {
    const hit = await geocodeAddress(fullQ);
    if (hit) {
      waypoints = [{ lat: hit.lat, lng: hit.lng }];
      if (map) {
        map.fitBounds(
          [
            [hit.lat, hit.lng],
            [destPoint.lat, destPoint.lng]
          ],
          { padding: [45, 45] }
        );
      }
      await recomputeRoute();
    } else {
      showMapBanner(`Adresu „${q}“ se nepodařilo najít.`);
    }
  } finally {
    startSearchBtn.disabled = false;
    startSearchBtn.textContent = 'Hledat start';
  }
});

startSearchInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') startSearchBtn.click();
});

myLocationBtn.addEventListener('click', () => {
  if (!navigator.geolocation) {
    showMapBanner('Prohlížeč nepodporuje zjištění polohy.');
    return;
  }
  myLocationBtn.disabled = true;
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      myLocationBtn.disabled = false;
      waypoints = [{ lat: pos.coords.latitude, lng: pos.coords.longitude }];
      if (map) {
        map.fitBounds(
          [
            [pos.coords.latitude, pos.coords.longitude],
            [destPoint.lat, destPoint.lng]
          ],
          { padding: [45, 45] }
        );
      }
      recomputeRoute();
    },
    () => {
      myLocationBtn.disabled = false;
      showMapBanner('Nepodařilo se získat aktuální GPS polohu.');
    },
    { enableHighAccuracy: true, timeout: 10000 }
  );
});

modeApiBtn.addEventListener('click', () => {
  mode = 'api';
  modeApiBtn.classList.add('active');
  modeManualBtn.classList.remove('active');
  recomputeRoute();
});

modeManualBtn.addEventListener('click', () => {
  mode = 'manual';
  modeManualBtn.classList.add('active');
  modeApiBtn.classList.remove('active');
  recomputeRoute();
});

undoPointBtn.addEventListener('click', () => {
  if (waypoints.length === 0) return;
  waypoints.pop();
  recomputeRoute();
});

clearPointsBtn.addEventListener('click', () => {
  waypoints = [];
  recomputeRoute();
});

baseUrlInput.addEventListener('input', updateQrDisplay);
radiusSlider.addEventListener('input', () => {
  arrivalRadiusM = Number(radiusSlider.value);
  radiusValueEl.textContent = `${arrivalRadiusM} m`;
  updateQrDisplay();
});

downloadPngBtn.addEventListener('click', () => {
  const hiCanvas = document.createElement('canvas');
  renderQrToCanvas(hiCanvas, currentShareUrl, { ecLevel: 'M', pixelSize: 900 });
  const a = document.createElement('a');
  a.download = 'sipka-navigace-qr.png';
  a.href = hiCanvas.toDataURL('image/png');
  a.click();
});

downloadSvgBtn.addEventListener('click', () => {
  const svgStr = renderQrToSvg(currentShareUrl, { ecLevel: 'M', sizePx: 600 });
  const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.download = 'sipka-navigace-qr.svg';
  a.href = url;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

printCardBtn.addEventListener('click', () => {
  window.print();
});

copyLinkBtn.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(currentShareUrl);
    const oldText = copyLinkBtn.textContent;
    copyLinkBtn.textContent = 'Zkopírováno!';
    setTimeout(() => {
      copyLinkBtn.textContent = oldText;
    }, 1800);
  } catch {
    prompt('Zkopírujte odkaz do QR kódu:', currentShareUrl);
  }
});

function renderArrowDesignPicker() {
  if (!arrowDesignPicker) return;
  arrowDesignPicker.innerHTML = '';

  const active = getArrowDesign(selectedArrowDesign);
  if (arrowDesignLabel) {
    arrowDesignLabel.textContent = active.label;
  }

  ARROW_DESIGNS.forEach((design) => {
    const isSelected = design.id === active.id;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `arrow-design-card${isSelected ? ' selected' : ''}`;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', isSelected ? 'true' : 'false');
    btn.innerHTML = `
      <span class="arrow-design-preview" style="background: radial-gradient(circle at 50% 50%, ${design.theme.bgOuter} 0%, ${design.theme.bgDeep} 100%);">
        ${design.renderSvg('setup-preview')}
      </span>
      <span class="arrow-design-name">${design.label}</span>
    `;
    btn.addEventListener('click', () => {
      selectedArrowDesign = design.id;
      renderArrowDesignPicker();
      updateQrDisplay();
    });
    arrowDesignPicker.appendChild(btn);
  });
}

// Initialize
renderArrowDesignPicker();
initMap();
renderMapOverlays();
renderAlternativesUi();
updateQrDisplay();
resolveDestinationViaNominatim();
