// stats.mjs
// Рисует карточку статистики в стиле Obsidian: слева «граф» (ты → языки → репозитории),
// справа цифры и тепловая карта активности, как в плагине Heatmap Calendar.
//
// Запуск в GitHub Actions:  node scripts/stats.mjs
// Локальный предпросмотр:   node scripts/stats.mjs --mock
// Результат: assets/stats.svg (тёмный Obsidian) и assets/stats-light.svg (светлый Apple)

import { writeFileSync, mkdirSync } from "node:fs";

const USER = process.env.GH_USER || "USERNAME";
const TOKEN = process.env.GITHUB_TOKEN;
const MOCK = process.argv.includes("--mock");
const OUT = "assets/stats.svg";

// ---------- Палитра (тёмная тема Obsidian) ----------
const C = {
  bg: "#1e1e1e",
  panel: "#262626",
  border: "#363636",
  text: "#dadada",
  muted: "#8a8a8a",
  faint: "#5a5a5a",
  edge: "#4a4a4a",
  accent: "#a882ff",
  // оттенки фиолетового для языков
  langs: ["#a882ff", "#7f6df2", "#c9b3ff", "#8e7cc3", "#6c5dd3", "#b69cff"],
  // 5 уровней тепловой карты: 0 → много
  heat: ["#2a2a2a", "#3d3363", "#5a479c", "#7f6df2", "#b69cff"],
};

// ---------- 1. Получаем данные ----------
async function fetchData() {
  const query = `
    query ($login: String!) {
      user(login: $login) {
        repositories(ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC, first: 100,
                     orderBy: { field: PUSHED_AT, direction: DESC }) {
          totalCount
          nodes {
            name
            languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
              edges { size node { name } }
            }
          }
        }
        contributionsCollection {
          contributionCalendar {
            totalContributions
            weeks { contributionDays { date contributionCount } }
          }
        }
      }
    }`;

  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables: { login: USER } }),
  });
  const json = await res.json();
  if (json.errors) throw new Error(JSON.stringify(json.errors));
  return json.data.user;
}

// Фейковые данные — чтобы посмотреть дизайн без токена
function mockData() {
  const repos = [
    ["discord-bot", "JavaScript"], ["portfolio", "HTML"], ["landing-ui", "CSS"],
    ["todo-app", "JavaScript"], ["mod-bot", "JavaScript"], ["weather-api", "JavaScript"],
    ["design-system", "CSS"], ["blog", "HTML"], ["cli-tool", "Shell"],
  ].map(([name, lang], i) => ({
    name,
    languages: { edges: [{ size: 9000 - i * 700, node: { name: lang } }] },
  }));
  const rand = rng(42);
  const weeks = [];
  const start = new Date();
  start.setDate(start.getDate() - 52 * 7);
  for (let w = 0; w < 53; w++) {
    const days = [];
    for (let d = 0; d < 7; d++) {
      const date = new Date(start);
      date.setDate(start.getDate() + w * 7 + d);
      const r = rand() * (0.35 + w / 60);
      days.push({ date: date.toISOString().slice(0, 10), contributionCount: r > 0.45 ? Math.round(r * 9) : 0 });
    }
    weeks.push({ contributionDays: days });
  }
  return {
    repositories: { totalCount: repos.length, nodes: repos },
    contributionsCollection: { contributionCalendar: { totalContributions: 412, weeks } },
  };
}

