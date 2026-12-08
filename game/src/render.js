// The evening itself: floodlit stands, a striped pitch, classic kits and a
// broadcast-style score bug. Everything is drawn with canvas paths — no
// images — so the game ships as a handful of text files.
import { W, H, PITCH, GOAL, CENTER } from './engine.js';
import { clamp, lerp } from './rng.js';

const GOLD = '#d8b26a';
const CREAM = '#f3ead8';
const INK = '#141b2a';
const SERIF = 'Georgia, "Times New Roman", serif';

export class Renderer {
  constructor(canvas, rng) {
    this.ctx = canvas.getContext('2d');
    this.rng = rng;
    this.time = 0;
    this.particles = [];
    this.commentary = '';
    this.commentaryAge = 99;
    this.crowd = this.buildCrowd();
    this.grassSpeckle = this.buildSpeckle();
  }

  buildCrowd() {
    const dots = [];
    const palette = ['#8e1f2f', '#1d2f52', '#d8b26a', '#e8e4d8', '#5a6b8a', '#7a3b47', '#33415e'];
    const add = (x0, y0, x1, y1, rows) => {
      for (let r = 0; r < rows; r++) {
        const y = lerp(y0, y1, rows === 1 ? 0 : r / (rows - 1));
        for (let x = x0; x < x1; x += 9) {
          if (this.rng.chance(0.12)) continue;
          dots.push({
            x: x + this.rng.range(-2.5, 2.5), y: y + this.rng.range(-1.6, 1.6),
            c: this.rng.pick(palette), phase: this.rng.range(0, Math.PI * 2),
            s: this.rng.range(2.1, 3.1),
          });
        }
      }
    };
    add(26, 14, W - 26, 62, 6);                       // top stand
    add(26, H - 58, W - 26, H - 14, 5);               // bottom stand
    add(14, 76, 66, H - 70, 26);                      // left stand
    add(W - 66, 76, W - 14, H - 70, 26);              // right stand
    return dots;
  }

  buildSpeckle() {
    const pts = [];
    for (let i = 0; i < 900; i++) {
      pts.push({
        x: PITCH.x + this.rng.next() * PITCH.w,
        y: PITCH.y + this.rng.next() * PITCH.h,
        a: this.rng.range(0.03, 0.10),
      });
    }
    return pts;
  }

  setCommentary(text) {
    this.commentary = text;
    this.commentaryAge = 0;
  }

  confetti(team) {
    const colors = [team.def.kit.shirt, GOLD, CREAM, team.def.kit.trim];
    for (let i = 0; i < 130; i++) {
      this.particles.push({
        x: CENTER.x + this.rng.range(-260, 260),
        y: -12 - this.rng.range(0, 130),
        vx: this.rng.range(-26, 26), vy: this.rng.range(55, 130),
        rot: this.rng.range(0, Math.PI), vr: this.rng.range(-4, 4),
        c: this.rng.pick(colors), life: this.rng.range(2.2, 3.6),
      });
    }
  }

  draw(match, ui, dt) {
    this.time += dt;
    this.commentaryAge += dt;
    const c = this.ctx;
    this.drawStadium(match, ui);
    this.drawPitch();
    this.drawGoals(match);
    this.drawBallShadow(match);
    const sorted = [...match.teams[0].players, ...match.teams[1].players]
      .sort((a, b) => a.y - b.y);
    for (const p of sorted) this.drawPlayer(p, match);
    this.drawBall(match);
    this.drawParticles(dt);
    if (ui.screen === 'menu') this.drawMenu(match, ui);
    else {
      this.drawScoreBug(match, ui);
      this.drawTicker(match, ui);
      if (match.banner && match.state !== 'fulltime') this.drawBanner(match);
      if (match.state === 'fulltime') this.drawFullTime(match, ui);
      if (ui.paused) this.drawPaused(ui);
    }
    // A soft vignette to seat the scene.
    const v = c.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(5,8,16,0.42)');
    c.fillStyle = v;
    c.fillRect(0, 0, W, H);
  }

