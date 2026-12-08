// The match itself: state, physics, team AI, restarts and the clock.
// Rendering and input live elsewhere; the engine only advances the game and
// reports what happened through an event queue the shell turns into sound,
// banners and commentary.
import { clamp, lerp, dist, angleTo, turnToward } from './rng.js';
import { AURORA, NORTHGATE } from './teams.js';

export const W = 1280, H = 720;
export const PITCH = { x: 86, y: 84, w: 1108, h: 552 };
export const GOAL = { mouth: 118, depth: 30 };
export const CENTER = { x: PITCH.x + PITCH.w / 2, y: PITCH.y + PITCH.h / 2 };

const PLAYER_R = 11;
const BALL_R = 6;
const BASE_SPEED = 196;          // px/s for a pace-1.0 player at full run
const BALL_FRICTION = 0.62;      // velocity kept per second on grass
const CONTROL_DIST = 17;         // how far ahead a dribbler keeps the ball

export class Match {
  constructor(rng, audio, options) {
    this.rng = rng;
    this.audio = audio;
    this.difficulty = options.difficulty;
    this.totalSeconds = options.seconds;
    this.halfSeconds = options.seconds / 2;
    this.events = [];
    this.teams = [this.makeTeam(AURORA, 0), this.makeTeam(NORTHGATE, 1)];
    this.userTeam = this.teams[0];
    this.resetMatch();
  }

  makeTeam(def, index) {
    const team = {
      def, index, score: 0, dir: index === 0 ? 1 : -1, // +1 attacks right
      shots: 0, onTarget: 0, possession: 0, passes: 0, passesDone: 0,
      scorers: [], players: [],
    };
    team.players = def.players.map((p, i) => ({
      team, def: p, index: i, role: p.role,
      x: 0, y: 0, vx: 0, vy: 0, heading: team.dir > 0 ? 0 : Math.PI,
      homeX: 0, homeY: 0, stun: 0, dive: 0, diveDir: 0, think: this.rng.range(0, 0.4),
      decide: 0, runPhase: this.rng.range(0, Math.PI * 2), celebrate: 0,
    }));
    return team;
  }

  resetMatch() {
    for (const t of this.teams) {
      t.score = 0; t.shots = 0; t.onTarget = 0; t.possession = 0;
      t.passes = 0; t.passesDone = 0; t.scorers = [];
      t.dir = t.index === 0 ? 1 : -1;
    }
    this.half = 1;
    this.elapsed = 0;            // real seconds played in this half
    this.state = 'kickoff';
    this.stateTime = 0;
    this.banner = null;
    this.ball = { x: CENTER.x, y: CENTER.y, vx: 0, vy: 0, owner: null, lastTouch: null, spin: 0, height: 0 };
    this.controlled = null;
    this.charge = 0;
    this.lastScorer = null;
    this.setupKickoff(this.teams[0]);
    this.say('Welcome to the Golden Hour. Aurora in crimson, Northgate in navy.');
  }

  // ---- geometry helpers -------------------------------------------------
  goalX(team) { return team.dir > 0 ? PITCH.x + PITCH.w : PITCH.x; }        // goal a team attacks
  ownGoalX(team) { return team.dir > 0 ? PITCH.x : PITCH.x + PITCH.w; }
  homeOf(player) {
    const { x, y } = player.def;
    const fx = player.team.dir > 0 ? x : 1 - x;
    return { x: PITCH.x + fx * PITCH.w, y: PITCH.y + y * PITCH.h };
  }
  minute() {
    const base = this.half === 1 ? 0 : 45;
    return Math.min(90, Math.floor(base + (this.elapsed / this.halfSeconds) * 45));
  }
  clockText() {
    const m = this.minute();
    const sec = Math.floor(((this.elapsed / this.halfSeconds) * 45 % 1) * 60);
    return `${m}:${String(sec).padStart(2, '0')}`;
  }

  say(text) { this.events.push({ type: 'commentary', text }); }
  emit(type, data = {}) { this.events.push({ type, ...data }); }

  // ---- set pieces --------------------------------------------------------
  placeTeams(kickoffTeam) {
    for (const team of this.teams) {
      for (const p of team.players) {
        const home = this.homeOf(p);
        p.x = home.x; p.y = home.y; p.vx = 0; p.vy = 0;
        p.heading = team.dir > 0 ? 0 : Math.PI;
        p.stun = 0; p.dive = 0; p.celebrate = 0;
        // Keep everyone in their own half for a kickoff.
        if (team.dir > 0) p.x = Math.min(p.x, CENTER.x - 26);
        else p.x = Math.max(p.x, CENTER.x + 26);
      }
    }
    // Two forwards of the kicking team stand over the ball.
    const fw = kickoffTeam.players.filter(p => p.role === 'FW');
    fw[0].x = CENTER.x - kickoffTeam.dir * 16; fw[0].y = CENTER.y - 14;
    if (fw[1]) { fw[1].x = CENTER.x - kickoffTeam.dir * 30; fw[1].y = CENTER.y + 30; }
    this.ball.x = CENTER.x; this.ball.y = CENTER.y;
    this.ball.vx = 0; this.ball.vy = 0;
    this.ball.owner = fw[0];
    this.ball.lastTouch = kickoffTeam;
    this.pickControlled();
  }

