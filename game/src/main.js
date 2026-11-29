// ASHFALL DUEL — boot and the one loop. Input is read every frame, the match
// advances in fixed 1/60 s steps (several in a slow frame, none in a fast one),
// and the renderer paints what is there. The game moves between four screens:
// title, fight, paused and match over.
//
// ?seed=N fixes the ember drift. ?shot=cover|special|ko|title (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { FIELD, STEP } from './config.js';
import { createRandom } from './random.js';
import { createMatch, PHASE_FIGHT, PHASE_INTRO, PHASE_MATCH_END, PHASE_ROUND_END, PHASE_TITLE, startMatch, stepMatch } from './match.js';
import { ACTION_CONFIRM, ACTION_PAUSE, createTwoPlayerInput } from './input.js';
import { createAudio } from './audio.js';
import { createParticles } from './particles.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const match = createMatch(createRandom(seed));
const renderer = createRenderer(canvas);
const particles = createParticles(match.random);
const audio = createAudio();

function emptySnap() {
  return { held: { direction: 0, crouch: false, jump: false }, presses: [] };
}

function runShot(name) {
  const scene = stageShot(name, match);
  // A few deterministic embers so the staged stage is not bare.
  for (let i = 0; i < 40; i += 1) {
    particles.ambient(1 / 60);
    particles.update(1 / 60);
  }
  // Replay the run's last impact as particles: the live loop's event handler
  // does not run in shot mode, so without this the staged hits would have no
  // spark at all. Only the LAST hit replays — earlier hits in the scripted
  // exchange are history, not this frame. The shockwave ring goes at the
  // wave's CURRENT position, not where it spawned.
  const impacts = scene.impacts || [];
  const hits = impacts.filter((event) => event.type === 'hit');
  const lastHit = hits[hits.length - 1];
  if (lastHit) {
    particles.spark(lastHit.x, lastHit.y, lastHit.heavy ? '#ffb347' : '#ffcf7a', lastHit.heavy);
    // Staged replay only: the spark fires twice so the impact reads as a
    // burst at small sizes. Live play still spawns one spark per hit.
    particles.spark(lastHit.x, lastHit.y, lastHit.heavy ? '#ffb347' : '#ffcf7a', lastHit.heavy);
  }
  const ko = impacts.find((event) => event.type === 'ko');
  if (ko) {
    const loser = ko.winner === 'vesper' ? match.p2 : match.p1;
    particles.koBurst(loser.x, loser.y - 90);
  }
  for (const wave of match.shockwaves) {
    if (wave.active) particles.shockRing(wave.x, FIELD.groundY - 20);
  }
  // Let the replayed burst open up before the frame is painted: without a
  // few update steps the spark rects all sit on the hit point and read as a
  // dot, however many times the spark fires. Staged-replay only — live play
  // updates particles every frame already.
  for (let i = 0; i < 6; i += 1) particles.update(1 / 60);
  let painted = 0;
  function paint() {
    renderer.draw(match, scene.screen, 0, particles);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createTwoPlayerInput();
  let screen = SCREEN_TITLE;
  let accumulator = 0;
  let last = performance.now();
  let trauma = 0;
  let lastAnnounced = '';

  // Screen readers (and anyone watching the page's text) hear the screen changes and each round.
  function announce(message) {
    if (message !== lastAnnounced) {
      lastAnnounced = message;
      status.textContent = message;
    }
  }

  function handleEvents(events) {
    for (const event of events) {
      if (event.type === 'hit') {
        particles.spark(event.x, event.y, event.heavy ? '#ffb347' : '#ffcf7a', event.heavy);
        trauma = Math.min(1, trauma + (event.heavy ? 0.45 : 0.25));
        audio.hitThock(event.heavy);
      } else if (event.type === 'block') {
        particles.guard(event.x, event.y);
        trauma = Math.min(1, trauma + 0.12);
        audio.blockClink();
      } else if (event.type === 'armour') {
        particles.guard(event.x, event.y);
        audio.blockClink();
      } else if (event.type === 'ko') {
        const loser = event.winner === 'vesper' ? match.p2 : match.p1;
        particles.koBurst(loser.x, loser.y - 90);
        trauma = 1;
        audio.koBoom();
      } else if (event.type === 'fight' || event.type === 'timeout') {
        audio.bell();
      } else if (event.type === 'shockwave') {
        particles.shockRing(event.x, event.y - 20);
        audio.specialCast();
      } else if (event.type === 'whiff') {
        audio.whoosh();
      } else if (event.type === 'special') {
        particles.spark(event.x, event.y, '#bcd8ff', true);
        audio.specialCast();
      }
    }
  }

  function startGame() {
    audio.unlock();
    startMatch(match);
    screen = SCREEN_PLAY;
    accumulator = 0;
    announce('Round 1. Vesper versus Cinder.');
  }

  function endToTitle() {
    screen = SCREEN_TITLE;
    match.phase = PHASE_TITLE;
    announce('Ashfall Duel. Press Enter or click to start.');
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions.includes('mute')) audio.setMuted(!audio.muted);
    if (actions.includes(ACTION_CONFIRM)) {
      audio.unlock();
      if (screen === SCREEN_TITLE) startGame();
      else if (screen === SCREEN_OVER) startGame();
      else if (screen === SCREEN_PAUSED) screen = SCREEN_PLAY;
    } else if (actions.includes(ACTION_PAUSE)) {
      if (screen === SCREEN_PLAY) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Playing.');
      }
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      match.frame += 1;
      return;
    }
    const snap = input.snapshot();
    const events = stepMatch(match, snap.p1, snap.p2);
    handleEvents(events);
    if (match.phase === PHASE_MATCH_END && screen !== SCREEN_OVER) {
      screen = SCREEN_OVER;
      announce(`${match.matchWinner ? match.matchWinner.name : 'Draw'} wins the match.`);
    } else if (match.announce.text && match.frame <= match.announce.until) {
      announce(match.announce.text);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    // Trauma decays in real time so a shake never freezes off-centre in hit-stop.
    trauma = Math.max(0, trauma - dt * 1.8);
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      accumulator += dt;
      let guard = 0;
      while (accumulator >= STEP && guard < 5) {
        step();
        accumulator -= STEP;
        guard += 1;
      }
      if (guard >= 5) accumulator = 0;
    } else {
      accumulator = 0;
    }
    particles.ambient(dt);
    particles.update(dt);
    renderer.draw(match, screen, trauma, particles);
  }

  // Leaving the tab pauses a running game rather than letting a round run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });
  canvas.addEventListener('pointerdown', () => {
    audio.unlock();
    if (screen === SCREEN_TITLE || screen === SCREEN_OVER) startGame();
  });

  announce('Ashfall Duel. Press Enter or click to start.');
  requestAnimationFrame(frame);
}

// Headless QA hooks (game-qa): state, a text render and a frame stepper.
window.__GAME__ = {
  match,
  particles,
  get screen() {
    return match.phase;
  },
};
window.render_game_to_text = () => {
  const m = match;
  return [
    `phase=${m.phase} round=${m.round} timer=${Math.ceil(m.timerFrames / 60)}s`,
    `VESPER hp=${m.p1.hp} meter=${Math.round(m.p1.meter)} rounds=${m.p1.roundsWon} state=${m.p1.state} x=${Math.round(m.p1.x)}`,
    `CINDER hp=${m.p2.hp} meter=${Math.round(m.p2.meter)} rounds=${m.p2.roundsWon} state=${m.p2.state} x=${Math.round(m.p2.x)}`,
    `hitstop=${m.hitstop} shockwaves=${m.shockwaves.length}`,
  ].join('\n');
};
window.advanceTime = (frames) => {
  for (let i = 0; i < frames; i += 1) stepMatch(match, emptySnap(), emptySnap());
  renderer.draw(match, SCREEN_PLAY, 0, particles);
};

if (shot) runShot(shot);
else runGame();
