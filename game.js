const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
if (!ctx) {
  const notice = document.createElement("p");
  notice.className = "canvas-error";
  notice.setAttribute("role", "alert");
  notice.textContent = "This browser cannot run Loom Clepsydra because Canvas 2D is unavailable.";
  canvas.after(notice);
  canvas.hidden = true;
  throw new Error("Canvas 2D is unavailable.");
}
const W = canvas.width;
const H = canvas.height;
function configureCanvasResolution() {
  const scale = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(W * scale);
  canvas.height = Math.round(H * scale);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
}
configureCanvasResolution();
window.addEventListener("resize", configureCanvasResolution);
const keys = {};
const colors = { amber: "#e8a45d", violet: "#9c82ce", cyan: "#67beb7" };
const chapters = [
  { name: "THE FIRST THREAD", theme: "Awakening", tint: "#d7ad62" },
  { name: "EMBER ARCHIVE", theme: "Kindling", tint: "#d98459" },
  { name: "THE SUNKEN MINUTE", theme: "Undertow", tint: "#63aeba" },
  { name: "GHOSTS OF NOON", theme: "Echoes", tint: "#a58ad8" },
  { name: "THE GLASS ORCHARD", theme: "Fracture", tint: "#8fbf91" },
  { name: "WINTER'S PENDULUM", theme: "Stillness", tint: "#9bb9d8" },
  { name: "THE BRASS LABYRINTH", theme: "Disarray", tint: "#c89b5c" },
  { name: "BLUE HOUR", theme: "Reckoning", tint: "#718ed1" },
  { name: "THE LAST SAND", theme: "Threshold", tint: "#d18b70" },
  { name: "LOOM ETERNAL", theme: "Restoration", tint: "#d7c27a" }
];
const starStorageKey = "loom-clepsydra-level-stars";
const bestTimeStorageKey = "loom-clepsydra-best-times";
const bestStars = loadBestStars();
const bestTimes = loadBestTimes();

let running = false;
let paused = false;
let won = false;
let failed = false;
let loopStarted = false;
let currentLevel = 0;
let collected = 0;
let timeLeft = 60;
let levelTime = 60;
let lastTime = 0;
let cameraX = 0;
let messageTimer = 0;
let jumpPressed = false;
let platforms = [];
let threads = [];
let hazards = [];
let gate = { x: 0, y: 350, w: 90, h: 120 };
let worldWidth = 2000;

const player = {
  x: 85, y: 400, w: 28, h: 46,
  vx: 0, vy: 0, grounded: false,
  facing: 1, weaveCooldown: 0
};

const introPage = document.getElementById("introPage");
const gameLayout = document.getElementById("gameLayout");
const overlay = document.getElementById("startOverlay");
const overlayEyebrow = document.getElementById("overlayEyebrow");
const overlayTitle = document.getElementById("overlayTitle");
const startButton = document.getElementById("startButton");
const guideModal = document.getElementById("guideModal");
let guideReturnFocus = null;

function launchLevel(level) {
  introPage.hidden = true;
  gameLayout.classList.remove("hidden");
  prepareLevel(level);
}

document.getElementById("playButton").addEventListener("click", () => launchLevel(0));
document.querySelectorAll(".level-card").forEach((card) => {
  card.addEventListener("click", () => launchLevel(Number(card.dataset.level)));
});
document.getElementById("nextChapterButton").addEventListener("click", () => {
  if (currentLevel === chapters.length - 1) {
    showChapterSelect();
  } else {
    prepareLevel(currentLevel + 1);
  }
});
document.getElementById("chapterSelectButton").addEventListener("click", showChapterSelect);
document.getElementById("pauseButton").addEventListener("click", togglePause);
document.querySelectorAll(".touch-control").forEach((button) => {
  const key = button.dataset.key;
  button.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    if (!running) return;
    if (key === "jump") {
      if (player.grounded) jumpPressed = true;
    } else {
      keys[key] = true;
    }
  });
  const release = () => {
    if (key !== "jump") delete keys[key];
  };
  button.addEventListener("pointerup", release);
  button.addEventListener("pointercancel", release);
});
document.getElementById("boardNextButton").addEventListener("click", () => {
  if (currentLevel === chapters.length - 1) showChapterSelect();
  else prepareLevel(currentLevel + 1);
});
document.getElementById("boardReplayButton").addEventListener("click", () => prepareLevel(currentLevel));
document.getElementById("boardSelectButton").addEventListener("click", showChapterSelect);
document.getElementById("guideButton").addEventListener("click", openGuide);
document.getElementById("guideButtonBottom").addEventListener("click", openGuide);
document.getElementById("resetProgressButton").addEventListener("click", () => {
  if (!window.confirm("Clear all saved chapter stars and best times?")) return;
  bestStars.fill(0);
  bestTimes.fill(null);
  saveBestStars();
  saveBestTimes();
  updateLevelCards();
});
document.getElementById("closeGuide").addEventListener("click", closeGuide);
document.getElementById("guidePlayButton").addEventListener("click", () => {
  closeGuide(false);
  launchLevel(0);
  startButton.focus();
});
guideModal.addEventListener("click", (event) => {
  if (event.target === guideModal) closeGuide();
});
guideModal.addEventListener("keydown", (event) => {
  if (event.key !== "Tab") return;
  const focusable = [...guideModal.querySelectorAll("button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex='-1'])")];
  if (focusable.length === 0) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
});
startButton.addEventListener("click", handleOverlayAction);

