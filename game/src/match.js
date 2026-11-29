// The match: rounds, timer, meter, KO and timeout, win pips, the phase machine
// (title → intro → fight → round end → match end) and the two shockwave
// projectiles Forge Burst sends along the floor. It steps in fixed 1/60 s
// frames and returns the events the frame produced; it never draws or sounds.
//
// Input arrives as two snapshots {held, presses} per step. Presses feed an
// 8-frame buffer owned here: the buffer only ages while the simulation steps,
// so a press made during hit-stop is still live when the freeze ends (R2).

import {
  FIELD, INPUT_BUFFER_FRAMES, MAX_HP, ROUND_TIME_SECONDS, ROUNDS_TO_WIN,
  SHOCKWAVE, STEP,
} from './config.js';
import {
  STATE_HITSTUN, STATE_IDLE, STATE_KO, STATE_KNOCKDOWN, STATE_VICTORY,
  canAct, createFighter, resetForRound,
} from './fighters.js';
import { cancelMove, startMove, stepFighter } from './combat.js';

export const PHASE_TITLE = 'title';
export const PHASE_INTRO = 'intro';
export const PHASE_FIGHT = 'fight';
export const PHASE_ROUND_END = 'roundEnd';
export const PHASE_MATCH_END = 'matchEnd';

const INTRO_ROUND_FRAMES = 60;
const INTRO_READY_FRAMES = 30;
const INTRO_FIGHT_FRAMES = 30;
const KO_FREEZE_FRAMES = 18;
const KO_SLOW_FRAMES = 36;
const ROUND_END_HOLD_FRAMES = 70;

export function createMatch(random) {
  const match = {
    random,
    phase: PHASE_TITLE,
    phaseFrame: 0,
    round: 1,
    timerFrames: ROUND_TIME_SECONDS * 60,
    hitstop: 0,
    koSlowLeft: 0,
    koSlowTick: 0,
    p1: createFighter('vesper', -1),
    p2: createFighter('cinder', 1),
    shockwaves: [],
    announce: { text: '', sub: '', until: 0 },
    frame: 0,
    buffer: { p1: [], p2: [] },
    roundWinner: null,
    matchWinner: null,
    drawRound: false,
  };
  return match;
}

function setAnnounce(match, text, sub, frames) {
  match.announce = { text, sub, until: match.frame + frames };
}

/** Start a fresh match from the title screen (rematch). */
export function startMatch(match) {
  match.round = 1;
  match.p1.roundsWon = 0;
  match.p2.roundsWon = 0;
  match.matchWinner = null;
  match.drawRound = false;
  beginRound(match);
}

/** Set up one round: fighters back on their marks, timer full, intro playing. */
export function beginRound(match) {
  resetForRound(match.p1);
  resetForRound(match.p2);
  match.timerFrames = ROUND_TIME_SECONDS * 60;
  match.hitstop = 0;
  match.koSlowLeft = 0;
  match.shockwaves = [];
  match.roundWinner = null;
  match.phase = PHASE_INTRO;
  match.phaseFrame = 0;
  setAnnounce(match, `ROUND ${match.round}`, '', INTRO_ROUND_FRAMES);
}

function pushBuffer(match, player, presses) {
  for (const action of presses) {
    match.buffer[player].push({ action, ttl: INPUT_BUFFER_FRAMES });
  }
}

function ageBuffer(match, player, fighter) {
  // The buffer ages only while the fighter has control. During hitstun,
  // blockstun, knockdown or KO the player cannot act, so a press made then
  // waits for the fighter to recover instead of expiring mid-stun — the input
  // that is pressed during a freeze or a stun comes out on the first frame
  // after (R2). During an attack the buffer ages normally, so a move pressed
  // at the start of a long recovery cannot fire thirty frames later.
  if (fighter.state === 'hitstun' || fighter.state === 'blockstun' || fighter.state === 'knockdown' || fighter.state === 'ko') return;
  const kept = [];
  for (const entry of match.buffer[player]) {
    entry.ttl -= 1;
    if (entry.ttl > 0) kept.push(entry);
  }
  match.buffer[player] = kept;
}

/** Take the oldest buffered action of one kind, if any. */
function takeBuffered(match, player, wanted) {
  const queue = match.buffer[player];
  for (let i = 0; i < queue.length; i += 1) {
    if (wanted.includes(queue[i].action)) {
      return queue.splice(i, 1)[0].action;
    }
  }
  return null;
}

