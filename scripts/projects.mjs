// projects.mjs
// Рисует карточки проектов в стиле Apple и вставляет их в README.md
// между метками <!-- projects:start --> и <!-- projects:end -->.
//
// Какие репозитории показывать: закреплённые (Pinned) на профиле.
// Если ничего не закреплено — самые свежие репозитории (кроме репозитория профиля).
//
// Запуск в GitHub Actions:  node scripts/projects.mjs
// Локальный предпросмотр:   node scripts/projects.mjs --mock   (README не трогает)

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const USER = process.env.GH_USER || "USERNAME";
const TOKEN = process.env.GITHUB_TOKEN;
const MOCK = process.argv.includes("--mock");
const MAX = 4; // сколько карточек максимум

const FONT = `-apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Inter, Helvetica, Arial, sans-serif`;
const ICON_COLORS = ["#0a84ff", "#5e5ce6", "#bf5af2", "#ff375f", "#ff9f0a", "#30d158"];

// ---------- 1. Данные ----------
async function fetchRepos() {
  const fields = `name description url stargazerCount forkCount pushedAt isFork primaryLanguage { name color }`;
  const query = `
    query ($login: String!) {
      user(login: $login) {
        pinnedItems(first: 6, types: REPOSITORY) { nodes { ... on Repository { ${fields} } } }
        repositories(ownerAffiliations: OWNER, privacy: PUBLIC, first: 20,
                     orderBy: { field: PUSHED_AT, direction: DESC }) { nodes { ${fields} } }
      }
    }`;
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables: { login: USER } }),
  });
  const json = await res.json();
  if (json.errors) throw new Error(JSON.stringify(json.errors));
  const u = json.data.user;
  const notProfile = (r) => r.name.toLowerCase() !== USER.toLowerCase();
  const pinned = u.pinnedItems.nodes.filter(notProfile);
  const list = pinned.length ? pinned : u.repositories.nodes.filter((r) => notProfile(r) && !r.isFork);
  return list.slice(0, MAX);
}

function mockRepos() {
  return [{
    name: "gleam-bot",
    description: "A Discord bot that keeps communities active with daily rewards, a leaderboard, and (coming soon) mini-games, seasons, and teams",
    url: "https://github.com/",
    stargazerCount: 3, forkCount: 1,
    pushedAt: new Date(Date.now() - 2 * 864e5).toISOString(),
    primaryLanguage: { name: "JavaScript", color: "#f1e05a" },
  }];
}

// ---------- 2. Помощники ----------
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Переносим описание по словам. Ширину символа берём примерно — без браузера точно не измерить
function wrap(text, maxChars, maxLines) {
  const words = (text || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const w of words) {
    if ((line + " " + w).trim().length > maxChars) {
      lines.push(line);
      line = w;
      if (lines.length === maxLines) break;
    } else line = (line + " " + w).trim();
  }
  if (lines.length < maxLines && line) lines.push(line);
  const used = lines.join(" ").split(/\s+/).filter(Boolean).length;
  if (used < words.length) lines[lines.length - 1] = lines[lines.length - 1].replace(/[\s,.;:]*$/, "") + "…";
  return lines;
}

function timeAgo(iso) {
  const days = Math.floor((Date.now() - new Date(iso)) / 864e5);
  if (days < 1) return "updated today";
  if (days === 1) return "updated yesterday";
  if (days < 30) return `updated ${days} days ago`;
  const months = Math.floor(days / 30);
  return months === 1 ? "updated a month ago" : `updated ${months} months ago`;
}

// Цвет иконки зависит от имени — у каждого проекта свой, но всегда одинаковый
function iconColor(name) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return ICON_COLORS[h % ICON_COLORS.length];
}

// Квадратная иконка-«приложение» с первой буквой названия
function appIcon(x, y, size, repo, id) {
  const c = iconColor(repo.name);
  return `
  <defs>
    <linearGradient id="ig${id}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${c}" stop-opacity="0.75"/>
      <stop offset="1" stop-color="${c}"/>
    </linearGradient>
  </defs>
  <g filter="url(#icon-shadow)">
    <rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${size * 0.23}" fill="url(#ig${id})"/>
  </g>
  <text x="${x + size / 2}" y="${y + size * 0.66}" text-anchor="middle" class="letter" style="font-size:${size * 0.48}px">${esc(repo.name[0].toUpperCase())}</text>`;
}