window.addEventListener("keydown", (event) => {
  const key = event.key.toLowerCase();
  if (!guideModal.classList.contains("hidden")) {
    if (key === "escape") closeGuide();
    return;
  }
  if (["w", "arrowup", " "].includes(key) && !keys[key] && running) jumpPressed = true;
  keys[key] = true;
  if (key === " " && !introPage.hidden) return;
  if (key === " " || key.startsWith("arrow")) event.preventDefault();
  if (key === "p" && !event.repeat && !gameLayout.classList.contains("hidden")) togglePause();
  if (key === "r" && !gameLayout.classList.contains("hidden")) {
    failed = true;
    won = false;
    running = false;
    prepareLevel(currentLevel, "CHAPTER RESET", "Your threads are waiting to be rewoven.", "BEGIN AGAIN");
  }
});
window.addEventListener("keyup", (event) => {
  delete keys[event.key.toLowerCase()];
});
window.addEventListener("blur", () => {
  for (const key of Object.keys(keys)) delete keys[key];
  jumpPressed = false;
  if (running) togglePause();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden && running) togglePause();
});

function openGuide() {
  guideReturnFocus = document.activeElement;
  guideModal.classList.remove("hidden");
  document.getElementById("closeGuide").focus();
}

function closeGuide(restoreFocus = true) {
  guideModal.classList.add("hidden");
  if (restoreFocus && guideReturnFocus && guideReturnFocus.isConnected) guideReturnFocus.focus();
}

function loadBestStars() {
  try {
    const saved = JSON.parse(localStorage.getItem(starStorageKey) || "[]");
    return Array.from({ length: chapters.length }, (_, index) => {
      const score = Number(saved[index]);
      return Number.isInteger(score) ? Math.max(0, Math.min(3, score)) : 0;
    });
  } catch (error) {
    console.warn("Could not load saved level stars.", error);
    return Array(chapters.length).fill(0);
  }
}

function saveBestStars() {
  try {
    localStorage.setItem(starStorageKey, JSON.stringify(bestStars));
  } catch (error) {
    console.warn("Could not save level stars.", error);
  }
}

function loadBestTimes() {
  try {
    const saved = JSON.parse(localStorage.getItem(bestTimeStorageKey) || "[]");
    return Array.from({ length: chapters.length }, (_, index) => {
      const time = Array.isArray(saved) ? saved[index] : null;
      return typeof time === "number" && Number.isFinite(time) && time >= 0 ? time : null;
    });
  } catch (error) {
    console.warn("Could not load saved level times.", error);
    return Array(chapters.length).fill(null);
  }
}

function saveBestTimes() {
  try {
    localStorage.setItem(bestTimeStorageKey, JSON.stringify(bestTimes));
  } catch (error) {
    console.warn("Could not save best level times.", error);
  }
}

function updateLevelCards() {
  document.querySelectorAll(".level-card").forEach((card) => {
    const level = Number(card.dataset.level);
    const stars = bestStars[level] || 0;
    const starsElement = card.querySelector(".level-stars");
    renderStars(starsElement, stars);
    starsElement.setAttribute("aria-label", `${stars} ${stars === 1 ? "star" : "stars"}`);
    card.setAttribute("aria-label", `Play chapter ${level + 1}: ${chapters[level].name}, ${stars} ${stars === 1 ? "star" : "stars"}`);
  });
}