// ---------- 2. Считаем цифры ----------
function computeStats(user) {
  // Языки: суммируем байты кода по всем репозиториям
  const langTotals = {};
  for (const repo of user.repositories.nodes) {
    for (const e of repo.languages.edges) {
      langTotals[e.node.name] = (langTotals[e.node.name] || 0) + e.size;
    }
  }
  const total = Object.values(langTotals).reduce((a, b) => a + b, 0) || 1;
  const langs = Object.entries(langTotals)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([name, size]) => ({ name, share: size / total }));

  // Каждый репозиторий цепляем к его главному языку
  const repos = user.repositories.nodes
    .filter((r) => r.languages.edges.length)
    .map((r) => ({ name: r.name, lang: r.languages.edges[0].node.name }))
    .filter((r) => langs.some((l) => l.name === r.lang))
    .slice(0, 18);

  // Дни активности по порядку
  const cal = user.contributionsCollection.contributionCalendar;
  const days = cal.weeks.flatMap((w) => w.contributionDays);
  const today = new Date().toISOString().slice(0, 10);
  const past = days.filter((d) => d.date <= today);

  // Текущая серия: идём назад от сегодня (если сегодня 0 — начинаем со вчера)
  let current = 0;
  let i = past.length - 1;
  if (i >= 0 && past[i].contributionCount === 0) i--;
  for (; i >= 0 && past[i].contributionCount > 0; i--) current++;

  // Самая длинная серия
  let longest = 0, run = 0;
  for (const d of past) {
    run = d.contributionCount > 0 ? run + 1 : 0;
    longest = Math.max(longest, run);
  }

  // Для колец Apple: активные дни за 30 дней и вклад за 7 дней
  const last30 = past.slice(-30);
  const activeDays30 = last30.filter((d) => d.contributionCount > 0).length;
  const week = past.slice(-7).reduce((sum, d) => sum + d.contributionCount, 0);
  const sum = (arr) => arr.reduce((t, d) => t + d.contributionCount, 0);
  const month = sum(past.slice(-30));
  const prevMonth = sum(past.slice(-60, -30));
  const activeYear = past.slice(-365).filter((d) => d.contributionCount > 0).length;

  return {
    raw: { total: cal.totalContributions, current, longest, activeDays30, week, month, prevMonth, activeYear,
           repoCount: user.repositories.totalCount, allWeeks: cal.weeks.slice(-53) },
    langs,
    repos,
    weeks: cal.weeks.slice(-26), // последние полгода
    numbers: [
      { label: "contributions", value: cal.totalContributions, hint: "last year" },
      { label: "current streak", value: current, hint: "days" },
      { label: "longest streak", value: longest, hint: "days" },
      { label: "repositories", value: user.repositories.totalCount, hint: "public" },
    ],
  };
}

// ---------- 3. Рисуем SVG ----------
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Простой генератор псевдослучайных чисел: одинаковый результат при каждом запуске,
// чтобы граф не «прыгал» каждый день
function rng(seed) {
  return () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
}

function drawGraph(langs, repos, cx, cy) {
  const rand = rng(7);
  const edges = [];
  const nodes = [];
  const labels = [];

  // Центральный узел — это ты
  const center = { x: cx, y: cy };

  langs.forEach((lang, i) => {
    const angle = (i / langs.length) * Math.PI * 2 - Math.PI / 2 + 0.35;
    const dist = 92 + rand() * 14;
    const x = cx + Math.cos(angle) * dist * 1.35; // чуть шире по горизонтали
    const y = cy + Math.sin(angle) * dist;
    const r = 5 + Math.sqrt(lang.share) * 11;
    const color = C.langs[i % C.langs.length];

    edges.push(`<line x1="${center.x}" y1="${center.y}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}"/>`);

    // Репозитории этого языка — маленькие серые точки вокруг
    const own = repos.filter((r) => r.lang === lang.name);
    own.forEach((_, j) => {
      const a = angle + (j - (own.length - 1) / 2) * 0.55 + (rand() - 0.5) * 0.2;
      const d = r + 22 + rand() * 12;
      const rx = x + Math.cos(a) * d;
      const ry = y + Math.sin(a) * d;
      edges.push(`<line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${rx.toFixed(1)}" y2="${ry.toFixed(1)}"/>`);
      nodes.push(`<circle cx="${rx.toFixed(1)}" cy="${ry.toFixed(1)}" r="2.6" fill="${C.faint}"/>`);
    });

    nodes.push(
      `<circle class="pulse" style="animation-delay:${(i * 0.6).toFixed(1)}s" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(r + 3).toFixed(1)}" fill="${color}" opacity="0.12"/>`,
      `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="${color}"/>`
    );
    labels.push(
      `<text x="${x.toFixed(1)}" y="${(y + r + 14).toFixed(1)}" class="label" text-anchor="middle">${esc(lang.name)}</text>`
    );
  });

  // Центр рисуем последним, чтобы он был поверх линий
  nodes.push(
    `<circle class="glow" cx="${cx}" cy="${cy}" r="17" fill="${C.accent}" opacity="0.15"/>`,
    `<circle cx="${cx}" cy="${cy}" r="11" fill="${C.accent}"/>`
  );
  labels.push(`<text x="${cx}" y="${cy + 30}" class="label me" text-anchor="middle">${esc(USER)}</text>`);

  return `
    <g stroke="${C.edge}" stroke-width="1">${edges.join("")}</g>
    <g>${nodes.join("")}</g>
    <g>${labels.join("")}</g>`;
}

