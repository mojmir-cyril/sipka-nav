import { NAV_DEFAULTS } from './config.js';
import { DEFAULT_ARROW_DESIGN, resolveArrowDesignId } from './arrow-designs.js';

const EARTH_RADIUS_M = 6371000;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const URL_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

export function haversineDistance(a, b) {
  const lat1 = a.lat * DEG_TO_RAD;
  const lat2 = b.lat * DEG_TO_RAD;
  const dLat = (b.lat - a.lat) * DEG_TO_RAD;
  const dLng = (b.lng - a.lng) * DEG_TO_RAD;
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat +
    Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function normalizeAngle(deg) {
  const mod = deg % 360;
  return mod < 0 ? mod + 360 : mod;
}

export function shortestAngleDelta(fromDeg, toDeg) {
  const delta = ((toDeg - fromDeg + 540) % 360) - 180;
  if (delta <= -180) return delta + 360;
  return delta;
}

export function initialBearing(from, to) {
  const lat1 = from.lat * DEG_TO_RAD;
  const lat2 = to.lat * DEG_TO_RAD;
  const dLng = (to.lng - from.lng) * DEG_TO_RAD;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return normalizeAngle(Math.atan2(y, x) * RAD_TO_DEG);
}

export function formatDistance(meters) {
  if (!Number.isFinite(meters) || meters < 0) return '—';
  if (meters < 950) {
    return `${Math.round(meters)} m`;
  }
  const km = (meters / 1000).toFixed(1).replace('.', ',');
  return `${km} km`;
}

export function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  const totalMin = Math.max(1, Math.round(seconds / 60));
  if (totalMin < 60) {
    return `${totalMin} min`;
  }
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  return mins > 0 ? `${hours} h ${mins} min` : `${hours} h`;
}

export function routeLength(points) {
  if (!Array.isArray(points) || points.length < 2) return 0;
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    total += haversineDistance(points[i], points[i + 1]);
  }
  return total;
}

function toLocalMeters(p, ref) {
  const cosLat = Math.cos(ref.lat * DEG_TO_RAD);
  const x = (p.lng - ref.lng) * DEG_TO_RAD * EARTH_RADIUS_M * cosLat;
  const y = (p.lat - ref.lat) * DEG_TO_RAD * EARTH_RADIUS_M;
  return { x, y };
}

function pointToSegmentDistanceMeters(p, a, b, ref) {
  const pm = toLocalMeters(p, ref);
  const am = toLocalMeters(a, ref);
  const bm = toLocalMeters(b, ref);
  const dx = bm.x - am.x;
  const dy = bm.y - am.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-9) {
    return Math.hypot(pm.x - am.x, pm.y - am.y);
  }
  const t = Math.max(0, Math.min(1, ((pm.x - am.x) * dx + (pm.y - am.y) * dy) / lenSq));
  const px = am.x + t * dx;
  const py = am.y + t * dy;
  return Math.hypot(pm.x - px, pm.y - py);
}

export function simplifyRoute(points, toleranceMeters = NAV_DEFAULTS.simplifyToleranceM) {
  if (!Array.isArray(points) || points.length <= 2) {
    return Array.isArray(points) ? points.map((p) => ({ lat: p.lat, lng: p.lng })) : [];
  }

  const ref = points[0];
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;

  const stack = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [start, end] = stack.pop();
    if (end - start <= 1) continue;

    let maxDist = -1;
    let maxIdx = -1;
    for (let i = start + 1; i < end; i++) {
      const dist = pointToSegmentDistanceMeters(points[i], points[start], points[end], ref);
      if (dist > maxDist) {
        maxDist = dist;
        maxIdx = i;
      }
    }

    if (maxDist > toleranceMeters && maxIdx !== -1) {
      keep[maxIdx] = 1;
      stack.push([start, maxIdx], [maxIdx, end]);
    }
  }

  const result = [];
  for (let i = 0; i < points.length; i++) {
    if (keep[i]) {
      result.push({ lat: points[i].lat, lng: points[i].lng });
    }
  }
  return result;
}

function encodeSignedInt(value) {
  let shifted = value < 0 ? ~(value << 1) : (value << 1);
  shifted = shifted >>> 0;
  let out = '';
  while (shifted >= 0x20) {
    out += URL_ALPHABET[(shifted & 0x1f) | 0x20];
    shifted >>>= 5;
  }
  out += URL_ALPHABET[shifted & 0x1f];
  return out;
}

export function encodePolyline(points) {
  if (!Array.isArray(points) || points.length === 0) return '';
  let lastLat = 0;
  let lastLng = 0;
  let out = '';

  for (const pt of points) {
    const latE5 = Math.round(pt.lat * 1e5);
    const lngE5 = Math.round(pt.lng * 1e5);
    out += encodeSignedInt(latE5 - lastLat);
    out += encodeSignedInt(lngE5 - lastLng);
    lastLat = latE5;
    lastLng = lngE5;
  }
  return out;
}