function renderStars(element, score) {
  element.replaceChildren();
  for (let index = 0; index < 3; index++) {
    const star = document.createElement("span");
    const earned = index < score;
    star.className = earned ? "earned" : "empty";
    star.textContent = earned ? "★" : "☆";
    element.appendChild(star);
  }
}

function showChapterSelect() {
  running = false;
  paused = false;
  won = false;
  failed = false;
  updatePauseButton();
  gameLayout.classList.add("hidden");
  introPage.hidden = false;
}

function prepareLevel(level, eyebrow, title, buttonText) {
  currentLevel = level;
  paused = false;
  won = false;
  failed = false;
  running = false;
  collected = 0;
  cameraX = 0;
  timeLeft = levelTime = 65 + level * 3;
  player.x = 85;
  player.y = 424;
  player.vx = 0;
  player.vy = 0;
  player.grounded = false;
  player.weaveCooldown = 0;
  updatePauseButton();
  jumpPressed = false;
  keys.a = keys.d = keys.w = keys[" "] = false;
  createLevel(level);
  updateInventory();

  const chapter = chapters[level];
  document.getElementById("levelLabel").textContent = String(level + 1).padStart(2, "0");
  document.getElementById("nextChapterButton").textContent = level === chapters.length - 1 ? "CAMPAIGN END" : "NEXT LEVEL";
  document.getElementById("nextChapterButton").disabled = level === chapters.length - 1;
  document.getElementById("objectiveText").textContent = `Collect all ${threads.length} threads, then enter the Temporal Gate.`;
  document.getElementById("codexTitle").textContent = chapter.name;
  document.getElementById("codexText").textContent = `${chapter.theme} — a new fragment of the lost hour.`;
  document.getElementById("timeText").textContent = `${timeLeft}s`;
  document.getElementById("timeBar").style.width = "100%";
  document.getElementById("hud").style.display = "flex";
  document.getElementById("hudCount").textContent = "0";
  document.getElementById("hudTarget").textContent = threads.length;
  document.getElementById("message").classList.remove("show");
  document.getElementById("completionBoard").hidden = true;
  document.getElementById("overlayContent").hidden = false;

  overlayEyebrow.textContent = eyebrow || `CHAPTER ${String(level + 1).padStart(2, "0")} / ${chapter.theme.toUpperCase()}`;
  overlayTitle.textContent = title || chapter.name;
  startButton.textContent = buttonText || "BEGIN CHAPTER";
  overlay.classList.remove("hidden");
  if (!loopStarted) {
    loopStarted = true;
    lastTime = performance.now();
    requestAnimationFrame(loop);
  }
}

function createLevel(level) {
  const courseLength = 8 + Math.floor(level / 2);
  worldWidth = 220 + courseLength * 205 + 260;
  platforms = [{ x: -100, y: 470, w: worldWidth + 200, h: 90 }];
  threads = [];
  hazards = [];

  const heightPattern = [395, 345, 390, 335, 385, 330, 390, 345, 385];
  const types = ["amber", "violet", "cyan"];
  for (let i = 0; i < courseLength; i++) {
    const x = 220 + i * 205;
    const shift = (level % 3) * 5;
    const y = heightPattern[(i + level) % heightPattern.length] + (i % 2 === 0 ? shift : -shift);
    const width = 112 + ((i + level) % 3) * 8;
    platforms.push({ x, y, w: width, h: 18 });
    threads.push({
      x: x + width / 2,
      y: y - 25,
      type: types[(i + level) % types.length],
      got: false
    });

    if (i > 0 && (i + level) % 2 === 0) {
      hazards.push({ x: x - 68, y: 438, w: 34 + ((i + level) % 3) * 8, h: 32 });
    }
  }

  gate = { x: worldWidth - 180, y: 350, w: 90, h: 120 };
}

function handleOverlayAction() {
  if (paused) {
    paused = false;
    running = true;
    updatePauseButton();
    overlay.classList.add("hidden");
    lastTime = performance.now();
    return;
  }
  if (won && currentLevel === chapters.length - 1) {
    gameLayout.classList.add("hidden");
    introPage.hidden = false;
    won = false;
    return;
  }
  if (won) {
    prepareLevel(currentLevel + 1);
    return;
  }
  if (!running) {
    if (failed) {
      prepareLevel(currentLevel);
      return;
    }
    overlay.classList.add("hidden");
    running = true;
    updatePauseButton();
    lastTime = performance.now();
    showMessage(`${chapters[currentLevel].name} — BEGIN`);
  }
}