  drawStadium(match, ui) {
    const c = this.ctx;
    // Dusk sky and stand tiers.
    const sky = c.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#1a2440');
    sky.addColorStop(0.5, '#232f4d');
    sky.addColorStop(1, '#141b2e');
    c.fillStyle = sky;
    c.fillRect(0, 0, W, H);
    c.fillStyle = '#2a3552';
    c.fillRect(0, 0, W, 70);
    c.fillRect(0, H - 64, W, 64);
    c.fillRect(0, 0, 74, H);
    c.fillRect(W - 74, 0, 74, H);
    c.fillStyle = 'rgba(0,0,0,0.28)';
    c.fillRect(0, 66, W, 5);
    c.fillRect(0, H - 69, W, 5);
    c.fillRect(70, 0, 5, H);
    c.fillRect(W - 75, 0, 5, H);

    // Crowd, bobbing harder when the match excites them.
    const excitement = match.state === 'goal' ? 1 : match.state === 'play' ? 0.35 : 0.15;
    for (const d of this.crowd) {
      const bob = Math.sin(this.time * (3 + excitement * 7) + d.phase) * (0.7 + excitement * 1.9);
      c.fillStyle = d.c;
      c.beginPath();
      c.arc(d.x, d.y + bob, d.s, 0, Math.PI * 2);
      c.fill();
    }

    // Stand banners.
    c.textAlign = 'center';
    c.font = `700 21px ${SERIF}`;
    c.fillStyle = 'rgba(243,234,216,0.92)';
    c.fillText('·  A U R O R A  ·', 492, 42);
    c.fillText('·  N O R T H G A T E  ·', W - 300, 42);
    c.font = `italic 600 17px ${SERIF}`;
    c.fillStyle = GOLD;
    c.fillText('the golden hour', W / 2, H - 26);

    // Floodlight glow from the four corners.
    for (const [fx, fy] of [[40, 30], [W - 40, 30], [40, H - 30], [W - 40, H - 30]]) {
      const g = c.createRadialGradient(fx, fy, 4, fx, fy, 330);
      g.addColorStop(0, 'rgba(255,226,160,0.34)');
      g.addColorStop(1, 'rgba(255,226,160,0)');
      c.fillStyle = g;
      c.fillRect(fx - 330, fy - 330, 660, 660);
      c.fillStyle = '#ffe9b8';
      for (let i = -1; i <= 1; i++) {
        c.beginPath();
        c.arc(fx + i * 11, fy, 3.4, 0, Math.PI * 2);
        c.fill();
      }
    }
    void ui;
  }