  setupKickoff(team) {
    this.placeTeams(team);
    this.state = 'kickoff';
    this.stateTime = 0;
    this.banner = {
      title: this.half === 1 && this.elapsed === 0 ? 'KICK OFF' : 'KICK OFF',
      sub: `${this.teams[0].def.name}  ${this.teams[0].score} – ${this.teams[1].score}  ${this.teams[1].def.name}`,
      t: 0, dur: 1.6,
    };
  }

  setupRestart(kind, team, x, y) {
    // Streamlined restarts: ball placed, nearest taker walks to it, both
    // teams re-shape, then play resumes with the taker in possession.
    this.ball.x = clamp(x, PITCH.x + 8, PITCH.x + PITCH.w - 8);
    this.ball.y = clamp(y, PITCH.y + 8, PITCH.y + PITCH.h - 8);
    this.ball.vx = 0; this.ball.vy = 0;
    let taker = null, best = 1e9;
    for (const p of team.players) {
      if (p.role === 'GK' && kind !== 'goalkick') continue;
      const d = dist(p.x, p.y, this.ball.x, this.ball.y);
      if (d < best) { best = d; taker = p; }
    }
    if (kind === 'goalkick') taker = team.players[0];
    taker.x = this.ball.x - team.dir * 14;
    taker.y = this.ball.y;
    taker.heading = team.dir > 0 ? 0 : Math.PI;
    this.ball.owner = taker;
    this.ball.lastTouch = team;
    for (const t of this.teams) {
      for (const p of t.players) {
        if (p === taker) continue;
        const home = this.homeOf(p);
        // Drift halfway home so the shape reads clearly after a restart.
        p.x = lerp(p.x, home.x, 0.55);
        p.y = lerp(p.y, home.y, 0.55);
        p.vx = 0; p.vy = 0;
      }
    }
    const label = { throw: 'THROW-IN', corner: 'CORNER', goalkick: 'GOAL KICK' }[kind];
    this.banner = { title: label, sub: team.def.name, t: 0, dur: 1.15 };
    this.state = 'restart';
    this.stateTime = 0;
    this.pickControlled();
    this.audio.whistle(1);
  }

