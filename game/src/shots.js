// The screenshot scenes behind ?shot=cover|special|ko|title. Each one plays the
// real rules forward from a staged setup for a fixed scripted duel — the same
// match, combat and render code live play uses — so the frame is what a short
// game really looks like, and the same seed always gives the same frame.
// No randomness after the seed: the scripts are fixed input schedules.

import { FIELD } from './config.js';
import { resetForRound } from './fighters.js';
import { PHASE_FIGHT, PHASE_ROUND_END, PHASE_TITLE, stepMatch } from './match.js';
import { SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const EMPTY_HELD = { direction: 0, crouch: false, jump: false };

function emptySnap() {
  return { held: { ...EMPTY_HELD }, presses: [] };
}

/**
 * Run `match` forward with `script(frame)` returning {p1, p2} snapshots, until
 * `stop(events, frame)` is true or `maxFrames` pass. Returns the events of the
 * last frame plus every impact event the run produced (hit, block, ko,
 * shockwave, special) — the staged shot replays the last impact as particles,
 * since the live loop's event handler does not run in shot mode.
 */
function runScripted(match, script, stop, maxFrames) {
  let events = [];
  const impacts = [];
  for (let frame = 0; frame < maxFrames; frame += 1) {
    const snap = script(frame);
    events = stepMatch(match, snap.p1, snap.p2);
    for (const event of events) {
      if (event.type === 'hit' || event.type === 'block' || event.type === 'ko' || event.type === 'shockwave' || event.type === 'special') {
        impacts.push(event);
      }
    }
    if (stop(events, frame)) return { events, impacts, frame };
  }
  return { events, impacts, frame: maxFrames };
}

/** Stage `match` for the named scene and return the screen to draw over it. */
export function stageShot(name, match) {
  if (name === 'title') {
    match.phase = PHASE_TITLE;
    resetForRound(match.p1);
    resetForRound(match.p2);
    match.announce = { text: '', sub: '', until: 0 };
    return { screen: SCREEN_TITLE };
  }

  if (name === 'cover') {
    // Mid-fight: Vesper's Chain Lash connecting. Start the duel already close,
    // with the health and meter the plan calls for, then play the exchange.
    resetForRound(match.p1);
    resetForRound(match.p2);
    match.p1.hp = 78;
    match.p2.hp = 68;
    match.p1.meter = 35;
    match.p2.meter = 30;
    match.timerFrames = Math.round(48.5 * 60);
    match.phase = PHASE_FIGHT;
    match.phaseFrame = 0;
    match.announce = { text: '', sub: '', until: 0 };
    const script = (frame) => {
      const p1 = emptySnap();
      const p2 = emptySnap();
      if (frame < 56) {
        p1.held.direction = 1;
        p2.held.direction = -1;
      }
      if (frame === 56) p1.presses.push('jab');
      if (frame === 72) p2.presses.push('jab');
      if (frame === 90) p1.presses.push('heavy');
      return { p1, p2 };
    };
    // Stop the moment the Lash lands Cinder at 55 HP, then one frame more so
    // the spark is at its freshest.
    let extra = -1;
    const run = runScripted(match, script, (events, frame) => {
      if (match.p2.hp <= 55) {
        if (extra < 0) extra = frame + 1;
        return frame >= extra;
      }
      return false;
    }, 300);
    return { screen: SCREEN_PLAY, impacts: run.impacts };
  }

  if (name === 'special') {
    // Cinder's Forge Burst: hammer down, ember shockwave travelling, Vesper
    // jumping clean over it. Cinder's meter is spent, Vesper's nearly full.
    // The fighters were repositioned by hand, so face them at each other:
    // Cinder's default facing is away from Vesper at this mark.
    resetForRound(match.p1);
    resetForRound(match.p2);
    match.p1.x = 800;
    match.p2.x = 500;
    match.p2.facing = 1;
    match.p1.hp = 80;
    match.p2.hp = 85;
    match.p1.meter = 85;
    match.p2.meter = 100;
    match.timerFrames = Math.round(35.5 * 60);
    match.phase = PHASE_FIGHT;
    match.phaseFrame = 0;
    match.announce = { text: '', sub: '', until: 0 };
    const script = (frame) => {
      const p1 = emptySnap();
      const p2 = emptySnap();
      if (frame === 0) p2.presses.push('special');
      if (frame === 36) p1.presses.push('jump');
      return { p1, p2 };
    };
    // Frame 42: the shockwave is under Vesper's feet and Vesper is just
    // clearing it. Vesper stays at x=800: probed live, moving him to 700
    // gets him clipped at frame 23 (wave spawns frame 14 at 7 px/frame, in
    // range of 700 by frame 23) before any jump at 30+ can leave the ground.
    const run = runScripted(match, script, (events, frame) => frame >= 42, 120);
    return { screen: SCREEN_PLAY, impacts: run.impacts };
  }

  if (name === 'ko') {
    // Round end: Vesper takes round 1 with a Lash while low on health. The
    // K.O. banner is up, Cinder is down, the pips read 1–0.
    resetForRound(match.p1);
    resetForRound(match.p2);
    match.p1.x = 520;
    match.p2.x = 720;
    match.p1.hp = 28;
    match.p2.hp = 8;
    match.p1.meter = 60;
    match.p2.meter = 55;
    match.timerFrames = 24 * 60;
    match.phase = PHASE_FIGHT;
    match.phaseFrame = 0;
    match.announce = { text: '', sub: '', until: 0 };
    const script = (frame) => {
      const p1 = emptySnap();
      const p2 = emptySnap();
      if (frame < 30) {
        p1.held.direction = 1;
        p2.held.direction = -1;
      }
      if (frame === 32) p1.presses.push('jab');
      if (frame === 48) p1.presses.push('heavy');
      return { p1, p2 };
    };
    // Stop three frames into the KO freeze: banner up, loser down, pips set.
    let extra = -1;
    const run = runScripted(match, script, (events, frame) => {
      if (match.phase === PHASE_ROUND_END) {
        if (extra < 0) extra = frame + 3;
        return frame >= extra;
      }
      return false;
    }, 300);
    return { screen: SCREEN_PLAY, impacts: run.impacts };
  }

  // Any other name stages the title.
  match.phase = PHASE_TITLE;
  resetForRound(match.p1);
  resetForRound(match.p2);
  return { screen: SCREEN_TITLE };
}
