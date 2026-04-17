const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const scoreEl = document.getElementById("score");
const recordEl = document.getElementById("record");
const levelEl = document.getElementById("level");
const stateEl = document.getElementById("state");
const phaseNameEl = document.getElementById("phase-name");
const phaseGoalEl = document.getElementById("phase-goal");
const statusEl = document.getElementById("status");
const startBtn = document.getElementById("start-btn");
const pauseBtn = document.getElementById("pause-btn");
const soundBtn = document.getElementById("sound-btn");
const restartBtn = document.getElementById("restart-btn");
const recordBtn = document.getElementById("record-btn");
const controlButtons = document.querySelectorAll(".control-btn");

const gridSize = 20;
const tileCount = canvas.width / gridSize;
const initialSpeed = 150;
const minSpeed = 72;
const speedStep = 6;
const pointsPerLevel = 6;
const campaignPhases = [
  { name: "Broto Neon", goal: 5, accent: "#93ff57", board: "#020712", snakeHue: 140 },
  { name: "Pulso Solar", goal: 14, accent: "#ffd166", board: "#111019", snakeHue: 52 },
  { name: "Mare Circuit", goal: 20, accent: "#7cf7d4", board: "#04111b", snakeHue: 176 },
  { name: "Cometa Rubi", goal: 50, accent: "#ff6b6b", board: "#17080d", snakeHue: 8 },
];

let snake = [];
let direction = { x: 1, y: 0 };
let nextDirection = { x: 1, y: 0 };
let food = { x: 0, y: 0 };
let score = 0;
let level = 1;
let highScore = Number(localStorage.getItem("record") || 0);
let phaseIndex = 0;
let loopId = null;
let gameStarted = false;
let gameOver = false;
let paused = false;
let campaignWon = false;
let speed = initialSpeed;
let particles = [];
let audioEnabled = true;
let audioContext = null;

recordEl.textContent = String(highScore);

function getPhase() {
  return campaignPhases[phaseIndex];
}

function ensureAudioContext() {
  if (!audioEnabled) {
    return null;
  }

  if (!audioContext) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;

    if (!AudioContextClass) {
      audioEnabled = false;
      soundBtn.textContent = "Sem áudio";
      return null;
    }

    audioContext = new AudioContextClass();
  }

  if (audioContext.state === "suspended") {
    audioContext.resume();
  }

  return audioContext;
}

function playTone({ frequency, duration = 0.12, type = "sine", volume = 0.05, slideTo = null }) {
  const context = ensureAudioContext();

  if (!context) {
    return;
  }

  const oscillator = context.createOscillator();
  const gainNode = context.createGain();
  const now = context.currentTime;

  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, now);

  if (slideTo) {
    oscillator.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
  }

  gainNode.gain.setValueAtTime(0.0001, now);
  gainNode.gain.exponentialRampToValueAtTime(volume, now + 0.02);
  gainNode.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  oscillator.connect(gainNode);
  gainNode.connect(context.destination);

  oscillator.start(now);
  oscillator.stop(now + duration + 0.02);
}

function playEatSound() {
  playTone({ frequency: 520, duration: 0.08, type: "triangle", volume: 0.04, slideTo: 780 });
}

function playStartSound() {
  playTone({ frequency: 360, duration: 0.1, type: "triangle", volume: 0.05, slideTo: 520 });
  setTimeout(() => {
    playTone({ frequency: 520, duration: 0.12, type: "triangle", volume: 0.045, slideTo: 700 });
  }, 90);
}

function playGameOverSound() {
  playTone({ frequency: 440, duration: 0.12, type: "sawtooth", volume: 0.05, slideTo: 220 });
  setTimeout(() => {
    playTone({ frequency: 220, duration: 0.18, type: "sawtooth", volume: 0.04, slideTo: 120 });
  }, 100);
}

function playPhaseSound() {
  playTone({ frequency: 440, duration: 0.08, type: "square", volume: 0.04, slideTo: 660 });
  setTimeout(() => {
    playTone({ frequency: 660, duration: 0.08, type: "square", volume: 0.04, slideTo: 880 });
  }, 80);
}

