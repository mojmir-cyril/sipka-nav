import { haversineDistance } from './geo.js';
import { NAV_DEFAULTS } from './config.js';

export function ensureRouteEndsAtDestination(routePoints, destination, maxSnapGapM = 3) {
  const copy = Array.isArray(routePoints)
    ? routePoints.map((p) => ({ lat: p.lat, lng: p.lng }))
    : [];

  if (
    destination &&
    Number.isFinite(destination.lat) &&
    Number.isFinite(destination.lng)
  ) {
    if (copy.length === 0) {
      copy.push({ lat: destination.lat, lng: destination.lng });
    } else if (haversineDistance(copy[copy.length - 1], destination) > maxSnapGapM) {
      copy.push({ lat: destination.lat, lng: destination.lng });
    }
  }

  return copy;
}

export function createRerouteController(options = {}) {
  const rerouteThresholdM = options.rerouteThresholdM ?? NAV_DEFAULTS.rerouteThresholdM ?? 42;
  const rerouteConfirmMs = options.rerouteConfirmMs ?? NAV_DEFAULTS.rerouteConfirmMs ?? 4000;
  const rerouteCooldownMs = options.rerouteCooldownMs ?? NAV_DEFAULTS.rerouteCooldownMs ?? 12000;
  const rerouteMaxBackoffMs = options.rerouteMaxBackoffMs ?? NAV_DEFAULTS.rerouteMaxBackoffMs ?? 60000;

  let inFlight = false;
  let offRouteSinceMs = null;
  let lastAttemptMs = null;
  let consecutiveFailures = 0;

  function evaluate({
    offRouteDist,
    directDistToDest,
    arrivalRadiusM,
    accuracyM = null,
    nowMs = Date.now()
  }) {
    if (inFlight) return false;

    if (!Number.isFinite(offRouteDist)) {
      offRouteSinceMs = null;
      return false;
    }

    const minDestDist = Math.max((arrivalRadiusM ?? NAV_DEFAULTS.arrivalRadiusM) + 15, 35);
    if (Number.isFinite(directDistToDest) && directDistToDest <= minDestDist) {
      offRouteSinceMs = null;
      return false;
    }

    const effectiveThreshold =
      Number.isFinite(accuracyM) && accuracyM > 0
        ? Math.max(rerouteThresholdM, accuracyM * 1.1)
        : rerouteThresholdM;

    if (offRouteDist <= effectiveThreshold) {
      offRouteSinceMs = null;
      consecutiveFailures = 0;
      return false;
    }

    if (offRouteSinceMs === null) {
      offRouteSinceMs = nowMs;
      return false;
    }

    if (nowMs - offRouteSinceMs < rerouteConfirmMs) {
      return false;
    }

    const cooldown = Math.min(
      rerouteMaxBackoffMs,
      rerouteCooldownMs * Math.pow(2, consecutiveFailures)
    );
    if (lastAttemptMs !== null && nowMs - lastAttemptMs < cooldown) {
      return false;
    }

    return true;
  }

  function markStarted(nowMs = Date.now()) {
    inFlight = true;
    lastAttemptMs = nowMs;
  }

  function markSucceeded(nowMs = Date.now()) {
    inFlight = false;
    offRouteSinceMs = null;
    consecutiveFailures = 0;
    lastAttemptMs = nowMs;
  }

  function markFailed(nowMs = Date.now()) {
    inFlight = false;
    consecutiveFailures += 1;
    lastAttemptMs = nowMs;
  }

  function reset() {
    inFlight = false;
    offRouteSinceMs = null;
    lastAttemptMs = null;
    consecutiveFailures = 0;
  }

  function isInFlight() {
    return inFlight;
  }

  return {
    evaluate,
    markStarted,
    markSucceeded,
    markFailed,
    reset,
    isInFlight
  };
}