// Строка с языком, звёздами и датой
function meta(x, y, repo) {
  const parts = [];
  let cx = x;
  if (repo.primaryLanguage) {
    parts.push(`<circle cx="${cx + 4}" cy="${y - 4}" r="4" fill="${repo.primaryLanguage.color || "#8e8e93"}"/>
      <text x="${cx + 13}" y="${y}" class="meta">${esc(repo.primaryLanguage.name)}</text>`);
    cx += 24 + repo.primaryLanguage.name.length * 7;
  }
  parts.push(`<text x="${cx}" y="${y}" class="meta">★ ${repo.stargazerCount}</text>`);
  cx += 38 + String(repo.stargazerCount).length * 7;
  parts.push(`<text x="${cx}" y="${y}" class="meta">${timeAgo(repo.pushedAt)}</text>`);
  return parts.join("");
}

// Круглая кнопка со стрелкой ↗
const arrowButton = (cx, cy) => `
  <circle cx="${cx}" cy="${cy}" r="18" fill="#f5f5f7"/>
  <path d="M${cx - 4} ${cy + 4}L${cx + 4} ${cy - 4}M${cx - 2.5} ${cy - 4}H${cx + 4}V${cy + 2.5}" stroke="#1d1d1f" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`;

const DEFS = `
  <defs>
    <filter id="card" x="-15%" y="-30%" width="130%" height="170%">
      <feDropShadow dx="0" dy="1" stdDeviation="1" flood-color="#000" flood-opacity="0.03"/>
      <feDropShadow dx="0" dy="10" stdDeviation="20" flood-color="#000" flood-opacity="0.05"/>
    </filter>
    <filter id="icon-shadow" x="-40%" y="-40%" width="180%" height="190%">
      <feDropShadow dx="0" dy="1" stdDeviation="1.2" flood-color="#000" flood-opacity="0.08"/>
      <feDropShadow dx="0" dy="6" stdDeviation="8" flood-color="#000" flood-opacity="0.06"/>
    </filter>
  </defs>
  <style>
    text    { font-family: ${FONT}; fill: #1d1d1f; }
    .name   { font-size: 20px; font-weight: 600; letter-spacing: -0.3px; }
    .desc   { font-size: 13.5px; fill: #6e6e73; }
    .meta   { font-size: 12px; fill: #86868b; }
    .letter { font-weight: 700; fill: #fff; }
  </style>`;

// ---------- 3. Карточки ----------
// Одна широкая карточка — когда проект один
function wideCard(repo) {
  const W = 880, H = 196;
  const desc = wrap(repo.description || "No description yet.", 86, 2)
    .map((l, i) => `<text x="132" y="${100 + i * 20}" class="desc">${esc(l)}</text>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none">${DEFS}
  <rect x="20" y="20" width="840" height="148" rx="24" fill="#fff" filter="url(#card)"/>
  <rect x="20.5" y="20.5" width="839" height="147" rx="23.5" stroke="#000" stroke-opacity="0.04"/>
  ${appIcon(44, 44, 64, repo, 0)}
  <text x="132" y="72" class="name">${esc(repo.name)}</text>
  ${desc}
  ${meta(132, 148, repo)}
  ${arrowButton(816, 62)}
</svg>`;
}

// Половинка — когда проектов несколько (две в ряд)
function halfCard(repo, id) {
  const W = 440, H = 236;
  const desc = wrap(repo.description || "No description yet.", 46, 2)
    .map((l, i) => `<text x="34" y="${136 + i * 20}" class="desc">${esc(l)}</text>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none">${DEFS}
  <rect x="12" y="12" width="416" height="196" rx="24" fill="#fff" filter="url(#card)"/>
  <rect x="12.5" y="12.5" width="415" height="195" rx="23.5" stroke="#000" stroke-opacity="0.04"/>
  ${appIcon(34, 34, 52, repo, id)}
  ${arrowButton(388, 52)}
  <text x="34" y="112" class="name">${esc(repo.name)}</text>
  ${desc}
  ${meta(34, 188, repo)}
</svg>`;
}

// ---------- Запуск ----------
const repos = MOCK ? mockRepos() : await fetchRepos();
mkdirSync("assets", { recursive: true });

const blocks = repos.map((repo, i) => {
  const file = `assets/project-${i + 1}.svg`;
  writeFileSync(file, repos.length === 1 ? wideCard(repo) : halfCard(repo, i));
  const width = repos.length === 1 ? "100%" : "49%";
  return `<a href="${repo.url}"><img src="./${file}" width="${width}" alt="${esc(repo.name)}" /></a>`;
});

if (MOCK) {
  console.log(`✓ ${repos.length} project card(s) drawn (README not changed in --mock)`);
} else {
  const readme = readFileSync("README.md", "utf8");
  const block = `<!-- projects:start -->\n${blocks.join("\n")}\n<!-- projects:end -->`;
  const next = readme.replace(/<!-- projects:start -->[\s\S]*?<!-- projects:end -->/, block);
  writeFileSync("README.md", next);
  console.log(`✓ ${repos.length} project card(s) drawn and README updated`);
}
