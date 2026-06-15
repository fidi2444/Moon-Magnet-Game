import { useEffect, useRef, useCallback } from "react";

// ===================== AUDIO ENGINE =====================
let actx: AudioContext | null = null;
function getACtx(): AudioContext {
  if (!actx) actx = new (window.AudioContext || (window as any).webkitAudioContext)();
  return actx;
}

function playCollect() {
  const a = getACtx();
  const o = a.createOscillator();
  const g = a.createGain();
  o.connect(g); g.connect(a.destination);
  o.type = "sine";
  o.frequency.setValueAtTime(600, a.currentTime);
  o.frequency.exponentialRampToValueAtTime(1200, a.currentTime + 0.12);
  g.gain.setValueAtTime(0.18, a.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + 0.2);
  o.start(); o.stop(a.currentTime + 0.2);
}

function playHit() {
  const a = getACtx();
  const buf = a.createBuffer(1, Math.floor(a.sampleRate * 0.3), a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2);
  const src = a.createBufferSource();
  const gn = a.createGain();
  const filter = a.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = 200;
  src.buffer = buf;
  src.connect(filter); filter.connect(gn); gn.connect(a.destination);
  gn.gain.setValueAtTime(0.4, a.currentTime);
  gn.gain.exponentialRampToValueAtTime(0.001, a.currentTime + 0.3);
  src.start(); src.stop(a.currentTime + 0.3);
}

function playTick() {
  const a = getACtx();
  const o = a.createOscillator();
  const g = a.createGain();
  o.connect(g); g.connect(a.destination);
  o.type = "triangle";
  o.frequency.value = 440;
  g.gain.setValueAtTime(0.08, a.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + 0.05);
  o.start(); o.stop(a.currentTime + 0.05);
}