function drawNumbers(numbers, x, y) {
  return numbers
    .map((n, i) => {
      const col = i % 2, row = Math.floor(i / 2);
      const nx = x + col * 186, ny = y + row * 66;
      return `
      <g transform="translate(${nx},${ny})">
        <rect width="176" height="56" rx="8" fill="${C.panel}" stroke="${C.border}"/>
        <text x="14" y="27" class="num">${n.value}</text>
        <text x="14" y="44" class="small">${esc(n.label)} · ${esc(n.hint)}</text>
      </g>`;
    })
    .join("");
}

function drawHeatmap(weeks, x, y) {
  const size = 11, gap = 3;
  const level = (c) => (c === 0 ? 0 : c < 3 ? 1 : c < 6 ? 2 : c < 10 ? 3 : 4);
  const cells = [];
  weeks.forEach((w, wi) => {
    w.contributionDays.forEach((d, di) => {
      cells.push(
        `<rect x="${x + wi * (size + gap)}" y="${y + di * (size + gap)}" width="${size}" height="${size}" rx="2.5" fill="${C.heat[level(d.contributionCount)]}"><title>${d.date}: ${d.contributionCount}</title></rect>`
      );
    });
  });
  // Легенда «less → more»
  const lx = x + weeks.length * (size + gap) - 5 * (size + gap) - 30;
  const ly = y - 21;
  const legend = C.heat
    .map((c, i) => `<rect x="${lx + i * (size + gap)}" y="${ly}" width="${size}" height="${size}" rx="2.5" fill="${c}"/>`)
    .join("");
  return `${cells.join("")}
    <text x="${lx - 8}" y="${ly + 9}" class="small" text-anchor="end">less</text>
    ${legend}
    <text x="${lx + 5 * (size + gap) + 4}" y="${ly + 9}" class="small">more</text>`;
}

