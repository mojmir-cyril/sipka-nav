export const DEFAULT_ARROW_DESIGN = 'classic';

export const ARROW_DESIGNS = [
  {
    id: 'classic',
    label: 'Zlatá klasika',
    theme: {
      bgDeep: '#14110f',
      bgOuter: '#1c1612',
      glowRgb: '255, 168, 48',
      auraRgb: '255, 190, 75',
      dotColor: '#ff9f1c'
    },
    renderSvg(idPrefix = 'arrow') {
      const p = `${idPrefix}-classic`;
      return `<svg class="nav-arrow-svg" viewBox="0 0 260 300" aria-hidden="true">
        <defs>
          <linearGradient id="${p}-main" x1="50%" y1="0%" x2="50%" y2="100%">
            <stop offset="0%" stop-color="#FFE69A" />
            <stop offset="46%" stop-color="#FFB238" />
            <stop offset="100%" stop-color="#E56809" />
          </linearGradient>
          <linearGradient id="${p}-facet" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#FFF5D6" stop-opacity="0.34" />
            <stop offset="100%" stop-color="#FFE08A" stop-opacity="0.04" />
          </linearGradient>
        </defs>
        <path
          d="M130 16 L242 258 C246 268 235 278 225 272 L130 220 L35 272 C25 278 14 268 18 258 Z"
          fill="url(#${p}-main)"
          stroke="#FFE9AD"
          stroke-opacity="0.35"
          stroke-width="3"
          stroke-linejoin="round"
        />
        <path
          d="M130 26 L130 212 L34 264 Z"
          fill="url(#${p}-facet)"
        />
      </svg>`;
    }
  },
  {
    id: 'compass',
    label: 'Kompas',
    theme: {
      bgDeep: '#0d131a',
      bgOuter: '#16202b',
      glowRgb: '239, 68, 68',
      auraRgb: '248, 113, 113',
      dotColor: '#ef4444'
    },
    renderSvg(idPrefix = 'arrow') {
      const p = `${idPrefix}-compass`;
      return `<svg class="nav-arrow-svg" viewBox="0 0 260 300" aria-hidden="true">
        <defs>
          <linearGradient id="${p}-north" x1="50%" y1="0%" x2="50%" y2="100%">
            <stop offset="0%" stop-color="#FF5A5F" />
            <stop offset="100%" stop-color="#B91C1C" />
          </linearGradient>
          <linearGradient id="${p}-south" x1="50%" y1="0%" x2="50%" y2="100%">
            <stop offset="0%" stop-color="#F1F5F9" />
            <stop offset="100%" stop-color="#64748B" />
          </linearGradient>
          <linearGradient id="${p}-pivot" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#FDE68A" />
            <stop offset="100%" stop-color="#D97706" />
          </linearGradient>
        </defs>
        <circle cx="130" cy="150" r="112" fill="none" stroke="#94A3B8" stroke-opacity="0.22" stroke-width="3" stroke-dasharray="4 10" />
        <polygon points="130,16 176,150 84,150" fill="url(#${p}-north)" stroke="#FCA5A5" stroke-opacity="0.5" stroke-width="2.5" stroke-linejoin="round" />
        <polygon points="130,16 130,150 84,150" fill="#FFFFFF" fill-opacity="0.16" />
        <polygon points="84,150 176,150 130,284" fill="url(#${p}-south)" stroke="#CBD5E1" stroke-opacity="0.45" stroke-width="2.5" stroke-linejoin="round" />
        <polygon points="130,150 176,150 130,284" fill="#0F172A" fill-opacity="0.22" />
        <circle cx="130" cy="150" r="16" fill="url(#${p}-pivot)" stroke="#FFFBEB" stroke-width="3" />
        <circle cx="130" cy="150" r="5" fill="#1E293B" />
      </svg>`;
    }
  },
  {
    id: 'neon',
    label: 'Neon',
    theme: {
      bgDeep: '#070e16',
      bgOuter: '#0d1c2b',
      glowRgb: '34, 211, 238',
      auraRgb: '56, 189, 248',
      dotColor: '#22d3ee'
    },
    renderSvg(idPrefix = 'arrow') {
      const p = `${idPrefix}-neon`;
      return `<svg class="nav-arrow-svg" viewBox="0 0 260 300" aria-hidden="true">
        <defs>
          <linearGradient id="${p}-outer" x1="50%" y1="0%" x2="50%" y2="100%">
            <stop offset="0%" stop-color="#A5F3FC" />
            <stop offset="50%" stop-color="#06B6D4" />
            <stop offset="100%" stop-color="#0284C7" />
          </linearGradient>
          <linearGradient id="${p}-core" x1="50%" y1="0%" x2="50%" y2="100%">
            <stop offset="0%" stop-color="#ECFEFF" />
            <stop offset="100%" stop-color="#5EEAD4" />
          </linearGradient>
        </defs>
        <path
          d="M130 18 L234 198 C239 207 230 217 220 212 L130 162 L40 212 C30 217 21 207 26 198 Z"
          fill="url(#${p}-outer)"
          fill-opacity="0.28"
          stroke="url(#${p}-outer)"
          stroke-width="6"
          stroke-linejoin="round"
        />
        <path
          d="M130 50 L204 176 L130 135 L56 176 Z"
          fill="url(#${p}-core)"
          stroke="#ECFEFF"
          stroke-width="2"
          stroke-linejoin="round"
        />
        <path
          d="M130 192 L206 254 C213 260 207 272 197 267 L130 232 L63 267 C53 272 47 260 54 254 Z"
          fill="url(#${p}-outer)"
          stroke="#A5F3FC"
          stroke-opacity="0.7"
          stroke-width="3"
          stroke-linejoin="round"
        />
      </svg>`;
    }
  },
  {
    id: 'paper',
    label: 'Vlaštovka',
    theme: {
      bgDeep: '#0f1422',
      bgOuter: '#1b243b',
      glowRgb: '125, 211, 252',
      auraRgb: '147, 197, 253',
      dotColor: '#7dd3fc'
    },
    renderSvg(idPrefix = 'arrow') {
      const p = `${idPrefix}-paper`;
      return `<svg class="nav-arrow-svg" viewBox="0 0 260 300" aria-hidden="true">
        <defs>
          <linearGradient id="${p}-left" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="#FFFFFF" />
            <stop offset="100%" stop-color="#BAE6FD" />
          </linearGradient>
          <linearGradient id="${p}-right" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#E0F2FE" />
            <stop offset="100%" stop-color="#38BDF8" />
          </linearGradient>
        </defs>
        <polygon points="130,16 20,250 105,222" fill="url(#${p}-left)" stroke="#E0F2FE" stroke-width="2.5" stroke-linejoin="round" />
        <polygon points="130,16 240,250 155,222" fill="url(#${p}-right)" stroke="#7DD3FC" stroke-width="2.5" stroke-linejoin="round" />
        <polygon points="130,16 105,222 130,276" fill="#7DD3FC" stroke="#38BDF8" stroke-width="2" stroke-linejoin="round" />
        <polygon points="130,16 155,222 130,276" fill="#0284C7" stroke="#38BDF8" stroke-width="2" stroke-linejoin="round" />
      </svg>`;
    }
  },
  {
    id: 'heart',
    label: 'Srdce',
    theme: {
      bgDeep: '#190c12',
      bgOuter: '#29121c',
      glowRgb: '244, 63, 94',
      auraRgb: '251, 113, 133',
      dotColor: '#fb7185'
    },
    renderSvg(idPrefix = 'arrow') {
      const p = `${idPrefix}-heart`;
      return `<svg class="nav-arrow-svg" viewBox="0 0 260 300" aria-hidden="true">
        <defs>
          <linearGradient id="${p}-head" x1="50%" y1="0%" x2="50%" y2="100%">
            <stop offset="0%" stop-color="#FDA4AF" />
            <stop offset="50%" stop-color="#F43F5E" />
            <stop offset="100%" stop-color="#BE123C" />
          </linearGradient>
          <linearGradient id="${p}-shaft" x1="50%" y1="0%" x2="50%" y2="100%">
            <stop offset="0%" stop-color="#FFE4E6" />
            <stop offset="100%" stop-color="#FB7185" />
          </linearGradient>
        </defs>
        <rect x="122" y="128" width="16" height="122" rx="8" fill="url(#${p}-shaft)" />
        <path
          d="M122 222 L84 268 C80 273 84 281 91 278 L130 258 L169 278 C176 281 180 273 176 268 L138 222 Z"
          fill="url(#${p}-head)"
          stroke="#FECDD3"
          stroke-opacity="0.5"
          stroke-width="2"
          stroke-linejoin="round"
        />
        <path
          d="M130 16 C140 34, 152 54, 168 68 C194 90, 206 116, 194 142 C182 164, 150 164, 130 144 C110 164, 78 164, 66 142 C54 116, 66 90, 92 68 C108 54, 120 34, 130 16 Z"
          fill="url(#${p}-head)"
          stroke="#FFE4E6"
          stroke-opacity="0.55"
          stroke-width="3"
          stroke-linejoin="round"
        />
        <path
          d="M130 28 C120 48, 106 66, 94 78 C78 94, 74 112, 82 128"
          fill="none"
          stroke="#FFF1F2"
          stroke-opacity="0.38"
          stroke-width="6"
          stroke-linecap="round"
        />
      </svg>`;
    }
  },
  {
    id: 'minimal',
    label: 'Minimal',
    theme: {
      bgDeep: '#111111',
      bgOuter: '#1e1e1e',
      glowRgb: '255, 244, 228',
      auraRgb: '255, 253, 249',
      dotColor: '#fff4e4'
    },
    renderSvg(idPrefix = 'arrow') {
      const p = `${idPrefix}-minimal`;
      return `<svg class="nav-arrow-svg" viewBox="0 0 260 300" aria-hidden="true">
        <defs>
          <linearGradient id="${p}-fill" x1="50%" y1="0%" x2="50%" y2="100%">
            <stop offset="0%" stop-color="#FFFFFF" />
            <stop offset="100%" stop-color="#E5E0D8" />
          </linearGradient>
        </defs>
        <path
          d="M130 24 L218 134 C225 143 219 156 208 156 L154 156 L154 264 C154 275 145 282 130 282 C115 282 106 275 106 264 L106 156 L52 156 C41 156 35 143 42 134 Z"
          fill="url(#${p}-fill)"
          stroke="#FFFFFF"
          stroke-opacity="0.25"
          stroke-width="3"
          stroke-linejoin="round"
        />
      </svg>`;
    }
  }
];

const DESIGN_MAP = new Map(ARROW_DESIGNS.map((d) => [d.id, d]));

export function resolveArrowDesignId(rawId) {
  if (typeof rawId === 'string' && DESIGN_MAP.has(rawId)) {
    return rawId;
  }
  return DEFAULT_ARROW_DESIGN;
}

export function getArrowDesign(rawId) {
  return DESIGN_MAP.get(resolveArrowDesignId(rawId));
}
