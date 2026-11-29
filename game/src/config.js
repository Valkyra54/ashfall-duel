// ASHFALL DUEL — every tuning number and colour in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to the
// window, so no rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720, groundY: 600, wallLeft: 60, wallRight: 1220 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

export const GRAVITY = 2400;
export const ROUND_TIME_SECONDS = 60;
export const ROUNDS_TO_WIN = 2;
export const MAX_HP = 100;
export const MAX_METER = 100;

/** Hit-stop, in frames, by move weight. Both fighters freeze together, inputs never freeze. */
export const HITSTOP = { light: 5, medium: 8, heavy: 12, special: 10, ko: 18 };

/** How many frames a pressed attack stays valid while its fighter cannot act yet. */
export const INPUT_BUFFER_FRAMES = 8;

/** Damage falls this much per hit inside one combo (no infinites). */
export const COMBO_SCALE_STEP = 0.1;

/** A juggle may add this many air hits after a launcher before the defender drops out. */
export const JUGGLE_CAP = 3;

/** Frames of blockstun after a blocked light / heavy hit. */
export const BLOCKSTUN = { light: 8, heavy: 14 };

/** Frames of hitstun after a clean light / heavy hit. */
export const HITSTUN = { light: 10, heavy: 16 };

/** Chip damage when a hit is blocked (light / heavy). */
export const CHIP = { light: 1, heavy: 2 };

/** Meter gained, as a fraction of the damage dealt / taken, plus a flat gain per blocked hit. */
export const METER = { onDeal: 1.2, onTake: 0.8, onBlock: 2 };

/**
 * Frame data, in frames at 60 Hz: startup (before the hitbox turns on), active
 * (hitbox live), recovery (vulnerable after), damage, reach (px from the
 * fighter's centre, facing forward), hitstop weight and knockback (px/s).
 * onBlock is the frame advantage when the move is blocked: negative means the
 * attacker is punishable, which is what makes the heavy moves a real decision.
 */
/** A low sweep beats a standing block: it must be blocked low (holding
 * down-away). That single rule makes the sweep a real mix-up instead of a
 * free poke, and it is why the sweep knocks down on a clean hit. */
export const MOVES = {
  jab: {
    vesper: { startup: 5, active: 2, recovery: 7, damage: 4, reach: 70, height: 40, hitstop: 'light', knockback: 120, onBlock: -2 },
    cinder: { startup: 7, active: 3, recovery: 10, damage: 6, reach: 55, height: 44, hitstop: 'light', knockback: 140, onBlock: -3 },
  },
  heavy: {
    vesper: { startup: 12, active: 3, recovery: 18, damage: 9, reach: 210, height: 44, hitstop: 'medium', knockback: 260, onBlock: -8, name: 'Chain Lash' },
    cinder: { startup: 16, active: 4, recovery: 22, damage: 14, reach: 80, height: 48, hitstop: 'heavy', knockback: 380, onBlock: -10, name: 'Overhead Slam' },
  },
  low: {
    vesper: { startup: 9, active: 3, recovery: 14, damage: 7, reach: 90, height: 26, hitstop: 'medium', knockback: 220, onBlock: -6, knockdown: true, name: 'Low Sweep' },
    cinder: { startup: 10, active: 12, recovery: 16, damage: 8, reach: 70, height: 40, hitstop: 'medium', knockback: 420, onBlock: -7, charge: 180, name: 'Shoulder Charge' },
  },
  special: {
    vesper: { startup: 10, active: 2, recovery: 20, damage: 5, reach: 240, height: 60, hitstop: 'special', knockback: 200, onBlock: -4, hits: 3, gap: 6, name: 'Whirlwind Chain' },
    cinder: { startup: 14, active: 2, recovery: 24, damage: 12, reach: 60, height: 40, hitstop: 'heavy', knockback: 300, onBlock: -12, shockwave: true, name: 'Forge Burst' },
  },
};

export const FIGHTER_TUNING = {
  vesper: {
    name: 'VESPER', walk: 260, jumpVelocity: -950, width: 64, height: 200,
    dashSpeed: 720, dashFrames: 10,
    colour: '#4a5fd5', trim: '#cfd6ff', dark: '#2c3572',
  },
  cinder: {
    name: 'CINDER', walk: 210, jumpVelocity: -820, width: 84, height: 190,
    dashSpeed: 640, dashFrames: 12,
    colour: '#e86a2c', trim: '#ffd9a8', dark: '#4a2410',
  },
};

/** The shockwave Forge Burst sends along the floor: jumpable, so it rewards a read. */
export const SHOCKWAVE = { speed: 420, width: 70, height: 46, damage: 12 };

export const PALETTE = {
  skyTop: '#1a1440',
  skyMid: '#4a2a52',
  skyLow: '#c65a2e',
  horizon: '#e88a3c',
  rooftops: '#241a30',
  pagoda: '#1c1426',
  platform: '#3a2a20',
  platformEdge: '#6b4a2f',
  plank: '#2c2018',
  lanternGlow: '#ffb347',
  lanternPaper: '#ffcf7a',
  text: '#f5ead6',
  muted: '#a89a86',
  barBack: '#241d22',
  barP1: '#f2c94c',
  barP2: '#e86a2c',
  barLow: '#d93a2b',
  meterP1: '#7fa8ff',
  meterP2: '#ff9a4d',
  timer: '#f5ead6',
  sparkHit: '#ffb347',
  sparkBlock: '#bcd8ff',
  sparkKo: '#ffe9a8',
  ko: '#ff5340',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