  // ---- control -----------------------------------------------------------
  pickControlled() {
    const mine = this.userTeam.players.filter(p => p.role !== 'GK');
    if (this.ball.owner && this.ball.owner.team === this.userTeam) {
      this.controlled = this.ball.owner.role === 'GK' ? this.nearest(mine, this.ball) : this.ball.owner;
      return;
    }
    this.controlled = this.nearest(mine, this.ball);
  }
  nearest(players, point) {
    let best = null, bd = 1e9;
    for (const p of players) {
      const d = dist(p.x, p.y, point.x, point.y);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  switchControlled() {
    const mine = this.userTeam.players
      .filter(p => p.role !== 'GK' && p !== this.controlled)
      .sort((a, b) => dist(a.x, a.y, this.ball.x, this.ball.y) - dist(b.x, b.y, this.ball.x, this.ball.y));
    if (mine[0]) this.controlled = mine[0];
  }

  // ---- kicking -----------------------------------------------------------
  kickBall(player, tx, ty, speed, loft = 0) {
    const a = angleTo(player.x, player.y, tx, ty);
    this.ball.owner = null;
    this.ball.x = player.x + Math.cos(a) * (PLAYER_R + BALL_R);
    this.ball.y = player.y + Math.sin(a) * (PLAYER_R + BALL_R);
    this.ball.vx = Math.cos(a) * speed;
    this.ball.vy = Math.sin(a) * speed;
    this.ball.height = loft;
    this.ball.lastTouch = player.team;
    this.ball.gkBeaten = null;
    this.ball.spin = this.rng.range(-6, 6);
    player.heading = a;
    this.audio.kick(clamp(speed / 900, 0.15, 1));
  }

  passTo(player, target, through = false) {
    const lead = through ? 0.55 : 0.22;
    const tx = target.x + target.vx * lead + (through ? player.team.dir * 46 : 0);
    const ty = target.y + target.vy * lead;
    const d = dist(player.x, player.y, tx, ty);
    const speed = clamp(300 + d * 1.55, 330, 780);
    player.team.passes++;
    this.ball.intended = target;
    this.kickBall(player, tx, ty, speed);
    this.emit('pass', { team: player.team });
  }

  shoot(player, aimY, power) {
    const gx = this.goalX(player.team);
    const skill = player.def.skill;
    const distGoal = dist(player.x, player.y, gx, CENTER.y);
    const err = (1 - skill) * 60 + power * power * 64 + Math.max(0, distGoal - 170) * 0.1;
    const ty = aimY + this.rng.range(-err, err);
    const speed = 540 + power * 440;
    player.team.shots++;
    this.ball.shotBy = player;
    this.ball.shotDist = distGoal;
    this.ball.onTarget = Math.abs(ty - CENTER.y) < GOAL.mouth / 2;
    if (this.ball.onTarget) player.team.onTarget++;
    this.kickBall(player, gx, ty, speed, power * 0.7);
    this.emit('shot', { player });
    if (dist(player.x, player.y, gx, CENTER.y) > 330) this.say(`${player.def.name} lets fly from distance!`);
    else this.say(`${player.def.name} shoots!`);
    this.audio.murmur();
  }

  // ---- main update ---------------------------------------------------------
  update(dt, input) {
    if (this.banner) {
      this.banner.t += dt;
      if (this.banner.t > this.banner.dur) this.banner = null;
    }
    this.stateTime += dt;

    if (this.state === 'kickoff' || this.state === 'restart') {
      // The clock keeps a gentle pace through set pieces so a match always
      // ends near its advertised length.
      if (!(this.state === 'kickoff' && this.elapsed === 0)) this.elapsed += dt;
      this.idlePlayers(dt);
      if (this.elapsed >= this.halfSeconds) { this.endHalf(); return; }
      if (this.stateTime > (this.state === 'kickoff' ? 1.5 : 1.05)) {
        this.state = 'play';
        this.stateTime = 0;
        this.audio.whistle(1);
        // The kicking team plays it back to a midfielder to get going.
        const owner = this.ball.owner;
        if (owner && owner.team !== this.userTeam) {
          const mf = owner.team.players.filter(p => p.role === 'MF');
          this.passTo(owner, this.nearest(mf, owner));
        }
      }
      return;
    }
    if (this.state === 'goal') {
      this.elapsed += dt;
      this.celebrate(dt);
      if (this.stateTime > 3.1) {
        if (this.pendingEnd) this.endHalf();
        else this.setupKickoff(this.conceded);
      }
      return;
    }
    if (this.state !== 'play') return;

    this.elapsed += dt;
    const ownerTeam = this.ball.owner ? this.ball.owner.team : this.ball.lastTouch;
    if (ownerTeam) ownerTeam.possession += dt;

    this.handleUser(dt, input);
    for (const team of this.teams) {
      for (const p of team.players) {
        if (p === this.controlled && team === this.userTeam) continue;
        this.thinkAI(p, dt);
      }
    }
    this.movePlayers(dt);
    this.moveBall(dt);

    if (this.elapsed >= this.halfSeconds && this.state === 'play') this.endHalf();
  }

  idlePlayers(dt) {
    for (const team of this.teams) {
      for (const p of team.players) {
        p.vx *= 0.8; p.vy *= 0.8;
        p.runPhase += dt * 2;
      }
    }
    if (this.ball.owner) this.stickBallToOwner();
  }

  celebrate(dt) {
    for (const team of this.teams) {
      for (const p of team.players) {
        if (p.celebrate > 0) {
          p.celebrate -= dt;
          p.runPhase += dt * 14;
          p.x += Math.cos(p.heading) * 46 * dt;
          p.y += Math.sin(p.heading) * 46 * dt;
        }
      }
    }
    this.ball.vx *= Math.pow(0.25, dt);
    this.ball.vy *= Math.pow(0.25, dt);
    this.ball.x += this.ball.vx * dt;
    this.ball.y += this.ball.vy * dt;
  }

  endHalf() {
    this.audio.whistle(this.half === 2 ? 3 : 2);
    if (this.half === 1) {
      this.half = 2;
      this.elapsed = 0;
      for (const t of this.teams) t.dir *= -1;
      this.state = 'halftime';
      this.stateTime = 0;
      this.banner = {
        title: 'HALF-TIME',
        sub: `${this.teams[0].def.name}  ${this.teams[0].score} – ${this.teams[1].score}  ${this.teams[1].def.name} · teams change ends`,
        t: 0, dur: 3.4,
      };
      this.say('Half-time under the floodlights. The teams change ends.');
      this.emit('halftime');
    } else {
      this.state = 'fulltime';
      this.stateTime = 0;
      const [a, b] = this.teams;
      const verdict = a.score === b.score ? 'Honours even at the Golden Hour.'
        : a.score > b.score ? 'Aurora take the evening!' : 'Northgate take the evening.';
      this.banner = { title: 'FULL-TIME', sub: verdict, t: 0, dur: 999 };
      this.say(verdict);
      this.emit('fulltime');
      this.audio.roar(0.8);
    }
  }

  resumeSecondHalf() {
    this.setupKickoff(this.teams[1]);
  }

  // ---- the user ------------------------------------------------------------
  handleUser(dt, input) {
    const p = this.controlled;
    if (!p) return;
    const hasBall = this.ball.owner === p;
    const teamHasBall = this.ball.owner && this.ball.owner.team === this.userTeam;

    if (input.switchPressed && !hasBall) this.switchControlled();

    const mag = Math.hypot(input.moveX, input.moveY);
    const sprint = input.sprint && mag > 0.1;
    const speed = BASE_SPEED * p.def.pace * (sprint ? 1.34 : 1) * (hasBall ? (sprint ? 0.9 : 0.95) : 1);
    if (mag > 0.1 && p.stun <= 0) {
      p.vx = (input.moveX / mag) * speed * Math.min(1, mag);
      p.vy = (input.moveY / mag) * speed * Math.min(1, mag);
      p.heading = turnToward(p.heading, Math.atan2(input.moveY, input.moveX), dt * 11);
    } else {
      p.vx *= Math.pow(0.0001, dt); p.vy *= Math.pow(0.0001, dt);
    }

    if (hasBall) {
      if (input.passPressed) {
        const target = this.bestPassTarget(p, input.aim);
        if (target) { this.passTo(p, target, false); this.controlled = target; }
      } else if (input.throughPressed) {
        const target = this.bestPassTarget(p, input.aim, true);
        if (target) { this.passTo(p, target, true); this.controlled = target; }
      }
      if (input.shootHeld) this.charge = clamp(this.charge + dt * 1.5, 0, 1);
      if (input.shootReleased && this.ball.owner === p) {
        const power = 0.35 + this.charge * 0.65;
        const aimY = input.aim ? input.aim.y : CENTER.y + (p.y < CENTER.y ? 34 : -34);
        this.shoot(p, clamp(aimY, CENTER.y - GOAL.mouth / 2, CENTER.y + GOAL.mouth / 2), power);
        this.charge = 0;
      }
      if (!input.shootHeld && !input.shootReleased) this.charge = 0;
    } else if (!teamHasBall) {
      if (input.tacklePressed) this.tryTackle(p, false);
      if (input.slidePressed) this.tryTackle(p, true);
    }
  }

  bestPassTarget(player, aim, through = false) {
    const mates = player.team.players.filter(m => m !== player && m.role !== 'GK');
    let best = null, bestScore = -1e9;
    for (const m of mates) {
      let score;
      if (aim) {
        score = -dist(m.x, m.y, aim.x, aim.y);
      } else {
        const ahead = (m.x - player.x) * player.team.dir;
        const d = dist(player.x, player.y, m.x, m.y);
        const facing = Math.cos(angleTo(player.x, player.y, m.x, m.y) - player.heading);
        score = facing * 190 + ahead * (through ? 1.5 : 0.55) - d * 0.35;
        if (through && ahead < 30) score -= 260;
      }
      if (score > bestScore) { bestScore = score; best = m; }
    }
    return best;
  }

  tryTackle(player, slide) {
    const carrier = this.ball.owner;
    if (!carrier || carrier.team === player.team) return;
    const reach = slide ? 50 : 37;
    const d = dist(player.x, player.y, carrier.x, carrier.y);
    player.heading = angleTo(player.x, player.y, carrier.x, carrier.y);
    if (d < reach) {
      const winChance = slide ? 0.62 : 0.79;
      if (this.rng.chance(winChance)) {
        this.ball.owner = player;
        this.ball.lastTouch = player.team;
        carrier.stun = slide ? 0.85 : 0.55;
        this.audio.tackle();
        this.say(`${player.def.name} wins it back for ${player.team.def.name}.`);
        this.pickControlled();
      } else {
        player.stun = slide ? 1.0 : 0.5;
        this.audio.tackle();
      }
    } else if (slide) {
      player.stun = 0.8;
      player.vx = Math.cos(player.heading) * 260;
      player.vy = Math.sin(player.heading) * 260;
    }
  }

  // ---- AI ------------------------------------------------------------------
  thinkAI(p, dt) {
    p.think -= dt;
    const team = p.team;
    const opp = this.teams[1 - team.index];
    const ball = this.ball;
    const isAI = team !== this.userTeam;
    const diff = this.difficulty;
    const speedMul = (isAI ? diff.aiSpeed : 0.97) * p.def.pace;
    const hasBall = ball.owner === p;
    const teamHasBall = ball.owner && ball.owner.team === team;
    const loose = !ball.owner;

    if (p.role === 'GK') return this.thinkKeeper(p, dt, speedMul);

    if (hasBall) return this.thinkCarrier(p, dt, speedMul);

    // Where should this player be?
    const home = this.homeOf(p);
    const ballFx = (ball.x - PITCH.x) / PITCH.w;
    const shiftX = (ballFx - 0.5) * PITCH.w * 0.30 * (teamHasBall ? 1 : 0.8);
    const shiftY = (ball.y - CENTER.y) * 0.24;
    let tx = clamp(home.x + shiftX, PITCH.x + 16, PITCH.x + PITCH.w - 16);
    let ty = clamp(home.y + shiftY, PITCH.y + 16, PITCH.y + PITCH.h - 16);

    const distBall = dist(p.x, p.y, ball.x, ball.y);
    const mates = team.players.filter(m => m.role !== 'GK');
    const rank = mates.slice().sort((a, b) =>
      dist(a.x, a.y, ball.x, ball.y) - dist(b.x, b.y, ball.x, ball.y)).indexOf(p);

    let urgency = 0.62;
    if (loose && rank === 0) {
      // Chase a loose ball, meeting it where it will be.
      tx = ball.x + ball.vx * 0.18; ty = ball.y + ball.vy * 0.18;
      urgency = 1;
    } else if (!teamHasBall && ball.owner) {
      const pressers = isAI ? (diff.aiPress > 0.7 ? 2 : 1) : 1;
      if (rank === 1 && pressers > 1) {
        // Contain: stand between the carrier and our goal.
        tx = ball.owner.x + (this.ownGoalX(team) - ball.owner.x) * 0.16;
        ty = lerp(ball.owner.y, CENTER.y, 0.3);
        urgency = 1;
      } else if (rank < pressers) {
        // Lead the carrier: meet them, do not chase their shadow.
        tx = ball.owner.x + ball.owner.vx * 0.38;
        ty = ball.owner.y + ball.owner.vy * 0.38;
        urgency = isAI ? 1.04 + diff.aiPress * 0.14 : 0.98;
        // AI defenders step in when close.
        if (isAI && distBall < 44 && p.think <= 0) {
          p.think = this.rng.range(0.25, 0.55) / diff.aiReact;
          if (this.rng.chance(0.78 * diff.aiPress)) this.tryTackle(p, false);
        }
      } else {
        // Goal-side of home when defending.
        tx = lerp(tx, this.ownGoalX(team), 0.14);
      }
    } else if (teamHasBall) {
      // Offer width and runs ahead of the ball.
      if (p.role === 'FW') { tx += team.dir * 90; ty = lerp(ty, CENTER.y, 0.25); }
      if (p.role === 'MF') tx += team.dir * 36;
      urgency = 0.7;
    }

    this.steer(p, tx, ty, BASE_SPEED * speedMul * urgency, dt);
  }

  thinkCarrier(p, dt, speedMul) {
    const team = p.team;
    const gx = this.goalX(team);
    const distGoal = dist(p.x, p.y, gx, CENTER.y);
    const nearestOpp = this.nearest(this.teams[1 - team.index].players, p);
    const pressure = nearestOpp ? dist(p.x, p.y, nearestOpp.x, nearestOpp.y) : 999;
    const isAI = team !== this.userTeam;
    const skill = p.def.skill;

    p.decide -= dt;
    if (p.decide <= 0) {
      p.decide = this.rng.range(0.35, 0.8);
      const shootRange = 262 * (isAI ? this.difficulty.aiShot : 0.9);
      const laneBlocked = nearestOpp && pressure < 58
        && Math.cos(angleTo(p.x, p.y, nearestOpp.x, nearestOpp.y) - angleTo(p.x, p.y, gx, CENTER.y)) > 0.72;
      if (distGoal < shootRange && Math.abs(p.y - CENTER.y) < 230 && !laneBlocked) {
        const corner = CENTER.y + (p.y < CENTER.y ? 38 : -38) * this.rng.range(0.6, 1);
        const power = clamp(0.45 + (300 - distGoal) / 420, 0.45, 0.95);
        return this.shoot(p, corner, power);
      }
      const ownThird = (p.x - this.ownGoalX(team)) * team.dir < PITCH.w / 3;
      const passUrge = (pressure < 74 ? 0.85 : pressure < 120 ? 0.38 : 0.16) + (ownThird ? 0.4 : 0);
      if (this.rng.chance(passUrge * (0.7 + skill * 0.5))) {
        const mates = team.players.filter(m => m !== p && m.role !== 'GK');
        // Prefer a mate in space, slightly ahead.
        let best = null, bs = -1e9;
        for (const m of mates) {
          const space = dist(m.x, m.y, this.nearest(this.teams[1 - team.index].players, m).x,
            this.nearest(this.teams[1 - team.index].players, m).y);
          const ahead = (m.x - p.x) * team.dir;
          const s = space * 0.9 + ahead * 0.8 - dist(p.x, p.y, m.x, m.y) * 0.25 + this.rng.range(0, 40);
          if (s > bs) { bs = s; best = m; }
        }
        if (best) return this.passTo(p, best, this.rng.chance(0.3));
      }
    }

    // Dribble: toward goal, veering away from the nearest opponent.
    let tx = gx, ty = CENTER.y + clamp((p.y - CENTER.y) * 0.55, -150, 150);
    if (nearestOpp && pressure < 110) {
      const away = angleTo(nearestOpp.x, nearestOpp.y, p.x, p.y);
      tx = p.x + Math.cos(away) * 130 + team.dir * 90;
      ty = p.y + Math.sin(away) * 130;
    }
    const pace = BASE_SPEED * speedMul * (pressure < 90 ? 1.12 : 0.94);
    this.steer(p, tx, ty, pace, dt);
  }

  thinkKeeper(p, dt, speedMul) {
    const team = p.team;
    const gx = this.ownGoalX(team);
    const ball = this.ball;
    const hasBall = ball.owner === p;

    if (hasBall) {
      p.decide -= dt;
      this.steer(p, gx + team.dir * 44, CENTER.y, BASE_SPEED * 0.5, dt);
      if (p.decide <= 0) {
        p.decide = 1;
        const mates = team.players.filter(m => m.role === 'MF' || m.role === 'FW');
        const target = this.rng.pick(mates);
        this.say(`${p.def.name} launches it long.`);
        this.passTo(p, target, true);
      }
      return;
    }

    // Position on the arc between ball and goal centre.
    const depth = clamp(dist(ball.x, ball.y, gx, CENTER.y) * 0.2, 18, 86);
    const a = angleTo(gx, CENTER.y, ball.x, ball.y);
    let tx = gx + Math.cos(a) * depth;
    let ty = CENTER.y + Math.sin(a) * depth * 1.5;
    ty = clamp(ty, CENTER.y - GOAL.mouth / 2 - 26, CENTER.y + GOAL.mouth / 2 + 26);

    // Rush a loose ball rolling into the box.
    const ballDist = dist(p.x, p.y, ball.x, ball.y);
    if (!ball.owner && ballDist < 150 && Math.abs(ball.x - gx) < 190) {
      tx = ball.x; ty = ball.y;
    }
    this.steer(p, tx, ty, BASE_SPEED * speedMul * 1.02, dt);
    p.heading = angleTo(p.x, p.y, ball.x, ball.y);
  }

  steer(p, tx, ty, maxSpeed, dt) {
    tx = clamp(tx, PITCH.x + 12, PITCH.x + PITCH.w - 12);
    ty = clamp(ty, PITCH.y + 12, PITCH.y + PITCH.h - 12);
    if (p.stun > 0) { p.vx *= Math.pow(0.001, dt); p.vy *= Math.pow(0.001, dt); return; }
    const d = dist(p.x, p.y, tx, ty);
    if (d < 6) { p.vx *= Math.pow(0.0001, dt); p.vy *= Math.pow(0.0001, dt); return; }
    const want = Math.min(maxSpeed, d * 4.2);
    const a = angleTo(p.x, p.y, tx, ty);
    const blend = Math.min(1, dt * 7);
    p.vx = lerp(p.vx, Math.cos(a) * want, blend);
    p.vy = lerp(p.vy, Math.sin(a) * want, blend);
    if (Math.hypot(p.vx, p.vy) > 26) {
      p.heading = turnToward(p.heading, Math.atan2(p.vy, p.vx), dt * 9);
    }
  }

  movePlayers(dt) {
    for (const team of this.teams) {
      for (const p of team.players) {
        if (p.stun > 0) p.stun -= dt;
        if (p.dive > 0) p.dive -= dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.x = clamp(p.x, PITCH.x - 24, PITCH.x + PITCH.w + 24);
        p.y = clamp(p.y, PITCH.y - 18, PITCH.y + PITCH.h + 18);
        const sp = Math.hypot(p.vx, p.vy);
        p.runPhase += dt * (2 + sp * 0.055);
      }
    }
    // Gentle separation so players do not stack into one blob.
    const all = [...this.teams[0].players, ...this.teams[1].players];
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const a = all[i], b = all[j];
        const dx = b.x - a.x, dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const min = PLAYER_R * 1.72;
        if (d > 0.01 && d < min) {
          const push = ((min - d) / d) * 0.32;
          a.x -= dx * push; a.y -= dy * push;
          b.x += dx * push; b.y += dy * push;
        }
      }
    }
  }