function playWinSound() {
  playTone({ frequency: 523, duration: 0.11, type: "triangle", volume: 0.05, slideTo: 659 });
  setTimeout(() => {
    playTone({ frequency: 659, duration: 0.11, type: "triangle", volume: 0.05, slideTo: 784 });
  }, 95);
  setTimeout(() => {
    playTone({ frequency: 784, duration: 0.2, type: "triangle", volume: 0.05, slideTo: 1046 });
  }, 190);
}

function createInitialSnake() {
  return [
    { x: 10, y: 10 },
    { x: 9, y: 10 },
    { x: 8, y: 10 }
  ];
}

function randomCell() {
  return {
    x: Math.floor(Math.random() * tileCount),
    y: Math.floor(Math.random() * tileCount)
  };
}

function placeFood() {
  let candidate = randomCell();

  while (snake.some((segment) => segment.x === candidate.x && segment.y === candidate.y)) {
    candidate = randomCell();
  }

  food = candidate;
}

function spawnParticles(cellX, cellY, color = getPhase().accent) {
  for (let i = 0; i < 14; i += 1) {
    particles.push({
      x: cellX * gridSize + gridSize / 2,
      y: cellY * gridSize + gridSize / 2,
      dx: (Math.random() - 0.5) * 4,
      dy: (Math.random() - 0.5) * 4,
      life: 18 + Math.floor(Math.random() * 6),
      color
    });
  }
}

function refreshPhaseInfo() {
  const phase = getPhase();
  const remaining = Math.max(0, phase.goal - score);
  phaseNameEl.textContent = phase.name;
  phaseGoalEl.textContent = remaining > 0 ? `Meta: faltam ${remaining} frutas` : "Meta concluída";
}

function updateScore() {
  scoreEl.textContent = String(score);
  level = Math.floor(score / pointsPerLevel) + 1;
  levelEl.textContent = String(level);

  if (score > highScore) {
    highScore = score;
    localStorage.setItem("record", String(highScore));
    recordEl.textContent = String(highScore);
  }

  refreshPhaseInfo();
}

function scheduleLoop() {
  clearTimeout(loopId);
  loopId = setTimeout(loop, speed);
}

function resetState() {
  snake = createInitialSnake();
  direction = { x: 1, y: 0 };
  nextDirection = { x: 1, y: 0 };
  score = 0;
  level = 1;
  phaseIndex = 0;
  speed = initialSpeed;
  particles = [];
  gameOver = false;
  paused = false;
  campaignWon = false;
  stateEl.textContent = "Pronto";
  pauseBtn.textContent = "Pausar";
  updateScore();
  placeFood();
}

function startGame() {
  resetState();
  ensureAudioContext();
  gameStarted = true;
  stateEl.textContent = "Jogando";
  statusEl.textContent = "Campanha iniciada. Termine a fase atual para avançar.";
  playStartSound();
  draw();
  scheduleLoop();
}

function endGame() {
  gameOver = true;
  clearTimeout(loopId);
  stateEl.textContent = "Game over";
  statusEl.textContent = "Fim de jogo. Pressione Enter ou clique em reiniciar para tentar de novo.";
  playGameOverSound();
  draw();
}

function winCampaign() {
  campaignWon = true;
  gameOver = true;
  clearTimeout(loopId);
  stateEl.textContent = "Vitória";
  statusEl.textContent = "Campanha concluída. Você venceu todas as fases.";
  playWinSound();
  draw();
}

function togglePause() {
  if (!gameStarted || gameOver) {
    return;
  }

  paused = !paused;
  stateEl.textContent = paused ? "Pausado" : "Jogando";
  pauseBtn.textContent = paused ? "Continuar" : "Pausar";
  statusEl.textContent = paused
    ? "Jogo pausado. Pressione P ou o botão para continuar."
    : "Partida em andamento. Use as setas ou os controles na tela.";

  if (paused) {
    clearTimeout(loopId);
    draw();
    return;
  }

  scheduleLoop();
}

