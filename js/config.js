export const DESTINATION = {
  name: 'Pancakes House',
  address: 'Táborská 4566/79, 615 00 Brno',
  searchQueries: [
    'Táborská 4566/79, 615 00 Brno',
    'Táborská 79, 615 00 Brno',
    'Táborská 79, Brno'
  ],
  lat: 49.19488,
  lng: 16.63835
};

export const PUBLIC_BASE_URL = 'https://mojmir-cyril.github.io/sipka-nav/';

export const DEFAULT_UNLOCK_AT = '2026-12-05T08:20:00+01:00';

export const NAV_DEFAULTS = {
  arrivalRadiusM: 18,
  lookaheadM: 22,
  offRouteThresholdM: 35,
  cornerAngleDeg: 35,
  simplifyToleranceM: 5,
  rerouteThresholdM: 42,
  rerouteConfirmMs: 4000,
  rerouteCooldownMs: 12000,
  rerouteMaxBackoffMs: 60000
};

export const API_ENDPOINTS = {
  footRouters: [
    'https://routing.openstreetmap.de/routed-foot/route/v1/foot',
    'https://router.project-osrm.org/route/v1/foot'
  ],
  nominatim: 'https://nominatim.openstreetmap.org/search'
};

export const PRESET_STARTS = [
  {
    id: 'stara-osada',
    label: 'Stará osada',
    subtitle: 'Krátká pěší procházka (~750 m)',
    lat: 49.2007,
    lng: 16.6366
  },
  {
    id: 'zidenice-nadrazi',
    label: 'Brno-Židenice nádraží',
    subtitle: 'Od vlaku přes Židenice (~900 m)',
    lat: 49.1992,
    lng: 16.6285
  },
  {
    id: 'namesti-svobody',
    label: 'Náměstí Svobody',
    subtitle: 'Delší procházka z centra (~2,5 km)',
    lat: 49.1951,
    lng: 16.6080
  }
];

// Realistická ukázková pěší trasa v Brně-Židenicích končící u Pancakes House (pro offline simulátor ?sim=1)
export const SAMPLE_WALK_ROUTE = [
  { lat: 49.19842, lng: 16.63280 },
  { lat: 49.19775, lng: 16.63315 },
  { lat: 49.19752, lng: 16.63490 },
  { lat: 49.19660, lng: 16.63525 },
  { lat: 49.19618, lng: 16.63710 },
  { lat: 49.19540, lng: 16.63765 },
  { lat: 49.19488, lng: 16.63835 }
];
