// Shell: input, the frame loop, menus and the screenshot poses.
// The match rules live in engine.js; this file only feeds it intent.
import { Match, W, H, PITCH, CENTER } from './engine.js';
import { Renderer } from './render.js';
import { MatchAudio } from './audio.js';
import { DIFFICULTIES, MATCH_LENGTHS } from './teams.js';
import { makeRng, clamp } from './rng.js';

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 7);
const shot = params.get('shot');
const rng = makeRng(seed);
const audio = new MatchAudio();
const canvas = document.getElementById('game');
const renderer = new Renderer(canvas, makeRng(seed + 1000));

const ui = {
  screen: 'menu',
  menuRow: 0,
  difficultyIndex: 1,
  lengthIndex: 1,
  paused: false,
  muted: false,
  get difficulty() { return DIFFICULTIES[this.difficultyIndex]; },
  get length() { return MATCH_LENGTHS[this.lengthIndex]; },
};

const match = new Match(rng, audio, {
  difficulty: ui.difficulty,
  seconds: ui.length.seconds,
});

// ---- input state -----------------------------------------------------------
const keys = new Set();
const pressed = new Set();
const mouse = { x: CENTER.x, y: CENTER.y, left: false, right: false, leftPressed: false, rightReleased: false };

addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (!keys.has(e.code)) pressed.add(e.code);
  keys.add(e.code);
  audio.unlock();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); mouse.left = mouse.right = false; });

