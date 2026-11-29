// Particles: hit sparks, ember drift, guard shimmer and the KO burst. One pool
// allocated at boot, no allocation inside the loop. The ambient embers use the
// match's seeded RNG so a staged shot renders the same frame every time.
// The pool is a ring: when it fills, the oldest particle is reused, so a
// long combo can never grow memory — the worst case is a dropped old spark.

import { FIELD } from './config.js';

const POOL_SIZE = 256;

export function createParticles(random) {
  const pool = [];
  for (let i = 0; i < POOL_SIZE; i += 1) {
    pool.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 2, colour: '#ffb347', kind: 'spark', gravity: 0 });
  }
  let cursor = 0;
  let emberTimer = 0;

  function spawn(x, y, vx, vy, life, size, colour, kind, gravity) {
    const p = pool[cursor];
    cursor = (cursor + 1) % POOL_SIZE;
    p.active = true;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.life = life;
    p.maxLife = life;
    p.size = size;
    p.colour = colour;
    p.kind = kind;
    p.gravity = gravity;
    return p;
  }

  return {
    /** A star burst at a hit: fast sparks out, a few slow embers up. */
    spark(x, y, colour, heavy) {
      const count = heavy ? 16 : 10;
      for (let i = 0; i < count; i += 1) {
        const angle = (i / count) * Math.PI * 2 + random() * 0.5;
        const speed = (heavy ? 420 : 300) * (0.5 + random() * 0.7);
        spawn(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed - 60, 0.25 + random() * 0.2, 2 + random() * 3, colour, 'spark', 500);
      }
      spawn(x, y, 0, 0, 0.18, heavy ? 26 : 16, colour, 'flash', 0);
    },
    /** A blue-white shimmer where a block holds. */
    guard(x, y) {
      for (let i = 0; i < 8; i += 1) {
        spawn(x + (random() - 0.5) * 30, y + (random() - 0.5) * 60, (random() - 0.5) * 120, -40 - random() * 80, 0.3, 2 + random() * 2, '#bcd8ff', 'spark', 0);
      }
    },
    /** The KO burst: a wide ring of sparks plus a slow bright flash. */
    koBurst(x, y) {
      for (let i = 0; i < 28; i += 1) {
        const angle = (i / 28) * Math.PI * 2;
        const speed = 260 + random() * 320;
        spawn(x, y, Math.cos(angle) * speed, Math.sin(angle) * speed - 80, 0.5 + random() * 0.4, 3 + random() * 3, '#ffe9a8', 'spark', 420);
      }
      spawn(x, y, 0, 0, 0.5, 60, '#ffe9a8', 'ring', 0);
    },
    /** The ember shockwave ring of a Forge Burst travelling along the floor. */
    shockRing(x, y) {
      spawn(x, y, 0, 0, 0.35, 48, '#ff9a4d', 'ring', 0);
      spawn(x, y, 0, 0, 0.25, 20, '#ffd9a8', 'flash', 0);
      for (let i = 0; i < 10; i += 1) {
        spawn(x + (random() - 0.5) * 40, y - random() * 20, (random() - 0.5) * 200, -120 - random() * 160, 0.4, 2 + random() * 3, '#ffb347', 'spark', 500);
      }
    },
    /** Ambient drifting embers over the rooftop, a few per second. */
    ambient(dt) {
      emberTimer -= dt;
      if (emberTimer <= 0) {
        emberTimer = 0.25 + random() * 0.3;
        spawn(FIELD.wallLeft + random() * (FIELD.wallRight - FIELD.wallLeft), FIELD.groundY + 40 + random() * 40, (random() - 0.5) * 24, -30 - random() * 40, 2.5 + random(), 1.5 + random() * 2, '#ff9a4d', 'ember', -30);
      }
    },
    update(dt) {
      for (const p of pool) {
        if (!p.active) continue;
        p.life -= dt;
        if (p.life <= 0) {
          p.active = false;
          continue;
        }
        p.vy += p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.kind === 'spark') {
          p.vx *= 0.92;
          p.vy *= 0.92;
        }
      }
    },
    draw(ctx) {
      for (const p of pool) {
        if (!p.active) continue;
        const alpha = Math.max(0, p.life / p.maxLife);
        if (p.kind === 'flash') {
          ctx.globalAlpha = alpha * 0.8;
          ctx.fillStyle = p.colour;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (1 + (1 - alpha) * 1.5), 0, Math.PI * 2);
          ctx.fill();
        } else if (p.kind === 'ring') {
          ctx.globalAlpha = alpha * 0.9;
          ctx.strokeStyle = p.colour;
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (1 + (1 - alpha) * 2.2), 0, Math.PI * 2);
          ctx.stroke();
        } else if (p.kind === 'ember') {
          ctx.globalAlpha = alpha * 0.7;
          ctx.fillStyle = p.colour;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.globalAlpha = alpha;
          ctx.fillStyle = p.colour;
          ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size * 0.6);
        }
      }
      ctx.globalAlpha = 1;
    },
  };
}
