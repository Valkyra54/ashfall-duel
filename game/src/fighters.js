// The two fighters of ASHFALL DUEL: Vesper, the reach zoner with a chain whip,
// and Cinder, the forge brawler with a hammer. Each fighter is one plain object
// the match steps; nothing here knows about the screen, the keyboard or sound.

import { FIELD, FIGHTER_TUNING, MAX_HP, MAX_METER, MOVES } from './config.js';

/** Fighter states. 'attack' covers every move; the move itself says which one. */
export const STATE_IDLE = 'idle';
export const STATE_WALK = 'walk';
export const STATE_JUMP = 'jump';
export const STATE_ATTACK = 'attack';
export const STATE_BLOCKSTUN = 'blockstun';
export const STATE_HITSTUN = 'hitstun';
export const STATE_KNOCKDOWN = 'knockdown';
export const STATE_KO = 'ko';
export const STATE_VICTORY = 'victory';
export const STATE_DASH = 'dash';

/**
 * A fresh fighter. `kind` is 'vesper' or 'cinder'; `side` is -1 for the left
 * fighter (P1) and 1 for the right (P2). x is the centre, y the feet.
 */
export function createFighter(kind, side) {
  const tuning = FIGHTER_TUNING[kind];
  const startX = side === -1 ? FIELD.width * 0.32 : FIELD.width * 0.68;
  return {
    kind,
    name: tuning.name,
    side,
    x: startX,
    y: FIELD.groundY,
    vx: 0,
    vy: 0,
    facing: -side,
    width: tuning.width,
    height: tuning.height,
    walk: tuning.walk,
    jumpVelocity: tuning.jumpVelocity,
    dashSpeed: tuning.dashSpeed,
    dashFrames: tuning.dashFrames,
    colour: tuning.colour,
    trim: tuning.trim,
    dark: tuning.dark,
    hp: MAX_HP,
    meter: 0,
    roundsWon: 0,
    state: STATE_IDLE,
    stateFrame: 0,
    moveId: null,
    move: null,
    moveFrame: 0,
    moveHasHit: false,
    moveHitsDone: 0,
    nextHitFrame: 0,
    airborne: false,
    blocking: false,
    dashCooldown: 0,
    comboTaken: 0,
    juggleCount: 0,
    // Squash & stretch at impact (X-hunt juice delta): a short scale pulse the
    // renderer applies — the attacker squashes, the defender stretches.
    squashT: 0,
    stretchT: 0,
    // Stance is the one readable state the renderer shows: Vesper's chain is
    // coiled at rest and extended mid-Lash; Cinder's hammer rests on his back
    // and is raised mid-Slam. 'attack' + moveId is enough to read it.
    pose: 'ready',
  };
}

/** The frame data of `moveId` for this fighter's kind. */
export function moveData(fighter, moveId) {
  return MOVES[moveId][fighter.kind];
}

/** Put a fighter back at their start mark for a new round, keeping rounds won. */
export function resetForRound(fighter) {
  const startX = fighter.side === -1 ? FIELD.width * 0.32 : FIELD.width * 0.68;
  fighter.x = startX;
  fighter.y = FIELD.groundY;
  fighter.vx = 0;
  fighter.vy = 0;
  fighter.facing = -fighter.side;
  fighter.hp = MAX_HP;
  fighter.meter = 0;
  fighter.state = STATE_IDLE;
  fighter.stateFrame = 0;
  fighter.moveId = null;
  fighter.move = null;
  fighter.moveFrame = 0;
  fighter.moveHasHit = false;
  fighter.moveHitsDone = 0;
  fighter.airborne = false;
  fighter.blocking = false;
  fighter.comboTaken = 0;
  fighter.juggleCount = 0;
  fighter.squashT = 0;
  fighter.stretchT = 0;
  fighter.pose = 'ready';
}

/** The fighter's hurtbox: a rect from feet up, centred on x. It is narrower
 * than the drawn silhouette (coat flare, hat brim and hammer are visual, not
 * hittable), so a hit that looks like it should land does land — and a near
 * miss reads as one. */
export function hurtbox(fighter) {
  return {
    x: fighter.x - fighter.width / 2,
    y: fighter.y - fighter.height,
    width: fighter.width,
    height: fighter.height,
  };
}

/** The attack's hitbox while its move is active, reaching forward from the fighter. */
export function hitbox(fighter) {
  const move = fighter.move;
  if (!move) return null;
  const forward = fighter.facing;
  const reach = move.reach;
  return {
    x: forward === 1 ? fighter.x : fighter.x - reach,
    y: fighter.y - fighter.height + (move.height < 30 ? fighter.height - move.height - 10 : 60),
    width: reach,
    height: move.height,
  };
}

/** True when the fighter is standing still enough to block: grounded, not attacking. */
export function canBlock(fighter) {
  return !fighter.airborne && (fighter.state === STATE_IDLE || fighter.state === STATE_WALK || fighter.state === STATE_BLOCKSTUN);
}

/** True when the fighter may start a new move right now. */
export function canAct(fighter) {
  return !fighter.airborne
    && (fighter.state === STATE_IDLE || fighter.state === STATE_WALK);
}
