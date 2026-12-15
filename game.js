(() => {
  "use strict";

  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const W = canvas.width;
  const H = canvas.height;

  // ---- Tuning -------------------------------------------------------------
  const GRAVITY = 1500;       // px/s^2
  const FLAP_SPEED = -430;    // px/s (upward)
  const PIPE_SPEED = 150;     // px/s
  const PIPE_WIDTH = 64;
  const PIPE_GAP = 170;
  const PIPE_SPACING = 210;   // px between pipe pairs
  const GROUND_H = 90;
  const BIRD_X = 100;
  const BIRD_R = 15;

  // ---- State --------------------------------------------------------------
  let state = "ready";        // ready | playing | dead
  let bird, pipes, score, best, groundX, hillX, cloudX, deadAt, flash, time;

  try { best = parseInt(localStorage.getItem("flapHopperBest"), 10) || 0; }
  catch (e) { best = 0; }

  function reset() {
    bird = { y: H / 2 - 40, vy: 0, rot: 0, flapT: 0 };
    pipes = [];
    score = 0;
    groundX = 0;
    flash = 0;
    spawnPipe(W + 80);
    spawnPipe(W + 80 + PIPE_SPACING);
    spawnPipe(W + 80 + PIPE_SPACING * 2);
  }

  function spawnPipe(x) {
    const margin = 70;
    const minTop = margin;
    const maxTop = H - GROUND_H - margin - PIPE_GAP;
    const top = minTop + Math.random() * (maxTop - minTop);
    pipes.push({ x, top, passed: false });
  }

  hillX = 0; cloudX = 0; time = 0; deadAt = 0;
  reset();

  // ---- Sound (tiny WebAudio beeps, no files needed) -----------------------
  let audio = null, muted = false;
  function beep(freq, dur, type, vol, slideTo) {
    if (muted) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      const t = audio.currentTime;
      const o = audio.createOscillator();
      const g = audio.createGain();
      o.type = type || "square";
      o.frequency.setValueAtTime(freq, t);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
      g.gain.setValueAtTime(vol || 0.08, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(audio.destination);
      o.start(t); o.stop(t + dur);
    } catch (e) { /* audio not available */ }
  }
  const sFlap  = () => beep(380, 0.12, "triangle", 0.1, 620);
  const sScore = () => { beep(660, 0.08, "square", 0.06); setTimeout(() => beep(880, 0.1, "square", 0.06), 70); };
  const sHit   = () => beep(220, 0.35, "sawtooth", 0.12, 50);

  // ---- Input --------------------------------------------------------------
  function flap() {
    if (state === "ready") { state = "playing"; }
    if (state === "playing") {
      bird.vy = FLAP_SPEED;
      bird.flapT = 0.18;
      sFlap();
    } else if (state === "dead" && performance.now() - deadAt > 500) {
      reset();
      state = "ready";
    }
  }

  window.addEventListener("keydown", (e) => {
    if (e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW") {
      e.preventDefault();
      if (!e.repeat) flap();
    } else if (e.code === "KeyM") {
      muted = !muted;
    }
  });
  canvas.addEventListener("pointerdown", (e) => { e.preventDefault(); flap(); });

  // ---- Update -------------------------------------------------------------
  function die() {
    state = "dead";
    deadAt = performance.now();
    flash = 1;
    sHit();
    if (score > best) {
      best = score;
      try { localStorage.setItem("flapHopperBest", String(best)); } catch (e) {}
    }
  }

  function update(dt) {
    time += dt;
    cloudX = (cloudX + 12 * dt) % W;
    if (flash > 0) flash = Math.max(0, flash - dt * 3);

    if (state === "ready") {
      bird.y = H / 2 - 40 + Math.sin(time * 4) * 8;
      bird.rot = 0;
      groundX = (groundX + PIPE_SPEED * dt) % 24;
      hillX = (hillX + 30 * dt) % W;
      return;
    }

    if (state === "playing") {
      groundX = (groundX + PIPE_SPEED * dt) % 24;
      hillX = (hillX + 30 * dt) % W;
    }

    // Bird physics (also runs while falling after death)
    bird.vy += GRAVITY * dt;
    bird.y += bird.vy * dt;
    bird.flapT = Math.max(0, bird.flapT - dt);
    bird.rot = Math.max(-0.45, Math.min(1.4, bird.vy / 520));

    const floor = H - GROUND_H - BIRD_R;
    if (bird.y > floor) {
      bird.y = floor;
      bird.vy = 0;
      if (state === "playing") die();
    }
    if (bird.y < BIRD_R) { bird.y = BIRD_R; bird.vy = Math.max(bird.vy, 0); }

    if (state !== "playing") return;

    // Pipes
    for (const p of pipes) p.x -= PIPE_SPEED * dt;
    if (pipes[0].x + PIPE_WIDTH < -10) {
      pipes.shift();
      const last = pipes[pipes.length - 1];
      spawnPipe(last.x + PIPE_SPACING);
    }

    for (const p of pipes) {
      // score
      if (!p.passed && p.x + PIPE_WIDTH < BIRD_X - BIRD_R) {
        p.passed = true;
        score++;
        sScore();
      }
      // collision (circle vs two rects)
      if (circleRect(BIRD_X, bird.y, BIRD_R - 2, p.x, 0, PIPE_WIDTH, p.top) ||
          circleRect(BIRD_X, bird.y, BIRD_R - 2, p.x, p.top + PIPE_GAP, PIPE_WIDTH, H)) {
        die();
        break;
      }
    }
  }

  function circleRect(cx, cy, r, rx, ry, rw, rh) {
    const nx = Math.max(rx, Math.min(cx, rx + rw));
    const ny = Math.max(ry, Math.min(cy, ry + rh));
    const dx = cx - nx, dy = cy - ny;
    return dx * dx + dy * dy < r * r;
  }

  // ---- Drawing ------------------------------------------------------------
  function drawSky() {
    const g = ctx.createLinearGradient(0, 0, 0, H - GROUND_H);
    g.addColorStop(0, "#3b2a6b");
    g.addColorStop(0.55, "#c4568a");
    g.addColorStop(1, "#ffb86b");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // sun
    ctx.fillStyle = "rgba(255, 236, 190, 0.9)";
    ctx.beginPath();
    ctx.arc(W * 0.72, H - GROUND_H - 120, 46, 0, Math.PI * 2);
    ctx.fill();

    // clouds
    ctx.fillStyle = "rgba(255, 220, 220, 0.35)";
    for (let i = 0; i < 3; i++) {
      const x = ((i * 170 - cloudX * (1 + i * 0.3)) % (W + 120) + W + 120) % (W + 120) - 60;
      const y = 90 + i * 70;
      ctx.beginPath();
      ctx.ellipse(x, y, 42, 14, 0, 0, Math.PI * 2);
      ctx.ellipse(x + 24, y - 8, 30, 12, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // hills (two parallax layers)
    hillLayer("#6b3a6e", 0.5, 70, 110);
    hillLayer("#4a2a58", 1, 50, 70);
  }

  function hillLayer(color, speedMul, amp, base) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, H - GROUND_H);
    const off = hillX * speedMul;
    for (let x = 0; x <= W; x += 6) {
      const y = H - GROUND_H - base + Math.sin((x + off) / 55 * speedMul + speedMul) * (amp * 0.35)
                + Math.sin((x + off) / 23) * 6;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H - GROUND_H);
    ctx.closePath();
    ctx.fill();
  }

  function drawPipe(p) {
    const body = "#7a4f3a", light = "#9b6a50", dark = "#4e3023";
    const capH = 24, capOver = 5;

    const drawCol = (y, h, capY) => {
      ctx.fillStyle = body;
      ctx.fillRect(p.x, y, PIPE_WIDTH, h);
      ctx.fillStyle = light;
      ctx.fillRect(p.x + 6, y, 8, h);
      ctx.fillStyle = dark;
      ctx.fillRect(p.x + PIPE_WIDTH - 10, y, 10, h);
      // cap
      ctx.fillStyle = body;
      ctx.fillRect(p.x - capOver, capY, PIPE_WIDTH + capOver * 2, capH);
      ctx.fillStyle = light;
      ctx.fillRect(p.x - capOver + 4, capY, 8, capH);
      ctx.fillStyle = dark;
      ctx.fillRect(p.x + PIPE_WIDTH + capOver - 10, capY, 10, capH);
      ctx.strokeStyle = "#2c1a12";
      ctx.lineWidth = 2;
      ctx.strokeRect(p.x - capOver, capY, PIPE_WIDTH + capOver * 2, capH);
    };

    drawCol(0, p.top, p.top - capH);
    drawCol(p.top + PIPE_GAP, H, p.top + PIPE_GAP);
  }

  function drawGround() {
    const y = H - GROUND_H;
    ctx.fillStyle = "#2e1d3a";
    ctx.fillRect(0, y, W, GROUND_H);
    ctx.fillStyle = "#ffcf7a";
    ctx.fillRect(0, y, W, 6);
    // moving stripes
    ctx.fillStyle = "#3d2a4d";
    for (let x = -24 + (-groundX); x < W + 24; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, y + 6);
      ctx.lineTo(x + 12, y + 6);
      ctx.lineTo(x + 2, y + GROUND_H);
      ctx.lineTo(x - 10, y + GROUND_H);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawBird() {
    ctx.save();
    ctx.translate(BIRD_X, bird.y);
    ctx.rotate(bird.rot);

    // tail
    ctx.fillStyle = "#e2503d";
    ctx.beginPath();
    ctx.moveTo(-12, -2);
    ctx.lineTo(-24, -7);
    ctx.lineTo(-22, 2);
    ctx.lineTo(-24, 8);
    ctx.lineTo(-12, 4);
    ctx.closePath();
    ctx.fill();

    // body
    ctx.fillStyle = "#ff7a45";
    ctx.beginPath();
    ctx.ellipse(0, 0, 17, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#7a2a1a";
    ctx.lineWidth = 2;
    ctx.stroke();

    // belly
    ctx.fillStyle = "#ffe2b8";
    ctx.beginPath();
    ctx.ellipse(3, 6, 10, 6, 0, 0, Math.PI);
    ctx.fill();

    // wing
    const up = bird.flapT > 0 || (state === "ready" && Math.sin(time * 14) > 0);
    ctx.fillStyle = "#e2503d";
    ctx.beginPath();
    if (up) {
      ctx.ellipse(-4, -6, 9, 5, -0.7, 0, Math.PI * 2);
    } else {
      ctx.ellipse(-4, 4, 9, 5, 0.5, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.stroke();

    // eye
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(8, -5, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#1a1020";
    ctx.beginPath();
    ctx.arc(9.5, -5, 2.4, 0, Math.PI * 2);
    ctx.fill();

    // beak
    ctx.fillStyle = "#ffd23f";
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(26, 3);
    ctx.lineTo(14, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  function text(str, x, y, size, color, align) {
    ctx.font = `bold ${size}px "Trebuchet MS", "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = align || "center";
    ctx.lineJoin = "round";
    ctx.lineWidth = Math.max(4, size / 6);
    ctx.strokeStyle = "#2a1638";
    ctx.strokeText(str, x, y);
    ctx.fillStyle = color || "#fff6e6";
    ctx.fillText(str, x, y);
  }

  function draw() {
    drawSky();
    for (const p of pipes) drawPipe(p);
    drawGround();
    drawBird();

    if (state === "playing") {
      text(String(score), W / 2, 90, 52);
    }

    if (state === "ready") {
      text("Flap Hopper", W / 2, 170, 44, "#ffe2b8");
      text("Tap or press Space to start", W / 2, 400, 20);
      if (best > 0) text("Best: " + best, W / 2, 436, 18, "#ffd23f");
    }

    if (state === "dead") {
      ctx.fillStyle = "rgba(30, 14, 44, 0.55)";
      roundRect(W / 2 - 120, 190, 240, 190, 16);
      ctx.fill();
      text("Game over", W / 2, 240, 34, "#ff9f80");
      text("Score  " + score, W / 2, 290, 26);
      text("Best  " + best, W / 2, 328, 22, "#ffd23f");
      if (performance.now() - deadAt > 500) {
        text("Tap or Space to retry", W / 2, 364, 16);
      }
    }

    if (flash > 0) {
      ctx.fillStyle = `rgba(255, 255, 255, ${flash * 0.7})`;
      ctx.fillRect(0, 0, W, H);
    }

    if (muted) text("muted", W - 8, 22, 13, "#fff6e6", "right");
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // ---- Loop ---------------------------------------------------------------
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.033, (now - last) / 1000);
    last = now;
    update(dt);
    draw();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