  drawPitch() {
    const c = this.ctx;
    const { x, y, w, h } = PITCH;
    // Mowing stripes.
    const stripes = 14;
    for (let i = 0; i < stripes; i++) {
      c.fillStyle = i % 2 ? '#2e7d46' : '#359052';
      c.fillRect(x + (w / stripes) * i, y, w / stripes + 1, h);
    }
    // Worn grass speckle and a warm light pool in the middle.
    for (const s of this.grassSpeckle) {
      c.fillStyle = `rgba(255,244,200,${s.a})`;
      c.fillRect(s.x, s.y, 2.2, 2.2);
    }
    const pool = c.createRadialGradient(CENTER.x, CENTER.y, 60, CENTER.x, CENTER.y, 640);
    pool.addColorStop(0, 'rgba(255,214,140,0.13)');
    pool.addColorStop(1, 'rgba(255,214,140,0)');
    c.fillStyle = pool;
    c.fillRect(x, y, w, h);

    // Line markings.
    c.strokeStyle = 'rgba(250,248,240,0.92)';
    c.lineWidth = 2.6;
    c.strokeRect(x, y, w, h);
    c.beginPath(); c.moveTo(CENTER.x, y); c.lineTo(CENTER.x, y + h); c.stroke();
    c.beginPath(); c.arc(CENTER.x, CENTER.y, 74, 0, Math.PI * 2); c.stroke();
    c.fillStyle = 'rgba(250,248,240,0.92)';
    c.beginPath(); c.arc(CENTER.x, CENTER.y, 4, 0, Math.PI * 2); c.fill();

    for (const side of [0, 1]) {
      const gx = side === 0 ? x : x + w;
      const dir = side === 0 ? 1 : -1;
      // Penalty box and six-yard box.
      c.strokeRect(dir > 0 ? gx : gx - 148, CENTER.y - 168, 148, 336);
      c.strokeRect(dir > 0 ? gx : gx - 58, CENTER.y - 84, 58, 168);
      // Penalty spot and arc.
      const spotX = gx + dir * 104;
      c.beginPath(); c.arc(spotX, CENTER.y, 3.6, 0, Math.PI * 2); c.fill();
      c.beginPath();
      c.arc(spotX, CENTER.y, 74, dir > 0 ? -0.93 : Math.PI - 0.93, dir > 0 ? 0.93 : Math.PI + 0.93);
      c.stroke();
    }
    // Corner arcs and flags.
    for (const [cx, cy, a0] of [[x, y, 0], [x + w, y, Math.PI / 2], [x + w, y + h, Math.PI], [x, y + h, -Math.PI / 2]]) {
      c.beginPath(); c.arc(cx, cy, 13, a0, a0 + Math.PI / 2); c.stroke();
      c.strokeStyle = GOLD; c.lineWidth = 2;
      c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx, cy - 15); c.stroke();
      c.fillStyle = '#8e1f2f';
      c.beginPath();
      c.moveTo(cx, cy - 15); c.lineTo(cx + 11, cy - 11.5); c.lineTo(cx, cy - 8);
      c.closePath(); c.fill();
      c.strokeStyle = 'rgba(250,248,240,0.92)'; c.lineWidth = 2.6;
    }
  }

  drawGoals(match) {
    const c = this.ctx;
    for (const side of [0, 1]) {
      const gx = side === 0 ? PITCH.x : PITCH.x + PITCH.w;
      const dir = side === 0 ? -1 : 1; // net extends outward
      const top = CENTER.y - GOAL.mouth / 2;
      const nx = gx + dir * GOAL.depth;
      // Net box with mesh.
      c.fillStyle = 'rgba(240,244,248,0.16)';
      c.fillRect(Math.min(gx, nx), top, GOAL.depth, GOAL.mouth);
      c.strokeStyle = 'rgba(240,244,248,0.4)';
      c.lineWidth = 1;
      for (let i = 1; i < 4; i++) {
        const lx = gx + dir * (GOAL.depth / 4) * i;
        c.beginPath(); c.moveTo(lx, top); c.lineTo(lx, top + GOAL.mouth); c.stroke();
      }
      for (let i = 1; i < 8; i++) {
        const ly = top + (GOAL.mouth / 8) * i;
        c.beginPath(); c.moveTo(Math.min(gx, nx), ly); c.lineTo(Math.max(gx, nx), ly); c.stroke();
      }
      // Posts and bar.
      c.strokeStyle = '#fbfaf5';
      c.lineWidth = 4.4;
      c.beginPath();
      c.moveTo(gx, top); c.lineTo(nx, top); c.lineTo(nx, top + GOAL.mouth); c.lineTo(gx, top + GOAL.mouth);
      c.stroke();
      c.fillStyle = '#fbfaf5';
      for (const py of [top, top + GOAL.mouth]) {
        c.beginPath(); c.arc(gx, py, 4.2, 0, Math.PI * 2); c.fill();
      }
    }
    void match;
  }

  drawPlayer(p, match) {
    const c = this.ctx;
    const kit = p.team.def.kit;
    const isKeeper = p.role === 'GK';
    const shirt = isKeeper ? kit.keeper : kit.shirt;
    const trim = isKeeper ? kit.keeperTrim : kit.trim;
    const speed = Math.hypot(p.vx, p.vy);
    const bounce = Math.abs(Math.sin(p.runPhase)) * clamp(speed / 130, 0, 1.6) * 1.7
      + (p.celebrate > 0 ? Math.abs(Math.sin(p.runPhase * 1.6)) * 5 : 0);

    // Shadow.
    c.fillStyle = 'rgba(8,20,12,0.34)';
    c.beginPath();
    c.ellipse(p.x + 3, p.y + 9, 11, 4.6, 0, 0, Math.PI * 2);
    c.fill();

    const diving = p.dive > 0;
    c.save();
    c.translate(p.x, p.y - bounce);
    if (diving) c.rotate(p.diveDir * 0.9);

    // Legs in stride.
    const stride = Math.sin(p.runPhase) * clamp(speed / 46, 0, 6);
    c.strokeStyle = kit.socks;
    c.lineWidth = 4.6;
    c.lineCap = 'round';
    const hx = Math.cos(p.heading), hy = Math.sin(p.heading);
    const px = -hy, py = hx;
    for (const s of [-1, 1]) {
      c.beginPath();
      c.moveTo(px * 4.6 * s, py * 4.6 * s + 4);
      c.lineTo(px * 5.4 * s + hx * stride * s, py * 5.4 * s + hy * stride * s + 11);
      c.stroke();
    }

    // Body: shirt disc with a sash of trim and a shorts band behind.
    c.fillStyle = kit.shorts;
    c.beginPath(); c.arc(-hx * 3.4, -hy * 3.4 + 2.4, 9.6, 0, Math.PI * 2); c.fill();
    const grad = c.createRadialGradient(-3.4, -4.4, 2, 0, 0, 12.4);
    grad.addColorStop(0, this.shade(shirt, 1.28));
    grad.addColorStop(1, this.shade(shirt, 0.78));
    c.fillStyle = grad;
    c.beginPath(); c.arc(0, 0, 11.4, 0, Math.PI * 2); c.fill();
    c.strokeStyle = 'rgba(10,12,20,0.45)';
    c.lineWidth = 1.3;
    c.stroke();
    // Sash.
    c.save();
    c.beginPath(); c.arc(0, 0, 11.4, 0, Math.PI * 2); c.clip();
    c.strokeStyle = trim;
    c.lineWidth = 4.6;
    c.beginPath();
    c.moveTo(-px * 13 - hx * 5, -py * 13 - hy * 5);
    c.lineTo(px * 13 - hx * 5, py * 13 - hy * 5);
    c.stroke();
    c.restore();

    // Arms: pumping while running, raised in celebration, out for a keeper.
    c.strokeStyle = this.shade(shirt, 0.92);
    c.lineWidth = 4.2;
    for (const s of [-1, 1]) {
      let ax, ay;
      if (p.celebrate > 0) { ax = px * 12 * s; ay = py * 12 * s - 13; }
      else if (diving) { ax = px * 17 * s; ay = py * 17 * s - 4; }
      else {
        const swing = Math.sin(p.runPhase) * clamp(speed / 60, 0, 4.4) * s;
        ax = px * 12.4 * s + hx * swing;
        ay = py * 12.4 * s + hy * swing + 3.4;
      }
      c.beginPath();
      c.moveTo(px * 8.6 * s, py * 8.6 * s);
      c.lineTo(ax, ay);
      c.stroke();
      if (isKeeper) {
        c.fillStyle = CREAM;
        c.beginPath(); c.arc(ax, ay, 3.6, 0, Math.PI * 2); c.fill();
      }
    }

    // Head, leaning into the run.
    c.fillStyle = '#e0b48f';
    c.beginPath(); c.arc(hx * 2.6, hy * 2.6 - 1.6, 5.1, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(46,32,22,0.9)';
    c.beginPath(); c.arc(hx * 1.6, hy * 1.6 - 3.2, 4.4, Math.PI * 0.95, Math.PI * 2.05); c.fill();

    // Shirt number.
    c.fillStyle = 'rgba(250,247,238,0.95)';
    c.font = `700 9.5px ${SERIF}`;
    c.textAlign = 'center';
    c.fillText(String(p.def.n), -hx * 1.2, -hy * 1.2 + 8.6);
    c.restore();

    // Controlled marker and shot charge.
    if (match.controlled === p && match.state === 'play') {
      const pulse = 15.5 + Math.sin(this.time * 6) * 1.6;
      c.strokeStyle = GOLD;
      c.lineWidth = 2.4;
      c.beginPath();
      c.ellipse(p.x, p.y + 8, pulse, pulse * 0.42, 0, 0, Math.PI * 2);
      c.stroke();
      c.fillStyle = GOLD;
      c.beginPath();
      c.moveTo(p.x, p.y - 24);
      c.lineTo(p.x - 5.4, p.y - 31);
      c.lineTo(p.x + 5.4, p.y - 31);
      c.closePath(); c.fill();
      if (match.charge > 0.02) {
        c.fillStyle = 'rgba(10,14,24,0.72)';
        c.fillRect(p.x - 19, p.y - 44, 38, 6);
        c.fillStyle = match.charge > 0.82 ? '#e4572e' : GOLD;
        c.fillRect(p.x - 18, p.y - 43, 36 * match.charge, 4);
      }
    }
    // Name over the ball carrier.
    if (match.ball.owner === p && match.state === 'play') {
      c.font = `italic 600 12.5px ${SERIF}`;
      c.textAlign = 'center';
      c.fillStyle = 'rgba(10,14,24,0.55)';
      const w = c.measureText(p.def.name).width + 12;
      c.fillRect(p.x - w / 2, p.y - 42, w, 16);
      c.fillStyle = CREAM;
      c.fillText(p.def.name, p.x, p.y - 30);
    }
  }

  shade(hex, f) {
    const n = parseInt(hex.slice(1), 16);
    const r = clamp(Math.round(((n >> 16) & 255) * f), 0, 255);
    const g = clamp(Math.round(((n >> 8) & 255) * f), 0, 255);
    const b = clamp(Math.round((n & 255) * f), 0, 255);
    return `rgb(${r},${g},${b})`;
  }

  drawBallShadow(match) {
    const c = this.ctx;
    const b = match.ball;
    c.fillStyle = 'rgba(8,20,12,0.36)';
    c.beginPath();
    c.ellipse(b.x + 3 + b.height * 7, b.y + 5 + b.height * 4, 6.4 - b.height * 1.6, 2.8, 0, 0, Math.PI * 2);
    c.fill();
  }

  drawBall(match) {
    const c = this.ctx;
    const b = match.ball;
    const r = 6.2 + b.height * 3.4;
    const y = b.y - b.height * 15;
    const grad = c.createRadialGradient(b.x - 2, y - 2.4, 1, b.x, y, r);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(1, '#cfd4da');
    c.fillStyle = grad;
    c.beginPath(); c.arc(b.x, y, r, 0, Math.PI * 2); c.fill();
    c.strokeStyle = 'rgba(20,26,38,0.5)';
    c.lineWidth = 0.9;
    c.stroke();
    // Pentagons, turning with travel.
    c.fillStyle = '#232a38';
    const spin = (b.x + b.y) * 0.045;
    for (let i = 0; i < 5; i++) {
      const a = spin + (i / 5) * Math.PI * 2;
      c.beginPath();
      c.arc(b.x + Math.cos(a) * r * 0.58, y + Math.sin(a) * r * 0.58, r * 0.21, 0, Math.PI * 2);
      c.fill();
    }
    c.beginPath(); c.arc(b.x, y, r * 0.24, 0, Math.PI * 2); c.fill();
  }

  drawParticles(dt) {
    const c = this.ctx;
    this.particles = this.particles.filter(p => (p.life -= dt) > 0 && p.y < H + 16);
    for (const p of this.particles) {
      p.x += p.vx * dt + Math.sin(this.time * 3 + p.rot) * 22 * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      c.save();
      c.translate(p.x, p.y);
      c.rotate(p.rot);
      c.globalAlpha = clamp(p.life, 0, 1);
      c.fillStyle = p.c;
      c.fillRect(-3.4, -1.8, 6.8, 3.6);
      c.restore();
    }
    c.globalAlpha = 1;
  }

  panel(x, y, w, h, alpha = 0.88) {
    const c = this.ctx;
    c.fillStyle = `rgba(13,18,31,${alpha})`;
    c.beginPath();
    c.roundRect(x, y, w, h, 8);
    c.fill();
    c.strokeStyle = 'rgba(216,178,106,0.75)';
    c.lineWidth = 1.4;
    c.stroke();
  }

  drawScoreBug(match, ui) {
    const c = this.ctx;
    const [a, b] = match.teams;
    const x = 22, y = 18, w = 308, h = 46;
    this.panel(x, y, w, h, 0.86);
    // Kit swatches.
    c.fillStyle = a.def.kit.shirt; c.fillRect(x + 12, y + 13, 20, 20);
    c.fillStyle = a.def.kit.trim; c.fillRect(x + 12, y + 21, 20, 4);
    c.fillStyle = b.def.kit.shirt; c.fillRect(x + w - 32, y + 13, 20, 20);
    c.fillStyle = b.def.kit.trim; c.fillRect(x + w - 32, y + 21, 20, 4);
    c.textAlign = 'center';
    c.fillStyle = CREAM;
    c.font = `700 21px ${SERIF}`;
    c.fillText(`${a.def.short}  ${a.score} – ${b.score}  ${b.def.short}`, x + w / 2, y + 30);
    c.font = `600 13px ${SERIF}`;
    c.fillStyle = GOLD;
    const half = match.state === 'fulltime' ? 'FT' : match.half === 1 ? '1st' : '2nd';
    c.fillText(`${half} · ${match.clockText()}`, x + w / 2, y + 43);
    if (ui.muted) {
      c.textAlign = 'right';
      c.font = `italic 13px ${SERIF}`;
      c.fillStyle = 'rgba(243,234,216,0.75)';
      c.fillText('muted (M)', W - 24, 34);
    }
  }

  drawTicker(match, ui) {
    const c = this.ctx;
    if (!this.commentary || this.commentaryAge > 7) return;
    const alpha = clamp(7 - this.commentaryAge, 0, 1) * 0.92;
    c.font = `italic 600 16.5px ${SERIF}`;
    const w = Math.min(W - 180, c.measureText(this.commentary).width + 44);
    const x = (W - w) / 2, y = H - 52;
    c.globalAlpha = alpha;
    this.panel(x, y, w, 34, 0.82);
    c.fillStyle = GOLD;
    c.fillRect(x + 10, y + 8, 3, 18);
    c.textAlign = 'center';
    c.fillStyle = CREAM;
    c.fillText(this.commentary, W / 2 + 6, y + 22);
    c.globalAlpha = 1;
    void match; void ui;
  }

  drawBanner(match) {
    const c = this.ctx;
    const b = match.banner;
    const inT = clamp(b.t / 0.32, 0, 1);
    const outT = clamp((b.dur - b.t) / 0.4, 0, 1);
    const scale = 0.86 + 0.14 * (1 - Math.pow(1 - inT, 3));
    c.save();
    c.globalAlpha = Math.min(inT, outT);
    c.translate(CENTER.x, 196);
    c.scale(scale, scale);
    const w = 560, h = b.sub ? 104 : 78;
    this.panel(-w / 2, -h / 2, w, h, 0.9);
    c.textAlign = 'center';
    c.fillStyle = GOLD;
    c.font = `700 ${b.title === 'GOAL!' ? 58 : 42}px ${SERIF}`;
    c.fillText(b.title, 0, b.sub ? 6 : 15);
    if (b.sub) {
      c.fillStyle = CREAM;
      c.font = `italic 600 18px ${SERIF}`;
      c.fillText(b.sub, 0, 36);
    }
    c.restore();
  }

  drawMenu(match, ui) {
    const c = this.ctx;
    c.fillStyle = 'rgba(8,11,20,0.46)';
    c.fillRect(0, 0, W, H);
    const w = 700, h = 520, x = (W - w) / 2, y = (H - h) / 2 - 8;
    this.panel(x, y, w, h, 0.93);
    c.textAlign = 'center';
    c.fillStyle = GOLD;
    c.font = `italic 600 19px ${SERIF}`;
    c.fillText('— an evening match under the floodlights —', W / 2, y + 52);
    c.fillStyle = CREAM;
    c.font = `700 64px ${SERIF}`;
    c.fillText('GOLDEN HOUR FC', W / 2, y + 116);
    c.strokeStyle = GOLD; c.lineWidth = 1.4;
    c.beginPath(); c.moveTo(W / 2 - 210, y + 138); c.lineTo(W / 2 + 210, y + 138); c.stroke();

    // The fixture.
    const [a, b] = match.teams;
    c.font = `700 27px ${SERIF}`;
    c.fillStyle = '#e8a7b2';
    c.textAlign = 'right';
    c.fillText(a.def.name, W / 2 - 44, y + 182);
    c.fillStyle = '#a9bde0';
    c.textAlign = 'left';
    c.fillText(b.def.name, W / 2 + 44, y + 182);
    c.textAlign = 'center';
    c.fillStyle = GOLD;
    c.font = `italic 700 22px ${SERIF}`;
    c.fillText('v', W / 2, y + 182);
    c.font = `15px ${SERIF}`;
    c.fillStyle = 'rgba(243,234,216,0.8)';
    c.fillText(`${a.def.formation}  ·  you play as Aurora, crimson and gold  ·  ${b.def.formation}`, W / 2, y + 208);

    // Options.
    const rows = [
      { label: 'Difficulty', value: ui.difficulty.label, hint: 'left / right' },
      { label: 'Match length', value: ui.length.label, hint: 'up / down' },
    ];
    rows.forEach((row, i) => {
      const ry = y + 258 + i * 44;
      const selected = ui.menuRow === i;
      if (selected) {
        c.fillStyle = 'rgba(216,178,106,0.16)';
        c.beginPath(); c.roundRect(W / 2 - 240, ry - 27, 480, 38, 6); c.fill();
      }
      c.font = `600 19px ${SERIF}`;
      c.fillStyle = 'rgba(243,234,216,0.85)';
      c.textAlign = 'right';
      c.fillText(row.label, W / 2 - 26, ry);
      c.fillStyle = selected ? GOLD : CREAM;
      c.textAlign = 'left';
      c.fillText(`‹ ${row.value} ›`, W / 2 + 6, ry);
      c.font = `14px ${SERIF}`;
      c.fillStyle = 'rgba(243,234,216,0.55)';
      c.fillText(row.hint, W / 2 + 168, ry);
    });

    c.textAlign = 'center';
    c.font = `16.5px ${SERIF}`;
    c.fillStyle = 'rgba(243,234,216,0.88)';
    c.fillText('WASD / arrows move · Shift sprint · J pass · L through ball · hold K to shoot', W / 2, y + 392);
    c.fillText('Defending: J tackle · K slide · Space switch · Mouse: click pass, hold right-click shoot', W / 2, y + 418);

    const pulse = 0.72 + Math.sin(this.time * 3.4) * 0.28;
    c.globalAlpha = pulse;
    c.fillStyle = GOLD;
    c.font = `700 24px ${SERIF}`;
    c.fillText('Press ENTER or click to kick off', W / 2, y + 472);
    c.globalAlpha = 1;
  }

  drawFullTime(match, ui) {
    const c = this.ctx;
    c.fillStyle = 'rgba(8,11,20,0.5)';
    c.fillRect(0, 0, W, H);
    const [a, b] = match.teams;
    const w = 760, h = 500, x = (W - w) / 2, y = (H - h) / 2;
    this.panel(x, y, w, h, 0.94);
    c.textAlign = 'center';
    c.fillStyle = GOLD;
    c.font = `italic 600 19px ${SERIF}`;
    c.fillText('— full-time at the Golden Hour —', W / 2, y + 50);
    c.fillStyle = CREAM;
    c.font = `700 44px ${SERIF}`;
    c.fillText(`${a.def.name}  ${a.score} – ${b.score}  ${b.def.name}`, W / 2, y + 106);

    // Scorers.
    c.font = `italic 16.5px ${SERIF}`;
    c.fillStyle = 'rgba(243,234,216,0.9)';
    const scorerLine = (t) => t.scorers.length
      ? t.scorers.map(s => `${s.name} ${s.minute}'`).join('   ·   ')
      : '—';
    c.fillText(scorerLine(a), W / 2, y + 142);
    c.fillText(scorerLine(b), W / 2, y + 168);

    // Stats table.
    const [pa, pb] = match.possessionPct();
    const rows = [
      ['Possession', `${pa}%`, `${pb}%`],
      ['Shots', a.shots, b.shots],
      ['On target', a.onTarget, b.onTarget],
      ['Passes completed', `${a.passesDone}/${a.passes}`, `${b.passesDone}/${b.passes}`],
    ];
    rows.forEach((row, i) => {
      const ry = y + 226 + i * 42;
      c.font = `700 21px ${SERIF}`;
      c.fillStyle = '#e8a7b2'; c.textAlign = 'right';
      c.fillText(String(row[1]), W / 2 - 130, ry);
      c.fillStyle = '#a9bde0'; c.textAlign = 'left';
      c.fillText(String(row[2]), W / 2 + 130, ry);
      c.font = `600 16px ${SERIF}`;
      c.fillStyle = 'rgba(243,234,216,0.85)';
      c.textAlign = 'center';
      c.fillText(row[0], W / 2, ry);
    });
    // Possession bar.
    const bw = 420, bx = W / 2 - bw / 2, by = y + 402;
    c.fillStyle = a.def.kit.shirt;
    c.fillRect(bx, by, bw * pa / 100, 9);
    c.fillStyle = b.def.kit.shirt;
    c.fillRect(bx + bw * pa / 100, by, bw * pb / 100, 9);
    c.strokeStyle = 'rgba(216,178,106,0.6)';
    c.strokeRect(bx, by, bw, 9);

    const pulse = 0.72 + Math.sin(this.time * 3.4) * 0.28;
    c.globalAlpha = pulse;
    c.fillStyle = GOLD;
    c.font = `700 21px ${SERIF}`;
    c.textAlign = 'center';
    c.fillText('Press ENTER for the rematch', W / 2, y + 458);
    c.globalAlpha = 1;
    void ui;
  }

  drawPaused(ui) {
    const c = this.ctx;
    c.fillStyle = 'rgba(8,11,20,0.55)';
    c.fillRect(0, 0, W, H);
    this.panel(W / 2 - 230, H / 2 - 92, 460, 184, 0.94);
    c.textAlign = 'center';
    c.fillStyle = GOLD;
    c.font = `700 38px ${SERIF}`;
    c.fillText('PAUSED', W / 2, H / 2 - 26);
    c.fillStyle = CREAM;
    c.font = `16.5px ${SERIF}`;
    c.fillText('P resume · M sound · R restart match · Esc menu', W / 2, H / 2 + 14);
    c.fillText(ui.muted ? 'Sound is off' : 'Sound is on', W / 2, H / 2 + 44);
  }
}
