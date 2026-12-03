// make-ui.mjs
// Собирает «статичные» элементы светлой версии профиля:
//   assets/skills-light.svg  — док с иконками навыков (как в macOS)
//   assets/heading-*.svg     — заголовки разделов
//   assets/pill-status.svg   — «таблетка» со статусом над шапкой
//   assets/btn-*.svg         — кнопки-ссылки внизу
//
// Чтобы поменять навыки или подписи — правь CONFIG и запусти:  node scripts/make-ui.mjs
// (или просто закоммить изменения — GitHub Actions пересоберёт всё сам)

import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";

const CONFIG = {
  // Группы в доке. Имя = файл из assets/icons без .svg.
  // Если такого файла нет, он скачается из набора skill-icons
  // (все имена: github.com/tandpfun/skill-icons/tree/main/icons)
  // Можно написать { name: "...", badge: "BOT" } — появится значок в углу иконки
  skills: [
    { label: "frontend", icons: ["HTML", "CSS", "JavaScript"] },
    { label: "backend", icons: ["NodeJS-Light", "Npm-Light", "API"] },
    { label: "tools", icons: ["Git"] },
    { label: "bots", icons: [{ name: "Discord", badge: "BOT" }] },
  ],
  status: "open for freelance",
  // Заголовки разделов (файл → текст)
  headings: { skills: "Skills", activity: "Activity", connect: "Let's connect" },
  buttons: [
    { file: "btn-email", label: "Email", icon: "mail" },
    { file: "btn-upwork", label: "Upwork", icon: "case" },
  ],
};

const FONT = `-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Inter, Helvetica, Arial, sans-serif`;

// Примерная ширина текста (точно измерить без браузера нельзя — берём с запасом)
const textWidth = (s, size) => s.length * size * 0.52;