function drainAttacks(match, player, fighter, opponent, held, events) {
  if (!canAct(fighter)) return;
  const action = takeBuffered(match, player, ['jab', 'heavy', 'low', 'special']);
  if (action) {
    // Crouch + heavy is the low move: Vesper's Low Sweep, Cinder's Shoulder
    // Charge. No key ever produces 'low' directly — the crouch state decides.
    const moveId = action === 'heavy' && held.crouch ? 'low' : action;
    if (startMove(fighter, moveId) && (moveId === 'heavy' || moveId === 'special')) {
      events.push({ type: 'whiff' });
    }
  }
}

function updateShockwaves(match, events) {
  for (const wave of match.shockwaves) {
    if (!wave.active) continue;
    wave.x += wave.dir * SHOCKWAVE.speed * STEP;
    if (wave.x < FIELD.wallLeft || wave.x > FIELD.wallRight) {
      wave.active = false;
      continue;
    }
    for (const defender of [match.p1, match.p2]) {
      if (defender === wave.owner || defender.hp === 0) continue;
      if (wave.hit.has(defender.kind)) continue;
      // The shockwave travels along the floor: a jumping defender clears it.
      if (defender.airborne || defender.y < FIELD.groundY - 4) continue;
      const half = defender.width / 2;
      if (Math.abs(wave.x - defender.x) < SHOCKWAVE.width / 2 + half) {
        wave.hit.add(defender.kind);
        if (defender.blocking) {
          defender.hp = Math.max(1, defender.hp - 2);
          defender.state = 'blockstun';
          defender.stateFrame = 0;
          defender.blockstunFrames = 12;
          events.push({ type: 'block', x: wave.x, y: defender.y - 40 });
        } else {
          defender.hp = Math.max(0, defender.hp - SHOCKWAVE.damage);
          defender.comboTaken += 1;
          defender.state = STATE_HITSTUN;
          defender.stateFrame = 0;
          defender.hitstunFrames = 16;
          defender.vx = wave.dir * 300;
          defender.stretchT = 8;
          match.hitstop = Math.max(match.hitstop, 8);
          events.push({ type: 'hit', x: wave.x, y: defender.y - 40, heavy: true, damage: SHOCKWAVE.damage });
        }
      }
    }
  }
  match.shockwaves = match.shockwaves.filter((w) => w.active);
}

/** A Forge Burst leaves its hammer on the ground for a beat, then the wave goes out. */
export function spawnShockwave(match, owner) {
  match.shockwaves.push({
    x: owner.x + owner.facing * 70,
    dir: owner.facing,
    owner,
    active: true,
    hit: new Set(),
  });
}

/**
 * Step the match one fixed frame. `p1` and `p2` are {held, presses} snapshots.
 * Returns the events this frame produced (hit, block, ko, round, ...).
 */