  stickBallToOwner() {
    const o = this.ball.owner;
    const sprinting = Math.hypot(o.vx, o.vy) > BASE_SPEED * 1.12;
    const ahead = CONTROL_DIST + (sprinting ? 9 : 0);
    const tx = o.x + Math.cos(o.heading) * ahead;
    const ty = o.y + Math.sin(o.heading) * ahead;
    this.ball.x = lerp(this.ball.x, tx, 0.72);
    this.ball.y = lerp(this.ball.y, ty, 0.72);
    this.ball.vx = o.vx; this.ball.vy = o.vy;
  }

  moveBall(dt) {
    const ball = this.ball;
    if (ball.owner) {
      this.stickBallToOwner();
      // Dribbling out of bounds still counts.
      this.checkBounds();
      return;
    }
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    const keep = Math.pow(BALL_FRICTION, dt);
    ball.vx *= keep; ball.vy *= keep;
    ball.height = Math.max(0, ball.height - dt * 1.6);
    const speed = Math.hypot(ball.vx, ball.vy);

    // Posts.
    for (const gx of [PITCH.x, PITCH.x + PITCH.w]) {
      for (const py of [CENTER.y - GOAL.mouth / 2, CENTER.y + GOAL.mouth / 2]) {
        if (dist(ball.x, ball.y, gx, py) < BALL_R + 4 && speed > 120) {
          ball.vx = -ball.vx * 0.55;
          ball.vy += (ball.y < py ? -1 : 1) * 90;
          ball.x += ball.vx * 0.02;
          this.audio.post();
          this.say('Off the woodwork! So close.');
          this.audio.roar(0.45);
          ball.shotBy = null;
        }
      }
    }

    // Collection and interceptions.
    if (speed < 640) {
      const all = [...this.teams[0].players, ...this.teams[1].players];
      for (const p of all) {
        if (p.stun > 0) continue;
        const reach = p.role === 'GK' ? 30 : PLAYER_R + BALL_R + 5;
        if (dist(p.x, p.y, ball.x, ball.y) < reach) {
          if (p.role === 'GK') return this.keeperCollect(p, speed);
          const control = speed < 430 || this.rng.chance(p.def.skill * 0.75);
          if (control) {
            const wasPass = ball.intended && ball.intended.team === p.team;
            if (wasPass && ball.intended === p) p.team.passesDone++;
            if (ball.intended && ball.intended.team !== p.team) {
              this.say(`${p.def.name} reads it and intercepts.`);
            }
            ball.owner = p;
            ball.lastTouch = p.team;
            ball.intended = null;
            ball.shotBy = null;
            p.heading = angleTo(p.x, p.y, ball.x + ball.vx * 0.1, ball.y + ball.vy * 0.1);
            if (p.team === this.userTeam) this.pickControlled();
            return;
          }
          // A heavy touch deflects the ball loose.
          ball.vx = ball.vx * 0.35 + this.rng.range(-70, 70);
          ball.vy = ball.vy * 0.35 + this.rng.range(-70, 70);
          ball.lastTouch = p.team;
          this.audio.bounce();
          break;
        }
      }
    } else {
      // A struck shot: only the keeper can stop it before the line.
      for (const team of this.teams) {
        const gk = team.players[0];
        if (ball.gkBeaten !== gk && dist(gk.x, gk.y, ball.x, ball.y) < 38) {
          return this.keeperCollect(gk, speed);
        }
      }
    }

    this.checkBounds();
  }

