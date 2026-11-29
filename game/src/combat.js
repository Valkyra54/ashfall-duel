// Combat: hitboxes against hurtboxes, hit-stop, hitstun and blockstun, damage
// scaling, knockback and knockdown. This module never draws or plays sound; it
// returns events the match turns into sparks, shakes and sound cues.
//
// Frame advantage is tuned in config.js: a blocked heavy leaves its attacker
// punishable, so blocking is a real decision and not a free option.

import {
  BLOCKSTUN, CHIP, COMBO_SCALE_STEP, FIELD, GRAVITY, HITSTOP, HITSTUN,
  JUGGLE_CAP, METER, STEP,
} from './config.js';
import {
  STATE_ATTACK, STATE_BLOCKSTUN, STATE_HITSTUN, STATE_IDLE, STATE_KNOCKDOWN,
  STATE_WALK,
  canAct, hitbox, hurtbox, moveData,
} from './fighters.js';

/** Start a move. Returns false when the fighter cannot act (caller ignores it). */
export function startMove(fighter, moveId) {
  if (!canAct(fighter)) return false;
  if (moveId === 'special' && fighter.meter < 100) return false;
  const move = moveData(fighter, moveId);
  fighter.state = STATE_ATTACK;
  fighter.stateFrame = 0;
  fighter.moveId = moveId;
  fighter.move = move;
  fighter.moveFrame = 0;
  fighter.moveHasHit = false;
  fighter.moveHitsDone = 0;
  fighter.nextHitFrame = move.startup;
  fighter.pose = moveId === 'heavy' || moveId === 'special' ? 'heavy' : 'attack';
  if (moveId === 'special') fighter.meter = 0;
  // Shoulder Charge carries its own forward motion; the rest plant their feet.
  fighter.vx = moveId === 'low' && fighter.kind === 'cinder' ? fighter.facing * 420 : 0;
  return true;
}

/** Cancel the attack cleanly (round over, KO, timeout). */
export function cancelMove(fighter) {
  fighter.state = STATE_IDLE;
  fighter.stateFrame = 0;
  fighter.moveId = null;
  fighter.move = null;
  fighter.moveFrame = 0;
  fighter.moveHasHit = false;
  fighter.pose = 'ready';
}

/** Damage after combo scaling: each hit already taken in this combo cuts 10%. */
export function scaledDamage(base, comboTaken) {
  const scale = Math.max(0.3, 1 - COMBO_SCALE_STEP * comboTaken);
  return Math.max(1, Math.round(base * scale));
}