function maybeAdvancePhase() {
  const currentPhase = getPhase();

  if (score < currentPhase.goal) {
    return;
  }

  if (phaseIndex === campaignPhases.length - 1) {
    winCampaign();
    return;
  }

  phaseIndex += 1;
  speed = Math.max(minSpeed, speed - 10);
  stateEl.textContent = `Fase ${phaseIndex + 1}`;
  statusEl.textContent = `Nova fase: ${getPhase().name}. A arena ficou mais intensa.`;
  spawnParticles(food.x, food.y, getPhase().accent);
  refreshPhaseInfo();
  playPhaseSound();
}

function update() {
  direction = nextDirection;

  const head = {
    x: snake[0].x + direction.x,
    y: snake[0].y + direction.y
  };

  const hitWall =
    head.x < 0 ||
    head.y < 0 ||
    head.x >= tileCount ||
    head.y >= tileCount;

  const hitBody = snake.some((segment) => segment.x === head.x && segment.y === head.y);

  if (hitWall || hitBody) {
    endGame();
    return;
  }

  snake.unshift(head);

  if (head.x === food.x && head.y === food.y) {
    score += 1;
    speed = Math.max(minSpeed, speed - speedStep);
    playEatSound();
    spawnParticles(food.x, food.y);
    updateScore();
    placeFood();
    maybeAdvancePhase();

    if (!gameOver) {
      stateEl.textContent = campaignWon ? "Vitória" : `Nível ${level}`;
      if (score < getPhase().goal) {
        statusEl.textContent = "Boa. Continue assim para concluir a fase.";
      }
    }
  } else {
    snake.pop();
  }

  particles = particles
    .map((particle) => ({
      ...particle,
      x: particle.x + particle.dx,
      y: particle.y + particle.dy,
      life: particle.life - 1
    }))
    .filter((particle) => particle.life > 0);
}

function drawBoard() {
  const phase = getPhase();

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = phase.board;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = "rgba(124, 247, 212, 0.08)";
  ctx.lineWidth = 1;

  for (let i = 0; i <= canvas.width; i += gridSize) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, canvas.height);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(canvas.width, i);
    ctx.stroke();
  }
}

function drawFood() {
  const phase = getPhase();
  const x = food.x * gridSize;
  const y = food.y * gridSize;

  ctx.save();
  ctx.fillStyle = phase.accent;
  ctx.shadowBlur = 18;
  ctx.shadowColor = phase.accent;
  ctx.beginPath();
  ctx.roundRect(x + 2, y + 2, gridSize - 4, gridSize - 4, 8);
  ctx.fill();
  ctx.restore();
}

function drawSnake() {
  const phase = getPhase();

  snake.forEach((segment, index) => {
    const x = segment.x * gridSize;
    const y = segment.y * gridSize;
    const hue = (phase.snakeHue - index * 3 + score * 2 + 360) % 360;

    ctx.save();
    ctx.fillStyle = index === 0 ? "#f4fbff" : `hsl(${hue}, 90%, ${Math.max(38, 58 - index)}%)`;

    if (index === 0) {
      ctx.shadowBlur = 20;
      ctx.shadowColor = phase.accent;
    }

    ctx.beginPath();
    ctx.roundRect(x + 1, y + 1, gridSize - 2, gridSize - 2, 7);
    ctx.fill();
    ctx.restore();
  });
}

function drawParticles() {
  particles.forEach((particle) => {
    ctx.save();
    ctx.globalAlpha = particle.life / 24;
    ctx.fillStyle = particle.color;
    ctx.fillRect(particle.x, particle.y, 4, 4);
    ctx.restore();
  });
}