function playGameOver() {
  const a = getACtx();
  [440, 330, 220].forEach((f, i) => {
    const o = a.createOscillator();
    const g = a.createGain();
    o.connect(g); g.connect(a.destination);
    o.type = "sawtooth";
    o.frequency.value = f;
    const t = a.currentTime + i * 0.22;
    g.gain.setValueAtTime(0.15, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    o.start(t); o.stop(t + 0.4);
  });
}

// ===================== TYPES =====================
interface Star { x: number; y: number; r: number; speed: number; opacity: number; twinkle: number; twinkleSpeed: number; layer: number; }
interface Crystal { x: number; y: number; hue: number; pulse: number; scale: number; alive: boolean; }
interface AsteroidPoint { a: number; r: number; }
interface Asteroid { x: number; y: number; vx: number; vy: number; rot: number; rotSpeed: number; r: number; points: AsteroidPoint[]; }
interface Particle { x: number; y: number; vx: number; vy: number; life: number; decay: number; r: number; hue: number; type?: string; }
interface FloatText { x: number; y: number; text: string; color: string; life: number; decay: number; }

// ===================== GAME COMPONENT =====================
export default function Game() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<"start" | "play" | "over">("start");
  const rafRef = useRef<number>(0);

  // HUD refs
  const scoreRef = useRef(0);
  const timeRef = useRef(60);
  const scoreElRef = useRef<HTMLDivElement>(null);
  const timerElRef = useRef<HTMLDivElement>(null);
  const timerBarRef = useRef<HTMLDivElement>(null);
  const startScreenRef = useRef<HTMLDivElement>(null);
  const gameoverScreenRef = useRef<HTMLDivElement>(null);
  const finalScoreRef = useRef<HTMLDivElement>(null);
  const rankMsgRef = useRef<HTMLDivElement>(null);

  // Game data refs
  const starsRef = useRef<Star[]>([]);
  const crystalsRef = useRef<Crystal[]>([]);
  const asteroidsRef = useRef<Asteroid[]>([]);
  const explosionsRef = useRef<Particle[]>([]);
  const collectParticlesRef = useRef<Particle[]>([]);
  const floatTextsRef = useRef<FloatText[]>([]);
  const moonCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const playerRef = useRef({ x: 0, y: 0, vx: 0, vy: 0, angle: 0, trail: [] as {x:number;y:number}[] });
  const flashTimerRef = useRef(0);
  const shakeRef = useRef({ x: 0, y: 0, dur: 0 });
  const timerAccRef = useRef(0);
  const lastTimeRef = useRef(0);
  const keysRef = useRef<Record<string, boolean>>({});
  const touchRef = useRef({ up: false, down: false, left: false, right: false });

  const MOON_RADIUS = 70;
  const PLAYER_RADIUS = 14;
  const PLAYER_SPEED = 220;
  const PLAYER_FRICTION = 0.88;
  const CRYSTAL_RADIUS = 11;
  const ASTEROID_RADIUS = 16;

  const getDims = useCallback(() => {
    const c = canvasRef.current;
    if (!c) return { W: 0, H: 0, cx: 0, cy: 0 };
    return { W: c.width, H: c.height, cx: c.width / 2, cy: c.height / 2 };
  }, []);

  // ---- Stars ----
  const initStars = useCallback(() => {
    const { W, H } = getDims();
    const counts = [120, 60, 25];
    const speeds = [0.008, 0.02, 0.045];
    starsRef.current = [];
    for (let layer = 0; layer < 3; layer++) {
      for (let i = 0; i < counts[layer]; i++) {
        starsRef.current.push({
          x: Math.random() * W, y: Math.random() * H,
          r: (layer + 1) * 0.6 * (0.5 + Math.random()),
          speed: speeds[layer],
          opacity: 0.3 + Math.random() * 0.7,
          twinkle: Math.random() * Math.PI * 2,
          twinkleSpeed: 0.01 + Math.random() * 0.04,
          layer
        });
      }
    }
  }, [getDims]);

  // ---- Moon canvas ----
  const buildMoonCanvas = useCallback(() => {
    const mc = document.createElement("canvas");
    const r = MOON_RADIUS + 60;
    mc.width = mc.height = r * 2;
    const ctx = mc.getContext("2d")!;
    const mid = r;
    const grd = ctx.createRadialGradient(mid, mid, MOON_RADIUS * 0.5, mid, mid, r);
    grd.addColorStop(0, "rgba(200,230,255,0.18)");
    grd.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, r * 2, r * 2);
    const g2 = ctx.createRadialGradient(mid - 18, mid - 18, 4, mid, mid, MOON_RADIUS);
    g2.addColorStop(0, "#e8f0ff");
    g2.addColorStop(0.4, "#c8d8f0");
    g2.addColorStop(1, "#8090b0");
    ctx.beginPath();
    ctx.arc(mid, mid, MOON_RADIUS, 0, Math.PI * 2);
    ctx.fillStyle = g2;
    ctx.fill();
    const craters = [
      { x: -22, y: -18, r: 9 }, { x: 14, y: 20, r: 7 }, { x: 24, y: -8, r: 5 },
      { x: -5, y: 28, r: 4 }, { x: -30, y: 12, r: 6 }
    ];
    for (const cr of craters) {
      ctx.beginPath();
      ctx.arc(mid + cr.x, mid + cr.y, cr.r, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(0,0,0,0.12)";
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.08)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    moonCanvasRef.current = mc;
  }, []);

  // ---- Spawn helpers ----
  const randomEdgeSafePos = useCallback((minDist: number) => {
    const { W, H, cx, cy } = getDims();
    let x = 0, y = 0, attempts = 0;
    do {
      const margin = 60;
      x = margin + Math.random() * (W - margin * 2);
      y = margin + Math.random() * (H - margin * 2);
      attempts++;
    } while (Math.hypot(x - cx, y - cy) < MOON_RADIUS + minDist && attempts < 50);
    return { x, y };
  }, [getDims]);

  const spawnCrystal = useCallback(() => {
    const pos = randomEdgeSafePos(80);
    crystalsRef.current.push({ x: pos.x, y: pos.y, hue: 180 + Math.random() * 80, pulse: Math.random() * Math.PI * 2, scale: 0, alive: true });
  }, [randomEdgeSafePos]);

  const genAsteroidPoints = (): AsteroidPoint[] => {
    const n = 7 + Math.floor(Math.random() * 4);
    return Array.from({ length: n }, (_, i) => ({ a: (i / n) * Math.PI * 2, r: 0.7 + Math.random() * 0.45 }));
  };

  const addAsteroid = useCallback(() => {
    const { W, H, cx, cy } = getDims();
    const side = Math.floor(Math.random() * 4);
    let x: number, y: number;
    const spd = 28 + Math.random() * 32;
    if (side === 0) { x = -30; y = Math.random() * H; }
    else if (side === 1) { x = W + 30; y = Math.random() * H; }
    else if (side === 2) { x = Math.random() * W; y = -30; }
    else { x = Math.random() * W; y = H + 30; }
    const tx = cx + (Math.random() - 0.5) * W * 0.5;
    const ty = cy + (Math.random() - 0.5) * H * 0.5;
    const len = Math.hypot(tx - x, ty - y) || 1;
    asteroidsRef.current.push({ x, y, vx: (tx - x) / len * spd, vy: (ty - y) / len * spd, rot: Math.random() * Math.PI * 2, rotSpeed: (Math.random() - 0.5) * 1.5, r: ASTEROID_RADIUS * (0.8 + Math.random() * 0.6), points: genAsteroidPoints() });
  }, [getDims]);

  const spawnAsteroids = useCallback(() => {
    const { W } = getDims();
    asteroidsRef.current = [];
    const count = Math.min(3 + Math.floor(W / 400), 5);
    for (let i = 0; i < count; i++) addAsteroid();
  }, [getDims, addAsteroid]);

  const spawnExplosion = useCallback((x: number, y: number) => {
    for (let i = 0; i < 20; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = 20 + Math.random() * 120;
      explosionsRef.current.push({ x, y, vx: Math.cos(angle) * spd, vy: Math.sin(angle) * spd, life: 1, decay: 0.8 + Math.random() * 0.7, r: 2 + Math.random() * 4, hue: Math.random() * 40, type: Math.random() < 0.5 ? "circle" : "spark" });
    }
    shakeRef.current = { x: (Math.random() - 0.5) * 14, y: (Math.random() - 0.5) * 14, dur: 0.25 };
  }, []);

  const spawnCollectParticle = useCallback((x: number, y: number, hue: number) => {
    for (let i = 0; i < 10; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = 30 + Math.random() * 80;
      collectParticlesRef.current.push({ x, y, vx: Math.cos(angle) * spd, vy: Math.sin(angle) * spd, life: 1, decay: 1.5 + Math.random(), r: 2 + Math.random() * 3, hue });
    }
  }, []);

  const spawnFloatText = useCallback((x: number, y: number, text: string, color: string) => {
    floatTextsRef.current.push({ x, y, text, color, life: 1, decay: 1.8 });
  }, []);

  // ---- HUD ----
  const updateHUD = useCallback(() => {
    if (scoreElRef.current) scoreElRef.current.textContent = String(scoreRef.current);
    if (timerElRef.current) timerElRef.current.textContent = String(Math.ceil(timeRef.current));
    if (timerBarRef.current) {
      timerBarRef.current.style.width = (timeRef.current / 60 * 100) + "%";
      if (timeRef.current <= 10) {
        timerBarRef.current.style.background = "linear-gradient(90deg,#f44,#f88)";
        timerBarRef.current.style.boxShadow = "0 0 10px #f44";
      } else {
        timerBarRef.current.style.background = "linear-gradient(90deg,#4af,#a4f)";
        timerBarRef.current.style.boxShadow = "0 0 8px #4af";
      }
    }
  }, []);

  // ---- Start game ----
  const startGame = useCallback(() => {
    getACtx();
    scoreRef.current = 0;
    timeRef.current = 60;
    timerAccRef.current = 0;
    crystalsRef.current = [];
    asteroidsRef.current = [];
    explosionsRef.current = [];
    collectParticlesRef.current = [];
    floatTextsRef.current = [];
    flashTimerRef.current = 0;
    shakeRef.current = { x: 0, y: 0, dur: 0 };
    const { cx, cy } = getDims();
    const p = playerRef.current;
    p.x = cx; p.y = cy - 180; p.vx = 60; p.vy = 0; p.angle = Math.PI / 2; p.trail = [];
    spawnCrystal(); spawnCrystal();
    spawnAsteroids();
    updateHUD();
    startScreenRef.current?.classList.add("hidden");
    gameoverScreenRef.current?.classList.add("hidden");
    stateRef.current = "play";
  }, [getDims, spawnCrystal, spawnAsteroids, updateHUD]);

  const endGame = useCallback(() => {
    stateRef.current = "over";
    playGameOver();
    if (finalScoreRef.current) finalScoreRef.current.textContent = String(scoreRef.current);
    const s = scoreRef.current;
    let msg = s >= 30 ? "🏆 LEGENDARY PILOT!" : s >= 20 ? "⭐ STELLAR PERFORMANCE!" : s >= 10 ? "🚀 GOOD FLYING!" : "🌙 KEEP TRAINING, CADET";
    if (rankMsgRef.current) rankMsgRef.current.textContent = msg;
    gameoverScreenRef.current?.classList.remove("hidden");
  }, []);

  // ---- Draw helpers ----
  const drawMoon = useCallback((ctx: CanvasRenderingContext2D) => {
    const mc = moonCanvasRef.current;
    if (!mc) return;
    const { cx, cy } = getDims();
    const r = MOON_RADIUS + 60;
    ctx.drawImage(mc, cx - r, cy - r);
  }, [getDims]);

  const drawCrystal = useCallback((ctx: CanvasRenderingContext2D, c: Crystal, dt: number) => {
    c.pulse += dt * 3;
    if (c.scale < 1) c.scale = Math.min(1, c.scale + dt * 4);
    const s = c.scale;
    const glow = 0.6 + 0.4 * Math.sin(c.pulse);
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.scale(s, s);
    const grd = ctx.createRadialGradient(0, 0, 2, 0, 0, CRYSTAL_RADIUS * 2.5);
    grd.addColorStop(0, `hsla(${c.hue},100%,70%,${0.6 * glow})`);
    grd.addColorStop(1, `hsla(${c.hue},100%,60%,0)`);
    ctx.beginPath(); ctx.arc(0, 0, CRYSTAL_RADIUS * 2.5, 0, Math.PI * 2);
    ctx.fillStyle = grd; ctx.fill();
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 - Math.PI / 6;
      const r2 = i % 2 === 0 ? CRYSTAL_RADIUS : CRYSTAL_RADIUS * 0.6;
      if (i === 0) ctx.moveTo(Math.cos(a) * r2, Math.sin(a) * r2);
      else ctx.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
    }
    ctx.closePath();
    ctx.fillStyle = `hsla(${c.hue},100%,65%,0.9)`;
    ctx.shadowColor = `hsla(${c.hue},100%,70%,1)`;
    ctx.shadowBlur = 16 * glow;
    ctx.fill();
    ctx.strokeStyle = `hsla(${c.hue},100%,90%,0.8)`;
    ctx.lineWidth = 1.5; ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.beginPath(); ctx.arc(-3, -3, 4, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,255,255,0.5)"; ctx.fill();
    ctx.restore();
  }, []);

  const drawAsteroid = useCallback((ctx: CanvasRenderingContext2D, a: Asteroid) => {
    ctx.save();
    ctx.translate(a.x, a.y); ctx.rotate(a.rot);
    ctx.shadowColor = "#ff4422"; ctx.shadowBlur = 14;
    ctx.beginPath();
    for (let i = 0; i < a.points.length; i++) {
      const p = a.points[i];
      const x = Math.cos(p.a) * a.r * p.r;
      const y = Math.sin(p.a) * a.r * p.r;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, a.r);
    g.addColorStop(0, "#cc4422"); g.addColorStop(1, "#882211");
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = "#ff6644"; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.shadowBlur = 0; ctx.restore();
  }, []);

  const drawPlayer = useCallback((ctx: CanvasRenderingContext2D) => {
    const p = playerRef.current;
    for (let i = p.trail.length - 1; i >= 0; i--) {
      const t = p.trail[i];
      const alpha = (i / p.trail.length) * 0.35;
      ctx.beginPath(); ctx.arc(t.x, t.y, 4 * (i / p.trail.length), 0, Math.PI * 2);
      ctx.fillStyle = `rgba(80,200,255,${alpha})`; ctx.fill();
    }
    ctx.save();
    ctx.translate(p.x, p.y); ctx.rotate(p.angle - Math.PI / 2);
    ctx.shadowColor = "#4af"; ctx.shadowBlur = 20;
    ctx.beginPath();
    ctx.moveTo(0, -PLAYER_RADIUS);
    ctx.lineTo(PLAYER_RADIUS * 0.6, PLAYER_RADIUS * 0.7);
    ctx.lineTo(0, PLAYER_RADIUS * 0.3);
    ctx.lineTo(-PLAYER_RADIUS * 0.6, PLAYER_RADIUS * 0.7);
    ctx.closePath();
    const sg = ctx.createLinearGradient(0, -PLAYER_RADIUS, 0, PLAYER_RADIUS);
    sg.addColorStop(0, "#e0f4ff"); sg.addColorStop(1, "#4488cc");
    ctx.fillStyle = sg; ctx.fill();
    ctx.strokeStyle = "rgba(100,220,255,0.8)"; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, -4, 4, 6, 0, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(150,230,255,0.6)"; ctx.fill();
    const speed = Math.hypot(p.vx, p.vy);
    if (speed > 10) {
      const flameLen = Math.min(speed / 8, 14);
      const flicker = 0.8 + Math.random() * 0.4;
      ctx.beginPath();
      ctx.moveTo(-4, PLAYER_RADIUS * 0.4);
      ctx.lineTo(0, PLAYER_RADIUS * 0.4 + flameLen * flicker);
      ctx.lineTo(4, PLAYER_RADIUS * 0.4);
      ctx.fillStyle = "rgba(100,200,255,0.8)"; ctx.fill();
    }
    ctx.shadowBlur = 0; ctx.restore();
  }, []);

  const drawStars = useCallback((ctx: CanvasRenderingContext2D, dt: number) => {
    const { W, H } = getDims();
    const p = playerRef.current;
    for (const s of starsRef.current) {
      s.twinkle += s.twinkleSpeed;
      const tw = 0.6 + 0.4 * Math.sin(s.twinkle);
      s.x -= s.speed * p.vx * dt * 0.4;
      s.y -= s.speed * p.vy * dt * 0.4;
      if (s.x < -5) s.x = W + 5;
      if (s.x > W + 5) s.x = -5;
      if (s.y < -5) s.y = H + 5;
      if (s.y > H + 5) s.y = -5;
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255,255,255,${s.opacity * tw})`; ctx.fill();
    }
  }, [getDims]);

  // ---- Input ----
  const anyLeft  = useCallback(() => keysRef.current["ArrowLeft"]  || keysRef.current["a"] || keysRef.current["A"] || touchRef.current.left,  []);
  const anyRight = useCallback(() => keysRef.current["ArrowRight"] || keysRef.current["d"] || keysRef.current["D"] || touchRef.current.right, []);
  const anyUp    = useCallback(() => keysRef.current["ArrowUp"]    || keysRef.current["w"] || keysRef.current["W"] || touchRef.current.up,    []);
  const anyDown  = useCallback(() => keysRef.current["ArrowDown"]  || keysRef.current["s"] || keysRef.current["S"] || touchRef.current.down,  []);

  // ---- Update ----
  const update = useCallback((dt: number) => {
    const { W, H, cx, cy } = getDims();
    const prevSec = Math.ceil(timeRef.current);
    timeRef.current -= dt;
    if (Math.ceil(timeRef.current) < prevSec && timeRef.current > 0) playTick();
    if (timeRef.current <= 0) { timeRef.current = 0; updateHUD(); endGame(); return; }

    const shake = shakeRef.current;
    if (shake.dur > 0) { shake.dur -= dt; shake.x *= 0.85; shake.y *= 0.85; }
    else { shake.x = 0; shake.y = 0; }

    const p = playerRef.current;
    let ax = 0, ay = 0;
    if (anyLeft())  ax -= PLAYER_SPEED;
    if (anyRight()) ax += PLAYER_SPEED;
    if (anyUp())    ay -= PLAYER_SPEED;
    if (anyDown())  ay += PLAYER_SPEED;
    if (ax !== 0 && ay !== 0) { ax *= 0.707; ay *= 0.707; }
    p.vx += ax * dt; p.vy += ay * dt;
    p.vx *= Math.pow(PLAYER_FRICTION, dt * 60);
    p.vy *= Math.pow(PLAYER_FRICTION, dt * 60);
    const spd = Math.hypot(p.vx, p.vy);
    if (spd > 10) p.angle = Math.atan2(p.vy, p.vx) + Math.PI / 2;
    p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.x < -20) p.x = W + 20;
    if (p.x > W + 20) p.x = -20;
    if (p.y < -20) p.y = H + 20;
    if (p.y > H + 20) p.y = -20;

    const moonDist = Math.hypot(p.x - cx, p.y - cy);
    if (moonDist < MOON_RADIUS + PLAYER_RADIUS - 2) {
      const ang = Math.atan2(p.y - cy, p.x - cx);
      const push = MOON_RADIUS + PLAYER_RADIUS;
      p.x = cx + Math.cos(ang) * push; p.y = cy + Math.sin(ang) * push;
      const dot = p.vx * Math.cos(ang) + p.vy * Math.sin(ang);
      if (dot < 0) { p.vx -= dot * Math.cos(ang) * 1.6; p.vy -= dot * Math.sin(ang) * 1.6; }
    }

    p.trail.push({ x: p.x, y: p.y });
    if (p.trail.length > 22) p.trail.shift();

    crystalsRef.current = crystalsRef.current.filter(c => {
      if (!c.alive) return false;
      if (Math.hypot(p.x - c.x, p.y - c.y) < PLAYER_RADIUS + CRYSTAL_RADIUS) {
        scoreRef.current = Math.max(0, scoreRef.current + 1);
        playCollect();
        spawnCollectParticle(c.x, c.y, c.hue);
        spawnFloatText(c.x, c.y - 20, "+1", `hsl(${c.hue},100%,70%)`);
        spawnCrystal();
        updateHUD();
        return false;
      }
      return true;
    });
    while (crystalsRef.current.length < 2) spawnCrystal();

    for (const a of asteroidsRef.current) {
      a.x += a.vx * dt; a.y += a.vy * dt; a.rot += a.rotSpeed * dt;
      if (a.x < -50 || a.x > W + 50 || a.y < -50 || a.y > H + 50) {
        a.x = cx + (Math.random() - 0.5) * W * 0.4;
        a.y = cy + (Math.random() - 0.5) * H * 0.4;
        const ang2 = Math.random() * Math.PI * 2;
        const spd2 = 28 + Math.random() * 32;
        a.vx = Math.cos(ang2) * spd2; a.vy = Math.sin(ang2) * spd2;
      }
      if (Math.hypot(p.x - a.x, p.y - a.y) < PLAYER_RADIUS + a.r - 4) {
        spawnExplosion(p.x, p.y); playHit();
        scoreRef.current = Math.max(0, scoreRef.current - 3);
        spawnFloatText(p.x, p.y - 30, "-3", "#ff5544");
        flashTimerRef.current = 0.25;
        updateHUD();
        const ang3 = Math.atan2(p.y - a.y, p.x - a.x);
        p.vx = Math.cos(ang3) * 180; p.vy = Math.sin(ang3) * 180;
        a.x = -100; a.y = -100;
      }
    }

    explosionsRef.current = explosionsRef.current.filter(e => {
      e.x += e.vx * dt; e.y += e.vy * dt;
      e.vx *= Math.pow(0.92, dt * 60); e.vy *= Math.pow(0.92, dt * 60);
      e.life -= e.decay * dt;
      return e.life > 0;
    });
    collectParticlesRef.current = collectParticlesRef.current.filter(e => {
      e.x += e.vx * dt; e.y += e.vy * dt;
      e.vx *= Math.pow(0.85, dt * 60); e.vy *= Math.pow(0.85, dt * 60);
      e.life -= e.decay * dt;
      return e.life > 0;
    });
    floatTextsRef.current = floatTextsRef.current.filter(t => {
      t.y -= 40 * dt; t.life -= t.decay * dt;
      return t.life > 0;
    });
    if (flashTimerRef.current > 0) flashTimerRef.current -= dt;
    updateHUD();
  }, [getDims, updateHUD, endGame, anyLeft, anyRight, anyUp, anyDown, spawnCrystal, spawnCollectParticle, spawnFloatText, spawnExplosion]);

  // ---- Render ----
  const render = useCallback((ctx: CanvasRenderingContext2D, dt: number) => {
    const { W, H, cx, cy } = getDims();
    ctx.save();
    const shake = shakeRef.current;
    if (shake.dur > 0) ctx.translate(shake.x, shake.y);
    const bg = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(W, H));
    bg.addColorStop(0, "#050a1e"); bg.addColorStop(1, "#000510");
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    if (flashTimerRef.current > 0) {
      ctx.fillStyle = `rgba(255,50,20,${flashTimerRef.current * 1.2})`;
      ctx.fillRect(0, 0, W, H);
    }
    drawStars(ctx, dt);
    drawMoon(ctx);
    for (const c of crystalsRef.current) drawCrystal(ctx, c, dt);
    for (const e of collectParticlesRef.current) {
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r * e.life, 0, Math.PI * 2);
      ctx.fillStyle = `hsla(${e.hue},100%,70%,${e.life})`; ctx.fill();
    }
    for (const a of asteroidsRef.current) drawAsteroid(ctx, a);
    for (const e of explosionsRef.current) {
      if (e.type === "spark") {
        ctx.beginPath(); ctx.moveTo(e.x, e.y);
        ctx.lineTo(e.x - e.vx * 0.05, e.y - e.vy * 0.05);
        ctx.strokeStyle = `hsla(${e.hue},100%,65%,${e.life})`;
        ctx.lineWidth = e.r * 0.6; ctx.stroke();
      } else {
        ctx.beginPath(); ctx.arc(e.x, e.y, e.r * e.life, 0, Math.PI * 2);
        ctx.fillStyle = `hsla(${e.hue},100%,65%,${e.life * 0.9})`; ctx.fill();
      }
    }
    drawPlayer(ctx);
    for (const t of floatTextsRef.current) {
      ctx.save(); ctx.globalAlpha = Math.min(1, t.life * 1.5);
      ctx.font = `bold ${22 + (1 - t.life) * 6}px system-ui,sans-serif`;
      ctx.textAlign = "center"; ctx.fillStyle = t.color;
      ctx.shadowColor = t.color; ctx.shadowBlur = 10;
      ctx.fillText(t.text, t.x, t.y); ctx.restore();
    }
    ctx.restore();
  }, [getDims, drawStars, drawMoon, drawCrystal, drawAsteroid, drawPlayer]);

  const renderIdle = useCallback((ctx: CanvasRenderingContext2D, dt: number) => {
    const { W, H, cx, cy } = getDims();
    const bg = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(W, H));
    bg.addColorStop(0, "#050a1e"); bg.addColorStop(1, "#000510");
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    for (const s of starsRef.current) {
      s.twinkle += s.twinkleSpeed;
      const tw = 0.6 + 0.4 * Math.sin(s.twinkle);
      s.x -= s.speed * 15 * dt;
      if (s.x < -5) s.x = W + 5;
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(255,255,255,${s.opacity * tw})`; ctx.fill();
    }
    drawMoon(ctx);
  }, [getDims, drawMoon]);

  // ---- Game loop ----
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      buildMoonCanvas();
      if (stateRef.current === "start") initStars();
    };
    resize();
    initStars();
    buildMoonCanvas();

    window.addEventListener("resize", resize);
    const onKey = (e: KeyboardEvent) => {
      // Prevent arrow keys from scrolling
      if (["ArrowUp","ArrowDown","ArrowLeft","ArrowRight"," "].includes(e.key)) e.preventDefault();
      keysRef.current[e.key] = e.type === "keydown";
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);

    let lastTime = 0;
    const loop = (now: number) => {
      const dt = Math.min((now - (lastTime || now)) / 1000, 0.05);
      lastTime = now;
      const ctx = canvas.getContext("2d");
      if (!ctx) { rafRef.current = requestAnimationFrame(loop); return; }
      if (stateRef.current === "play") { update(dt); render(ctx, dt); }
      else renderIdle(ctx, dt);
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafRef.current);
      window.removeEventListener("resize", resize);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
    };
  }, [buildMoonCanvas, initStars, update, render, renderIdle]);

  // ---- Touch binding ----
  const bindTouch = useCallback((dir: keyof typeof touchRef.current) => ({
    onTouchStart: (e: React.TouchEvent) => { e.preventDefault(); touchRef.current[dir] = true; },
    onTouchEnd: (e: React.TouchEvent) => { e.preventDefault(); touchRef.current[dir] = false; },
    onMouseDown: () => { touchRef.current[dir] = true; },
    onMouseUp: () => { touchRef.current[dir] = false; },
    onMouseLeave: () => { touchRef.current[dir] = false; },
  }), []);

  return (
    <div style={{ position: "fixed", inset: 0, background: "#000", overflow: "hidden", userSelect: "none", touchAction: "none" }}>
      <canvas ref={canvasRef} style={{ display: "block", position: "fixed", top: 0, left: 0 }} />

      {/* HUD */}
      <div style={{ position: "fixed", top: 0, left: 0, right: 0, pointerEvents: "none", zIndex: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", padding: "18px 24px" }}>
          {[
            { label: "SCORE", ref: scoreElRef, val: "0" },
            { label: "TIME", ref: timerElRef, val: "60" },
          ].map(({ label, ref: elRef, val }) => (
            <div key={label} style={{ background: "rgba(10,20,50,0.75)", border: "1px solid rgba(100,180,255,0.3)", borderRadius: 12, padding: "8px 18px", minWidth: 90, textAlign: "center", backdropFilter: "blur(6px)" }}>
              <div style={{ fontSize: 11, letterSpacing: 2, textTransform: "uppercase", color: "rgba(100,180,255,0.8)", marginBottom: 2 }}>{label}</div>
              <div ref={elRef} style={{ fontSize: 26, fontWeight: 700, color: "#fff" }}>{val}</div>
            </div>
          ))}
        </div>
      </div>
      <div style={{ position: "fixed", bottom: 0, left: 0, right: 0, height: 4, background: "rgba(255,255,255,0.1)", zIndex: 10 }}>
        <div ref={timerBarRef} style={{ height: "100%", width: "100%", background: "linear-gradient(90deg,#4af,#a4f)", boxShadow: "0 0 8px #4af", transition: "width 0.1s linear" }} />
      </div>

      {/* Start Screen */}
      <div ref={startScreenRef} style={{ position: "fixed", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", zIndex: 20, background: "rgba(0,5,20,0.85)", backdropFilter: "blur(8px)" }}>
        <div style={{ fontSize: "clamp(36px,8vw,72px)", fontWeight: 900, letterSpacing: 4, background: "linear-gradient(135deg,#4af 0%,#a4f 50%,#f4a 100%)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", backgroundClip: "text", textTransform: "uppercase", marginBottom: 8 }}>Moon Magnet</div>
        <div style={{ color: "rgba(150,200,255,0.7)", fontSize: 14, letterSpacing: 3, textTransform: "uppercase", marginBottom: 40 }}>Collect crystals · Dodge asteroids</div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 40, maxWidth: 420, width: "90%" }}>
          {[
            { icon: "💠", title: "Crystals", desc: "Collect for +1 point each" },
            { icon: "☄️", title: "Asteroids", desc: "Avoid them — −3 points" },
            { icon: "⌨️", title: "Controls", desc: "WASD or Arrow Keys" },
            { icon: "⏱️", title: "60 Seconds", desc: "Score as high as you can!" },
          ].map(({ icon, title, desc }) => (
            <div key={title} style={{ background: "rgba(20,40,80,0.6)", border: "1px solid rgba(100,180,255,0.2)", borderRadius: 10, padding: "12px 16px", color: "#cde", fontSize: 13, lineHeight: 1.5 }}>
              <div style={{ fontSize: 18, marginBottom: 4 }}>{icon}</div>
              <strong style={{ color: "#8cf" }}>{title}</strong><br />{desc}
            </div>
          ))}
        </div>
        <button onClick={startGame} style={{ background: "linear-gradient(135deg,#2255cc,#5522cc)", color: "#fff", border: "none", borderRadius: 14, padding: "16px 48px", fontSize: 18, fontWeight: 700, letterSpacing: 2, textTransform: "uppercase", cursor: "pointer", boxShadow: "0 0 30px rgba(80,100,255,0.5)" }}>
          LAUNCH
        </button>
      </div>

      {/* Game Over Screen */}
      <div ref={gameoverScreenRef} className="hidden" style={{ position: "fixed", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", zIndex: 20, background: "rgba(0,5,20,0.85)", backdropFilter: "blur(8px)" }}>
        <div style={{ fontSize: "clamp(28px,6vw,56px)", fontWeight: 900, color: "#fff", letterSpacing: 3, textTransform: "uppercase", marginBottom: 6 }}>Time's Up!</div>
        <div style={{ color: "rgba(150,200,255,0.7)", fontSize: 13, letterSpacing: 3, textTransform: "uppercase", marginBottom: 4 }}>Final Score</div>
        <div ref={finalScoreRef} style={{ fontSize: "clamp(48px,12vw,96px)", fontWeight: 900, background: "linear-gradient(135deg,#4af,#a4f)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent", backgroundClip: "text", marginBottom: 8 }}>0</div>
        <div ref={rankMsgRef} style={{ color: "#adf", fontSize: 15, letterSpacing: 2, marginBottom: 36 }} />
        <button onClick={startGame} style={{ background: "linear-gradient(135deg,#2255cc,#5522cc)", color: "#fff", border: "none", borderRadius: 14, padding: "16px 48px", fontSize: 18, fontWeight: 700, letterSpacing: 2, textTransform: "uppercase", cursor: "pointer", boxShadow: "0 0 30px rgba(80,100,255,0.5)" }}>
          Play Again
        </button>
      </div>

      {/* Touch D-Pad (shown on touch devices via media query handled via className) */}
      <div className="touch-dpad" style={{ position: "fixed", bottom: 24, left: "50%", transform: "translateX(-50%)", zIndex: 15, display: "none" }}>
        <div style={{ display: "grid", gridTemplateColumns: "56px 56px 56px", gridTemplateRows: "56px 56px 56px", gap: 4 }}>
          <span />
          <button {...bindTouch("up")}   style={dpadStyle}>▲</button>
          <span />
          <button {...bindTouch("left")} style={dpadStyle}>◀</button>
          <span />
          <button {...bindTouch("right")}style={dpadStyle}>▶</button>
          <span />
          <button {...bindTouch("down")} style={dpadStyle}>▼</button>
          <span />
        </div>
      </div>
    </div>
  );
}

const dpadStyle: React.CSSProperties = {
  background: "rgba(80,140,255,0.25)",
  border: "1px solid rgba(100,180,255,0.4)",
  borderRadius: 10,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  color: "rgba(180,220,255,0.8)",
  fontSize: 22,
  cursor: "pointer",
  WebkitTapHighlightColor: "transparent",
};
