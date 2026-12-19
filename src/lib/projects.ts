// Ready-made mini projects — used as starter templates AND as the
// offline demo agent's build targets. Every project must be complete,
// runnable and polished: this is what users see first.

export interface ProjectDef {
  id: string
  label: string
  description: string
  hint: string
  files: Record<string, string>
  entry: string
}

const SNAKE: ProjectDef = {
  id: 'snake',
  label: 'Змейка',
  description: 'Классическая змейка на canvas: счет, рекорд в localStorage, управление с клавиатуры и свайпом.',
  hint: 'Игра змейка на canvas',
  entry: '/index.html',
  files: {
    '/index.html': `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Змейка</title>
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <div class="wrap">
    <header>
      <h1>Змейка</h1>
      <div class="scores">
        <span>Счёт: <b id="score">0</b></span>
        <span>Рекорд: <b id="best">0</b></span>
      </div>
    </header>
    <canvas id="game" width="400" height="400" aria-label="Игровое поле"></canvas>
    <p class="hint">Стрелки / WASD — движение. Пробел — пауза.</p>
    <div id="overlay" class="overlay hidden">
      <div class="panel">
        <h2 id="overlay-title">Пауза</h2>
        <p id="overlay-text">Нажмите пробел, чтобы продолжить</p>
      </div>
    </div>
  </div>
  <script src="app.js"></script>
</body>
</html>`,
    '/style.css': `* { box-sizing: border-box; margin: 0; padding: 0; }

body {
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  background: radial-gradient(1200px 600px at 50% -10%, #1e293b, #020617);
  color: #e2e8f0;
  min-height: 100vh;
  display: grid;
  place-items: center;
}

.wrap { text-align: center; }

header {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  margin-bottom: 12px;
  width: 400px;
}

h1 {
  font-size: 22px;
  background: linear-gradient(90deg, #22d3ee, #a78bfa);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

.scores { display: flex; gap: 14px; font-size: 14px; color: #94a3b8; }
.scores b { color: #f8fafc; }

canvas {
  background: #0b1220;
  border: 1px solid rgba(148, 163, 184, 0.25);
  border-radius: 12px;
  box-shadow: 0 0 40px rgba(34, 211, 238, 0.12);
}

.hint { margin-top: 10px; font-size: 13px; color: #64748b; }

.overlay {
  position: fixed;
  inset: 0;
  background: rgba(2, 6, 23, 0.72);
  display: grid;
  place-items: center;
  backdrop-filter: blur(4px);
}

.overlay.hidden { display: none; }

.panel {
  background: #0f172a;
  border: 1px solid rgba(148, 163, 184, 0.25);
  border-radius: 14px;
  padding: 26px 34px;
  text-align: center;
}

.panel h2 { font-size: 20px; margin-bottom: 6px; }
.panel p { color: #94a3b8; font-size: 14px; }`,
    '/app.js': `const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const scoreEl = document.getElementById('score');
const bestEl = document.getElementById('best');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayText = document.getElementById('overlay-text');

const CELL = 20;
const COLS = canvas.width / CELL;
const ROWS = canvas.height / CELL;
const STEP_MS = 110;

let snake, dir, nextDir, food, score, best, timer, paused, alive;

best = Number(localStorage.getItem('snake-best') || 0);
bestEl.textContent = best;

function reset() {
  snake = [{ x: 8, y: 10 }, { x: 7, y: 10 }, { x: 6, y: 10 }];
  dir = { x: 1, y: 0 };
  nextDir = dir;
  score = 0;
  paused = false;
  alive = true;
  scoreEl.textContent = 0;
  placeFood();
  hideOverlay();
}

function placeFood() {
  do {
    food = {
      x: Math.floor(Math.random() * COLS),
      y: Math.floor(Math.random() * ROWS),
    };
  } while (snake.some((s) => s.x === food.x && s.y === food.y));
}

function step() {
  if (paused || !alive) return;
  dir = nextDir;
  const head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };

  const hitWall = head.x < 0 || head.y < 0 || head.x >= COLS || head.y >= ROWS;
  const hitSelf = snake.some((s) => s.x === head.x && s.y === head.y);
  if (hitWall || hitSelf) return gameOver();

  snake.unshift(head);

  if (head.x === food.x && head.y === food.y) {
    score += 10;
    scoreEl.textContent = score;
    placeFood();
  } else {
    snake.pop();
  }
  draw();
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.07)';
  for (let x = 0; x <= COLS; x++) {
    ctx.beginPath(); ctx.moveTo(x * CELL, 0); ctx.lineTo(x * CELL, canvas.height); ctx.stroke();
  }
  for (let y = 0; y <= ROWS; y++) {
    ctx.beginPath(); ctx.moveTo(0, y * CELL); ctx.lineTo(canvas.width, y * CELL); ctx.stroke();
  }

  ctx.fillStyle = '#f472b6';
  ctx.beginPath();
  ctx.arc(food.x * CELL + CELL / 2, food.y * CELL + CELL / 2, CELL / 2 - 3, 0, Math.PI * 2);
  ctx.fill();

  snake.forEach((s, i) => {
    const t = i / snake.length;
    ctx.fillStyle = i === 0 ? '#22d3ee' : \`rgba(34, 211, 238, \${0.85 - t * 0.55})\`;
    ctx.beginPath();
    ctx.roundRect(s.x * CELL + 1, s.y * CELL + 1, CELL - 2, CELL - 2, 5);
    ctx.fill();
  });
}

function gameOver() {
  alive = false;
  if (score > best) {
    best = score;
    localStorage.setItem('snake-best', String(best));
    bestEl.textContent = best;
  }
  overlayTitle.textContent = 'Игра окончена';
  overlayText.textContent = \`Счёт: \${score}. Нажмите пробел, чтобы начать заново.\`;
  overlay.classList.remove('hidden');
}

function showPause() {
  overlayTitle.textContent = 'Пауза';
  overlayText.textContent = 'Нажмите пробел, чтобы продолжить';
  overlay.classList.remove('hidden');
}

function hideOverlay() {
  overlay.classList.add('hidden');
}

const KEYS = {
  ArrowUp: { x: 0, y: -1 }, w: { x: 0, y: -1 }, W: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 }, s: { x: 0, y: 1 }, S: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 }, a: { x: -1, y: 0 }, A: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 }, d: { x: 1, y: 0 }, D: { x: 1, y: 0 },
};

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') {
    e.preventDefault();
    if (!alive) reset();
    else {
      paused = !paused;
      paused ? showPause() : hideOverlay();
    }
    return;
  }
  const nd = KEYS[e.key];
  if (!nd) return;
  e.preventDefault();
  if (nd.x === -dir.x && nd.y === -dir.y) return;
  nextDir = nd;
});

let touchStart = null;
canvas.addEventListener('touchstart', (e) => {
  touchStart = e.touches[0];
}, { passive: true });
canvas.addEventListener('touchend', (e) => {
  if (!touchStart) return;
  const dx = e.changedTouches[0].clientX - touchStart.clientX;
  const dy = e.changedTouches[0].clientY - touchStart.clientY;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 20) return;
  const nd = Math.abs(dx) > Math.abs(dy)
    ? { x: Math.sign(dx), y: 0 }
    : { x: 0, y: Math.sign(dy) };
  if (!(nd.x === -dir.x && nd.y === -dir.y)) nextDir = nd;
  touchStart = null;
}, { passive: true });

reset();
draw();
timer = setInterval(step, STEP_MS);
console.log('Змейка запущена. Управление: стрелки/WASD, пробел — пауза.');`,
  },
}