function rectsOverlap(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

/**
 * Resolve one active frame of `attacker`'s move against `defender`.
 * Appends events to `events` and returns nothing. `match` carries hitstop,
 * the frame counter and the shared RNG-free state the rules need.
 */
export function resolveAttackHit(attacker, defender, match, events) {
  const move = attacker.move;
  if (!move || attacker.moveHasHit && !move.hits) return;
  if (move.hits && attacker.moveHitsDone >= move.hits) return;
  // Multi-hit specials only connect again once the gap since the last hit passed.
  if (move.hits && attacker.moveHitsDone > 0 && attacker.moveFrame < attacker.nextHitFrame) return;
  const box = hitbox(attacker);
  if (!box) return;
  if (!rectsOverlap(box, hurtbox(defender))) return;

  const blocked = defender.blocking
    && !defender.airborne
    && defender.state !== STATE_KNOCKDOWN
    && defender.state !== STATE_HITSTUN;
  const isLow = attacker.moveId === 'low';
  // A low sweep beats a standing block: it must be blocked low (holding down-away).
  const lowBeatsBlock = isLow && !defender.crouchBlock;

  if (blocked && !lowBeatsBlock) {
    const chip = CHIP[move.hitstop === 'light' ? 'light' : 'heavy'];
    defender.hp = Math.max(1, defender.hp - chip);
    defender.state = STATE_BLOCKSTUN;
    defender.stateFrame = 0;
    defender.blockstunFrames = BLOCKSTUN[move.hitstop === 'light' ? 'light' : 'heavy'];
    defender.vx = defender.facing * -140;
    attacker.meter = Math.min(100, attacker.meter + METER.onBlock);
    defender.meter = Math.min(100, defender.meter + METER.onBlock);
    match.hitstop = Math.max(match.hitstop, HITSTOP.light);
    events.push({ type: 'block', x: box.x + (attacker.facing === 1 ? box.width : 0), y: defender.y - defender.height * 0.6 });
    if (move.hits) {
      attacker.moveHitsDone += 1;
      attacker.nextHitFrame = attacker.moveFrame + move.gap + move.active;
    } else {
      attacker.moveHasHit = true;
    }
    return;
  }

  // Shoulder Charge armour: a light hit does not interrupt the charge.
  if (defender.moveId === 'low' && defender.kind === 'cinder' && defender.state === STATE_ATTACK && move.hitstop === 'light') {
    events.push({ type: 'armour', x: defender.x, y: defender.y - defender.height * 0.7 });
    if (move.hits) {
      attacker.moveHitsDone += 1;
      attacker.nextHitFrame = attacker.moveFrame + move.gap + move.active;
    } else {
      attacker.moveHasHit = true;
    }
    return;
  }

  const damage = scaledDamage(move.damage, defender.comboTaken);
  defender.hp = Math.max(0, defender.hp - damage);
  defender.comboTaken += 1;
  attacker.meter = Math.min(100, attacker.meter + damage * METER.onDeal);
  defender.meter = Math.min(100, defender.meter + damage * METER.onTake);
  defender.vx = attacker.facing * move.knockback;
  // Squash & stretch at impact: attacker squashes, defender stretches.
  attacker.squashT = 6;
  defender.stretchT = 8;
  match.hitstop = Math.max(match.hitstop, HITSTOP[move.hitstop]);
  const hurt = hurtbox(defender);
  // The spark belongs where the hit lands on the body: the middle of the
  // hitbox/hurtbox overlap. The hitbox's far edge can sit far past the
  // defender on long-reach moves (Chain Lash, reach 210), which used to put
  // the burst in empty air beside the fighter instead of on the impact.
  const overlapLeft = Math.max(box.x, hurt.x);
  const overlapRight = Math.min(box.x + box.width, hurt.x + hurt.width);
  const hitX = (overlapLeft + overlapRight) / 2;
  const hitY = defender.y - defender.height * 0.6;
  events.push({ type: 'hit', x: hitX, y: hitY, heavy: move.hitstop !== 'light', damage });

  if (move.knockdown || defender.hp === 0) {
    defender.state = STATE_KNOCKDOWN;
    defender.stateFrame = 0;
    defender.knockdownFrames = defender.hp === 0 ? 9999 : 42;
    defender.vy = -260;
    defender.airborne = true;
    defender.juggleCount = 0;
  } else if (defender.airborne) {
    // Juggle: a few air hits are allowed, then the defender drops out of the combo.
    defender.juggleCount += 1;
    if (defender.juggleCount >= JUGGLE_CAP) {
      defender.state = STATE_KNOCKDOWN;
      defender.stateFrame = 0;
      defender.knockdownFrames = 36;
    } else {
      defender.state = STATE_HITSTUN;
      defender.stateFrame = 0;
      defender.hitstunFrames = HITSTUN[move.hitstop === 'light' ? 'light' : 'heavy'];
    }
  } else {
    defender.state = STATE_HITSTUN;
    defender.stateFrame = 0;
    defender.hitstunFrames = HITSTUN[move.hitstop === 'light' ? 'light' : 'heavy'];
  }
  if (move.hits) {
    attacker.moveHitsDone += 1;
    attacker.nextHitFrame = attacker.moveFrame + move.gap + move.active;
    attacker.moveHasHit = attacker.moveHitsDone >= move.hits;
  } else {
    attacker.moveHasHit = true;
  }
}

/**
 * Advance one fighter one fixed step. `held` is the input snapshot for this
 * fighter (direction -1/0/1, jump, block held, dash pressed). Returns nothing;
 * events (hit, block, KO) are appended by the caller through resolveAttackHit.
 */
export function stepFighter(fighter, opponent, held, match, events) {
  fighter.stateFrame += 1;
  if (fighter.squashT > 0) fighter.squashT -= 1;
  if (fighter.stretchT > 0) fighter.stretchT -= 1;

  // Face the opponent whenever both are grounded and free to turn.
  if (!fighter.airborne && (fighter.state === STATE_IDLE || fighter.state === STATE_WALK)) {
    fighter.facing = opponent.x >= fighter.x ? 1 : -1;
  }

  // Blocking is holding AWAY from the opponent while grounded and free.
  const wantBlock = held.direction === -fighter.facing || held.crouch;
  fighter.blocking = wantBlock && !fighter.airborne
    && (fighter.state === STATE_IDLE || fighter.state === STATE_WALK || fighter.state === STATE_BLOCKSTUN);
  fighter.crouchBlock = held.crouch && fighter.blocking;

  switch (fighter.state) {
    case STATE_IDLE:
    case STATE_WALK: {
      if (fighter.dashCooldown > 0) fighter.dashCooldown -= 1;
      if (held.dash && fighter.dashCooldown === 0 && !fighter.blocking) {
        fighter.state = 'dash';
        fighter.stateFrame = 0;
        fighter.vx = fighter.facing * fighter.dashSpeed;
        fighter.dashCooldown = 30;
        break;
      }
      const speed = fighter.blocking ? 0 : fighter.walk;
      fighter.vx = held.direction * speed;
      fighter.state = held.direction !== 0 && !fighter.blocking ? STATE_WALK : STATE_IDLE;
      fighter.pose = fighter.blocking ? 'block' : (held.direction !== 0 ? 'walk' : 'ready');
      if (held.jump && !fighter.airborne) {
        fighter.vy = fighter.jumpVelocity;
        fighter.airborne = true;
        fighter.state = 'jump';
        fighter.stateFrame = 0;
      }
      break;
    }
    case 'dash': {
      if (fighter.stateFrame >= fighter.dashFrames) {
        fighter.state = STATE_IDLE;
        fighter.vx = 0;
      }
      break;
    }
    case 'jump': {
      fighter.vx = held.direction * fighter.walk * 0.8;
      break;
    }
    case STATE_ATTACK: {
      fighter.moveFrame += 1;
      const move = fighter.move;
      const total = move.startup + move.active + move.recovery;
      // Shoulder Charge only carries forward through startup + active: the
      // charge travels about 180 px, then plants its feet for recovery.
      if (move.charge && fighter.moveFrame > move.startup + move.active) fighter.vx = 0;
      // Active window: resolve the hit once per window (or per hit for specials).
      const inActive = fighter.moveFrame > move.startup && fighter.moveFrame <= move.startup + move.active;
      const multiWindow = move.hits && fighter.moveHitsDone < move.hits
        && fighter.moveFrame >= fighter.nextHitFrame
        && fighter.moveFrame < fighter.nextHitFrame + move.active;
      if (inActive || multiWindow) resolveAttackHit(fighter, opponent, match, events);
      if (fighter.moveFrame >= total) {
        cancelMove(fighter);
      }
      break;
    }
    case STATE_BLOCKSTUN: {
      fighter.vx *= 0.8;
      if (fighter.stateFrame >= (fighter.blockstunFrames || 8)) {
        fighter.state = STATE_IDLE;
        fighter.stateFrame = 0;
        fighter.vx = 0;
      }
      break;
    }
    case STATE_HITSTUN: {
      fighter.vx *= 0.85;
      if (fighter.stateFrame >= (fighter.hitstunFrames || 10)) {
        fighter.state = STATE_IDLE;
        fighter.stateFrame = 0;
        fighter.vx = 0;
        fighter.comboTaken = 0;
      }
      break;
    }
    case STATE_KNOCKDOWN: {
      fighter.vx *= 0.86;
      if (fighter.knockdownFrames !== 9999 && fighter.stateFrame >= (fighter.knockdownFrames || 42)) {
        fighter.state = STATE_IDLE;
        fighter.stateFrame = 0;
        fighter.vx = 0;
        fighter.comboTaken = 0;
        fighter.juggleCount = 0;
      }
      break;
    }
    default:
      break;
  }

  // Gravity and floor.
  if (fighter.airborne || fighter.y < FIELD.groundY) {
    fighter.vy += GRAVITY * STEP;
    fighter.y += fighter.vy * STEP;
    if (fighter.y >= FIELD.groundY) {
      fighter.y = FIELD.groundY;
      fighter.vy = 0;
      fighter.airborne = false;
      if (fighter.state === 'jump') {
        fighter.state = STATE_IDLE;
        fighter.stateFrame = 0;
      }
    }
  }

  // Horizontal motion, clamped to the walls; bodies never pass through each other.
  fighter.x += fighter.vx * STEP;
  const half = fighter.width / 2;
  fighter.x = Math.max(FIELD.wallLeft + half, Math.min(FIELD.wallRight - half, fighter.x));
  const minGap = (fighter.width + opponent.width) / 2 - 6;
  if (!fighter.airborne && !opponent.airborne && Math.abs(fighter.x - opponent.x) < minGap) {
    const push = (minGap - Math.abs(fighter.x - opponent.x)) / 2;
    if (fighter.x < opponent.x) fighter.x -= push;
    else fighter.x += push;
    fighter.x = Math.max(FIELD.wallLeft + half, Math.min(FIELD.wallRight - half, fighter.x));
  }
}