const ALPHABET_INDEX = (() => {
  const map = new Int16Array(128).fill(-1);
  for (let i = 0; i < URL_ALPHABET.length; i++) {
    map[URL_ALPHABET.charCodeAt(i)] = i;
  }
  return map;
})();

export function decodePolyline(encoded) {
  if (typeof encoded !== 'string' || encoded.length === 0) return [];
  const points = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let chunk = 0;
    do {
      if (index >= encoded.length) return [];
      const code = encoded.charCodeAt(index++);
      const val = code < 128 ? ALPHABET_INDEX[code] : -1;
      if (val === -1) return [];
      chunk = val;
      result |= (chunk & 0x1f) << shift;
      shift += 5;
    } while (chunk >= 0x20);
    lat += (result & 1) ? ~(result >>> 1) : (result >>> 1);

    shift = 0;
    result = 0;
    do {
      if (index >= encoded.length) return [];
      const code = encoded.charCodeAt(index++);
      const val = code < 128 ? ALPHABET_INDEX[code] : -1;
      if (val === -1) return [];
      chunk = val;
      result |= (chunk & 0x1f) << shift;
      shift += 5;
    } while (chunk >= 0x20);
    lng += (result & 1) ? ~(result >>> 1) : (result >>> 1);

    points.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return points;
}

export function serializeRouteHash(
  points,
  arrivalRadiusM = NAV_DEFAULTS.arrivalRadiusM,
  arrowDesign = DEFAULT_ARROW_DESIGN
) {
  const encoded = encodePolyline(points);
  if (!encoded) return '';
  const parts = [`r=${encoded}`];
  const roundedRadius = Math.round(arrivalRadiusM);
  if (roundedRadius !== NAV_DEFAULTS.arrivalRadiusM) {
    parts.push(`a=${roundedRadius}`);
  }
  const designId = resolveArrowDesignId(arrowDesign);
  if (designId !== DEFAULT_ARROW_DESIGN) {
    parts.push(`d=${designId}`);
  }
  return `#${parts.join('&')}`;
}

export function parseRouteHash(hashString) {
  if (!hashString || typeof hashString !== 'string') return null;
  const cleaned = hashString.startsWith('#') ? hashString.slice(1) : hashString;
  if (!cleaned) return null;
  const params = new URLSearchParams(cleaned);
  const encoded = params.get('r');
  if (!encoded) return null;
  const points = decodePolyline(encoded);
  if (!points.length) return null;
  const aRaw = params.get('a');
  const parsedA = aRaw ? Number(aRaw) : NaN;
  const arrivalRadiusM =
    Number.isFinite(parsedA) && parsedA >= 5 && parsedA <= 200
      ? parsedA
      : NAV_DEFAULTS.arrivalRadiusM;
  const arrowDesign = resolveArrowDesignId(params.get('d'));
  return { points, arrivalRadiusM, arrowDesign };
}

function projectOntoSegment(userPos, a, b) {
  const am = toLocalMeters(a, userPos);
  const bm = toLocalMeters(b, userPos);
  const dx = bm.x - am.x;
  const dy = bm.y - am.y;
  const lenSq = dx * dx + dy * dy;
  let t = 0;
  if (lenSq > 1e-9) {
    t = Math.max(0, Math.min(1, (-am.x * dx - am.y * dy) / lenSq));
  }
  const projectedPoint = {
    lat: a.lat + t * (b.lat - a.lat),
    lng: a.lng + t * (b.lng - a.lng)
  };
  const dist = haversineDistance(userPos, projectedPoint);
  return { t, projectedPoint, dist };
}

function findBestProjectionInRange(userPos, route, startIdx, endIdx, preferMinSegIdx = 0) {
  let best = null;
  let bestScore = Infinity;
  for (let i = startIdx; i <= endIdx; i++) {
    const seg = projectOntoSegment(userPos, route[i], route[i + 1]);
    // Avoid snapping back to an earlier leg of an overlapping loop when already close to current leg
    const backwardPenalty = i < preferMinSegIdx ? 12 : 0;
    const score = seg.dist + backwardPenalty;
    if (!best || score < bestScore) {
      bestScore = score;
      best = {
        segIdx: i,
        t: seg.t,
        projectedPoint: seg.projectedPoint,
        offRouteDist: seg.dist
      };
    }
  }
  return best;
}

