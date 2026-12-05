import { DEFAULT_UNLOCK_AT } from './config.js';

export function parseUnlockTimestamp(rawValue, fallbackIso = DEFAULT_UNLOCK_AT) {
  if (rawValue === false) {
    return null;
  }
  if (typeof rawValue === 'string') {
    const trimmed = rawValue.trim();
    const lower = trimmed.toLowerCase();
    if (lower === 'off' || lower === '0' || lower === 'none') {
      return null;
    }
    if (trimmed.length > 0) {
      const parsed = Date.parse(trimmed);
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
  } else if (typeof rawValue === 'number' && Number.isFinite(rawValue)) {
    return rawValue;
  }

  if (fallbackIso) {
    const fallbackMs = Date.parse(fallbackIso);
    if (Number.isFinite(fallbackMs)) {
      return fallbackMs;
    }
  }
  return null;
}

export function formatDigitalCountdown(remainingMs) {
  const totalSec = Math.ceil(Math.max(0, remainingMs) / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;

  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatCzechFeminineAccusativeUnit(n, singularAcc, paucal, genitivePlural) {
  if (n === 1) return `jednu ${singularAcc}`;
  if (n === 2) return `dvě ${paucal}`;
  if (n === 3) return `tři ${paucal}`;
  if (n === 4) return `čtyři ${paucal}`;
  return `${n} ${genitivePlural}`;
}

export function formatCzechDurationAccusative(remainingMs) {
  const totalSec = remainingMs > 0 ? Math.max(1, Math.ceil(remainingMs / 1000)) : 0;
  if (totalSec === 0) {
    return '0 sekund';
  }

  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;

  const parts = [];
  if (h > 0) {
    parts.push(formatCzechFeminineAccusativeUnit(h, 'hodinu', 'hodiny', 'hodin'));
  }
  if (m > 0) {
    parts.push(formatCzechFeminineAccusativeUnit(m, 'minutu', 'minuty', 'minut'));
  }
  if (s > 0) {
    parts.push(formatCzechFeminineAccusativeUnit(s, 'sekundu', 'sekundy', 'sekund'));
  }

  if (parts.length === 1) return parts[0];
  if (parts.length === 2) return `${parts[0]} a ${parts[1]}`;
  return `${parts[0]}, ${parts[1]} a ${parts[2]}`;
}

export function buildCountdownSpeechText(remainingMs) {
  return `Šipka se objeví za ${formatCzechDurationAccusative(remainingMs)}.`;
}

export function pickCzechVoice(voices) {
  if (!Array.isArray(voices) || voices.length === 0) {
    return null;
  }

  const normLang = (v) => String(v?.lang || '').toLowerCase().replace('_', '-');

  return (
    voices.find((v) => normLang(v) === 'cs-cz' && Boolean(v.localService)) ||
    voices.find((v) => normLang(v) === 'cs-cz') ||
    voices.find((v) => normLang(v).startsWith('cs') && Boolean(v.localService)) ||
    voices.find((v) => normLang(v).startsWith('cs')) ||
    null
  );
}

export function createCountdownController({
  screenEl,
  triggerEl,
  timeEl,
  targetLabelEl,
  speechFeedbackEl,
  unlockAtMs,
  onUnlock
}) {
  let unlocked = false;
  let intervalId = null;
  let feedbackTimer = null;
  let cachedVoices = [];

  const synth =
    typeof window !== 'undefined' && 'speechSynthesis' in window
      ? window.speechSynthesis
      : null;

  const refreshVoices = () => {
    if (!synth) return;
    try {
      const list = synth.getVoices?.() || [];
      if (Array.isArray(list) && list.length > 0) {
        cachedVoices = list;
      }
    } catch {
      // Ignore voice enumeration failures
    }
  };

  if (synth) {
    refreshVoices();
    synth.addEventListener?.('voiceschanged', refreshVoices);
  }

  if (targetLabelEl && Number.isFinite(unlockAtMs)) {
    const d = new Date(unlockAtMs);
    targetLabelEl.textContent = `Odemyká se v ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  const handleVisibility = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      tick();
    }
  };

  function finish() {
    if (unlocked) return;
    unlocked = true;

    if (intervalId !== null && typeof window !== 'undefined') {
      window.clearInterval(intervalId);
      intervalId = null;
    }
    if (feedbackTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(feedbackTimer);
      feedbackTimer = null;
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', handleVisibility);
    }
    if (synth) {
      synth.removeEventListener?.('voiceschanged', refreshVoices);
      try {
        if (synth.speaking || synth.pending) {
          synth.cancel();
        }
      } catch {
        // Ignore speech cancel failure
      }
    }

    triggerEl?.classList.remove('speaking');
    screenEl?.classList.add('hidden');
    onUnlock?.();
  }

  function tick() {
    if (unlocked) return;
    const rem = unlockAtMs - Date.now();
    if (rem <= 0) {
      finish();
      return;
    }
    if (timeEl) {
      timeEl.textContent = formatDigitalCountdown(rem);
    }
  }

  function speakRemaining() {
    if (unlocked) return;
    const rem = unlockAtMs - Date.now();
    if (rem <= 0) {
      finish();
      return;
    }

    const text = buildCountdownSpeechText(rem);
    if (speechFeedbackEl) {
      speechFeedbackEl.textContent = text;
    }
    triggerEl?.classList.add('speaking');

    if (feedbackTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(feedbackTimer);
    }
    if (typeof window !== 'undefined') {
      feedbackTimer = window.setTimeout(() => {
        feedbackTimer = null;
        triggerEl?.classList.remove('speaking');
        if (speechFeedbackEl) {
          speechFeedbackEl.textContent = '';
        }
      }, 3500);
    }

    if (synth && typeof window.SpeechSynthesisUtterance === 'function') {
      try {
        if (synth.speaking || synth.pending) {
          synth.cancel();
        }
        const utter = new window.SpeechSynthesisUtterance(text);
        utter.lang = 'cs-CZ';
        utter.rate = 0.96;
        const voices = cachedVoices.length ? cachedVoices : (synth.getVoices?.() || []);
        const csVoice = pickCzechVoice(voices);
        if (csVoice) {
          utter.voice = csVoice;
        }
        const clearSpeaking = () => triggerEl?.classList.remove('speaking');
        utter.onend = clearSpeaking;
        utter.onerror = clearSpeaking;
        synth.speak(utter);
      } catch {
        // Silent fallback if browser blocks or fails Web Speech API
      }
    }
  }

  triggerEl?.addEventListener('click', speakRemaining);
  screenEl?.classList.remove('hidden');
  tick();

  if (typeof window !== 'undefined') {
    intervalId = window.setInterval(tick, 250);
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', handleVisibility);
  }

  return {
    isLocked: () => !unlocked,
    stop: finish
  };
}