function drawOverlay() {
  if (!gameStarted || (!gameOver && !paused)) {
    return;
  }

  ctx.save();
  ctx.fillStyle = "rgba(2, 7, 18, 0.78)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.textAlign = "center";
  ctx.fillStyle = paused ? "#ffd166" : campaignWon ? "#7cf7d4" : "#ff6b6b";
  ctx.font = "bold 34px Trebuchet MS";
  ctx.fillText(
    paused ? "PAUSADO" : campaignWon ? "CAMPANHA CONCLUÍDA" : "GAME OVER",
    canvas.width / 2,
    canvas.height / 2 - 24
  );

  ctx.fillStyle = "#f4fbff";
  ctx.font = "18px Trebuchet MS";
  ctx.fillText(`Pontuação: ${score}`, canvas.width / 2, canvas.height / 2 + 12);
  ctx.fillText(`Fase: ${getPhase().name}`, canvas.width / 2, canvas.height / 2 + 40);

  ctx.fillStyle = "#9fc5d6";
  ctx.font = "15px Trebuchet MS";
  ctx.fillText(
    paused ? "Pressione P ou o botão para continuar" : "Pressione Enter para reiniciar",
    canvas.width / 2,
    canvas.height / 2 + 74
  );
  ctx.restore();
}

function drawIdleState() {
  if (gameStarted) {
    return;
  }

  ctx.save();
  ctx.fillStyle = "rgba(2, 7, 18, 0.72)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = "center";
  ctx.fillStyle = "#7cf7d4";
  ctx.font = "bold 28px Trebuchet MS";
  ctx.fillText("Snake", canvas.width / 2, canvas.height / 2 - 12);
  ctx.fillStyle = "#f4fbff";
  ctx.font = "16px Trebuchet MS";
  ctx.fillText("Clique em Jogar para começar", canvas.width / 2, canvas.height / 2 + 22);
  ctx.restore();
}

function draw() {
  drawBoard();

  if (gameStarted) {
    drawFood();
    drawSnake();
    drawParticles();
  }

  drawOverlay();
  drawIdleState();
}

function loop() {
  if (!gameStarted || gameOver || paused) {
    return;
  }

  update();
  draw();

  if (!gameOver) {
    scheduleLoop();
  }
}

function setDirection(x, y) {
  if (!gameStarted || gameOver || paused) {
    return;
  }

  const isOpposite = direction.x === -x && direction.y === -y;

  if (!isOpposite) {
    nextDirection = { x, y };
  }
}

function toggleSound() {
  audioEnabled = !audioEnabled;
  soundBtn.textContent = audioEnabled ? "Som ligado" : "Som desligado";
  statusEl.textContent = audioEnabled ? "Efeitos sonoros ativados." : "Efeitos sonoros desativados.";

  if (audioEnabled) {
    ensureAudioContext();
    playTone({ frequency: 660, duration: 0.07, type: "triangle", volume: 0.04, slideTo: 880 });
  }
}

document.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && gameOver) {
    startGame();
    return;
  }

  if ((event.key === "p" || event.key === "P") && gameStarted && !gameOver) {
    togglePause();
    return;
  }

  if ((event.key === "m" || event.key === "M")) {
    toggleSound();
    return;
  }

  if (event.key === "ArrowUp") {
    setDirection(0, -1);
  }

  if (event.key === "ArrowDown") {
    setDirection(0, 1);
  }

  if (event.key === "ArrowLeft") {
    setDirection(-1, 0);
  }

  if (event.key === "ArrowRight") {
    setDirection(1, 0);
  }
});

startBtn.addEventListener("click", startGame);
pauseBtn.addEventListener("click", togglePause);
soundBtn.addEventListener("click", toggleSound);
restartBtn.addEventListener("click", startGame);
recordBtn.addEventListener("click", () => {
  highScore = 0;
  localStorage.removeItem("record");
  recordEl.textContent = "0";
  stateEl.textContent = gameStarted && !gameOver && !paused ? "Jogando" : "Pronto";
  statusEl.textContent = "Recorde zerado com sucesso.";
});

controlButtons.forEach((button) => {
  button.addEventListener("click", () => {
    const directionName = button.dataset.direction;

    if (directionName === "up") {
      setDirection(0, -1);
    }

    if (directionName === "down") {
      setDirection(0, 1);
    }

    if (directionName === "left") {
      setDirection(-1, 0);
    }

    if (directionName === "right") {
      setDirection(1, 0);
    }
  });
});

resetState();
draw();
