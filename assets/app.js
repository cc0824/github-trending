"use strict";
const app = document.querySelector("#app");
let days, dates, latest, day;
const params = new URLSearchParams(location.search);
const requested = params.get("date");

const id = name => name.toLowerCase();
const esc = value => String(value ?? "").replace(/[&<>"']/g, ch =>
  ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"})[ch]);
const number = value => value == null ? "—" : value.toLocaleString("en-US");
const href = (repo, date) => "project.html?" + new URLSearchParams({repo, date});
const dayOffset = (date, offset) => new Date(Date.parse(date) + offset * 86400000).toISOString().slice(0, 10);
const rowsOn = date => days[date]?.projects || [];
const findRow = (date, repo) => rowsOn(date).find(row => id(row.repo) === id(repo));
const stats = pairs => '<section class="stats">' + pairs.map(([label, value]) =>
  `<div><small>${label}</small><strong>${value}</strong></div>`).join("") + "</section>";

function datePicker(options, selected) {
  return `<label>榜单日期<select id="date">${options.slice().reverse().map(d =>
    `<option ${d === selected ? "selected" : ""}>${d}</option>`).join("")}</select></label>`;
}

function bindDate() {
  document.querySelector("#date").onchange = event => {
    params.set("date", event.target.value);
    location.search = params;
  };
}

function movement(row, yesterday) {
  const previous = findRow(yesterday, row.repo);
  if (!previous) return dates.some(d => d < yesterday && findRow(d, row.repo)) ? "回榜" : "新上榜";
  const diff = previous.rank - row.rank;
  return diff === 0 ? "持平" : (diff > 0 ? "↑ " : "↓ ") + Math.abs(diff);
}

function persistentList(span) {
  const start = dayOffset(latest, 1 - span);
  const collected = dates.filter(d => d >= start);
  const tally = new Map();
  for (const d of collected) {
    for (const row of rowsOn(d)) {
      const key = id(row.repo);
      const entry = tally.get(key) || {count:0, best:row.rank};
      Object.assign(entry, {repo:row.repo, count:entry.count + 1, best:Math.min(entry.best, row.rank), last:d});
      tally.set(key, entry);
    }
  }
  const leaders = [...tally.values()].sort((a,b) => b.count-a.count || a.best-b.best || a.repo.localeCompare(b.repo));
  document.querySelector("#bars").innerHTML = `<p class="muted">${start} 至 ${latest} · 已采集 ${collected.length} / ${span} 天</p>` +
    leaders.slice(0,10).map(item => `<div class="barrow"><a href="${esc(href(item.repo,item.last))}">${esc(item.repo)}</a>
    <div class="track"><i style="width:${100 * item.count / span}%"></i></div>
    <small>${item.count} 天 · 最高 #${item.best} · 最近 ${item.last.slice(5)}</small></div>`).join("");
}

function archiveStats() {
  const repos = new Set();
  const repeatRepos = new Set();
  for (const date of dates) {
    const dailyRepos = new Set(rowsOn(date).map(row => id(row.repo)));
    for (const repo of dailyRepos) {
      if (repos.has(repo)) repeatRepos.add(repo);
      repos.add(repo);
    }
  }
  return stats([
    ["累计上榜项目（去重）", number(repos.size)],
    ["累计采集天数", number(dates.length)],
    ["多次上榜项目数", number(repeatRepos.size)]
  ]);
}

function dashboard() {
  if (!latest) {
    app.innerHTML = `<h1>每日趋势</h1><section class="panel empty"><h2>等待第一份日榜</h2>
    <p>将每日采集任务的 JSON 输出导入后，这里会显示当天的项目和排名变化。</p>
    <pre>python3 trending.py import 今日榜单.json</pre><a class="button" href="examples/dashboard.html">浏览演示看板 ↗</a></section>`;
    return;
  }
  const rows = rowsOn(day);
  const yesterday = dayOffset(day, -1);
  const hasPrevious = Boolean(days[yesterday]);
  const [, month, date] = day.split("-").map(Number);
  app.innerHTML = `<div class="head"><div><h1>每日趋势</h1><p class="muted">GitHub 全语言日榜 · 最近采集 <span class="date">${days[latest].captured_at.slice(0,16).replace("T"," ")} UTC+8</span></p></div></div>` +
    archiveStats() +
    `<section class="panel"><div class="sectionhead"><h2>${month} 月 ${date} 日榜单 <small id="match-count" aria-live="polite"></small></h2><div class="filters">${datePicker(dates,day)}<input id="search" type="search" aria-label="搜索仓库、简介或语言" placeholder="搜索仓库、简介或语言"></div></div>
    ${hasPrevious ? "" : '<p class="muted">缺少昨日榜单，暂无排名对比。</p>'}
    <div class="scroll"><table><thead><tr><th>排名</th><th>较昨日变化</th><th>项目</th><th id="star-heading"><button type="button" class="sort-heading" id="star-sort" title="按新增 Star 从高到低排序">当日新增 Star <span aria-hidden="true">↕</span></button></th><th>总 Star</th><th>语言</th></tr></thead><tbody></tbody></table></div></section>
    <section class="panel"><div class="sectionhead"><h2>持续热门</h2><label>统计周期<select id="period"><option value="7">近 7 天</option><option value="30">近 30 天</option></select></label></div><div id="bars"></div></section>`;
  let sortByStars = false;
  function filter() {
    const query = document.querySelector("#search").value.trim().toLowerCase();
    const shown = rows.filter(r => id([r.repo, r.description, r.language].join(" ")).includes(query));
    if (sortByStars) {
      shown.sort((a, b) => (b.stars_today ?? -1) - (a.stars_today ?? -1) || a.rank - b.rank);
    }
    document.querySelector("#match-count").textContent = query ? `${shown.length} / ${rows.length} 个项目` : "";
    document.querySelector("tbody").innerHTML = shown.map(r =>
      `<tr><td class="num">#${r.rank}</td><td class="num">${hasPrevious ? movement(r, yesterday) : "—"}</td><td><a class="repo" href="${esc(href(r.repo,day))}">${esc(r.repo)}</a><p>${esc(r.description)}</p></td>
      <td class="num up">${number(r.stars_today)}</td><td class="num">${number(r.stars_total)}</td><td>${esc(r.language) || "—"}</td></tr>`).join("") || '<tr><td colspan="6">没有匹配的项目</td></tr>';
  }
  const sortButton = document.querySelector("#star-sort");
  sortButton.onclick = () => {
    sortByStars = !sortByStars;
    sortButton.title = sortByStars ? "恢复原始排名" : "按新增 Star 从高到低排序";
    sortButton.querySelector("span").textContent = sortByStars ? "↓" : "↕";
    document.querySelector("#star-heading").setAttribute("aria-sort", sortByStars ? "descending" : "none");
    filter();
  };
  filter();
  bindDate();
  const period = document.querySelector("#period");
  period.value = params.get("period") === "30" ? "30" : "7";
  persistentList(Number(period.value));
  document.querySelector("#search").oninput = filter;
  period.onchange = () => {
    params.set("period", period.value);
    history.replaceState(null, "", "?" + params);
    persistentList(Number(period.value));
  };
}

function chart(repo, end, field) {
  const ranking = field === "rank";
  const points = Array.from({length:30}, (_,i) => {
    const date = dayOffset(end, i-29);
    return {date, value:findRow(date,repo)?.[field]};
  });
  const values = points.map(p => p.value).filter(v => v != null);
  if (!values.length) return '<p class="muted">这段时间没有观测值。</p>';
  const max = Math.max(ranking ? 2 : 1, ...values);
  const x = i => 52 + 10*i;
  const y = value => ranking ? 20 + 100*(value-1)/(max-1) : 120 - 100*value/max;
  let previous = null;
  const marks = [];
  points.forEach(({date,value},i) => {
    if (value == null) { previous = null; return; }
    const cx = x(i), cy = y(value);
    const tip = `<title>${date} · ${ranking ? "#" : "+"}${value}</title>`;
    if (ranking) {
      if (previous) marks.push(`<line x1="${previous.x}" y1="${previous.y}" x2="${cx}" y2="${cy}" stroke="#087869" stroke-width="2"/>`);
      marks.push(`<circle cx="${cx}" cy="${cy}" r="3.6" fill="#087869">${tip}</circle>`);
      previous = {x:cx,y:cy};
    } else {
      marks.push(`<rect x="${cx-3.5}" y="${cy-0.6}" width="7" height="${Math.max(1,120-cy)}" fill="#3d8b77">${tip}</rect>`);
    }
  });
  const top = ranking ? "#1" : number(max), bottom = ranking ? "#"+max : "0";
  return `<svg class="chart" role="img" aria-label="${ranking ? "排名" : "新增 Star"}趋势" viewBox="0 0 365 150">
    <path d="M48 20H348 M48 120H348" stroke="#d1dbd5"/><text x="43" y="24" text-anchor="end">${top}</text>
    <text x="43" y="124" text-anchor="end">${bottom}</text>${marks.join("")}
    <text x="48" y="144">${points[0].date.slice(5)}</text><text x="348" y="144" text-anchor="end">${end.slice(5)}</text></svg>`;
}

// Parse Markdown in an inert template. Copy only supported presentation nodes
// into the page, recreating links and archived image URLs explicitly.
function detailTokens(source) {
  const tokens = marked.lexer(source);
  if (source.includes("\n") || tokens.length !== 1 || tokens[0].type !== "paragraph") return tokens;

  // Older snapshots contain one paragraph with section labels embedded in prose.
  // Leave inline code, links and other Markdown tokens intact.
  const sections = /(^|[。！？])\s*(场景[一二三四五六七八九十\d]+|来源|主要模块|运行链路|一次典型(?:使用流程|流程|流转|操作|使用))[：:]/g;
  const formatted = tokens[0].tokens.map(token => {
    if (token.type !== "text") return token.raw;
    return token.raw.replace(sections, "$1\n\n### $2\n\n")
      .replace(/([。！？])(?=[\u3400-\u9fff])/g, "$1\n\n");
  }).join("");
  return marked.lexer(formatted);
}

function markdown(source, repo) {
  const template = document.createElement("template");
  template.innerHTML = marked.parser(detailTokens(source || ""));
  const allowed = new Set("p br hr h1 h2 h3 h4 h5 h6 pre code b i s em strong del ul ol li table thead tbody tr th td blockquote details summary kbd".split(" "));
  function copy(node) {
    if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.data);
    const tag = node.localName;
    if (["style","script","iframe","object","template"].includes(tag)) return document.createTextNode("");
    let element = document.createDocumentFragment();
    if (tag === "img") {
      return document.createTextNode(node.getAttribute("alt") || "");
    } else if (tag === "a") {
      try {
        const url = new URL(node.getAttribute("href"), "https://github.com/"+repo+"/blob/HEAD/");
        if (["https:","http:"].includes(url.protocol)) {
          element = document.createElement("a");
          element.href = url.href;
          element.target = "_blank";
          element.rel = "noopener noreferrer";
        }
      } catch { /* Preserve link text. */ }
    } else if (allowed.has(tag)) element = document.createElement(tag);
    for (const child of node.childNodes) element.append(copy(child));
    return element;
  }
  return copy(template.content);
}

function project() {
  const repo = params.get("repo") || "";
  const available = dates.filter(d => findRow(d,repo));
  const selected = requested || available.at(-1);
  if (!available.includes(selected)) {
    app.innerHTML = '<h1>没有这条上榜记录</h1><a href="dashboard.html">返回榜单</a>';
    return;
  }
  const row = findRow(selected,repo);
  document.title = row.repo + " · 趋势档案";
  app.innerHTML = `<a href="dashboard.html?date=${selected}">← 当日榜单</a>
  <div class="head"><div><h1>${esc(row.repo)}</h1><p>${esc(row.description)}</p>
  <a href="https://github.com/${esc(row.repo)}">GitHub 仓库 ↗</a> · ${esc(row.language)||"语言未知"}</div>${datePicker(available,selected)}</div>` +
    stats([["当日排名","#"+row.rank],["总 Star",number(row.stars_total)],["当日新增",number(row.stars_today)]]) +
    `<nav><a href="#examples">使用场景</a><a href="#architecture">架构解读</a><a href="#trend">热度趋势</a></nav>
    <section class="panel" id="examples"><h2>使用场景与示例</h2><div class="md"></div></section>
    <section class="panel" id="architecture"><h2>架构解读</h2><div class="md"></div></section>
    <div class="charts" id="trend"><section class="panel"><h2>近 30 天排名</h2>${chart(repo,selected,"rank")}</section>
    <section class="panel"><h2>每日新增 Star</h2>${chart(repo,selected,"stars_today")}</section></div>`;
  bindDate();
  for (const key of ["examples", "architecture"]) {
    document.querySelector("#"+key+" .md").append(markdown(row[key] || "本次采集未提供此项。", row.repo));
  }

}

async function readJSON(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}

async function start() {
  if (location.protocol === "file:") {
    app.textContent = "请在项目目录运行 python3 server.py，再打开 http://127.0.0.1:8765/。";
    return;
  }
  days = await readJSON("api/snapshots");
  dates = Object.keys(days).sort();
  latest = dates.at(-1);
  day = dates.includes(requested) ? requested : latest;
  if (document.body.dataset.page === "project") project();
  else dashboard();
}

start().catch(() => { app.textContent = "无法加载榜单，请检查本地服务和归档文件后刷新。"; });