const LANDING: ProjectDef = {
  id: 'landing',
  label: 'Лендинг',
  description: 'Адаптивный лендинг кофейни: герой, меню, градиенты, тёмная тема.',
  hint: 'лендинг для кофейни',
  entry: '/index.html',
  files: {
    '/index.html': `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ГРАНИ — обжарка кофе</title>
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <nav>
    <span class="logo">ГРАНИ</span>
    <a href="#menu">Меню</a>
    <a href="#about">О нас</a>
    <a class="cta" href="#menu">Заказать</a>
  </nav>

  <header class="hero">
    <p class="eyebrow">Обжарка в Ростове-на-Дону</p>
    <h1>Кофе с <span>характером</span><br/>каждое утро</h1>
    <p class="sub">Свежая обжарка каждую неделю. Доставка за 2 часа по городу. Зерно с ферм Колумбии, Эфиопии и Бразилии.</p>
    <div class="actions">
      <a class="btn primary" href="#menu">Смотреть меню</a>
      <a class="btn ghost" href="#about">Наша история</a>
    </div>
    <div class="stats">
      <div><b>12</b><span>сортов</span></div>
      <div><b>2 ч</b><span>доставка</span></div>
      <div><b>4.9</b><span>рейтинг</span></div>
    </div>
  </header>

  <section id="menu" class="menu">
    <h2>Меню</h2>
    <div class="grid">
      <article class="card"><div class="emoji">☕</div><h3>Эспрессо-бленд</h3><p>Плотный, шоколадный, с ореховым послевкусием.</p><span class="price">180 ₽</span></article>
      <article class="card hot"><div class="badge">хит</div><div class="emoji">🌿</div><h3>Эфиопия Иргачеффе</h3><p>Жасмин, цитрус и чёрный чай в чашке.</p><span class="price">240 ₽</span></article>
      <article class="card"><div class="emoji">🌊</div><h3>Колумбия Уила</h3><p>Карамель, красное яблоко, мягкая кислинка.</p><span class="price">220 ₽</span></article>
      <article class="card"><div class="emoji">🍯</div><h3>Бразилия Серрадо</h3><p>Молочный шоколад и лесной орех — идеально для фильтра.</p><span class="price">200 ₽</span></article>
    </div>
  </section>

  <section id="about" class="about">
    <div>
      <h2>Обжариваем сами</h2>
      <p>Маленькая обжарочная машина, большой контроль: каждая партия пробуется каппингом перед отправкой. Если кофе не понравился — заменим бесплатно.</p>
      <ul>
        <li>Обжарка каждую среду</li>
        <li>Помол под ваш способ заваривания</li>
        <li>Подписка со скидкой 15%</li>
      </ul>
    </div>
    <div class="about-art" aria-hidden="true">☕</div>
  </section>

  <footer>
    <span>© <span id="year"></span> ГРАНИ</span>
    <span>Ростов-на-Дону, ул. Большая Садовая, 45</span>
  </footer>

  <script>
    document.getElementById('year').textContent = new Date().getFullYear();
    console.log('Лендинг ГРАНИ загружен');
  </script>
</body>
</html>`,
    '/style.css': `* { box-sizing: border-box; margin: 0; padding: 0; }

:root {
  --bg: #0a0f14;
  --card: #111923;
  --text: #e7edf5;
  --muted: #8b9ab0;
  --accent: #f59e0b;
  --accent2: #34d399;
}

html { scroll-behavior: smooth; }

body {
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  background: var(--bg);
  color: var(--text);
  line-height: 1.6;
}

nav {
  position: sticky;
  top: 0;
  z-index: 10;
  display: flex;
  align-items: center;
  gap: 26px;
  padding: 16px 6vw;
  background: rgba(10, 15, 20, 0.85);
  backdrop-filter: blur(10px);
  border-bottom: 1px solid rgba(148, 163, 184, 0.12);
}

.logo { font-weight: 800; letter-spacing: 0.2em; color: var(--accent); margin-right: auto; }
nav a { color: var(--muted); text-decoration: none; font-size: 14px; }
nav a:hover { color: var(--text); }
nav .cta {
  border: 1px solid var(--accent);
  color: var(--accent);
  padding: 7px 16px;
  border-radius: 999px;
}

.hero { padding: 90px 6vw 60px; max-width: 1100px; margin: 0 auto; text-align: center; }
.eyebrow { color: var(--accent2); font-size: 13px; text-transform: uppercase; letter-spacing: 0.18em; }
.hero h1 { font-size: clamp(34px, 6vw, 64px); line-height: 1.1; margin: 14px 0 18px; }
.hero h1 span {
  background: linear-gradient(90deg, var(--accent), #fbbf24);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}
.sub { color: var(--muted); max-width: 560px; margin: 0 auto 28px; }

.actions { display: flex; gap: 14px; justify-content: center; flex-wrap: wrap; }
.btn {
  display: inline-block;
  padding: 13px 26px;
  border-radius: 12px;
  text-decoration: none;
  font-weight: 600;
  font-size: 15px;
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}
.btn.primary { background: linear-gradient(135deg, var(--accent), #d97706); color: #1a1206; }
.btn.primary:hover { transform: translateY(-2px); box-shadow: 0 10px 30px rgba(245, 158, 11, 0.25); }
.btn.ghost { border: 1px solid rgba(148, 163, 184, 0.35); color: var(--text); }
.btn.ghost:hover { border-color: var(--text); }

.stats { display: flex; gap: 44px; justify-content: center; margin-top: 46px; }
.stats div { display: flex; flex-direction: column; }
.stats b { font-size: 26px; color: var(--text); }
.stats span { font-size: 13px; color: var(--muted); }

.menu { padding: 50px 6vw; max-width: 1100px; margin: 0 auto; }
.menu h2, .about h2 { font-size: 30px; margin-bottom: 24px; }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 18px; }

.card {
  position: relative;
  background: var(--card);
  border: 1px solid rgba(148, 163, 184, 0.14);
  border-radius: 16px;
  padding: 22px;
  transition: transform 0.18s ease, border-color 0.18s ease;
}
.card:hover { transform: translateY(-4px); border-color: rgba(245, 158, 11, 0.5); }
.card .emoji { font-size: 30px; margin-bottom: 10px; }
.card h3 { font-size: 17px; margin-bottom: 6px; }
.card p { font-size: 14px; color: var(--muted); min-height: 44px; }
.price { display: inline-block; margin-top: 12px; font-weight: 700; color: var(--accent); }
.badge {
  position: absolute; top: 14px; right: 14px;
  background: var(--accent2); color: #052e1c;
  font-size: 11px; font-weight: 700; text-transform: uppercase;
  padding: 3px 9px; border-radius: 999px;
}

.about {
  display: grid;
  grid-template-columns: 1.4fr 1fr;
  gap: 30px;
  align-items: center;
  max-width: 1100px;
  margin: 40px auto 0;
  padding: 44px 6vw;
  background: linear-gradient(135deg, rgba(245, 158, 11, 0.08), rgba(52, 211, 153, 0.06));
  border-radius: 22px;
}
.about p { color: var(--muted); margin-bottom: 14px; }
.about ul { list-style: none; display: grid; gap: 8px; }
.about li::before { content: "✓ "; color: var(--accent2); font-weight: 700; }
.about-art {
  font-size: 110px;
  text-align: center;
  filter: drop-shadow(0 12px 30px rgba(245, 158, 11, 0.3));
}

footer {
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  padding: 30px 6vw;
  margin-top: 50px;
  border-top: 1px solid rgba(148, 163, 184, 0.12);
  color: var(--muted);
  font-size: 13px;
}

@media (max-width: 720px) {
  .about { grid-template-columns: 1fr; }
  .about-art { display: none; }
  .stats { gap: 26px; }
}`,
  },
}