function togglePause() {
  if (running) {
    running = false;
    paused = true;
    updatePauseButton();
    overlayEyebrow.textContent = "TIME HELD";
    overlayTitle.textContent = "The hourglass rests";
    startButton.textContent = "RESUME";
    document.getElementById("overlayContent").hidden = false;
    document.getElementById("completionBoard").hidden = true;
    overlay.classList.remove("hidden");
    startButton.focus();
  } else if (paused) {
    paused = false;
    running = true;
    updatePauseButton();
    overlay.classList.add("hidden");
    lastTime = performance.now();
  }
}

function updatePauseButton() {
  const button = document.getElementById("pauseButton");
  button.disabled = !running && !paused;
  button.textContent = paused ? "RESUME" : "PAUSE";
  button.setAttribute("aria-label", paused ? "Resume game" : "Pause game");
  button.setAttribute("aria-pressed", String(paused));
}

function loop(now) {
  const dt = Math.min((now - lastTime) / 1000, 0.033);
  lastTime = now;
  if (running) update(dt);
  draw();
  requestAnimationFrame(loop);
}

function update(dt) {
  timeLeft -= dt;
  if (timeLeft <= 0) {
    timeLeft = 0;
    lose("THE HOUR HAS TURNED");
    return;
  }

  const speed = 260;
  if (keys.a || keys.arrowleft) {
    player.vx = -speed;
    player.facing = -1;
  } else if (keys.d || keys.arrowright) {
    player.vx = speed;
    player.facing = 1;
  } else {
    player.vx *= 0.76;
  }

  if (jumpPressed && player.grounded) {
    player.vy = -520;
    player.grounded = false;
  }
  jumpPressed = false;

  player.vy += 1250 * dt;
  player.x += player.vx * dt;
  player.y += player.vy * dt;
  player.grounded = false;

  for (const platform of platforms) {
    if (player.x + player.w > platform.x &&
        player.x < platform.x + platform.w &&
        player.y + player.h >= platform.y &&
        player.y + player.h <= platform.y + 28 &&
        player.vy >= 0) {
      player.y = platform.y - player.h;
      player.vy = 0;
      player.grounded = true;
    }
  }

  player.x = Math.max(0, Math.min(worldWidth - player.w, player.x));
  if (player.y > H + 100) {
    lose("FELL OUTSIDE THE THREAD");
    return;
  }

  for (const thread of threads) {
    if (!thread.got && player.x + player.w > thread.x - 10 &&
        player.x < thread.x + 10 &&
        player.y + player.h > thread.y - 14 &&
        player.y < thread.y + 14) {
      thread.got = true;
      collected++;
      updateInventory();
      showMessage(`LOST THREAD RECOVERED — ${thread.type.toUpperCase()}`);
      if (collected === threads.length) {
        document.getElementById("objectiveText").textContent = "All threads recovered. Enter the Temporal Gate.";
        showMessage("THE TEMPORAL GATE IS OPEN");
      }
    }
  }

  for (const hazard of hazards) {
    if (player.x + player.w > hazard.x &&
        player.x < hazard.x + hazard.w &&
        player.y + player.h > hazard.y &&
        player.y < hazard.y + hazard.h) {
      lose("THE CLOCKWORK CLAIMED YOU");
      return;
    }
  }

  if (collected === threads.length &&
      player.x + player.w > gate.x &&
      player.x < gate.x + gate.w &&
      player.y + player.h > gate.y &&
      player.y < gate.y + gate.h) {
    completeLevel();
  }

  cameraX += (Math.max(0, Math.min(worldWidth - W, player.x - W * 0.38)) - cameraX) * 0.08;
  document.getElementById("timeText").textContent = `${Math.ceil(timeLeft)}s`;
  document.getElementById("timeBar").style.width = `${(timeLeft / levelTime) * 100}%`;
  if (player.weaveCooldown > 0) player.weaveCooldown -= dt;

  if (keys.e && player.weaveCooldown <= 0) {
    player.weaveCooldown = 1;
    timeLeft = Math.min(levelTime, timeLeft + 2);
    showMessage("TIME WOVEN — 2 SECONDS RESTORED");
  }

  if (messageTimer > 0) {
    messageTimer -= dt;
    if (messageTimer <= 0) document.getElementById("message").classList.remove("show");
  }
}

