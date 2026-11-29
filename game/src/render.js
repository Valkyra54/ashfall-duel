// The renderer: stage, fighters, HUD and announcer, all Canvas 2D. The stage is
// deliberately muted and flat — dusk shapes, dim lantern glow, low-contrast
// planks — so it never fights the sprites (X-hunt stage-readability rule).
// The fighters are saturated and large (~200 px) in the middle third. The HUD
// is big and anchored: bars ≥28 px, names ≥20 px, timer ≥44 px, safe area 24 px.

import { FIELD, FONT, MAX_HP, PALETTE } from './config.js';
import { PHASE_FIGHT, PHASE_INTRO, PHASE_MATCH_END, PHASE_ROUND_END, PHASE_TITLE, timerSeconds } from './match.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const LANTERNS = [
  { x: 130, y: 150, r: 26 }, { x: 300, y: 110, r: 20 }, { x: 520, y: 140, r: 24 },
  { x: 780, y: 120, r: 20 }, { x: 980, y: 150, r: 26 }, { x: 1150, y: 110, r: 20 },
];

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const W = FIELD.width;
  const H = FIELD.height;

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /** The Lantern Roof: dusk gradient, flat rooftop silhouettes, dim lanterns, planks. */
  function drawStage(frame) {
    const sky = ctx.createLinearGradient(0, 0, 0, FIELD.groundY);
    sky.addColorStop(0, PALETTE.skyTop);
    sky.addColorStop(0.55, PALETTE.skyMid);
    sky.addColorStop(0.85, PALETTE.skyLow);
    sky.addColorStop(1, PALETTE.horizon);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, FIELD.groundY + 2);

    // Low sun, soft and far behind the fighters — light, never a hitbox shape.
    ctx.fillStyle = 'rgba(255, 190, 110, 0.55)';
    ctx.beginPath();
    ctx.arc(640, 520, 64, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 190, 110, 0.18)';
    ctx.beginPath();
    ctx.arc(640, 520, 110, 0, Math.PI * 2);
    ctx.fill();

    // Distant rooftops and one pagoda: flat dark shapes, kept LOW so the warm
    // sky stays behind the fighters' bodies, and the pagoda off-centre so the
    // middle of the frame — where the duel happens — is clear sky and sun.
    ctx.fillStyle = PALETTE.rooftops;
    ctx.fillRect(0, 540, 220, 60);
    ctx.fillRect(180, 560, 260, 40);
    ctx.fillRect(880, 550, 240, 50);
    ctx.fillRect(1080, 540, 200, 60);
    ctx.fillStyle = PALETTE.pagoda;
    ctx.fillRect(150, 430, 80, 170);
    ctx.beginPath();
    ctx.moveTo(130, 430);
    ctx.lineTo(250, 430);
    ctx.lineTo(190, 392);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(146, 372);
    ctx.lineTo(234, 372);
    ctx.lineTo(190, 338);
    ctx.closePath();
    ctx.fill();

    // Paper lanterns: a small warm halo, a bright paper body with ribs — a
    // lantern, not a dark blob. Hung high above the fighters' heads.
    for (const lamp of LANTERNS) {
      const flicker = 0.85 + 0.15 * Math.sin(frame * 0.05 + lamp.x);
      ctx.globalAlpha = 0.22 * flicker;
      ctx.fillStyle = PALETTE.lanternGlow;
      ctx.beginPath();
      ctx.arc(lamp.x, lamp.y, lamp.r * 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = PALETTE.lanternPaper;
      ctx.beginPath();
      ctx.ellipse(lamp.x, lamp.y, lamp.r * 0.75, lamp.r * 1.05, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(120, 40, 20, 0.55)';
      ctx.fillRect(lamp.x - lamp.r * 0.75, lamp.y - lamp.r * 0.35, lamp.r * 1.5, 3);
      ctx.fillRect(lamp.x - lamp.r * 0.75, lamp.y + lamp.r * 0.3, lamp.r * 1.5, 3);
      ctx.fillRect(lamp.x - 2, lamp.y - lamp.r - 8, 4, 8);
    }

    // The rooftop platform: flat planks, low contrast, no edge that reads as a move.
    ctx.fillStyle = PALETTE.platform;
    ctx.fillRect(0, FIELD.groundY, W, H - FIELD.groundY);
    ctx.fillStyle = PALETTE.plank;
    for (let x = 40; x < W; x += 120) ctx.fillRect(x, FIELD.groundY + 8, 3, H - FIELD.groundY - 16);
    ctx.fillStyle = PALETTE.platformEdge;
    ctx.fillRect(0, FIELD.groundY, W, 6);
    ctx.fillStyle = 'rgba(255, 180, 100, 0.25)';
    ctx.fillRect(0, FIELD.groundY + 6, W, 2);
  }

  /** One fighter, drawn as bold flat shapes. `fighter` carries state + pose. */
  function drawFighter(f, frame) {
    const h = f.height;
    const w = f.width;
    const bob = f.state === 'idle' ? Math.sin(frame * 0.08 + f.x) * 3 : 0;
    const feetY = f.y - bob * 0.2;
    // Squash & stretch at impact: attacker squashes, defender stretches.
    const squash = f.squashT > 0 ? 1 - 0.12 * (f.squashT / 6) : 1;
    const stretch = f.stretchT > 0 ? 1 + 0.14 * (f.stretchT / 8) : 1;
    const scaleX = f.facing === 1 ? squash * (1 / stretch) : -squash * (1 / stretch);
    const scaleY = stretch * squash;

    ctx.save();
    ctx.translate(f.x, feetY);
    ctx.scale(scaleX, scaleY);

    if (f.state === 'ko' || (f.state === 'knockdown' && f.knockdownFrames === 9999)) {
      drawDown(f, h, w);
      ctx.restore();
      return;
    }
    if (f.state === 'knockdown') {
      drawDown(f, h, w);
      ctx.restore();
      return;
    }

    const walkPhase = f.state === 'walk' ? frame * 0.35 : 0;
    const legSwing = f.state === 'walk' ? Math.sin(walkPhase) * 14 : 0;
    const lean = f.state === 'hitstun' ? -0.22 : f.state === 'attack' ? 0.12 : 0;
    const crouch = f.moveId === 'low' && f.state === 'attack' ? 34 : 0;

    // Ground shadow: a soft ellipse that plants the fighter on the rooftop.
    ctx.globalAlpha = 0.3;
    ctx.fillStyle = '#100a18';
    ctx.beginPath();
    ctx.ellipse(0, 2, w * 0.75, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.rotate(lean);
    // Legs: hips at -0.42h, feet at the ground.
    ctx.strokeStyle = f.dark;
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-6, -h * 0.42 + crouch);
    ctx.lineTo(-12 + legSwing, 0);
    ctx.moveTo(6, -h * 0.42 + crouch);
    ctx.lineTo(12 - legSwing, 0);
    ctx.stroke();
    // Torso: Vesper's long coat flares to the knees, Cinder's apron is broad.
    // The figure spans the full height h: head top at -h, feet at 0.
    ctx.fillStyle = f.colour;
    if (f.kind === 'vesper') {
      ctx.beginPath();
      ctx.moveTo(-w * 0.32, -h * 0.8 + crouch);
      ctx.lineTo(w * 0.32, -h * 0.8 + crouch);
      ctx.lineTo(w * 0.44, -h * 0.08 + crouch);
      ctx.lineTo(-w * 0.44, -h * 0.08 + crouch);
      ctx.closePath();
      ctx.fill();
    } else {
      roundRect(-w * 0.42, -h * 0.82 + crouch, w * 0.84, h * 0.74, 10);
      ctx.fill();
    }
    // Trim line down the chest.
    ctx.strokeStyle = f.trim;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -h * 0.8 + crouch);
    ctx.lineTo(0, -h * 0.1 + crouch);
    ctx.stroke();
    // Head: centre at -0.88h, so the crown reaches -h.
    ctx.fillStyle = '#e8c39a';
    ctx.beginPath();
    ctx.arc(2, -h * 0.88 + crouch, 15, 0, Math.PI * 2);
    ctx.fill();
    if (f.kind === 'vesper') {
      // Wide-brim hat: the silhouette that reads at a glance.
      ctx.fillStyle = f.dark;
      ctx.beginPath();
      ctx.ellipse(2, -h * 0.88 + crouch - 7, 30, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(2, -h * 0.88 + crouch - 9, 13, Math.PI, 0);
      ctx.fill();
    } else {
      ctx.fillStyle = '#3a2a1a';
      ctx.beginPath();
      ctx.arc(2, -h * 0.88 + crouch - 5, 15, Math.PI, 0);
      ctx.fill();
      ctx.strokeStyle = '#ff9a4d';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-11, -h * 0.88 + crouch - 9);
      ctx.lineTo(15, -h * 0.88 + crouch - 9);
      ctx.stroke();
    }

    drawArmsAndWeapon(f, h, w, crouch, frame);
    // Guard shimmer while blocking: a blue-white arc, the readable block signal.
    if (f.blocking || f.state === 'blockstun') {
      ctx.globalAlpha = 0.45;
      ctx.strokeStyle = '#bcd8ff';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(w * 0.55, -h * 0.55 + crouch, 38, -1.2, 1.2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    // Hit flash: a thin white ring for the first frames of hitstun — a ring
    // reads as impact; a solid white body reads as a cocoon.
    if (f.state === 'hitstun' && f.stateFrame < 4) {
      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(0, -h * 0.5 + crouch, w * 0.45, h * 0.38, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  function drawDown(f, h, w) {
    // Lying flat on the rooftop: the round is over for this fighter.
    ctx.fillStyle = f.colour;
    roundRect(-h * 0.42, -16, h * 0.84, 30, 12);
    ctx.fill();
    ctx.fillStyle = '#e8c39a';
    ctx.beginPath();
    ctx.arc(-h * 0.42 - 8, -2, 12, 0, Math.PI * 2);
    ctx.fill();
    if (f.kind === 'cinder') {
      // Cinder's dark hair + ember headband beside the body: the head must
      // read as a head, not a bump on a capsule.
      ctx.fillStyle = '#3a2a1a';
      ctx.beginPath();
      ctx.arc(-h * 0.42 - 8, -8, 12, Math.PI, 0);
      ctx.fill();
      ctx.strokeStyle = '#ff9a4d';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-h * 0.42 - 20, -8);
      ctx.lineTo(-h * 0.42 + 4, -8);
      ctx.stroke();
    }
    if (f.kind === 'vesper') {
      ctx.fillStyle = f.dark;
      ctx.beginPath();
      ctx.ellipse(-h * 0.42 - 8, -8, 24, 5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // The chain lies coiled beside Vesper; Cinder's hammer rests on the floor.
    ctx.strokeStyle = f.trim;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(20, 4, 12, 0, Math.PI * 2);
    ctx.stroke();
  }

  function drawArmsAndWeapon(f, h, w, crouch, frame) {
    const move = f.move;
    const inAttack = f.state === 'attack' && move;
    ctx.strokeStyle = f.colour;
    ctx.lineWidth = 12;
    ctx.lineCap = 'round';
    const shoulderY = -h * 0.78 + crouch;
    if (f.kind === 'vesper') {
      // Chain: coiled at the hip at rest, extended to full reach mid-Lash.
      if (inAttack && f.moveId === 'heavy') {
        const extended = f.moveFrame > move.startup;
        const len = extended ? move.reach : 60;
        ctx.beginPath();
        ctx.moveTo(4, shoulderY);
        ctx.lineTo(len * 0.9, shoulderY - 8);
        ctx.stroke();
        ctx.fillStyle = f.trim;
        ctx.beginPath();
        ctx.arc(len * 0.9, shoulderY - 8, 7, 0, Math.PI * 2);
        ctx.fill();
        // Back arm guards the body.
        ctx.beginPath();
        ctx.moveTo(-4, shoulderY);
        ctx.lineTo(-w * 0.4, shoulderY + 18);
        ctx.stroke();
      } else if (inAttack && f.moveId === 'special') {
        // Whirlwind Chain: the chain spins in a ring around the fighter.
        ctx.strokeStyle = f.trim;
        ctx.lineWidth = 4;
        const spin = frame * 0.9;
        ctx.beginPath();
        ctx.arc(0, -h * 0.45 + crouch, 80, spin, spin + Math.PI * 1.4);
        ctx.stroke();
        ctx.strokeStyle = f.colour;
        ctx.lineWidth = 12;
        ctx.beginPath();
        ctx.moveTo(4, shoulderY);
        ctx.lineTo(40, shoulderY - 12);
        ctx.stroke();
      } else if (inAttack && f.moveId === 'jab') {
        ctx.beginPath();
        ctx.moveTo(4, shoulderY);
        ctx.lineTo(80, shoulderY - 4);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-4, shoulderY);
        ctx.lineTo(-w * 0.4, shoulderY + 18);
        ctx.stroke();
      } else if (inAttack && f.moveId === 'low') {
        ctx.beginPath();
        ctx.moveTo(4, shoulderY);
        ctx.lineTo(40, shoulderY + 34);
        ctx.stroke();
      } else {
        // At rest: arms loose, chain coiled at the hip.
        ctx.beginPath();
        ctx.moveTo(4, shoulderY);
        ctx.lineTo(16, shoulderY + 34);
        ctx.moveTo(-4, shoulderY);
        ctx.lineTo(-16, shoulderY + 34);
        ctx.stroke();
        ctx.strokeStyle = f.trim;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(-w * 0.3, -h * 0.25 + crouch, 11, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else {
      // Cinder: the hammer lives on his back at rest and swings in the moves.
      const hammerUp = inAttack && (f.moveId === 'heavy' || f.moveId === 'special') && f.moveFrame <= move.startup;
      const hammerDown = inAttack && (f.moveId === 'heavy' || f.moveId === 'special') && f.moveFrame > move.startup;
      if (hammerUp) {
        ctx.beginPath();
        ctx.moveTo(6, shoulderY);
        ctx.lineTo(30, shoulderY - 64);
        ctx.stroke();
        ctx.fillStyle = '#5a5148';
        ctx.fillRect(14, shoulderY - 86, 40, 22);
      } else if (hammerDown) {
        ctx.beginPath();
        ctx.moveTo(6, shoulderY);
        ctx.lineTo(56, shoulderY + 46);
        ctx.stroke();
        ctx.fillStyle = '#5a5148';
        ctx.fillRect(40, shoulderY + 36, 40, 22);
      } else if (inAttack && f.moveId === 'jab') {
        ctx.beginPath();
        ctx.moveTo(4, shoulderY);
        ctx.lineTo(68, shoulderY - 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-4, shoulderY);
        ctx.lineTo(-w * 0.4, shoulderY + 16);
        ctx.stroke();
      } else if (inAttack && f.moveId === 'low') {
        // Shoulder Charge: both arms tucked, shoulder leading.
        ctx.beginPath();
        ctx.moveTo(4, shoulderY);
        ctx.lineTo(30, shoulderY + 26);
        ctx.stroke();
      } else {
        // At rest: arms loose, hammer slung across the back.
        ctx.beginPath();
        ctx.moveTo(4, shoulderY);
        ctx.lineTo(16, shoulderY + 32);
        ctx.moveTo(-4, shoulderY);
        ctx.lineTo(-16, shoulderY + 32);
        ctx.stroke();
        ctx.strokeStyle = '#5a5148';
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(-w * 0.3, -h * 0.52 + crouch);
        ctx.lineTo(w * 0.34, -h * 0.2 + crouch);
        ctx.stroke();
        ctx.fillStyle = '#5a5148';
        ctx.fillRect(-w * 0.44, -h * 0.56 + crouch, 26, 16);
      }
    }
    // Victory pose: one arm raised high.
    if (f.state === 'victory') {
      ctx.strokeStyle = f.colour;
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.moveTo(4, shoulderY);
      ctx.lineTo(28, shoulderY - 84);
      ctx.stroke();
    }
  }

  function drawBar(x, y, w, h, frac, colour, alignRight) {
    ctx.fillStyle = PALETTE.barBack;
    roundRect(x, y, w, h, 6);
    ctx.fill();
    const fillW = Math.max(0, Math.min(1, frac)) * (w - 4);
    ctx.fillStyle = frac <= 0.25 ? PALETTE.barLow : colour;
    if (alignRight) roundRect(x + w - 2 - fillW, y + 2, fillW, h - 4, 4);
    else roundRect(x + 2, y + 2, fillW, h - 4, 4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(245, 234, 214, 0.5)';
    ctx.lineWidth = 2;
    roundRect(x, y, w, h, 6);
    ctx.stroke();
  }

  /** Segmented meter: five cells, each 20 of meter — readable at a glance. */
  function drawMeter(x, y, w, h, frac, colour, alignRight) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
    roundRect(x, y, w, h, 4);
    ctx.fill();
    const cells = 5;
    const gap = 3;
    const cellW = (w - gap * (cells - 1)) / cells;
    const filled = Math.floor(frac * cells + 0.001);
    for (let i = 0; i < cells; i += 1) {
      const idx = alignRight ? cells - 1 - i : i;
      const cx = x + idx * (cellW + gap);
      if (i < filled) {
        ctx.fillStyle = frac >= 1 ? '#ffe9a8' : colour;
        roundRect(cx, y + 2, cellW, h - 4, 3);
        ctx.fill();
      } else {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
        roundRect(cx, y + 2, cellW, h - 4, 3);
        ctx.fill();
      }
    }
    if (frac >= 1) {
      ctx.fillStyle = '#ffe9a8';
      ctx.font = 'bold 15px ' + FONT;
      ctx.textAlign = alignRight ? 'right' : 'left';
      ctx.fillText('SPECIAL READY', alignRight ? x + w : x, y - 6);
    }
  }

  function drawPips(cx, y, won, colour) {
    for (let i = 0; i < 2; i += 1) {
      ctx.beginPath();
      ctx.arc(cx + (i - 0.5) * 26, y, 8, 0, Math.PI * 2);
      if (i < won) {
        ctx.fillStyle = colour;
        ctx.fill();
      } else {
        ctx.fillStyle = 'rgba(245, 234, 214, 0.25)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(245, 234, 214, 0.6)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
  }

  function drawHud(match) {
    const { p1, p2 } = match;
    const barY = 28;
    const barH = 30;
    const barW = 500;
    // Names above the bars.
    ctx.font = 'bold 22px ' + FONT;
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.text;
    ctx.fillText('VESPER', 40, barY - 6);
    ctx.textAlign = 'right';
    ctx.fillText('CINDER', 1240, barY - 6);
    // Health bars drain toward the centre.
    drawBar(40, barY, barW, barH, p1.hp / MAX_HP, PALETTE.barP1, false);
    drawBar(740, barY, barW, barH, p2.hp / MAX_HP, PALETTE.barP2, true);
    // Round pips under the bars.
    drawPips(290, barY + barH + 20, p1.roundsWon, PALETTE.barP1);
    drawPips(990, barY + barH + 20, p2.roundsWon, PALETTE.barP2);
    // Timer: a dark panel, big numerals.
    ctx.fillStyle = 'rgba(20, 12, 24, 0.75)';
    roundRect(590, 20, 100, 62, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(245, 234, 214, 0.4)';
    ctx.lineWidth = 2;
    roundRect(590, 20, 100, 62, 8);
    ctx.stroke();
    ctx.fillStyle = PALETTE.timer;
    ctx.font = 'bold 46px ' + FONT;
    ctx.textAlign = 'center';
    ctx.fillText(String(timerSeconds(match)), 640, 66);
    // Meters, bottom corners, segmented.
    ctx.font = 'bold 14px ' + FONT;
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('METER', 40, 668);
    ctx.textAlign = 'right';
    ctx.fillText('METER', 1240, 668);
    drawMeter(40, 676, 260, 16, p1.meter / 100, PALETTE.meterP1, false);
    drawMeter(980, 676, 260, 16, p2.meter / 100, PALETTE.meterP2, true);
  }

  function drawAnnouncer(match) {
    const a = match.announce;
    if (!a.text || match.frame > a.until) return;
    ctx.textAlign = 'center';
    ctx.font = 'bold 96px ' + FONT;
    ctx.lineWidth = 10;
    ctx.strokeStyle = 'rgba(20, 10, 20, 0.85)';
    ctx.strokeText(a.text, 640, 330);
    ctx.fillStyle = a.text === 'K.O.' ? PALETTE.ko : PALETTE.text;
    ctx.fillText(a.text, 640, 330);
    if (a.sub) {
      ctx.font = 'bold 28px ' + FONT;
      ctx.lineWidth = 6;
      ctx.strokeText(a.sub, 640, 380);
      ctx.fillStyle = PALETTE.text;
      ctx.fillText(a.sub, 640, 380);
    }
  }

  function drawShockwaves(match) {
    for (const wave of match.shockwaves) {
      if (!wave.active) continue;
      ctx.fillStyle = '#ff9a4d';
      ctx.beginPath();
      ctx.ellipse(wave.x, FIELD.groundY - 10, 44, 26, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffd9a8';
      ctx.beginPath();
      ctx.ellipse(wave.x, FIELD.groundY - 16, 26, 14, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawTitle(match, frame) {
    ctx.fillStyle = 'rgba(16, 10, 26, 0.38)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.font = 'bold 84px ' + FONT;
    ctx.lineWidth = 12;
    ctx.strokeStyle = 'rgba(20, 10, 20, 0.9)';
    ctx.strokeText('ASHFALL DUEL', 640, 190);
    const grad = ctx.createLinearGradient(0, 120, 0, 200);
    grad.addColorStop(0, '#ffe9a8');
    grad.addColorStop(1, '#ff9a4d');
    ctx.fillStyle = grad;
    ctx.fillText('ASHFALL DUEL', 640, 190);
    ctx.font = 'bold 26px ' + FONT;
    ctx.fillStyle = PALETTE.text;
    ctx.fillText('A lantern-lit rooftop duel — best of three rounds', 640, 232);
    // Controls strip.
    ctx.font = '20px ' + FONT;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('P1  A / D move · W jump · S block · F jab · G heavy · H special · V dash · S+G low sweep', 640, 632);
    ctx.fillText('P2  ← / → move · ↑ jump · ↓ block · J jab · K heavy · L special · M dash · ↓+K shoulder charge', 640, 660);
    const blink = Math.floor(frame / 30) % 2 === 0;
    if (blink) {
      ctx.font = 'bold 28px ' + FONT;
      ctx.fillStyle = '#ffe9a8';
      ctx.fillText('Press Enter or click to start', 640, 694);
    }
    ctx.font = 'bold 20px ' + FONT;
    ctx.fillStyle = '#cfd6ff';
    ctx.fillText('VESPER', match.p1.x, match.p1.y - match.p1.height - 14);
    ctx.fillStyle = '#ffd9a8';
    ctx.fillText('CINDER', match.p2.x, match.p2.y - match.p2.height - 14);
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(16, 10, 26, 0.65)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.font = 'bold 64px ' + FONT;
    ctx.fillStyle = PALETTE.text;
    ctx.fillText('PAUSED', 640, 360);
    ctx.font = '24px ' + FONT;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('Press P or Esc to continue', 640, 410);
  }

  function drawMatchEnd(match) {
    ctx.fillStyle = 'rgba(16, 10, 26, 0.6)';
    ctx.fillRect(0, 0, W, H);
    const winner = match.matchWinner;
    ctx.textAlign = 'center';
    ctx.font = 'bold 72px ' + FONT;
    ctx.fillStyle = '#ffe9a8';
    ctx.fillText(`${winner ? winner.name : 'DRAW'} WINS`, 640, 320);
    ctx.font = '26px ' + FONT;
    ctx.fillStyle = PALETTE.text;
    ctx.fillText(`Final score ${match.p1.roundsWon} – ${match.p2.roundsWon} · Vesper ${match.p1.roundsWon} rounds, Cinder ${match.p2.roundsWon} rounds`, 640, 372);
    const blink = Math.floor(match.frame / 30) % 2 === 0;
    if (blink) {
      ctx.font = 'bold 28px ' + FONT;
      ctx.fillStyle = '#ffe9a8';
      ctx.fillText('Press Enter for a rematch', 640, 430);
    }
  }

  return {
    /**
     * Paint one frame. `screen` is title / play / paused / over; `trauma` is
     * the 0–1 screen-shake amount (trauma², summed-sine offset, HUD unshaken).
     * `particles` draws between the world and the HUD, so sparks never cover
     * the health bars or the timer.
     */
    draw(match, screen, trauma, particles) {
      ctx.clearRect(0, 0, W, H);
      const shake = trauma * trauma * 14;
      const ox = shake * (Math.sin(match.frame * 1.7) + Math.sin(match.frame * 2.9) * 0.6);
      const oy = shake * (Math.cos(match.frame * 2.3) + Math.sin(match.frame * 3.7) * 0.6);
      ctx.save();
      ctx.translate(ox, oy);
      drawStage(match.frame);
      if (screen === SCREEN_TITLE) {
        drawFighter(match.p1, match.frame);
        drawFighter(match.p2, match.frame);
      } else {
        drawFighter(match.p1, match.frame);
        drawFighter(match.p2, match.frame);
        drawShockwaves(match);
      }
      ctx.restore();
      if (particles) particles.draw(ctx);
      if (screen === SCREEN_TITLE) {
        drawTitle(match, match.frame);
        return;
      }
      drawHud(match);
      drawAnnouncer(match);
      if (screen === SCREEN_PAUSED) drawPaused();
      if (screen === SCREEN_OVER) drawMatchEnd(match);
    },
  };
}