  keeperCollect(gk, speed) {
    const ball = this.ball;
    const wasShot = !!ball.shotBy && ball.shotBy.team !== gk.team;
    if (wasShot && speed > 560) {
      // A struck shot is a duel, not a magnet: pace and placement beat
      // the keeper's reach a fair share of the time.
      const reach = Math.abs(ball.y - gk.y);
      const saveChance = clamp(1.56 - speed / 1180 - reach / 300 + clamp(((ball.shotDist || 200) - 170) / 650, 0, 0.2), 0.3, 0.94);
      if (!this.rng.chance(saveChance)) {
        gk.dive = 0.55;
        gk.diveDir = ball.y < gk.y ? -1 : 1;
        ball.gkBeaten = gk;
        this.say(`${gk.def.name} stretches — but cannot reach it!`);
        return;
      }
    }
    if (wasShot && speed > 620 && this.rng.chance(0.34)) {
      // Parried away rather than held.
      gk.dive = 0.55;
      gk.diveDir = ball.y < gk.y ? -1 : 1;
      ball.vx = gk.team.dir * this.rng.range(190, 300);
      ball.vy = (ball.y < CENTER.y ? -1 : 1) * this.rng.range(160, 300);
      ball.lastTouch = gk.team;
      ball.shotBy = null;
      this.say(`${gk.def.name} gets a strong hand to it — parried away!`);
      this.audio.roar(0.4);
      return;
    }
    ball.owner = gk;
    ball.lastTouch = gk.team;
    ball.intended = null;
    if (wasShot) {
      gk.dive = 0.55;
      gk.diveDir = ball.y < gk.y ? -1 : 1;
      this.say(`Saved by ${gk.def.name}! The crowd rises.`);
      this.audio.roar(0.5);
    }
    ball.shotBy = null;
    gk.decide = this.rng.range(0.9, 1.5);
    if (gk.team === this.userTeam) this.pickControlled();
  }