function completeLevel() {
  won = true;
  running = false;
  updatePauseButton();
  const remainingRatio = timeLeft / levelTime;
  const stars = remainingRatio >= 0.6 ? 3 : remainingRatio >= 0.3 ? 2 : 1;
  const completionTime = Math.ceil(levelTime - timeLeft);
  if (bestTimes[currentLevel] === null || completionTime < bestTimes[currentLevel]) {
    bestTimes[currentLevel] = completionTime;
    saveBestTimes();
  }
  bestStars[currentLevel] = Math.max(bestStars[currentLevel], stars);
  saveBestStars();
  updateLevelCards();
  document.getElementById("objectiveText").textContent = currentLevel === chapters.length - 1
    ? "Timeline restored. You completed all ten chapters."
    : "Timeline fragment restored. Prepare for the next chapter.";
  document.getElementById("overlayContent").hidden = true;
  document.getElementById("completionBoard").hidden = false;
  document.getElementById("boardEyebrow").textContent = currentLevel === chapters.length - 1
    ? "CAMPAIGN COMPLETE"
    : `LEVEL ${String(currentLevel + 1).padStart(2, "0")} COMPLETE`;
  document.getElementById("boardTitle").textContent = chapters[currentLevel].name;
  const starDisplay = document.getElementById("earnedStars");
  renderStars(starDisplay, stars);
  starDisplay.setAttribute("aria-label", `${stars} out of 3 stars earned`);
  document.getElementById("starRating").textContent = stars === 3
    ? "MASTER WEAVER"
    : stars === 2 ? "TIME KEEPER" : "THREAD SURVIVOR";
  document.getElementById("boardThreads").textContent = `${collected} / ${threads.length}`;
  document.getElementById("boardTime").textContent = `${Math.ceil(timeLeft)}s`;
  document.getElementById("boardBestTime").textContent = `${bestTimes[currentLevel]}s`;
  document.getElementById("boardMessage").textContent = currentLevel === chapters.length - 1
    ? "All ten levels complete. The lost hour is yours."
    : "Level complete. Continue your journey through time.";
  document.getElementById("boardNextButton").textContent = currentLevel === chapters.length - 1 ? "CHRONICLE" : "NEXT LEVEL";
  document.getElementById("boardNextButton").focus();
  overlay.classList.remove("hidden");
}

function lose(text) {
  if (!running) return;
  running = false;
  updatePauseButton();
  won = false;
  failed = true;
  overlayEyebrow.textContent = "THE THREAD CAME UNDONE";
  overlayTitle.textContent = text;
  startButton.textContent = "TRY AGAIN";
  overlay.classList.remove("hidden");
}

function updateInventory() {
  document.getElementById("hudCount").textContent = collected;
  document.getElementById("hudTarget").textContent = threads.length;
  const counts = { amber: 0, violet: 0, cyan: 0 };
  threads.filter((thread) => thread.got).forEach((thread) => counts[thread.type]++);
  document.getElementById("amberCount").textContent = counts.amber;
  document.getElementById("violetCount").textContent = counts.violet;
  document.getElementById("cyanCount").textContent = counts.cyan;
  for (let i = 0; i < 3; i++) {
    document.getElementById(`gateLine${i + 1}`).classList.toggle("open", collected >= Math.ceil((i + 1) * threads.length / 3));
  }
  const gateOpen = collected === threads.length;
  document.getElementById("gateText").textContent = gateOpen ? "OPEN" : "LOCKED";
  document.getElementById("gateText").classList.toggle("open", gateOpen);
}

function showMessage(text) {
  const message = document.getElementById("message");
  message.textContent = text;
  message.classList.add("show");
  messageTimer = 1.8;
}

function draw() {
  ctx.clearRect(0, 0, W, H);
  drawBackground();
  ctx.save();
  ctx.translate(-cameraX, 0);
  drawWorld();
  ctx.restore();
  if (won) drawWin();
}

