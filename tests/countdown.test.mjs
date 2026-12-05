import test from 'node:test';
import assert from 'node:assert/strict';

import { DEFAULT_UNLOCK_AT } from '../js/config.js';
import {
  parseUnlockTimestamp,
  formatDigitalCountdown,
  formatCzechDurationAccusative,
  buildCountdownSpeechText,
  pickCzechVoice
} from '../js/countdown.js';

test('DEFAULT_UNLOCK_AT represents 2026-12-05 08:20:00 CET (+01:00)', () => {
  assert.equal(DEFAULT_UNLOCK_AT, '2026-12-05T08:20:00+01:00');
  assert.equal(parseUnlockTimestamp(DEFAULT_UNLOCK_AT), Date.parse('2026-12-05T07:20:00Z'));
});

test('parseUnlockTimestamp handles ISO strings, disable tokens, and fallbacks', () => {
  assert.equal(parseUnlockTimestamp('off'), null);
  assert.equal(parseUnlockTimestamp('OFF'), null);
  assert.equal(parseUnlockTimestamp('0'), null);
  assert.equal(parseUnlockTimestamp('none'), null);
  assert.equal(parseUnlockTimestamp(false), null);

  const customMs = Date.parse('2026-12-05T09:00:00+01:00');
  assert.equal(parseUnlockTimestamp('2026-12-05T09:00:00+01:00'), customMs);
  assert.equal(parseUnlockTimestamp(customMs), customMs);

  // Invalid string falls back to fallbackIso (or null if fallbackIso is null)
  assert.equal(parseUnlockTimestamp('invalid-date'), Date.parse(DEFAULT_UNLOCK_AT));
  assert.equal(parseUnlockTimestamp('invalid-date', null), null);
});

test('formatDigitalCountdown formats mm:ss and h:mm:ss cleanly with ceiling rounding', () => {
  assert.equal(formatDigitalCountdown(0), '00:00');
  assert.equal(formatDigitalCountdown(-500), '00:00');
  assert.equal(formatDigitalCountdown(400), '00:01');
  assert.equal(formatDigitalCountdown(59001), '01:00');
  assert.equal(formatDigitalCountdown(3665000), '1:01:05');
});

test('formatCzechDurationAccusative and buildCountdownSpeechText use natural Czech accusative forms', () => {
  assert.equal(formatCzechDurationAccusative(0), '0 sekund');
  assert.equal(formatCzechDurationAccusative(1000), 'jednu sekundu');
  assert.equal(formatCzechDurationAccusative(2000), 'dvě sekundy');
  assert.equal(formatCzechDurationAccusative(3000), 'tři sekundy');
  assert.equal(formatCzechDurationAccusative(4000), 'čtyři sekundy');
  assert.equal(formatCzechDurationAccusative(5000), '5 sekund');

  assert.equal(formatCzechDurationAccusative(60_000), 'jednu minutu');
  assert.equal(formatCzechDurationAccusative(2 * 60_000), 'dvě minuty');
  assert.equal(formatCzechDurationAccusative(51 * 60_000), '51 minut');

  // Hours + minutes + seconds
  const hms = (1 * 3600 + 2 * 60 + 5) * 1000;
  assert.equal(
    buildCountdownSpeechText(hms),
    'Šipka se objeví za jednu hodinu, dvě minuty a 5 sekund.'
  );

  // Minutes + seconds (2 units)
  const ms2 = (4 * 60 + 3) * 1000;
  assert.equal(
    buildCountdownSpeechText(ms2),
    'Šipka se objeví za čtyři minuty a tři sekundy.'
  );
});

test('pickCzechVoice prefers local cs-CZ, normalizes cs_CZ, and falls back gracefully', () => {
  assert.equal(pickCzechVoice([]), null);
  assert.equal(pickCzechVoice([{ name: 'English', lang: 'en-US', localService: true }]), null);

  const remoteCsCz = { name: 'Remote CS', lang: 'cs-CZ', localService: false };
  const localCsUnderscore = { name: 'Local CS_', lang: 'cs_CZ', localService: true };
  const genericCs = { name: 'Generic CS', lang: 'cs', localService: true };
  const enVoice = { name: 'EN', lang: 'en-US', localService: true };

  assert.equal(pickCzechVoice([enVoice, remoteCsCz, localCsUnderscore]), localCsUnderscore);
  assert.equal(pickCzechVoice([enVoice, genericCs, remoteCsCz]), remoteCsCz);
  assert.equal(pickCzechVoice([enVoice, genericCs]), genericCs);
});