  checkBounds() {
    const ball = this.ball;
    if (this.state !== 'play') return;
    const inMouth = Math.abs(ball.y - CENTER.y) < GOAL.mouth / 2;

    // Goals first: crossing either line inside the mouth.
    if (inMouth && (ball.x < PITCH.x - 4 || ball.x > PITCH.x + PITCH.w + 4)) {
      const scoringTeam = ball.x < PITCH.x ? this.teams.find(t => t.dir < 0) : this.teams.find(t => t.dir > 0);
      return this.goal(scoringTeam);
    }
    // Touchlines.
    if (ball.y < PITCH.y - 2 || ball.y > PITCH.y + PITCH.h + 2) {
      const team = this.teams[1 - (ball.lastTouch ? ball.lastTouch.index : 0)];
      const y = ball.y < PITCH.y ? PITCH.y + 10 : PITCH.y + PITCH.h - 10;
      this.say(`Throw-in to ${team.def.name}.`);
      return this.setupRestart('throw', team, ball.x, y);
    }
    // Goal lines.
    if (ball.x < PITCH.x - 2 || ball.x > PITCH.x + PITCH.w + 2) {
      const defending = ball.x < PITCH.x
        ? this.teams.find(t => t.dir > 0)   // defends the left goal
        : this.teams.find(t => t.dir < 0);  // defends the right goal
      const attacking = this.teams[1 - defending.index];
      if (ball.lastTouch === defending) {
        const cx = ball.x < PITCH.x ? PITCH.x + 12 : PITCH.x + PITCH.w - 12;
        const cy = ball.y < CENTER.y ? PITCH.y + 12 : PITCH.y + PITCH.h - 12;
        this.say(`Corner to ${attacking.def.name}.`);
        this.audio.murmur();
        return this.setupRestart('corner', attacking, cx, cy);
      }
      this.say(`Goal kick to ${defending.def.name}.`);
      return this.setupRestart('goalkick', defending,
        this.ownGoalX(defending) + defending.dir * 62, CENTER.y);
    }
  }

