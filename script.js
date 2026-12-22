
(() => {
  "use strict";

  const $ = id => document.getElementById(id);
  const canvas = $("gameCanvas");
  const ctx = canvas.getContext("2d");

  const W = 900, H = 500;
  const DURATION = 30;

  const screens = ["menuScreen", "gameScreen", "resultScreen"];
  const keys = new Set();
  const pressed = new Set();

  let names = ["OYUNCU 1", "OYUNCU 2"];
  let scores = [0, 0];
  let selectedGames = [];
  let history = [];
  let round = 0;
  let isFinalRound = false;
  let current = null;
  let state = "menu";
  let timeLeft = DURATION;
  let lastTime = 0;
  let raf = 0;
  let countdown = 0;
  let countdownValue = 3;
  let messageTimer = 0;
  let objects = [];
  let particles = [];
  let grid = [];
  let ball = null;
  let reactionReady = false;
  let reactionDelay = 0;
  let reactionWinner = -1;
  let roundWinner = -1;
  let roundEnded = false;
  let elapsed = 0;
  let spawnTimer = 0;
  let targetTimer = 0;
  let hazardTimer = 0;
  let players = [];

  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const rand = (min, max) => Math.random() * (max - min) + min;
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  function showScreen(id) {
    screens.forEach(s => $(s).classList.toggle("active", s === id));
  }

  function setMessage(text) {
    $("gameMessage").textContent = text;
    $("gameMessage").classList.remove("hidden");
  }

  function hideMessage() {
    $("gameMessage").classList.add("hidden");
  }

  function player(x, y, color, controls) {
    return {
      x, y, r: 16, color, controls,
      vx: 0, vy: 0, speed: 245,
      points: 0, hits: 0, alive: true,
      facing: controls === 1 ? 1 : -1,
      cooldown: 0, invulnerable: 0,
      distance: 0
    };
  }

  function isTyping(target) {
    if (!target) return false;
    const tag = target.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" ||
      tag === "SELECT" || target.isContentEditable;
  }

  function normalizeKey(e) {
    if (e.code === "ShiftRight") return "P2_SHIFT";
    if (e.code === "ShiftLeft") return "P1_SHIFT";
    return e.code;
  }

  const blockedCodes = new Set([
    "KeyW", "KeyA", "KeyS", "KeyD", "KeyF", "KeyG",
    "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
    "Enter", "ShiftRight"
  ]);

  window.addEventListener("keydown", e => {
    if (isTyping(e.target)) return;
    if (state !== "playing" && state !== "countdown") return;

    const code = normalizeKey(e);
    if (blockedCodes.has(e.code)) e.preventDefault();

    if (!keys.has(code)) pressed.add(code);
    keys.add(code);
  });

  window.addEventListener("keyup", e => {
    const code = normalizeKey(e);
    keys.delete(code);
  });

  window.addEventListener("blur", () => {
    keys.clear();
    pressed.clear();
  });

  function movement(p) {
    const c = p.controls;
    let x = 0, y = 0;

    if (c === 1) {
      if (keys.has("KeyA")) x--;
      if (keys.has("KeyD")) x++;
      if (keys.has("KeyW")) y--;
      if (keys.has("KeyS")) y++;
    } else {
      if (keys.has("ArrowLeft")) x--;
      if (keys.has("ArrowRight")) x++;
      if (keys.has("ArrowUp")) y--;
      if (keys.has("ArrowDown")) y++;
    }

    const len = Math.hypot(x, y) || 1;
    return { x: x / len, y: y / len };
  }

  function actionPressed(p) {
    if (p.controls === 1) {
      return pressed.has("KeyF") || pressed.has("KeyG");
    }
    return pressed.has("Enter") || pressed.has("P2_SHIFT");
  }

  function actionHeld(p) {
    if (p.controls === 1) {
      return keys.has("KeyF") || keys.has("KeyG");
    }
    return keys.has("Enter") || keys.has("P2_SHIFT");
  }

  function movePlayer(p, dt, speed = p.speed) {
    const dir = movement(p);
    p.vx = dir.x * speed;
    p.vy = dir.y * speed;
    p.x = clamp(p.x + p.vx * dt, p.r, W - p.r);
    p.y = clamp(p.y + p.vy * dt, p.r, H - p.r);
    if (dir.x) p.facing = Math.sign(dir.x);
  }

  function resetArena() {
    objects = [];
    particles = [];
    grid = [];
    ball = null;
    reactionReady = false;
    reactionDelay = 0;
    reactionWinner = -1;
    roundWinner = -1;
    roundEnded = false;
    elapsed = 0;
    spawnTimer = 0;
    targetTimer = 0;
    hazardTimer = 0;

    players = [
      player(100, H / 2, "#38bdf8", 1),
      player(W - 100, H / 2, "#fb4f9b", 2)
    ];

    if (current.type === "push") {
      ball = { x: W / 2, y: H / 2, vx: 0, vy: 0, r: 19 };
    }

    if (current.type === "territory") {
      const cols = 18, rows = 10;
      for (let y = 0; y < rows; y++) {
        grid[y] = [];
        for (let x = 0; x < cols; x++) grid[y][x] = 0;
      }
    }

    if (current.type === "collect") {
      for (let i = 0; i < 8; i++) spawnCollectible();
    }

    if (current.type === "target") {
      for (let i = 0; i < 4; i++) spawnTarget();
    }

    if (current.type === "dodge" || current.type === "survive") {
      for (let i = 0; i < 5; i++) spawnHazard();
    }

    if (current.type === "reaction") {
      reactionDelay = rand(1.5, 4.5);
    }
  }

  function spawnCollectible() {
    objects.push({
      kind: "coin",
      x: rand(55, W - 55),
      y: rand(55, H - 55),
      r: 10,
      life: 12
    });
  }

  function spawnTarget() {
    objects.push({
      kind: "target",
      x: rand(100, W - 100),
      y: rand(65, H - 65),
      r: 13,
      vx: rand(-90, 90),
      vy: rand(-80, 80)
    });
  }

  function spawnHazard() {
    objects.push({
      kind: "hazard",
      x: rand(30, W - 30),
      y: rand(-100, -20),
      r: rand(12, 22),
      vy: rand(100, 210),
      vx: rand(-45, 45)
    });
  }

  function spawnProjectile(p) {
    const dir = movement(p);
    const dx = dir.x || p.facing;
    const dy = dir.y;
    objects.push({
      kind: "shot",
      x: p.x + dx * 22,
      y: p.y + dy * 22,
      vx: dx * 520,
      vy: dy * 520,
      owner: p.controls,
      r: 5,
      life: 1.5
    });
  }

  function startTournament() {
    names[0] = $("name1").value.trim() || "OYUNCU 1";
    names[1] = $("name2").value.trim() || "OYUNCU 2";

    scores = [0, 0];
    history = [];
    round = 0;

    const pool = [...window.GAMES];
    selectedGames = [];

    while (selectedGames.length < 10 && pool.length) {
      const index = Math.floor(Math.random() * pool.length);
      selectedGames.push(pool.splice(index, 1)[0]);
    }

    showScreen("gameScreen");
    $("gameName1").textContent = names[0];
    $("gameName2").textContent = names[1];
    $("controlName1").textContent = names[0];
    $("controlName2").textContent = names[1];

    startRound();
  }

  function startRound() {
    if (round >= selectedGames.length) {
      if (scores[0] === scores[1]) {
        const used = new Set(selectedGames.map(g => g.name));
        const remaining = window.GAMES.filter(g => !used.has(g.name));
        if (remaining.length) {
          current = remaining[Math.floor(Math.random() * remaining.length)];
          $("gameHint").textContent = "BERABERLİK! FİNAL OYUNU";
          beginCurrentGame(true)
          return;
        }
      }
      showResults();
      return;
    }

    current = selectedGames[round];
    beginCurrentGame(false);
  }

  function beginCurrentGame(isFinal) {
    isFinalRound = isFinal;
    state = "countdown";
    timeLeft = DURATION;
    countdown = 3;
    countdownValue = 3;
    messageTimer = 0;
    keys.clear();
    pressed.clear();

    resetArena();

    $("gameCategory").textContent = isFinal ? "FİNAL DÜELLOSU" : current.category;
    $("gameTitle").textContent = current.name;
    $("gameDescription").textContent = current.desc;
    $("roundLabel").textContent = isFinal ? "FİNAL OYUNU" : `${round + 1}. OYUN / 10`;
    $("roundProgress").style.width = `${isFinal ? 100 : (round / 10) * 100}%`;
    $("score1").textContent = scores[0];
    $("score2").textContent = scores[1];
    $("timer").textContent = DURATION;
    $("countdownNumber").textContent = "3";
    $("countdownOverlay").classList.remove("hidden");
    $("nextBtn").classList.add("hidden");
    hideMessage();

    if (raf) cancelAnimationFrame(raf);
    lastTime = 0;
    raf = requestAnimationFrame(loop);
  }

  function loop(timestamp) {
    if (!lastTime) lastTime = timestamp;
    const dt = Math.min((timestamp - lastTime) / 1000, 0.04);
    lastTime = timestamp;

    if (state === "countdown") {
      countdown -= dt;
      const n = Math.max(1, Math.ceil(countdown));
      $("countdownNumber").textContent = n;
      if (countdown <= 0) {
        state = "playing";
        $("countdownOverlay").classList.add("hidden");
        $("gameHint").textContent = "BAŞLA! HAREKET ET VE PUAN KAZAN";
      }
    } else if (state === "playing") {
      updateGame(dt);
      timeLeft -= dt;
      $("timer").textContent = Math.max(0, Math.ceil(timeLeft));

      if (timeLeft <= 0) finishRound();
    }

    render();
    pressed.clear();

    if (state === "countdown" || state === "playing") {
      raf = requestAnimationFrame(loop);
    }
  }

  function updateGame(dt) {
    elapsed += dt;
    players.forEach(p => {
      if (p.invulnerable > 0) p.invulnerable -= dt;
      if (p.cooldown > 0) p.cooldown -= dt;
    });

    switch (current.type) {
      case "race": updateRace(dt); break;
      case "collect": updateCollect(dt); break;
      case "dodge": updateDodge(dt); break;
      case "target": updateTarget(dt); break;
      case "survive": updateSurvive(dt); break;
      case "push": updatePush(dt); break;
      case "tag": updateTag(dt); break;
      case "territory": updateTerritory(dt); break;
      case "reaction": updateReaction(dt); break;
    }

    players.forEach(p => {
      if (p.points >= current.goal) {
        finishRound(p.controls - 1);
      }
    });
  }

  function updateRace(dt) {
    players.forEach(p => {
      movePlayer(p, dt);
      p.distance += Math.max(0, p.vx * (p.controls === 1 ? 1 : -1)) * dt;
      p.points = Math.floor(p.distance / 2);
    });
  }

  function updateCollect(dt) {
    players.forEach(p => movePlayer(p, dt));
    spawnTimer += dt;

    if (spawnTimer > 1.1 && objects.filter(o => o.kind === "coin").length < 9) {
      spawnCollectible();
      spawnTimer = 0;
    }

    objects.forEach(o => {
      if (o.kind === "coin") {
        o.life -= dt;
        players.forEach(p => {
          if (distance(p, o) < p.r + o.r) {
            p.points++;
            o.life = 0;
          }
        });
      }
    });
    objects = objects.filter(o => o.life === undefined || o.life > 0);
  }

  function updateDodge(dt) {
    players.forEach(p => movePlayer(p, dt));
    hazardTimer += dt;

    if (hazardTimer > 0.65) {
      spawnHazard();
      hazardTimer = 0;
    }

    objects.forEach(o => {
      if (o.kind !== "hazard") return;
      o.x += o.vx * dt;
      o.y += o.vy * dt;
      players.forEach(p => {
        if (p.invulnerable <= 0 && distance(p, o) < p.r + o.r) {
          p.hits++;
          p.invulnerable = 1.2;
          p.x = p.controls === 1 ? 100 : W - 100;
          p.y = H / 2;
        }
      });
    });
    objects = objects.filter(o => o.y < H + 50);
    players.forEach(p => p.points = Math.max(0, Math.floor(elapsed * 2 - p.hits * 5)));
  }

  function updateTarget(dt) {
    players.forEach(p => {
      movePlayer(p, dt, 190);
      if (actionPressed(p) && p.cooldown <= 0) {
        spawnProjectile(p);
        p.cooldown = 0.22;
      }
    });

    targetTimer += dt;
    if (targetTimer > 2 && objects.filter(o => o.kind === "target").length < 6) {
      spawnTarget();
      targetTimer = 0;
    }

    objects.forEach(o => {
      if (o.kind === "target") {
        o.x += o.vx * dt;
        o.y += o.vy * dt;
        if (o.x < 25 || o.x > W - 25) o.vx *= -1;
        if (o.y < 25 || o.y > H - 25) o.vy *= -1;
      }

      if (o.kind === "shot") {
        o.x += o.vx * dt;
        o.y += o.vy * dt;
        o.life -= dt;
        objects.forEach(t => {
          if (t.kind === "target" && !t.dead && distance(o, t) < o.r + t.r) {
            t.dead = true;
            o.life = 0;
            players[o.owner - 1].points++;
          }
        });
      }
    });

    objects = objects.filter(o => !o.dead && (o.kind !== "shot" || o.life > 0) &&
      o.x > -30 && o.x < W + 30 && o.y > -30 && o.y < H + 30);
  }

  function updateSurvive(dt) {
    players.forEach(p => movePlayer(p, dt));
    hazardTimer += dt;

    if (hazardTimer > 0.9) {
      const target = players[Math.floor(Math.random() * 2)];
      objects.push({
        kind: "chaser",
        x: rand(0, W),
        y: rand(0, H),
        r: 12,
        target: target.controls - 1,
        speed: rand(70, 120)
      });
      hazardTimer = 0;
    }

    objects.forEach(o => {
      if (o.kind !== "chaser") return;
      const p = players[o.target];
      const dx = p.x - o.x, dy = p.y - o.y;
      const len = Math.hypot(dx, dy) || 1;
      o.x += dx / len * o.speed * dt;
      o.y += dy / len * o.speed * dt;
      if (distance(p, o) < p.r + o.r && p.invulnerable <= 0) {
        p.hits++;
        p.invulnerable = 1.5;
        o.x = rand(0, W);
        o.y = rand(0, H);
      }
    });

    players.forEach(p => p.points = Math.max(0, Math.floor(elapsed * 2 - p.hits * 6)));
  }

  function updatePush(dt) {
    players.forEach(p => movePlayer(p, dt, 220));

    players.forEach(p => {
      if (distance(p, ball) < p.r + ball.r) {
        const dx = ball.x - p.x, dy = ball.y - p.y;
        const len = Math.hypot(dx, dy) || 1;
        ball.vx += dx / len * 250;
        ball.vy += dy / len * 250;
      }
    });

    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    ball.vx *= Math.pow(0.985, dt * 60);
    ball.vy *= Math.pow(0.985, dt * 60);

    if (ball.y < ball.r || ball.y > H - ball.r) {
      ball.vy *= -0.85;
      ball.y = clamp(ball.y, ball.r, H - ball.r);
    }

    if (ball.x < 20) {
      players[1].points++;
      resetBall();
    } else if (ball.x > W - 20) {
      players[0].points++;
      resetBall();
    }

    ball.x = clamp(ball.x, -5, W + 5);
  }

  function resetBall() {
    ball.x = W / 2;
    ball.y = H / 2;
    ball.vx = 0;
    ball.vy = 0;
  }

  function updateTag(dt) {
    players.forEach(p => movePlayer(p, dt, 230));
    players.forEach(p => {
      if (actionPressed(p) && p.cooldown <= 0) {
        const opponent = players[1 - (p.controls - 1)];
        if (distance(p, opponent) < 65) {
          p.points++;
          opponent.invulnerable = 0.7;
          opponent.x = opponent.controls === 1 ? 100 : W - 100;
          opponent.y = rand(70, H - 70);
        }
        p.cooldown = 0.45;
      }
    });
  }

  function updateTerritory(dt) {
    players.forEach(p => {
      movePlayer(p, dt, 210);
      const col = clamp(Math.floor(p.x / (W / 18)), 0, 17);
      const row = clamp(Math.floor(p.y / (H / 10)), 0, 9);
      grid[row][col] = p.controls;
    });

    players.forEach(p => {
      const count = grid.flat().filter(v => v === p.controls).length;
      p.points = count;
    });
  }

  function updateReaction(dt) {
    if (!reactionReady && reactionWinner === -1) {
      reactionDelay -= dt;
      if (reactionDelay <= 0) {
        reactionReady = true;
        $("gameHint").textContent = "ŞİMDİ! AKSİYON TUŞUNA BAS!";
      }
    }

    if (reactionReady) {
      players.forEach((p, i) => {
        if (actionPressed(p)) {
          reactionWinner = i;
          reactionReady = false;
          p.points++;
          reactionDelay = rand(1.5, 3.5);
          setMessage(`${names[i]} BU TURU KAZANDI!`);
          messageTimer = 0.8;
        }
      });
    }

    if (messageTimer > 0) {
      messageTimer -= dt;
      if (messageTimer <= 0) {
        hideMessage();
        if (reactionWinner !== -1) {
          reactionWinner = -1;
          reactionDelay = rand(1.5, 3.5);
        }
      }
    }
  }

  function finishRound(forcedWinner = -1) {
    if (roundEnded) return;
    roundEnded = true;
    state = "between";
    keys.clear();
    pressed.clear();

    let winner = forcedWinner;
    if (winner === -1) {
      if (players[0].points > players[1].points) winner = 0;
      else if (players[1].points > players[0].points) winner = 1;
    }

    if (winner !== -1) scores[winner]++;

    history.push({
      name: current.name,
      winner,
      points: [players[0].points, players[1].points]
    });

    $("score1").textContent = scores[0];
    $("score2").textContent = scores[1];

    if (winner === -1) setMessage("BERABERE!");
    else setMessage(`${names[winner]} KAZANDI!`);

    $("gameHint").textContent = winner === -1
      ? "Bu oyunda puan çıkmadı."
      : `${names[winner]} turnuva puanını aldı.`;

    $("nextBtn").classList.remove("hidden");
    $("nextBtn").textContent = round >= 9 ? "SONUÇLARI GÖR →" : "SONRAKİ OYUN →";

    if (raf) cancelAnimationFrame(raf);
    render();
  }

  function showResults() {
    state = "results";
    showScreen("resultScreen");

    $("resultName1").textContent = names[0];
    $("resultName2").textContent = names[1];
    $("resultScore1").textContent = scores[0];
    $("resultScore2").textContent = scores[1];

    if (scores[0] > scores[1]) {
      $("resultTitle").textContent = `${names[0]} KAZANDI!`;
      $("resultSubtitle").textContent = "DUEL ARENA ŞAMPİYONU BELLİ OLDU.";
    } else if (scores[1] > scores[0]) {
      $("resultTitle").textContent = `${names[1]} KAZANDI!`;
      $("resultSubtitle").textContent = "DUEL ARENA ŞAMPİYONU BELLİ OLDU.";
    } else {
      $("resultTitle").textContent = "BERABERE!";
      $("resultSubtitle").textContent = "İki oyuncu da aynı puanı aldı.";
    }

    $("matchHistory").innerHTML = "";
    history.forEach((item, i) => {
      const row = document.createElement("div");
      row.className = "history-row";
      const result = item.winner === -1 ? "Berabere" : names[item.winner];
      row.innerHTML = `<span>${i + 1}. ${item.name}</span><strong>${result}</strong>`;
      $("matchHistory").appendChild(row);
    });
  }

  function drawBackground() {
    ctx.fillStyle = "#080e1b";
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "#ffffff0b";
    ctx.lineWidth = 1;

    for (let x = 0; x <= W; x += 40) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    }
    for (let y = 0; y <= H; y += 40) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
  }

  function drawPlayer(p) {
    if (p.invulnerable > 0 && Math.floor(elapsed * 12) % 2 === 0) return;
    ctx.save();
    ctx.shadowBlur = 18;
    ctx.shadowColor = p.color;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#07111e";
    ctx.font = "bold 13px Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(p.controls, p.x, p.y + 1);
    ctx.restore();
  }

  function render() {
    drawBackground();

    if (current) {
      if (current.type === "race") drawRace();
      if (current.type === "collect") drawCollect();
      if (current.type === "dodge") drawDodge();
      if (current.type === "target") drawTarget();
      if (current.type === "survive") drawSurvive();
      if (current.type === "push") drawPush();
      if (current.type === "tag") drawTag();
      if (current.type === "territory") drawTerritory();
      if (current.type === "reaction") drawReaction();
    }

    players.forEach(drawPlayer);
  }

  function drawRace() {
    ctx.fillStyle = "#172338";
    ctx.fillRect(30, 65, 12, 370);
    ctx.fillRect(W - 42, 65, 12, 370);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(W - 50, 65, 4, 370);

    players.forEach((p, i) => {
      const y = 180 + i * 130;
      ctx.fillStyle = "#26364d";
      ctx.fillRect(65, y, W - 130, 12);
      ctx.fillStyle = p.color;
      ctx.fillRect(65, y, clamp(p.distance / current.goal * (W - 130), 0, W - 130), 12);
      ctx.fillStyle = "#dbeafe";
      ctx.font = "bold 14px Arial";
      ctx.fillText(`${names[i]}  ${Math.floor(p.distance)}m`, 65, y - 14);
    });
  }

  function drawCollect() {
    objects.forEach(o => {
      if (o.kind !== "coin") return;
      ctx.fillStyle = "#facc15";
      ctx.shadowColor = "#facc15";
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(o.x, o.y, o.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    });
  }

  function drawDodge() {
    objects.forEach(o => {
      if (o.kind !== "hazard") return;
      ctx.fillStyle = "#fb923c";
      ctx.shadowColor = "#fb923c";
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(o.x, o.y, o.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    });
  }

  function drawTarget() {
    objects.forEach(o => {
      if (o.kind === "target") {
        ctx.strokeStyle = "#facc15";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(o.x, o.y, o.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(o.x, o.y, 4, 0, Math.PI * 2);
        ctx.fillStyle = "#facc15";
        ctx.fill();
      }
      if (o.kind === "shot") {
        ctx.fillStyle = o.owner === 1 ? "#38bdf8" : "#fb4f9b";
        ctx.beginPath();
        ctx.arc(o.x, o.y, o.r, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  }

  function drawSurvive() {
    objects.forEach(o => {
      if (o.kind !== "chaser") return;
      ctx.fillStyle = "#a78bfa";
      ctx.shadowColor = "#a78bfa";
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(o.x, o.y, o.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    });
  }

  function drawPush() {
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(0, 190, 16, 120);
    ctx.fillStyle = "#fb4f9b";
    ctx.fillRect(W - 16, 190, 16, 120);
    ctx.strokeStyle = "#ffffff55";
    ctx.setLineDash([10, 10]);
    ctx.beginPath(); ctx.moveTo(W / 2, 0); ctx.lineTo(W / 2, H); ctx.stroke();
    ctx.setLineDash([]);

    if (ball) {
      ctx.fillStyle = "#f8fafc";
      ctx.shadowColor = "#ffffff";
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  }

  function drawTag() {
    ctx.fillStyle = "#ffffff55";
    ctx.font = "bold 16px Arial";
    ctx.textAlign = "center";
    ctx.fillText("YAKALAMAK İÇİN RAKİBİNE YAKLAŞ VE AKSİYON TUŞUNA BAS", W / 2, 35);
    players.forEach(p => {
      if (p.cooldown > 0) {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 29, 0, Math.PI * 2);
        ctx.stroke();
      }
    });
  }

  function drawTerritory() {
    const cw = W / 18, ch = H / 10;
    for (let y = 0; y < 10; y++) {
      for (let x = 0; x < 18; x++) {
        if (grid[y][x] === 1) ctx.fillStyle = "#38bdf855";
        else if (grid[y][x] === 2) ctx.fillStyle = "#fb4f9b55";
        else ctx.fillStyle = "#ffffff08";
        ctx.fillRect(x * cw + 1, y * ch + 1, cw - 2, ch - 2);
      }
    }
  }

  function drawReaction() {
    ctx.textAlign = "center";
    ctx.fillStyle = reactionReady ? "#4ade80" : "#64748b";
    ctx.font = "900 42px Arial";
    ctx.fillText(reactionReady ? "BAS!" : "BEKLE...", W / 2, H / 2);
  }

  $("startBtn").addEventListener("click", startTournament);

$("nextBtn").addEventListener("click", () => {
  if (state !== "between") return;

  if (isFinalRound) {
    showResults();
    return;
  }

  round++;
  startRound();
});

  $("exitBtn").addEventListener("click", () => {
    if (confirm("Turnuvadan çıkmak istiyor musun?")) {
      if (raf) cancelAnimationFrame(raf);
      state = "menu";
      keys.clear();
      pressed.clear();
      showScreen("menuScreen");
    }
  });

  $("restartBtn").addEventListener("click", () => {
    state = "menu";
    showScreen("menuScreen");
  });

  showScreen("menuScreen");
})();