const TODO: ProjectDef = {
  id: 'todo',
  label: 'Todo-список',
  description: 'Задачи с фильтрами и сохранением в localStorage.',
  hint: 'todo список задач',
  entry: '/index.html',
  files: {
    '/index.html': `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Задачи</title>
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <main class="app">
    <h1>Задачи</h1>
    <form id="add-form">
      <input id="add-input" placeholder="Что нужно сделать?" autocomplete="off" required />
      <button type="submit">Добавить</button>
    </form>
    <div class="filters" role="tablist">
      <button class="filter active" data-filter="all">Все</button>
      <button class="filter" data-filter="active">Активные</button>
      <button class="filter" data-filter="done">Готово</button>
    </div>
    <ul id="list"></ul>
    <footer>
      <span id="count">0 активных</span>
      <button id="clear-done">Очистить готовые</button>
    </footer>
  </main>
  <script src="app.js"></script>
</body>
</html>`,
    '/style.css': `* { box-sizing: border-box; margin: 0; padding: 0; }

body {
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  background: #07090f;
  color: #e2e8f0;
  min-height: 100vh;
  display: grid;
  place-items: start center;
  padding: 8vh 16px;
}

.app {
  width: 100%;
  max-width: 520px;
  background: #0d131d;
  border: 1px solid rgba(148, 163, 184, 0.16);
  border-radius: 18px;
  padding: 28px;
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
}

h1 {
  font-size: 26px;
  margin-bottom: 18px;
  background: linear-gradient(90deg, #22d3ee, #a78bfa);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

#add-form { display: flex; gap: 10px; }

#add-input {
  flex: 1;
  background: #111a27;
  border: 1px solid rgba(148, 163, 184, 0.2);
  border-radius: 10px;
  padding: 12px 14px;
  color: inherit;
  font-size: 15px;
  outline: none;
}
#add-input:focus { border-color: #22d3ee; }

#add-form button {
  background: linear-gradient(135deg, #22d3ee, #818cf8);
  color: #04121a;
  border: 0;
  border-radius: 10px;
  padding: 0 18px;
  font-weight: 700;
  cursor: pointer;
}

.filters { display: flex; gap: 8px; margin: 18px 0 8px; }
.filter {
  background: transparent;
  border: 1px solid rgba(148, 163, 184, 0.25);
  color: #94a3b8;
  border-radius: 999px;
  padding: 6px 14px;
  font-size: 13px;
  cursor: pointer;
}
.filter.active { background: rgba(34, 211, 238, 0.14); border-color: #22d3ee; color: #67e8f9; }

#list { list-style: none; display: grid; gap: 8px; margin-top: 10px; min-height: 60px; }

#list li {
  display: flex;
  align-items: center;
  gap: 12px;
  background: #111a27;
  border: 1px solid rgba(148, 163, 184, 0.14);
  border-radius: 10px;
  padding: 12px 14px;
  animation: pop 0.18s ease;
}

@keyframes pop { from { transform: scale(0.97); opacity: 0; } }

#list li.done .text { text-decoration: line-through; color: #64748b; }

#list input[type="checkbox"] {
  width: 18px; height: 18px;
  accent-color: #22d3ee;
  cursor: pointer;
}

#list .text { flex: 1; font-size: 15px; }

#list .del {
  background: transparent;
  border: 0;
  color: #64748b;
  font-size: 17px;
  cursor: pointer;
  opacity: 0.5;
}
#list li:hover .del { opacity: 1; }
#list .del:hover { color: #f87171; }

footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: 18px;
  font-size: 13px;
  color: #64748b;
}

#clear-done {
  background: transparent;
  border: 0;
  color: #94a3b8;
  cursor: pointer;
  font-size: 13px;
  text-decoration: underline;
}
#clear-done:hover { color: #f87171; }

.empty { text-align: center; color: #475569; padding: 20px 0; }`,
    '/app.js': `const form = document.getElementById('add-form');
const input = document.getElementById('add-input');
const list = document.getElementById('list');
const count = document.getElementById('count');
const clearBtn = document.getElementById('clear-done');
const filterBtns = document.querySelectorAll('.filter');

let todos = JSON.parse(localStorage.getItem('fc-todos') || '[]');
let filter = 'all';

function save() {
  localStorage.setItem('fc-todos', JSON.stringify(todos));
}

function render() {
  const visible = todos.filter((t) =>
    filter === 'all' ? true : filter === 'done' ? t.done : !t.done
  );

  list.innerHTML = '';
  if (visible.length === 0) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = filter === 'done' ? 'Готовых задач нет' : 'Пока пусто — добавьте задачу';
    list.appendChild(li);
  }

  visible.forEach((t) => {
    const li = document.createElement('li');
    if (t.done) li.className = 'done';

    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = t.done;
    cb.addEventListener('change', () => {
      t.done = cb.checked;
      save();
      render();
    });

    const span = document.createElement('span');
    span.className = 'text';
    span.textContent = t.text;

    const del = document.createElement('button');
    del.className = 'del';
    del.textContent = '×';
    del.setAttribute('aria-label', 'Удалить');
    del.addEventListener('click', () => {
      todos = todos.filter((x) => x.id !== t.id);
      save();
      render();
    });

    li.append(cb, span, del);
    list.appendChild(li);
  });

  const active = todos.filter((t) => !t.done).length;
  count.textContent = active + ' активных';
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const text = input.value.trim();
  if (!text) return;
  todos.unshift({ id: Date.now(), text, done: false });
  input.value = '';
  save();
  render();
});

filterBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    filterBtns.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    filter = btn.dataset.filter;
    render();
  });
});

clearBtn.addEventListener('click', () => {
  todos = todos.filter((t) => !t.done);
  save();
  render();
});

render();
console.log('Todo запущен, задач:', todos.length);`,
  },
}