function render(s) {
  const W = 840, H = 336;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none">
  <style>
    text { font-family: Inter, -apple-system, "Segoe UI", Helvetica, Arial, sans-serif; }
    .label { font-size: 11px; fill: ${C.muted}; paint-order: stroke; stroke: ${C.bg}; stroke-width: 4px; stroke-linejoin: round; }
    .me    { fill: ${C.text}; font-weight: 600; }
    .title { font-size: 12px; fill: ${C.muted}; }
    .head  { font-size: 13px; fill: ${C.text}; font-weight: 600; }
    .small { font-size: 10.5px; fill: ${C.muted}; }
    .num   { font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
             font-size: 20px; font-weight: 700; fill: ${C.text}; }
    .pulse { animation: pulse 4s ease-in-out infinite; transform-box: fill-box; transform-origin: center; }
    .glow  { animation: pulse 3s ease-in-out infinite; transform-box: fill-box; transform-origin: center; }
    @keyframes pulse { 0%,100% { transform: scale(1); opacity: .10 } 50% { transform: scale(1.25); opacity: .22 } }
  </style>

  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="12" fill="${C.bg}" stroke="${C.border}"/>

  <!-- Верхняя панель, как вкладка в Obsidian -->
  <path d="M0.5 12.5a12 12 0 0 1 12-12h815a12 12 0 0 1 12 12v24H0.5z" fill="#202020"/>
  <line x1="0" y1="36.5" x2="${W}" y2="36.5" stroke="${C.border}"/>
  <circle cx="20" cy="18.5" r="4" fill="${C.faint}"/>
  <circle cx="34" cy="18.5" r="4" fill="${C.faint}"/>
  <circle cx="48" cy="18.5" r="4" fill="${C.faint}"/>
  <text x="${W / 2}" y="22.5" class="title" text-anchor="middle">${esc(USER)} / graph view</text>

  <!-- Левая часть: граф -->
  ${drawGraph(s.langs, s.repos, 210, 190)}

  <!-- Разделитель -->
  <line x1="420.5" y1="56" x2="420.5" y2="${H - 20}" stroke="${C.border}"/>

  <!-- Правая часть: цифры + тепловая карта -->
  ${drawNumbers(s.numbers, 444, 56)}
  <text x="444" y="208" class="head">Activity</text>
  <text x="508" y="208" class="small">last 6 months</text>
  ${drawHeatmap(s.weeks, 444, 220)}
</svg>`;
}

// =====================================================================
// Светлая версия в стиле Apple
// =====================================================================

// Цели для колец — поменяй под себя
const GOALS = { activeDays: 30, week: 15 };

const A = {
  text: "#1d1d1f",
  muted: "#86868b",
  line: "#e5e5ea",
  // кольца: [начало градиента, конец градиента, цвет текста]
  rings: [
    ["#ff1a55", "#ff7eb0", "#f0124d"],
    ["#1fd65f", "#b4f53c", "#16b04e"],
    ["#0a84ff", "#5ad8ff", "#0a7cff"],
  ],
  langs: ["#0a84ff", "#7a5cff", "#d35bff", "#ff3b6b", "#ffb020", "#2fd36b"],
  heat: ["#ececf1", "#c4e0ff", "#7ab8ff", "#2f8fff", "#0066ff"],
};

// Точка на окружности. deg — градусы по часовой стрелке от «12 часов»
const pt = (cx, cy, r, deg) => {
  const a = (deg * Math.PI) / 180;
  return [cx + r * Math.sin(a), cy - r * Math.cos(a)];
};
const f1 = (n) => n.toFixed(1);

// Смешиваем два hex-цвета: t = 0 → a, t = 1 → b
function mix(a, b, t) {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("");
}

const ARROWS = [
  "M-3.5 0H3.5M0.5-3L3.5 0 0.5 3",                 // →
  "M-3.5-3L-0.5 0-3.5 3M0.5-3L3.5 0 0.5 3",        // »
  "M0 3.5V-3.5M-3-0.5L0-3.5 3-0.5",                // ↑
];

// Одно кольцо «как в Apple Watch»:
// градиент идёт ВДОЛЬ дуги (рисуем её из маленьких кусочков разного цвета),
// на кончике — кружок с тенью, на старте — стрелка
function ringPro({ cx, cy, r, w, colors, p, i }) {
  const [c1, c2] = colors;
  const prog = Math.max(0.015, Math.min(p, 1));
  const deg = prog * 360;
  const len = 2 * Math.PI * r;
  const offset = len * (1 - prog);
  const dur = "1.6s", delay = `${(0.2 + i * 0.15).toFixed(2)}s`, ease = "cubic-bezier(.25,.8,.25,1)";

  // Кусочки дуги с плавной сменой цвета
  const n = Math.max(2, Math.ceil(deg / 4));
  const segs = [];
  for (let k = 0; k < n; k++) {
    const a0 = (k * deg) / n;
    const a1 = Math.min(((k + 1) * deg) / n + 0.8, deg); // лёгкий нахлёст, чтобы не было щелей
    const [x0, y0] = pt(cx, cy, r, a0), [x1, y1] = pt(cx, cy, r, a1);
    segs.push(`<path d="M${f1(x0)} ${f1(y0)}A${r} ${r} 0 0 1 ${f1(x1)} ${f1(y1)}" stroke="${mix(c1, c2, k / (n - 1))}"/>`);
  }
  const [sx, sy] = pt(cx, cy, r, 0);
  const [tx, ty] = pt(cx, cy, r, deg);
  // Тень чуть «впереди» кончика — так кажется, что кольцо лежит поверх себя
  const ahead = ((w * 0.28) / r) * (180 / Math.PI);
  const [hx, hy] = pt(cx, cy, r, deg + ahead);

  const full = prog >= 0.98;
  const arrow = `<path d="${ARROWS[i]}" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;

  return `
    <!-- кольцо ${i + 1} -->
    <circle cx="${cx}" cy="${cy}" r="${r}" stroke="${c1}" stroke-opacity="0.15" stroke-width="${w}"/>
    <mask id="m${i}" maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
      <circle class="draw${i}" cx="${cx}" cy="${cy}" r="${r}" stroke="#fff" stroke-width="${w + 1}" stroke-linecap="round"
        stroke-dasharray="${f1(len)}" stroke-dashoffset="${f1(offset)}" transform="rotate(-90 ${cx} ${cy})"/>
    </mask>
    <g mask="url(#m${i})">
      <circle cx="${f1(sx)}" cy="${f1(sy)}" r="${w / 2}" fill="${c1}"/>
      <g stroke-width="${w}">${segs.join("")}</g>
    </g>
    ${full ? "" : `<g transform="translate(${f1(sx)} ${f1(sy)})">${arrow}</g>`}
    <g class="tip${i}">
      <g clip-path="url(#band${i})"><circle cx="${f1(hx)}" cy="${f1(hy)}" r="${w / 2}" fill="#000" opacity="0.32" filter="url(#tip-blur)"/></g>
      <circle cx="${f1(tx)}" cy="${f1(ty)}" r="${w / 2}" fill="${c2}"/>
      ${full ? `<g transform="translate(${f1(tx)} ${f1(ty)}) rotate(${f1(deg)})">${arrow}</g>` : ""}
    </g>
    <clipPath id="band${i}"><path fill-rule="evenodd" d="M${cx - r - w / 2} ${cy}a${r + w / 2} ${r + w / 2} 0 1 0 ${2 * r + w} 0a${r + w / 2} ${r + w / 2} 0 1 0 -${2 * r + w} 0ZM${cx - r + w / 2} ${cy}a${r - w / 2} ${r - w / 2} 0 1 0 ${2 * r - w} 0a${r - w / 2} ${r - w / 2} 0 1 0 -${2 * r - w} 0Z"/></clipPath>
    <style>
      .draw${i} { animation: draw${i} ${dur} ${delay} ${ease} both; }
      .tip${i}  { animation: tip${i} ${dur} ${delay} ${ease} both; transform-box: view-box; transform-origin: ${cx}px ${cy}px; }
      @keyframes draw${i} { from { stroke-dashoffset: ${f1(len)} } to { stroke-dashoffset: ${f1(offset)} } }
      @keyframes tip${i}  { from { transform: rotate(-${f1(deg)}deg) } to { transform: rotate(0deg) } }
    </style>`;
}

