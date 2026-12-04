import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ARROW_DESIGNS,
  DEFAULT_ARROW_DESIGN,
  resolveArrowDesignId,
  getArrowDesign
} from '../js/arrow-designs.js';
import {
  serializeRouteHash,
  parseRouteHash
} from '../js/geo.js';

test('ARROW_DESIGNS defines 6 unique themes with collision-free prefixed SVG IDs', () => {
  assert.equal(ARROW_DESIGNS.length, 6);
  const ids = new Set(ARROW_DESIGNS.map((d) => d.id));
  assert.equal(ids.size, 6);
  assert.equal(DEFAULT_ARROW_DESIGN, 'classic');

  const seenSvgIds = new Set();
  for (const design of ARROW_DESIGNS) {
    assert.ok(design.label.length > 0);
    assert.ok(design.theme.bgDeep.startsWith('#'));
    assert.ok(design.theme.bgOuter.startsWith('#'));
    assert.ok(design.theme.glowRgb.includes(','));
    assert.ok(design.theme.auraRgb.includes(','));
    assert.ok(design.theme.dotColor.startsWith('#'));

    const svg = design.renderSvg('unit-test');
    assert.match(svg, /<svg[^>]*class="nav-arrow-svg"[^>]*viewBox="0 0 260 300"/);

    for (const m of svg.matchAll(/\bid="([^"]+)"/g)) {
      const svgId = m[1];
      assert.ok(svgId.startsWith(`unit-test-${design.id}-`), `Unexpected unprefixed SVG id: ${svgId}`);
      assert.equal(seenSvgIds.has(svgId), false, `Duplicate SVG id across designs: ${svgId}`);
      seenSvgIds.add(svgId);
    }
  }
});

test('resolveArrowDesignId and getArrowDesign fall back cleanly to classic', () => {
  for (const design of ARROW_DESIGNS) {
    assert.equal(resolveArrowDesignId(design.id), design.id);
    assert.equal(getArrowDesign(design.id).id, design.id);
  }

  assert.equal(resolveArrowDesignId(null), 'classic');
  assert.equal(resolveArrowDesignId(undefined), 'classic');
  assert.equal(resolveArrowDesignId('nonexistent'), 'classic');
  assert.equal(getArrowDesign('unknown').id, 'classic');
});

test('serializeRouteHash and parseRouteHash encode & decode arrowDesign backwards-compatibly', () => {
  const pts = [
    { lat: 49.20071, lng: 16.63661 },
    { lat: 49.19488, lng: 16.63835 }
  ];

  // Default classic design omits &d=
  const hashDefault = serializeRouteHash(pts);
  assert.equal(hashDefault.includes('&d='), false);
  const parsedDefault = parseRouteHash(hashDefault);
  assert.equal(parsedDefault.arrowDesign, 'classic');

  // Explicit classic also omits &d=
  const hashRadiusOnly = serializeRouteHash(pts, 24, 'classic');
  assert.match(hashRadiusOnly, /^#r=[A-Za-z0-9\-_]+&a=24$/);

  // Custom design appends &d=neon
  const hashNeon = serializeRouteHash(pts, 18, 'neon');
  assert.match(hashNeon, /^#r=[A-Za-z0-9\-_]+&d=neon$/);
  assert.equal(parseRouteHash(hashNeon).arrowDesign, 'neon');

  // Custom radius + custom design appends &a=24&d=heart
  const hashCombo = serializeRouteHash(pts, 24, 'heart');
  assert.match(hashCombo, /^#r=[A-Za-z0-9\-_]+&a=24&d=heart$/);
  const parsedCombo = parseRouteHash(hashCombo);
  assert.equal(parsedCombo.arrivalRadiusM, 24);
  assert.equal(parsedCombo.arrowDesign, 'heart');

  // Bogus &d= parameter safely falls back to classic
  const bogusHash = `${hashDefault}&d=bogus`;
  assert.equal(parseRouteHash(bogusHash).arrowDesign, 'classic');
});