function drawBackground() {
  const tint = chapters[currentLevel].tint;
  const gradient = ctx.createLinearGradient(0, 0, 0, H);
  gradient.addColorStop(0, "#171924");
  gradient.addColorStop(.6, "#0d1017");
  gradient.addColorStop(1, "#090a0d");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, W, H);

  ctx.globalAlpha = .16;
  ctx.strokeStyle = tint;
  ctx.lineWidth = 1;
  for (let x = -100 - (cameraX * .12 % 100); x < W; x += 100) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 150, H);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  const dialX = W * .72 - cameraX * .08;
  ctx.fillStyle = "#0b0d12";
  ctx.beginPath();
  ctx.arc(dialX, 160, 58, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = tint;
  ctx.globalAlpha = .58;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(dialX, 160, 58, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 12; i++) {
    const angle = i / 12 * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(dialX + Math.cos(angle) * 48, 160 + Math.sin(angle) * 48);
    ctx.lineTo(dialX + Math.cos(angle) * 58, 160 + Math.sin(angle) * 58);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function drawWorld() {
  ctx.fillStyle = "#17181d";
  ctx.strokeStyle = "#4b4a48";
  ctx.lineWidth = 2;
  for (const platform of platforms) {
    ctx.fillRect(platform.x, platform.y, platform.w, platform.h);
    ctx.strokeRect(platform.x, platform.y, platform.w, 3);
  }

  ctx.fillStyle = "rgba(215,173,98,.12)";
  ctx.fillRect(0, 475, worldWidth, 65);
  for (const hazard of hazards) drawHazard(hazard);
  for (const thread of threads) if (!thread.got) drawThread(thread);
  drawGate();
  drawPlayer();
}

function drawHazard(hazard) {
  ctx.fillStyle = "#242129";
  ctx.strokeStyle = "#8d6a72";
  ctx.lineWidth = 2;
  for (let x = hazard.x; x < hazard.x + hazard.w; x += 16) {
    ctx.beginPath();
    ctx.moveTo(x, hazard.y + hazard.h);
    ctx.lineTo(x + 8, hazard.y);
    ctx.lineTo(x + 16, hazard.y + hazard.h);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

function drawThread(thread) {
  const pulse = 1 + Math.sin(performance.now() / 180 + thread.x) * .12;
  ctx.save();
  ctx.translate(thread.x, thread.y);
  ctx.scale(pulse, pulse);
  ctx.shadowBlur = 18;
  ctx.shadowColor = colors[thread.type];
  ctx.fillStyle = colors[thread.type];
  ctx.beginPath();
  ctx.arc(0, 0, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#f2dfbd";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-13, 0);
  ctx.quadraticCurveTo(0, -13, 13, 0);
  ctx.quadraticCurveTo(0, 13, -13, 0);
  ctx.stroke();
  ctx.restore();
}

function drawGate() {
  ctx.save();
  ctx.translate(gate.x, gate.y);
  const tint = collected === threads.length ? chapters[currentLevel].tint : "#555864";
  ctx.strokeStyle = tint;
  ctx.fillStyle = collected === threads.length ? "rgba(215,183,111,.12)" : "rgba(15,16,20,.8)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, gate.h);
  ctx.lineTo(0, 40);
  ctx.quadraticCurveTo(45, -25, 90, 40);
  ctx.lineTo(90, gate.h);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(45, 48, 20, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawPlayer() {
  ctx.save();
  ctx.translate(player.x + player.w / 2, player.y + player.h / 2);
  ctx.scale(player.facing, 1);
  ctx.fillStyle = "#d8cbaa";
  ctx.strokeStyle = "#77725f";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, -15, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#2a2b31";
  ctx.beginPath();
  ctx.moveTo(-11, -5);
  ctx.lineTo(11, -5);
  ctx.lineTo(8, 18);
  ctx.lineTo(-9, 18);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = "#d8cbaa";
  ctx.beginPath();
  ctx.moveTo(8, 0);
  ctx.lineTo(20, 8);
  ctx.stroke();
  ctx.restore();
}

function drawWin() {
  ctx.fillStyle = "rgba(7,8,10,.82)";
  ctx.fillRect(cameraX, 0, W, H);
  ctx.fillStyle = "#dfd1ae";
  ctx.textAlign = "center";
  ctx.font = "700 36px Cinzel";
  ctx.fillText(currentLevel === chapters.length - 1 ? "THE LOST HOUR IS FOUND" : "CHAPTER RESTORED", cameraX + W / 2, H / 2 - 20);
  ctx.fillStyle = "#777982";
  ctx.font = "500 10px 'DM Mono'";
  ctx.fillText(`CHAPTER ${currentLevel + 1} OF ${chapters.length}`, cameraX + W / 2, H / 2 + 22);
}

createLevel(0);
updateInventory();
updateLevelCards();
requestAnimationFrame(function idleFrame() {
  if (loopStarted) return;
  draw();
  requestAnimationFrame(idleFrame);
});