export function stepMatch(match, p1, p2) {
  match.frame += 1;
  const events = [];

  if (match.phase === PHASE_TITLE || match.phase === PHASE_MATCH_END) {
    return events;
  }

  if (match.phase === PHASE_INTRO) {
    match.phaseFrame += 1;
    const total = INTRO_ROUND_FRAMES + INTRO_READY_FRAMES + INTRO_FIGHT_FRAMES;
    if (match.phaseFrame === INTRO_ROUND_FRAMES) setAnnounce(match, 'READY', '', INTRO_READY_FRAMES);
    if (match.phaseFrame === INTRO_ROUND_FRAMES + INTRO_READY_FRAMES) {
      setAnnounce(match, 'FIGHT!', '', INTRO_FIGHT_FRAMES);
      events.push({ type: 'fight' });
    }
    if (match.phaseFrame >= total) {
      match.phase = PHASE_FIGHT;
      match.phaseFrame = 0;
    }
    return events;
  }

  if (match.phase === PHASE_ROUND_END) {
    match.phaseFrame += 1;
    if (match.phaseFrame <= KO_FREEZE_FRAMES) {
      // Full freeze: the K.O. lands and nothing moves.
      return events;
    }
    if (match.koSlowLeft > 0) {
      // Slow motion: the simulation advances one frame in three.
      match.koSlowTick += 1;
      if (match.koSlowTick % 3 !== 0) return events;
      match.koSlowLeft -= 1;
      stepFighter(match.p1, match.p2, { direction: 0, crouch: false, jump: false }, match, events);
      stepFighter(match.p2, match.p1, { direction: 0, crouch: false, jump: false }, match, events);
      return events;
    }
    if (match.phaseFrame >= KO_FREEZE_FRAMES + KO_SLOW_FRAMES + ROUND_END_HOLD_FRAMES) {
      if (match.drawRound) {
        match.drawRound = false;
        beginRound(match);
      } else if (match.matchWinner) {
        match.phase = PHASE_MATCH_END;
        match.phaseFrame = 0;
        setAnnounce(match, `${match.matchWinner.name} WINS`, 'Press Enter for a rematch', 99999);
        events.push({ type: 'matchEnd', winner: match.matchWinner.kind });
      } else {
        match.round += 1;
        beginRound(match);
      }
    }
    return events;
  }

  // PHASE_FIGHT
  pushBuffer(match, 'p1', p1.presses);
  pushBuffer(match, 'p2', p2.presses);

  // Hit-stop freezes both fighters symmetrically, and the buffers with them:
  // a press made during the freeze is recorded above and does not age, so it
  // is still live when the freeze ends. Never freeze input.
  if (match.hitstop > 0) {
    match.hitstop -= 1;
    return events;
  }

  ageBuffer(match, 'p1', match.p1);
  ageBuffer(match, 'p2', match.p2);

  // Jump is a buffered press too: consume it the moment the fighter can jump.
  for (const [player, fighter, snap] of [['p1', match.p1, p1], ['p2', match.p2, p2]]) {
    if (canAct(fighter) && !fighter.airborne) {
      const jump = takeBuffered(match, player, ['jump']);
      if (jump) snap.held.jump = true;
    }
    const dash = takeBuffered(match, player, ['dash']);
    if (dash) snap.held.dash = true;
    drainAttacks(match, player, fighter, fighter === match.p1 ? match.p2 : match.p1, snap.held, events);
  }

  // A special that just started spawns its effect at the end of startup.
  for (const fighter of [match.p1, match.p2]) {
    if (fighter.moveId === 'special' && fighter.moveFrame === fighter.move.startup && !fighter.specialSpawned) {
      fighter.specialSpawned = true;
      if (fighter.kind === 'cinder') {
        spawnShockwave(match, fighter);
        events.push({ type: 'shockwave', x: fighter.x + fighter.facing * 70, y: FIELD.groundY });
      } else {
        events.push({ type: 'special', x: fighter.x + fighter.facing * 120, y: fighter.y - 110 });
      }
    }
    if (fighter.moveId !== 'special') fighter.specialSpawned = false;
  }

  stepFighter(match.p1, match.p2, p1.held, match, events);
  stepFighter(match.p2, match.p1, p2.held, match, events);
  updateShockwaves(match, events);

  // Timer ticks during the fight only.
  if (match.timerFrames > 0) match.timerFrames -= 1;

  // Round end: KO or timeout.
  const loser = match.p1.hp === 0 ? match.p1 : match.p2.hp === 0 ? match.p2 : null;
  if (loser) {
    const winner = loser === match.p1 ? match.p2 : match.p1;
    endRound(match, winner, loser, events, 'ko');
  } else if (match.timerFrames === 0) {
    if (match.p1.hp === match.p2.hp) {
      match.drawRound = true;
      match.roundWinner = null;
      match.phase = PHASE_ROUND_END;
      match.phaseFrame = 0;
      match.koSlowLeft = KO_SLOW_FRAMES;
      setAnnounce(match, 'TIME UP', 'DRAW — round replayed', 99999);
      events.push({ type: 'timeout', draw: true });
    } else {
      const winner = match.p1.hp > match.p2.hp ? match.p1 : match.p2;
      const other = winner === match.p1 ? match.p2 : match.p1;
      endRound(match, winner, other, events, 'timeout');
    }
  }
  return events;
}

function endRound(match, winner, loser, events, how) {
  match.roundWinner = winner;
  winner.roundsWon += 1;
  cancelMove(winner);
  cancelMove(loser);
  loser.state = STATE_KO;
  loser.stateFrame = 0;
  loser.pose = 'down';
  winner.state = STATE_VICTORY;
  winner.stateFrame = 0;
  winner.pose = 'victory';
  winner.vx = 0;
  loser.vx = 0;
  match.hitstop = 0;
  match.koSlowLeft = KO_SLOW_FRAMES;
  match.koSlowTick = 0;
  match.phase = PHASE_ROUND_END;
  match.phaseFrame = 0;
  if (how === 'ko') {
    setAnnounce(match, 'K.O.', '', 99999);
    events.push({ type: 'ko', winner: winner.kind });
  } else {
    setAnnounce(match, 'TIME UP', `${winner.name} takes the round`, 99999);
    events.push({ type: 'timeout', winner: winner.kind });
  }
  if (winner.roundsWon >= ROUNDS_TO_WIN) match.matchWinner = winner;
}

/** Seconds left on the clock, whole seconds, for the HUD. */
export function timerSeconds(match) {
  return Math.max(0, Math.ceil(match.timerFrames / 60));
}