// ---------- Иконки ----------
// Берём из assets/icons, а если файла нет — скачиваем и сохраняем туда же.
// Бежевый фон «светлых» иконок меняем на белый, как у иконок macOS
async function loadIcons() {
  mkdirSync("assets/icons", { recursive: true });
  const names = CONFIG.skills.flatMap((g) => g.icons.map((e) => (typeof e === "string" ? e : e.name)));
  for (const name of names) {
    const file = `assets/icons/${name}.svg`;
    if (existsSync(file)) continue;
    const res = await fetch(`https://raw.githubusercontent.com/tandpfun/skill-icons/main/icons/${name}.svg`);
    if (!res.ok) throw new Error(`Иконка ${name} не найдена (${res.status})`);
    writeFileSync(file, (await res.text()).replace(/#F4F2ED/gi, "#FFFFFF"));
    console.log(`  ↓ downloaded ${name}`);
  }
}

// ---------- Док с навыками ----------
function makeDock() {
  const S = 50;        // размер иконки
  const GAP = 10;      // расстояние между иконками
  const DIV = 26;      // место под разделитель между группами
  const P = 12;        // внутренний отступ дока
  const PAD = 40;      // запас вокруг под тени

  // Считаем ширину дока
  const iconCount = CONFIG.skills.reduce((n, g) => n + g.icons.length, 0);
  const dividers = CONFIG.skills.length - 1;
  const dockW = P * 2 + iconCount * S + (iconCount - dividers - 1) * GAP + dividers * DIV;
  const dockH = S + P * 2;
  const W = dockW + PAD * 2;
  const H = dockH + PAD + 40; // снизу — подписи групп

  let x = PAD + P;
  let i = 0;
  const icons = [];
  const lines = [];
  const labels = [];

  CONFIG.skills.forEach((group, gi) => {
    const startX = x;
    group.icons.forEach((entry, j) => {
      const { name, badge } = typeof entry === "string" ? { name: entry } : entry;
      // Вставляем иконку как вложенный svg. id внутри переименовываем,
      // чтобы градиенты и маски разных иконок не путались между собой
      let src = readFileSync(`assets/icons/${name}.svg`, "utf8");
      src = src.replace(/id="([^"]+)"/g, `id="${name}-$1"`).replace(/url\(#([^)]+)\)/g, `url(#${name}-$1)`);
      const inner = src.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
      icons.push(`
    <g class="pop" style="animation-delay:${(i * 0.05).toFixed(2)}s" filter="url(#icon-shadow)">
      <svg x="${x}" y="${PAD + P}" width="${S}" height="${S}" viewBox="0 0 256 256">${inner}</svg>
    </g>`);
      if (badge) {
        // Значок как у ботов в Discord, в правом верхнем углу иконки
        const bw = badge.length * 7 + 12, bx = x + S - bw + 10, by = PAD + P - 7;
        icons.push(`
    <g class="pop" style="animation-delay:${(i * 0.05 + 0.3).toFixed(2)}s" filter="url(#icon-shadow)">
      <rect x="${bx}" y="${by}" width="${bw}" height="17" rx="8.5" fill="#5865F2" stroke="#fff" stroke-width="2"/>
      <text x="${bx + bw / 2}" y="${by + 12}" text-anchor="middle" class="badge">${badge}</text>
    </g>`);
      }
      x += S + (j < group.icons.length - 1 ? GAP : 0);
      i++;
    });
    labels.push(`<text x="${(startX + x) / 2}" y="${PAD + dockH + 24}" text-anchor="middle" class="cap">${group.label}</text>`);
    if (gi < CONFIG.skills.length - 1) {
      const lx = x + DIV / 2;
      lines.push(`<line x1="${lx}" y1="${PAD + P + 8}" x2="${lx}" y2="${PAD + P + S - 8}" stroke="#000" stroke-opacity="0.1"/>`);
      x += DIV;
    }
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none">
  <defs>
    <!-- Мягкая тень дока -->
    <filter id="dock-shadow" x="-20%" y="-60%" width="140%" height="240%">
      <feDropShadow dx="0" dy="1" stdDeviation="1" flood-color="#000" flood-opacity="0.03"/>
      <feDropShadow dx="0" dy="12" stdDeviation="20" flood-color="#000" flood-opacity="0.06"/>
    </filter>
    <!-- Лёгкая тень у каждой иконки -->
    <filter id="icon-shadow" x="-40%" y="-40%" width="180%" height="190%">
      <feDropShadow dx="0" dy="1" stdDeviation="1.2" flood-color="#000" flood-opacity="0.08"/>
      <feDropShadow dx="0" dy="6" stdDeviation="8" flood-color="#000" flood-opacity="0.06"/>
    </filter>
    <linearGradient id="dock-fill" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffffff"/>
      <stop offset="1" stop-color="#f6f6f8"/>
    </linearGradient>
  </defs>
  <style>
    .cap { font-family: ${FONT}; font-size: 12px; fill: #86868b; letter-spacing: 0.2px; }
    .badge { font-family: ${FONT}; font-size: 9.5px; font-weight: 700; fill: #fff; letter-spacing: 0.4px; }
    .pop { animation: pop .6s cubic-bezier(.2,.9,.3,1.2) both; transform-box: fill-box; transform-origin: center bottom; }
    @keyframes pop { from { opacity: 0; transform: translateY(10px) scale(.9) } to { opacity: 1; transform: none } }
  </style>

  <rect x="${PAD}" y="${PAD}" width="${dockW}" height="${dockH}" rx="24" fill="url(#dock-fill)" filter="url(#dock-shadow)"/>
  <rect x="${PAD + 0.5}" y="${PAD + 0.5}" width="${dockW - 1}" height="${dockH - 1}" rx="23.5" stroke="#000" stroke-opacity="0.06"/>
  ${lines.join("\n  ")}
  ${icons.join("")}
  ${labels.join("\n  ")}
</svg>`;
}

// ---------- Таблетки и кнопки ----------
const ICONS = {
  mail: `<rect x="-6.5" y="-4.5" width="13" height="9" rx="2" stroke="#6e6e73" stroke-width="1.3"/><path d="M-5.5 -3.2 0 0.8 5.5 -3.2" stroke="#6e6e73" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>`,
  case: `<rect x="-6.5" y="-3.5" width="13" height="9" rx="2" stroke="#6e6e73" stroke-width="1.3"/><path d="M-2.5 -3.5v-1.5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v1.5M-6.5 0.5h13" stroke="#6e6e73" stroke-width="1.3"/>`,
};

function pill({ label, dot = "#c7c7cc", pulse = false, height = 28, size = 12, icon = null }) {
  const PAD = 10; // запас под тень
  const tw = textWidth(label, size);
  const lead = icon ? 34 : 35;      // место слева: точка + разделитель или иконка
  const w = Math.round(lead + tw + 16);
  const W = w + PAD * 2, H = height + PAD * 2;
  const cy = PAD + height / 2;

  const left = icon
    ? `<g transform="translate(${PAD + 18} ${cy})">${ICONS[icon]}</g>`
    : `<circle ${pulse ? 'class="pulse"' : ""} cx="${PAD + 14}" cy="${cy}" r="3.5" fill="${dot}"/>
       <line x1="${PAD + 25.5}" y1="${cy - 7}" x2="${PAD + 25.5}" y2="${cy + 7}" stroke="#000" stroke-opacity="0.1"/>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none">
  <defs>
    <filter id="s" x="-20%" y="-40%" width="140%" height="200%">
      <feDropShadow dx="0" dy="1" stdDeviation="1" flood-color="#000" flood-opacity="0.04"/>
      <feDropShadow dx="0" dy="4" stdDeviation="6" flood-color="#000" flood-opacity="0.04"/>
    </filter>
  </defs>
  <style>
    text { font-family: ${FONT}; font-size: ${size}px; fill: #3a3a3c; }
    .pulse { animation: pulse 2s ease-in-out infinite; transform-box: fill-box; transform-origin: center; }
    @keyframes pulse { 0%,100% { opacity: 1 } 50% { opacity: .35 } }
  </style>
  <rect x="${PAD}" y="${PAD}" width="${w}" height="${height}" rx="${height / 2}" fill="#fff" filter="url(#s)"/>
  <rect x="${PAD + 0.5}" y="${PAD + 0.5}" width="${w - 1}" height="${height - 1}" rx="${height / 2 - 0.5}" stroke="#000" stroke-opacity="0.07"/>
  ${left}
  <text x="${PAD + lead}" y="${cy + size * 0.36}">${label}</text>
</svg>`;
}

// ---------- Заголовок раздела ----------
function heading(title) {
  const W = 880, H = 60;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none">
  <style>
    text { font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Inter, Helvetica, Arial, sans-serif;
           font-size: 32px; font-weight: 700; fill: #1d1d1f; letter-spacing: -0.8px; }
  </style>
  <text x="${W / 2}" y="42" text-anchor="middle">${title.replace(/&/g, "&amp;")}</text>
</svg>`;
}

// ---------- Сохраняем ----------
await loadIcons();
writeFileSync("assets/skills-light.svg", makeDock());
writeFileSync("assets/pill-status.svg", pill({ label: CONFIG.status, dot: "#30d158", pulse: true }));
for (const [key, title] of Object.entries(CONFIG.headings)) {
  writeFileSync(`assets/heading-${key}.svg`, heading(title));
}
for (const b of CONFIG.buttons) {
  writeFileSync(`assets/${b.file}.svg`, pill({ label: b.label, icon: b.icon, height: 32, size: 13 }));
}
console.log("✓ dock, headings, pill and buttons saved to assets/");