  goal(team) {
    team.score++;
    const scorer = this.ball.shotBy && this.ball.shotBy.team === team
      ? this.ball.shotBy
      : team.players.filter(p => p.role === 'FW')[0];
    const minute = Math.max(1, this.minute());
    team.scorers.push({ name: scorer.def.name, minute });
    this.lastScorer = { player: scorer, team, minute };
    this.conceded = this.teams[1 - team.index];
    this.pendingEnd = this.elapsed >= this.halfSeconds;
    this.state = 'goal';
    this.stateTime = 0;
    this.ball.owner = null;
    this.banner = {
      title: 'GOAL!',
      sub: `${scorer.def.name} ${minute}' · ${this.teams[0].def.short} ${this.teams[0].score} – ${this.teams[1].score} ${this.teams[1].def.short}`,
      t: 0, dur: 3.0,
    };
    for (const p of team.players) {
      p.celebrate = this.rng.range(1.6, 2.6);
      p.heading = angleTo(p.x, p.y, scorer.x, scorer.y);
    }
    scorer.celebrate = 2.8;
    scorer.heading = angleTo(scorer.x, scorer.y, CENTER.x, PITCH.y - 30);
    this.audio.whistle(1);
    this.audio.roar(1.1);
    this.audio.goalHorn();
    this.say(`GOAL! ${scorer.def.name} scores for ${team.def.name} in the ${minute}th minute!`);
    this.emit('goal', { team, scorer, minute });
  }

  possessionPct() {
    const total = this.teams[0].possession + this.teams[1].possession;
    if (total < 1) return [50, 50];
    const a = Math.round((this.teams[0].possession / total) * 100);
    return [a, 100 - a];
  }
}
