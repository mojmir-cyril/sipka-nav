// Canvas 2D celebration particle engine:
// 1. Glitter fireworks shooting up & bursting into twinkling 4-point sparkles
// 2. Glossy colorful Lentilky-style candies & sprinkles fountain

const FIREWORK_PALETTE = [
  '#FFD166', // Warm honey gold
  '#FF9F1C', // Caramel amber
  '#FF5E7E', // Strawberry berry
  '#FF7B54', // Tangerine coral
  '#FFE66D', // Butter yellow
  '#4ECDC4', // Mint turquoise
  '#FF99C8', // Cotton candy pink
  '#FFF3B0'  // Champagne cream
];

const CANDY_PALETTE = [
  { fill: '#FF3B5C', rim: '#B81434' }, // Cherry red
  { fill: '#FFD22E', rim: '#C79200' }, // Sunshine yellow
  { fill: '#33B5FF', rim: '#0B74B8' }, // Sky blue
  { fill: '#4AD963', rim: '#1B8F31' }, // Lime green
  { fill: '#FF8A2B', rim: '#C45300' }, // Tangerine
  { fill: '#FF66B2', rim: '#BA2570' }  // Raspberry pink
];

function rand(min, max) {
  return min + Math.random() * (max - min);
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function createCelebrationController(containerEl, canvasEl) {
  let rafId = null;
  let running = false;
  let width = 0;
  let height = 0;
  let dpr = 1;
  let nextAutoFireworkAt = 0;
  let nextAutoCandyAt = 0;

  const rockets = [];
  const sparkles = [];
  const candies = [];

  const ctx = canvasEl.getContext('2d');

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth || 390;
    height = window.innerHeight || 844;
    canvasEl.width = Math.floor(width * dpr);
    canvasEl.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function spawnRocket(targetX = null, targetY = null) {
    const startX = targetX !== null ? targetX + rand(-40, 40) : rand(width * 0.14, width * 0.86);
    const startY = height + 10;
    const goalX = targetX !== null ? targetX : startX + rand(-55, 55);
    const goalY = targetY !== null ? targetY : rand(height * 0.10, height * 0.44);
    const flightFrames = rand(28, 42);

    rockets.push({
      x: startX,
      y: startY,
      vx: (goalX - startX) / flightFrames,
      vy: (goalY - startY) / flightFrames - 0.5 * 0.08 * flightFrames,
      gravity: 0.08,
      goalY,
      color: pick(FIREWORK_PALETTE),
      trail: [],
      age: 0,
      maxAge: flightFrames
    });
  }

  function burstFirework(x, y, baseColor = pick(FIREWORK_PALETTE), count = 46) {
    const secondaryColor = pick(FIREWORK_PALETTE);

    // Outer glittering stars & streaks
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + rand(-0.14, 0.14);
      const speed = rand(1.8, 6.8);
      const isGlitter = Math.random() < 0.65;
      sparkles.push({
        x,
        y,
        prevX: x,
        prevY: y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        gravity: 0.048,
        drag: 0.968,
        color: i % 3 === 0 ? secondaryColor : baseColor,
        size: isGlitter ? rand(3.2, 6.8) : rand(2.2, 3.8),
        alpha: 1,
        decay: rand(0.008, 0.015),
        twinklePhase: rand(0, Math.PI * 2),
        twinkleSpeed: rand(0.24, 0.45),
        rotation: rand(0, Math.PI),
        rotSpeed: rand(-0.12, 0.12),
        isDiamond: isGlitter
      });
    }

    // Inner bright warm gold shimmer ring
    for (let i = 0; i < 16; i++) {
      const angle = rand(0, Math.PI * 2);
      const speed = rand(0.6, 2.5);
      sparkles.push({
        x,
        y,
        prevX: x,
        prevY: y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        gravity: 0.03,
        drag: 0.95,
        color: '#FFF9DB',
        size: rand(2.2, 4.2),
        alpha: 1,
        decay: rand(0.018, 0.032),
        twinklePhase: rand(0, Math.PI * 2),
        twinkleSpeed: 0.5,
        rotation: 0,
        rotSpeed: 0.15,
        isDiamond: true
      });
    }
  }

  function spawnCandyFountain(originX, originY, amount = 14) {
    for (let i = 0; i < amount; i++) {
      const isSprinkle = Math.random() < 0.42;
      const palette = pick(CANDY_PALETTE);
      const angle = rand(-Math.PI * 0.85, -Math.PI * 0.15);
      const speed = rand(4.5, 11.5);
      candies.push({
        x: originX + rand(-18, 18),
        y: originY + rand(-10, 10),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        gravity: 0.18,
        drag: 0.992,
        radius: isSprinkle ? rand(3.5, 5.2) : rand(6.2, 10.5),
        isSprinkle,
        palette,
        rotation: rand(0, Math.PI * 2),
        rotSpeed: rand(-0.14, 0.14),
        bounced: false,
        alpha: 1,
        life: 0,
        maxLife: rand(170, 260)
      });
    }
  }

  function drawFourPointSpark(x, y, radius, rotation, color, alpha) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotation);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;

    ctx.beginPath();
    const inner = radius * 0.24;
    ctx.moveTo(0, -radius);
    ctx.lineTo(inner, -inner);
    ctx.lineTo(radius, 0);
    ctx.lineTo(inner, inner);
    ctx.lineTo(0, radius);
    ctx.lineTo(-inner, inner);
    ctx.lineTo(-radius, 0);
    ctx.lineTo(-inner, -inner);
    ctx.closePath();
    ctx.fill();

    // Hot white core
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(0.9, radius * 0.24), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawCandy(c) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rotation);
    ctx.globalAlpha = c.alpha;

    if (c.isSprinkle) {
      // Glossy sugar sprinkle pill
      const w = c.radius * 2.1;
      const h = c.radius * 0.85;
      ctx.fillStyle = c.palette.fill;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, h / 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.48)';
      ctx.beginPath();
      ctx.roundRect(-w * 0.32, -h * 0.34, w * 0.64, h * 0.28, h / 4);
      ctx.fill();
    } else {
      // Glossy Lentilky candy disc
      const r = c.radius;
      ctx.fillStyle = c.palette.rim;
      ctx.beginPath();
      ctx.arc(0, 1.2, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = c.palette.fill;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();

      // Curved white candy shell shine
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.lineWidth = Math.max(1.4, r * 0.22);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.64, -Math.PI * 0.78, -Math.PI * 0.28);
      ctx.stroke();
    }

    ctx.restore();
  }

  function tick(now) {
    if (!running) return;
    rafId = requestAnimationFrame(tick);

    ctx.clearRect(0, 0, width, height);

    if (now >= nextAutoFireworkAt) {
      spawnRocket();
      if (Math.random() < 0.45) {
        setTimeout(() => running && spawnRocket(), 180);
      }
      nextAutoFireworkAt = now + rand(650, 1250);
    }

    if (now >= nextAutoCandyAt) {
      spawnCandyFountain(rand(width * 0.22, width * 0.78), height * 0.94, 7);
      nextAutoCandyAt = now + rand(900, 1550);
    }

    // Update & draw rockets
    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      r.trail.push({ x: r.x, y: r.y });
      if (r.trail.length > 8) r.trail.shift();

      r.x += r.vx;
      r.y += r.vy;
      r.vy += r.gravity;
      r.age++;

      // Draw glowing tail
      for (let t = 0; t < r.trail.length; t++) {
        const pt = r.trail[t];
        const frac = (t + 1) / r.trail.length;
        ctx.fillStyle = r.color;
        ctx.globalAlpha = frac * 0.65;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, frac * 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#FFFDF5';
      ctx.beginPath();
      ctx.arc(r.x, r.y, 2.8, 0, Math.PI * 2);
      ctx.fill();

      if (r.age >= r.maxAge || r.y <= r.goalY || r.vy >= 0) {
        burstFirework(r.x, r.y, r.color, Math.floor(rand(38, 58)));
        if (Math.random() < 0.55) {
          spawnCandyFountain(r.x, r.y, 6);
        }
        rockets.splice(i, 1);
      }
    }

    // Update & draw sparkles
    for (let i = sparkles.length - 1; i >= 0; i--) {
      const s = sparkles[i];
      s.prevX = s.x;
      s.prevY = s.y;
      s.vx *= s.drag;
      s.vy = s.vy * s.drag + s.gravity;
      s.x += s.vx;
      s.y += s.vy;
      s.rotation += s.rotSpeed;
      s.twinklePhase += s.twinkleSpeed;
      s.alpha -= s.decay;

      if (s.alpha <= 0.02) {
        sparkles.splice(i, 1);
        continue;
      }

      const twinkle = 0.55 + 0.45 * Math.sin(s.twinklePhase);
      const drawAlpha = Math.max(0, Math.min(1, s.alpha * twinkle));

      // Subtle light streak
      ctx.save();
      ctx.strokeStyle = s.color;
      ctx.globalAlpha = drawAlpha * 0.55;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(s.prevX, s.prevY);
      ctx.lineTo(s.x, s.y);
      ctx.stroke();
      ctx.restore();

      if (s.isDiamond) {
        drawFourPointSpark(s.x, s.y, s.size, s.rotation, s.color, drawAlpha);
      } else {
        ctx.save();
        ctx.fillStyle = s.color;
        ctx.globalAlpha = drawAlpha;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Update & draw candies
    for (let i = candies.length - 1; i >= 0; i--) {
      const c = candies[i];
      c.vx *= c.drag;
      c.vy += c.gravity;
      c.x += c.vx;
      c.y += c.vy;
      c.rotation += c.rotSpeed;
      c.life++;

      // Gentle bounce off bottom floor once
      if (!c.bounced && c.y >= height - 18 && c.vy > 0) {
        c.y = height - 18;
        c.vy = -c.vy * 0.45;
        c.vx *= 0.8;
        c.bounced = true;
      }

      if (c.life > c.maxLife - 40) {
        c.alpha = Math.max(0, (c.maxLife - c.life) / 40);
      }

      if (c.life >= c.maxLife || c.y > height + 40) {
        candies.splice(i, 1);
        continue;
      }

      drawCandy(c);
    }
  }

  function handlePointerDown(e) {
    if (!running) return;
    if (e.target.closest('.demo-controls')) return;
    const x = e.clientX ?? width * 0.5;
    const y = e.clientY ?? height * 0.35;
    burstFirework(x, y, pick(FIREWORK_PALETTE), 48);
    spawnCandyFountain(x, y, 12);
    navigator.vibrate?.(35);
  }

  function start() {
    if (running) return;
    running = true;
    resize();
    window.addEventListener('resize', resize);
    containerEl.addEventListener('pointerdown', handlePointerDown);

    // Grand opening fireworks + candy salvo!
    navigator.vibrate?.([70, 50, 110, 50, 180]);
    burstFirework(width * 0.25, height * 0.22, '#FFD166', 44);
    burstFirework(width * 0.75, height * 0.24, '#FF5E7E', 44);
    setTimeout(() => running && burstFirework(width * 0.5, height * 0.16, '#4ECDC4', 54), 220);
    spawnCandyFountain(width * 0.5, height * 0.85, 22);
    setTimeout(() => running && spawnCandyFountain(width * 0.25, height * 0.9, 14), 350);
    setTimeout(() => running && spawnCandyFountain(width * 0.75, height * 0.9, 14), 520);

    const now = performance.now();
    nextAutoFireworkAt = now + 700;
    nextAutoCandyAt = now + 1100;
    rafId = requestAnimationFrame(tick);
  }

  function stop() {
    running = false;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    window.removeEventListener('resize', resize);
    containerEl.removeEventListener('pointerdown', handlePointerDown);
    rockets.length = 0;
    sparkles.length = 0;
    candies.length = 0;
  }

  function replay() {
    stop();
    start();
  }

  return { start, stop, replay };
}