export function projectOntoRoute(userPos, route, lastSegIdx = 0) {
  if (!Array.isArray(route) || route.length === 0) return null;
  if (route.length === 1) {
    const dist = haversineDistance(userPos, route[0]);
    return {
      segIdx: 0,
      t: 0,
      projectedPoint: { lat: route[0].lat, lng: route[0].lng },
      offRouteDist: dist,
      remainingMeters: 0
    };
  }

  const maxSeg = route.length - 2;
  const clampedLast = Math.max(0, Math.min(maxSeg, lastSegIdx));
  const localStart = Math.max(0, clampedLast - 2);
  const localEnd = Math.min(maxSeg, clampedLast + 12);

  let best = findBestProjectionInRange(userPos, route, localStart, localEnd, clampedLast);
  if (!best || best.offRouteDist > 45) {
    const globalBest = findBestProjectionInRange(userPos, route, 0, maxSeg, clampedLast);
    if (globalBest && (!best || globalBest.offRouteDist < best.offRouteDist)) {
      best = globalBest;
    }
  }

  let remainingMeters = haversineDistance(best.projectedPoint, route[best.segIdx + 1]);
  for (let i = best.segIdx + 1; i < route.length - 1; i++) {
    remainingMeters += haversineDistance(route[i], route[i + 1]);
  }

  return {
    ...best,
    remainingMeters
  };
}

function advanceAlongRoute(route, startSegIdx, startPoint, advanceMeters, cornerAngleDeg) {
  let remainingAdvance = advanceMeters;
  let walkedSoFar = 0;
  let currentPoint = startPoint;
  let segIdx = startSegIdx;

  while (segIdx < route.length - 1) {
    const nextVertex = route[segIdx + 1];
    const segRemDist = haversineDistance(currentPoint, nextVertex);

    if (segRemDist >= remainingAdvance) {
      const frac = segRemDist > 1e-6 ? remainingAdvance / segRemDist : 0;
      return {
        lat: currentPoint.lat + frac * (nextVertex.lat - currentPoint.lat),
        lng: currentPoint.lng + frac * (nextVertex.lng - currentPoint.lng)
      };
    }

    walkedSoFar += segRemDist;
    remainingAdvance -= segRemDist;

    // Corner-aware anchor: hold arrow toward sharp turn vertex until within ~6m of the corner
    if (cornerAngleDeg != null && segIdx + 2 < route.length) {
      const bIn = initialBearing(route[segIdx], route[segIdx + 1]);
      const bOut = initialBearing(route[segIdx + 1], route[segIdx + 2]);
      const turn = Math.abs(shortestAngleDelta(bIn, bOut));
      if (turn > cornerAngleDeg && walkedSoFar >= 6) {
        return { lat: nextVertex.lat, lng: nextVertex.lng };
      }
    }

    currentPoint = nextVertex;
    segIdx++;
  }

  const dest = route[route.length - 1];
  return { lat: dest.lat, lng: dest.lng };
}

export function computeNavigationState(userPos, route, lastSegIdx = 0, options = {}) {
  const opts = { ...NAV_DEFAULTS, ...options };
  if (!Array.isArray(route) || route.length === 0) {
    return null;
  }

  const dest = route[route.length - 1];
  const directDistToDest = haversineDistance(userPos, dest);

  if (route.length === 1) {
    return {
      targetPoint: { lat: dest.lat, lng: dest.lng },
      targetBearing: initialBearing(userPos, dest),
      remainingMeters: directDistToDest,
      directDistToDest,
      offRouteDist: directDistToDest,
      segIdx: 0,
      projectedPoint: { lat: dest.lat, lng: dest.lng },
      arrived: directDistToDest <= opts.arrivalRadiusM
    };
  }

  const proj = projectOntoRoute(userPos, route, lastSegIdx);
  const remainingMeters =
    proj.remainingMeters + (proj.offRouteDist > 12 ? proj.offRouteDist : 0);

  const arrived =
    directDistToDest <= opts.arrivalRadiusM &&
    remainingMeters <= Math.max(80, opts.arrivalRadiusM * 4);

  let targetPoint;
  if (arrived) {
    targetPoint = { lat: dest.lat, lng: dest.lng };
  } else if (proj.offRouteDist > opts.offRouteThresholdM) {
    // Rejoin point 15m ahead along route from closest projection
    targetPoint = advanceAlongRoute(
      route,
      proj.segIdx,
      proj.projectedPoint,
      15,
      null
    );
  } else {
    targetPoint = advanceAlongRoute(
      route,
      proj.segIdx,
      proj.projectedPoint,
      opts.lookaheadM,
      opts.cornerAngleDeg
    );
  }

  return {
    targetPoint,
    targetBearing: initialBearing(userPos, targetPoint),
    remainingMeters,
    directDistToDest,
    offRouteDist: proj.offRouteDist,
    segIdx: proj.segIdx,
    projectedPoint: proj.projectedPoint,
    arrived
  };
}