const CALC: ProjectDef = {
  id: 'calc',
  label: 'Калькулятор',
  description: 'Калькулятор с поддержкой клавиатуры и операций.',
  hint: 'калькулятор',
  entry: '/index.html',
  files: {
    '/index.html': `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Калькулятор</title>
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <div class="calc">
    <div class="display" id="display" aria-live="polite">0</div>
    <div class="keys">
      <button class="fn" data-act="clear">C</button>
      <button class="fn" data-act="back">⌫</button>
      <button class="fn" data-val="%">%</button>
      <button class="op" data-val="/">÷</button>
      <button data-val="7">7</button><button data-val="8">8</button><button data-val="9">9</button>
      <button class="op" data-val="*">×</button>
      <button data-val="4">4</button><button data-val="5">5</button><button data-val="6">6</button>
      <button class="op" data-val="-">−</button>
      <button data-val="1">1</button><button data-val="2">2</button><button data-val="3">3</button>
      <button class="op" data-val="+">+</button>
      <button class="zero" data-val="0">0</button><button data-val=".">.</button>
      <button class="eq" data-act="eq">=</button>
    </div>
  </div>
  <script src="app.js"></script>
</body>
</html>`,
    '/style.css': `* { box-sizing: border-box; margin: 0; padding: 0; }

body {
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  background: radial-gradient(900px 500px at 50% 0%, #1e1b4b, #07090f 70%);
  min-height: 100vh;
  display: grid;
  place-items: center;
}

.calc {
  width: 320px;
  background: #0d131d;
  border: 1px solid rgba(148, 163, 184, 0.18);
  border-radius: 20px;
  padding: 18px;
  box-shadow: 0 30px 70px rgba(0, 0, 0, 0.5);
}

.display {
  background: #070b12;
  border-radius: 12px;
  padding: 20px 16px;
  text-align: right;
  font-size: 34px;
  font-variant-numeric: tabular-nums;
  color: #e2e8f0;
  min-height: 64px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  margin-bottom: 14px;
}

.keys {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 9px;
}

button {
  font-size: 18px;
  padding: 15px 0;
  border: 1px solid rgba(148, 163, 184, 0.14);
  border-radius: 11px;
  background: #131c2a;
  color: #e2e8f0;
  cursor: pointer;
  transition: transform 0.08s ease, background 0.12s ease;
}
button:hover { background: #1a2637; }
button:active { transform: scale(0.95); }

.op { color: #67e8f9; background: rgba(34, 211, 238, 0.09); }
.fn { color: #fca5a5; }
.eq {
  background: linear-gradient(135deg, #22d3ee, #818cf8);
  color: #04121a;
  font-weight: 800;
  border: 0;
}
.zero { grid-column: span 2; }`,
    '/app.js': `const display = document.getElementById('display');
let expr = '';

function show(value) {
  display.textContent = value === '' ? '0' : value;
}

function evaluate() {
  if (!expr) return;
  try {
    // Only allow safe characters, then compute.
    if (!/^[0-9+\\-*/.() %]+$/.test(expr)) throw new Error('bad chars');
    const result = Function('"use strict"; return (' + expr.replace(/%/g, '/100') + ')')();
    if (!isFinite(result)) throw new Error('undefined');
    expr = String(Math.round(result * 1e10) / 1e10);
    show(expr);
  } catch (e) {
    show('Ошибка');
    expr = '';
  }
}

function press(val) {
  if (display.textContent === 'Ошибка') expr = '';
  expr += val;
  show(expr);
}

document.querySelectorAll('[data-val]').forEach((btn) => {
  btn.addEventListener('click', () => press(btn.dataset.val));
});

document.querySelector('[data-act="clear"]').addEventListener('click', () => {
  expr = '';
  show('');
});

document.querySelector('[data-act="back"]').addEventListener('click', () => {
  expr = expr.slice(0, -1);
  show(expr);
});

document.querySelector('[data-act="eq"]').addEventListener('click', evaluate);

window.addEventListener('keydown', (e) => {
  if (/^[0-9+\\-*/.()]$/.test(e.key)) press(e.key);
  else if (e.key === 'Enter' || e.key === '=') { e.preventDefault(); evaluate(); }
  else if (e.key === 'Backspace') { expr = expr.slice(0, -1); show(expr); }
  else if (e.key === 'Escape') { expr = ''; show(''); }
});

console.log('Калькулятор готов');`,
  },
}

export const PROJECTS: ProjectDef[] = [SNAKE, LANDING, TODO, CALC]

export function getProject(id: string): ProjectDef | undefined {
  return PROJECTS.find((p) => p.id === id)
}