function canvasPoint(e) {
  const r = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - r.left) * (W / r.width),
    y: (e.clientY - r.top) * (H / r.height),
  };
}
canvas.addEventListener('mousemove', (e) => Object.assign(mouse, canvasPoint(e)));
canvas.addEventListener('mousedown', (e) => {
  audio.unlock();
  Object.assign(mouse, canvasPoint(e));
  if (e.button === 0) { mouse.left = true; mouse.leftPressed = true; }
  if (e.button === 2) mouse.right = true;
});
addEventListener('mouseup', (e) => {
  if (e.button === 0) mouse.left = false;
  if (e.button === 2) { mouse.right = false; mouse.rightReleased = true; }
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

function fitCanvas() {
  const scale = Math.min(innerWidth / W, innerHeight / H) * 0.985;
  canvas.style.width = `${Math.floor(W * scale)}px`;
  canvas.style.height = `${Math.floor(H * scale)}px`;
}
addEventListener('resize', fitCanvas);
fitCanvas();

// ---- flow ------------------------------------------------------------------
function startMatch() {
  match.difficulty = ui.difficulty;
  match.totalSeconds = ui.length.seconds;
  match.halfSeconds = ui.length.seconds / 2;
  match.resetMatch();
  ui.screen = 'match';
  ui.paused = false;
  drainEvents();
}

function toMenu() {
  ui.screen = 'menu';
  ui.paused = false;
  match.resetMatch();
  drainEvents();
}

function drainEvents() {
  for (const ev of match.events.splice(0)) {
    if (ev.type === 'commentary') renderer.setCommentary(ev.text);
    if (ev.type === 'goal') renderer.confetti(ev.team);
  }
}

function readInput() {
  const left = keys.has('KeyA') || keys.has('ArrowLeft');
  const right = keys.has('KeyD') || keys.has('ArrowRight');
  const up = keys.has('KeyW') || keys.has('ArrowUp');
  const down = keys.has('KeyS') || keys.has('ArrowDown');
  const shootKey = keys.has('KeyK') || keys.has('KeyX');
  const shootReleasedKey = !shootKey && readInput.wasShootKey;
  readInput.wasShootKey = shootKey;
  const input = {
    moveX: (right ? 1 : 0) - (left ? 1 : 0),
    moveY: (down ? 1 : 0) - (up ? 1 : 0),
    sprint: keys.has('ShiftLeft') || keys.has('ShiftRight'),
    passPressed: pressed.has('KeyJ') || pressed.has('KeyZ') || mouse.leftPressed,
    throughPressed: pressed.has('KeyL') || pressed.has('KeyC'),
    tacklePressed: pressed.has('KeyJ') || pressed.has('KeyZ'),
    slidePressed: pressed.has('KeyK') || pressed.has('KeyX'),
    switchPressed: pressed.has('Space'),
    shootHeld: shootKey || mouse.right,
    shootReleased: shootReleasedKey || mouse.rightReleased,
    aim: (mouse.leftPressed || mouse.right || mouse.rightReleased)
      ? { x: mouse.x, y: mouse.y }
      : null,
  };
  return input;
}

function handleShellKeys() {
  if (pressed.has('KeyM')) ui.muted = audio.toggleMute();
  if (ui.screen === 'menu') {
    if (pressed.has('ArrowUp') || pressed.has('KeyW')) ui.menuRow = (ui.menuRow + 1) % 2;
    if (pressed.has('ArrowDown') || pressed.has('KeyS')) ui.menuRow = (ui.menuRow + 1) % 2;
    const delta = (pressed.has('ArrowRight') || pressed.has('KeyD') ? 1 : 0)
      - (pressed.has('ArrowLeft') || pressed.has('KeyA') ? 1 : 0);
    if (delta) {
      if (ui.menuRow === 0) ui.difficultyIndex = clamp(ui.difficultyIndex + delta, 0, DIFFICULTIES.length - 1);
      else ui.lengthIndex = clamp(ui.lengthIndex + delta, 0, MATCH_LENGTHS.length - 1);
    }
    if (pressed.has('Enter') || mouse.leftPressed) startMatch();
    return;
  }
  if (pressed.has('KeyP')) ui.paused = !ui.paused;
  if (pressed.has('Escape')) toMenu();
  if (ui.paused && pressed.has('KeyR')) startMatch();
  if (match.state === 'fulltime' && pressed.has('Enter')) startMatch();
  if (match.state === 'halftime' && pressed.has('Enter')) match.resumeSecondHalf();
}

// ---- screenshot poses --------------------------------------------------------
// ?shot=start|play|end freezes a composed scene so the entry's screenshots
// are real renders of this code in its three telling moments.
function poseShot(kind) {
  ui.screen = kind === 'start' ? 'menu' : 'match';
  match.events.length = 0; // drop the welcome line; each pose sets its own
  if (kind === 'start') return;
  const [aurora, northgate] = match.teams;
  if (kind === 'play') {
    aurora.score = 2; northgate.score = 1;
    aurora.scorers = [{ name: 'Brandt', minute: 18 }, { name: 'Delacroix', minute: 41 }];
    northgate.scorers = [{ name: 'Kane', minute: 29 }];
    match.half = 2;
    aurora.dir = -1; northgate.dir = 1; // ends changed; Aurora attack left
    match.elapsed = match.halfSeconds * (18 / 45); // 63rd minute
    match.state = 'play';
    match.banner = null;
    // Pose an Aurora attack breaking toward the left goal.
    const place = (team, spots) => {
      team.players.forEach((p, i) => {
        const home = match.homeOf(p);
        const s = spots[i];
        p.x = s ? s[0] : home.x;
        p.y = s ? s[1] : home.y;
        p.vx = 0; p.vy = 0;
        p.heading = team.dir > 0 ? 0 : Math.PI;
      });
    };
    place(aurora, [
      [PITCH.x + PITCH.w - 42, CENTER.y],            // Voss
      [880, 210], [920, 330], [915, 470], [865, 585], // back four
      [640, 150], [700, 320], [430, 300], [610, 560], // midfield; Delacroix on the ball
      [300, 250], [355, 445],                          // Brandt, Solano
    ]);
    place(northgate, [
      [PITCH.x + 40, CENTER.y + 18],                   // Ashworth, set
      [300, 170], [265, 315], [280, 455], [330, 600],
      [520, 360], [575, 235], [560, 500],
      [790, 180], [830, 375], [775, 565],
    ]);
    const carrier = aurora.players[7]; // Delacroix
    carrier.heading = Math.PI + 0.35;
    match.ball.owner = carrier;
    match.ball.lastTouch = aurora;
    match.ball.x = carrier.x - 20;
    match.ball.y = carrier.y + 7;
    match.controlled = carrier;
    aurora.possession = 310; northgate.possession = 240;
    renderer.setCommentary('Delacroix drives at the heart of Northgate — the crowd senses a third!');
  }
  if (kind === 'end') {
    aurora.score = 3; northgate.score = 2;
    aurora.scorers = [
      { name: 'Brandt', minute: 18 }, { name: 'Delacroix', minute: 41 }, { name: 'Solano', minute: 78 },
    ];
    northgate.scorers = [{ name: 'Kane', minute: 29 }, { name: 'Diallo', minute: 66 }];
    aurora.shots = 11; aurora.onTarget = 6; aurora.passes = 148; aurora.passesDone = 121;
    northgate.shots = 9; northgate.onTarget = 4; northgate.passes = 132; northgate.passesDone = 104;
    aurora.possession = 330; northgate.possession = 270;
    match.half = 2;
    match.elapsed = match.halfSeconds;
    match.state = 'fulltime';
    match.banner = null;
    renderer.setCommentary('Full-time: Aurora edge a five-goal thriller under the floodlights.');
  }
}
if (shot) poseShot(shot);

// ---- loop --------------------------------------------------------------------
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - last) / 1000, 0, 1 / 30);
  last = now;

  if (!shot) {
    handleShellKeys();
    if (ui.screen === 'match' && !ui.paused) {
      const input = readInput();
      let remaining = dt;
      while (remaining > 0) {
        const step = Math.min(remaining, 1 / 60);
        match.update(step, input);
        remaining -= step;
        // Edge-triggered actions fire once, on the first sub-step.
        input.passPressed = input.throughPressed = input.tacklePressed = false;
        input.slidePressed = input.switchPressed = input.shootReleased = false;
      }
      if (match.state === 'halftime' && match.stateTime > 3.6) match.resumeSecondHalf();
      drainEvents();
    }
  }
  audio.update(dt);
  renderer.draw(match, ui, dt);
  pressed.clear();
  mouse.leftPressed = false;
  mouse.rightReleased = false;
}
requestAnimationFrame(frame);