function renderApple(s) {
  const W = 880, H = 646;
  const r = s.raw;
  const card = (x, y, w, h) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="24" fill="#fff" filter="url(#card)"/>
     <rect x="${x + 0.5}" y="${y + 0.5}" width="${w - 1}" height="${h - 1}" rx="23.5" stroke="#000" stroke-opacity="0.04"/>`;

  // --- Карточка 1: кольца активности ---
  const rows = [
    { label: "Active days", v: r.activeDays30, of: GOALS.activeDays, unit: "DAYS", p: r.activeDays30 / GOALS.activeDays },
    { label: "Streak", v: r.current, of: Math.max(r.longest, 1), unit: "BEST", p: r.current / Math.max(r.longest, 1) },
    { label: "This week", v: r.week, of: GOALS.week, unit: "GOAL", p: r.week / GOALS.week },
  ];
  const ringsSvg = rows
    .map((d, i) => ringPro({ cx: 134, cy: 162, r: 76 - i * 18, w: 16, colors: A.rings[i], p: d.p, i }))
    .join("");
  const legend = rows.map((d, i) => {
    const y = 106 + i * 52, c = A.rings[i][2];
    return `<text x="250" y="${y}" class="hint">${d.label}</text>
      <text x="250" y="${y + 26}" fill="${c}"><tspan class="val">${d.v}</tspan><tspan class="of">/${d.of}</tspan><tspan class="unit" dx="3">${d.unit}</tspan></text>`;
  }).join("");

  // --- Карточка 2: главные цифры ---
  const trend = r.prevMonth > 0 && r.month > r.prevMonth
    ? Math.round(((r.month - r.prevMonth) / r.prevMonth) * 100) : null;
  const cells = [
    { v: r.total, l: "contributions this year" },
    { v: r.longest, l: "longest streak, days" },
    { v: r.repoCount, l: "public repositories" },
    { v: r.activeYear, l: "active days this year" },
  ].map((n, i) => {
    const x = 474 + (i % 2) * 196, y = 128 + Math.floor(i / 2) * 90;
    let chip = "";
    if (i === 0 && trend !== null) {
      const cx = x + String(n.v).length * 21 + 10, label = `↑ ${trend}%`;
      chip = `<rect x="${cx}" y="${y - 22}" width="${label.length * 7 + 14}" height="20" rx="10" fill="#e9f8ee"/>
        <text x="${cx + (label.length * 7 + 14) / 2}" y="${y - 8}" text-anchor="middle" class="chip">${label}</text>`;
    }
    return `<text x="${x}" y="${y}" class="big">${n.v}</text>${chip}
      <text x="${x}" y="${y + 22}" class="hint">${n.l}</text>`;
  }).join("");

  // --- Карточка 3: языки, как «Хранилище» в iPhone ---
  const barW = 792;
  let bx = 44;
  const segs = s.langs.map((l, i) => {
    const w = Math.max(l.share * barW - 2, 3);
    const rect = `<rect x="${f1(bx)}" y="346" width="${f1(w)}" height="10" fill="${A.langs[i]}"/>`;
    bx += w + 2;
    return rect;
  }).join("");
  let lx = 44;
  const langLegend = s.langs.map((l, i) => {
    const name = esc(l.name), pct = `${Math.round(l.share * 100)}%`;
    const item = `<circle cx="${lx + 4}" cy="380" r="4" fill="${A.langs[i]}"/>
      <text x="${lx + 14}" y="384.5" class="lang">${name} <tspan fill="${A.muted}">${pct}</tspan></text>`;
    lx += 40 + (l.name.length + pct.length) * 7.2;
    return item;
  }).join("");

  // --- Карточка 4: тепловая карта за год ---
  const size = 11, gap = 3, step = size + gap;
  const weeks = r.allWeeks;
  const hx = 836 - (weeks.length * step - gap), hy = 504;
  const level = (c) => (c === 0 ? 0 : c < 3 ? 1 : c < 6 ? 2 : c < 10 ? 3 : 4);
  const heat = weeks.flatMap((w, wi) => w.contributionDays.map((d, di) =>
    `<rect x="${hx + wi * step}" y="${hy + di * step}" width="${size}" height="${size}" rx="3" fill="${A.heat[level(d.contributionCount)]}"/>`
  )).join("");
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  let lastM = -1, lastX = -99;
  const months = weeks.map((w, wi) => {
    const m = new Date(w.contributionDays[0].date).getMonth();
    const x = hx + wi * step;
    if (m === lastM) return "";
    lastM = m;
    if (x - lastX < 32 || x > 836 - 22) return "";
    lastX = x;
    return `<text x="${x}" y="${hy - 10}" class="tiny">${MONTHS[m]}</text>`;
  }).join("");
  const days = [[1, "Mon"], [3, "Wed"], [5, "Fri"]]
    .map(([d, t]) => `<text x="44" y="${hy + d * step + 9}" class="tiny">${t}</text>`).join("");
  const heatLegend = A.heat.map((c, i) => `<rect x="${730 + i * 14}" y="451" width="11" height="11" rx="3" fill="${c}"/>`).join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none">
  <defs>
    <filter id="card" x="-15%" y="-30%" width="130%" height="170%">
      <feDropShadow dx="0" dy="1" stdDeviation="1" flood-color="#000" flood-opacity="0.03"/>
      <feDropShadow dx="0" dy="10" stdDeviation="20" flood-color="#000" flood-opacity="0.05"/>
    </filter>
    <filter id="rings-shadow" x="-20%" y="-20%" width="140%" height="150%">
      <feDropShadow dx="0" dy="5" stdDeviation="9" flood-color="#000" flood-opacity="0.07"/>
    </filter>
    <filter id="tip-blur" x="-100%" y="-100%" width="300%" height="300%">
      <feGaussianBlur stdDeviation="2.2"/>
    </filter>
    <clipPath id="bar"><rect x="44" y="346" width="${barW}" height="10" rx="5"/></clipPath>
  </defs>
  <style>
    text  { font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Inter, Helvetica, Arial, sans-serif; fill: ${A.text}; }
    .title { font-size: 17px; font-weight: 600; letter-spacing: -0.2px; }
    .hint  { font-size: 13px; fill: ${A.muted}; }
    .tiny  { font-size: 10.5px; fill: ${A.muted}; }
    .lang  { font-size: 13px; }
    .val   { font-size: 26px; font-weight: 600; letter-spacing: -0.6px; fill: inherit; }
    .of    { font-size: 17px; font-weight: 600; fill: inherit; }
    .unit  { font-size: 11px; font-weight: 600; letter-spacing: 0.6px; fill: inherit; }
    .big   { font-size: 36px; font-weight: 600; letter-spacing: -1.2px; }
    .chip  { font-size: 11px; font-weight: 600; fill: #22a24a; }
    .fade  { animation: fade .8s ease-out both; }
    @keyframes fade { from { opacity: 0; transform: translateY(6px) } to { opacity: 1; transform: none } }
  </style>

  ${card(20, 20, 410, 250)}
  <text x="44" y="58" class="title">Last 30 days</text>
  <g filter="url(#rings-shadow)">${ringsSvg}</g>
  <g class="fade">${legend}</g>

  ${card(450, 20, 410, 250)}
  <text x="474" y="58" class="title">Overview</text>
  <line x1="655.5" y1="86" x2="655.5" y2="246" stroke="${A.line}"/>
  <line x1="474" y1="171.5" x2="836" y2="171.5" stroke="${A.line}"/>
  <g class="fade">${cells}</g>

  ${card(20, 290, 840, 116)}
  <text x="44" y="328" class="title">Languages</text>
  <g clip-path="url(#bar)"><rect x="44" y="346" width="${barW}" height="10" fill="#ebebf0"/>${segs}</g>
  ${langLegend}

  ${card(20, 426, 840, 200)}
  <text x="44" y="464" class="title">Contributions</text>
  <text x="722" y="460" class="hint" text-anchor="end">less</text>
  ${heatLegend}
  <text x="804" y="460" class="hint">more</text>
  ${months}
  ${days}
  ${heat}
</svg>`;
}


// ---------- Запуск ----------
const user = MOCK ? mockData() : await fetchData();
const stats = computeStats(user);
mkdirSync("assets", { recursive: true });
writeFileSync(OUT, render(stats));
writeFileSync("assets/stats-light.svg", renderApple(stats));
console.log(`✓ saved ${OUT} and assets/stats-light.svg`);
