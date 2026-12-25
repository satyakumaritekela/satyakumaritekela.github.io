// Fills the page from data/profile.json, connects it to the map, and adds the newest public
// repositories from GitHub. Everything is written with textContent, and only https links are allowed.

import { buildSpace } from "./vectors.js";
import { createMap } from "./map.js";

const $ = (id) => document.getElementById(id);
const REPOS_SHOWN = 6; // repositories listed before "Show all"
const sideBySide = matchMedia("(min-width: 64rem)"); // the map stays beside the text
const still = matchMedia("(prefers-reduced-motion: reduce)");

function make(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

function httpsUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

function makeLink(label, value, className) {
  const url = httpsUrl(value);
  if (!url) return null;
  const link = make("a", className, label);
  link.href = url;
  return link;
}

const listed = (words) => new Intl.ListFormat("en").format(words);

/* Readable content */

function contactLinks(profile) {
  const links = (profile.links ?? []).map((link) => makeLink(link.label, link.url));
  if (/^[^\s@?&]+@[^\s@?&]+$/.test(profile.email ?? "")) {
    const email = make("a", "", "Email");
    email.href = `mailto:${profile.email}`;
    links.unshift(email);
  }
  return links.filter(Boolean);
}

function fillIntro(profile) {
  $("name").textContent = profile.name;
  $("headline").textContent = profile.headline ?? "";
  $("about").textContent = profile.about ?? "";
  $("photo").hidden = !profile.photo?.src;
  if (profile.photo?.src) $("photo").src = profile.photo.src;
  $("photo").alt = profile.photo?.alt ?? "";
  $("cursor-name").textContent = profile.name.split(" ")[0];
  $("actions").append(...contactLinks(profile));
  $("contact-links").append(...contactLinks(profile));
  if (profile.contact) $("contact-title").textContent = profile.contact;
}

function makeEntry(id, title, facts) {
  const article = make("article", "entry");
  article.id = id;
  const heading = make("h3", "", title);
  heading.tabIndex = -1;
  article.append(heading);
  if (facts) article.append(make("p", "facts", facts));
  return article;
}

function makeProject(project, user) {
  const article = makeEntry(`project-${project.repo}`, project.name, project.year && String(project.year));
  if (project.summary) article.append(make("p", "", project.summary));
  if (project.tags?.length) article.append(make("p", "facts", project.tags.join(", ")));
  const links = make("p", "links");
  const live = project.live && makeLink("Open it", project.live);
  const code = makeLink("See the code", `https://github.com/${user}/${encodeURIComponent(project.repo)}`);
  for (const link of [live, code].filter(Boolean)) {
    link.setAttribute("aria-label", `${link.textContent}: ${project.name}`);
    links.append(link);
  }
  article.append(links);
  return article;
}

function makeJob(job) {
  const article = makeEntry(`job-${job.company.replace(/\W+/g, "-")}`, job.company, job.role);
  article.append(make("p", "when", [job.dates, job.place].filter(Boolean).join(", ")));
  if (job.highlights?.length) {
    const list = make("ul");
    list.append(...job.highlights.map((text) => make("li", "", text)));
    article.append(list);
  }
  return article;
}

function fillSection(id, elements) {
  if (!elements.length) {
    document.querySelector(`.bar a[href="#${id}"]`)?.remove();
    return;
  }
  $(`${id}-list`).append(...elements);
  $(id).hidden = false;
}

/* The map */

function startMap(profile) {
  const entries = [
    ...(profile.projects ?? []).map((project) => ({
      id: `project-${project.repo}`, kind: "project", label: project.name,
      texts: [[project.name, 2], [project.tags?.join(" "), 3], [project.keywords?.join(" "), 1.5], [project.summary, 1]],
    })),
    ...(profile.experience ?? []).map((job) => ({
      id: `job-${job.company.replace(/\W+/g, "-")}`, kind: "job", label: job.company,
      texts: [[job.company, 2], [job.role, 1], [job.keywords?.join(" "), 1.5], [job.highlights?.join(" "), 1.5]],
    })),
  ];
  if (!entries.length) {
    $("map").hidden = true;
    return null;
  }
  const { points, search } = buildSpace(entries, (profile.skills ?? []).flatMap((group) => group.items ?? []));
  const hint = "Names with more in common tend to sit closer together. Drag the cursor to see what’s nearby.";

  // aloud: whether a screen reader should announce it. Scrolling past things should stay silent.
  function say(text, node, aloud = true) {
    $("caption").setAttribute("aria-live", aloud ? "polite" : "off");
    $("caption").textContent = text;
    $("read").hidden = !node;
    if (node) {
      $("read").textContent = `Read about ${node.label}`;
      $("read").href = `#${node.id}`;
    }
  }

  function describe(node, aloud) {
    const others = map.nearest().filter((other) => other.id !== node.id && !(node.kind === "skill" && other.kind === "skill"));
    say(others.length ? `Near ${node.label}: ${listed(others.slice(0, 3).map((other) => other.label))}.` : `${node.label}.`,
      node.kind === "skill" ? null : node, aloud);
  }

  function visit(node, aloud = true) {
    $("query").value = "";
    markExample("");
    map.visit(node.id);
    describe(node, aloud);
  }

  const map = createMap({
    space: $("space"), canvas: $("field"), names: $("names"), marker: $("marker"), points,
    onPick(node) {
      visit(node);
      if (node.kind !== "skill" && sideBySide.matches) goTo(node.id);
    },
    onMove(nodes) {
      $("query").value = "";
      markExample("");
      say(nodes.length ? `Closest here: ${listed(nodes.slice(0, 3).map((node) => node.label))}.` : hint);
    },
  });

  function markExample(text) {
    for (const button of $("examples").children) button.setAttribute("aria-pressed", String(button.textContent === text));
  }

  function ask(text) {
    const query = text.trim();
    markExample(query);
    if (!query) {
      map.home();
      return say(hint);
    }
    const scores = search(query);
    if (!Math.max(...scores)) {
      map.home();
      return say(`Nothing on the map is close to “${query}”. Try a technology, such as React.`);
    }
    map.search(scores);
    const nearest = map.nearest();
    const work = nearest.filter((node) => node.kind !== "skill");
    say(`Closest to “${query}”: ${listed((work.length ? work : nearest).slice(0, 3).map((node) => node.label))}.`, work[0]);
  }

  for (const example of profile.searchExamples ?? []) {
    const button = make("button", "", example);
    button.type = "button";
    button.setAttribute("aria-pressed", "false");
    button.addEventListener("click", () => {
      $("query").value = $("query").value === example ? "" : example;
      ask($("query").value);
    });
    $("examples").append(button);
  }
  let typing;
  $("query").addEventListener("input", () => {
    clearTimeout(typing);
    typing = setTimeout(() => ask($("query").value), 160);
  });
  $("query").addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    $("query").value = "";
    ask("");
  });
  $("read").addEventListener("click", (event) => {
    event.preventDefault();
    goTo($("read").hash.slice(1));
  });

  // Beside the text, the cursor follows along: it visits whatever is being read.
  let reading = null, queued = false;
  function follow() {
    queued = false;
    if (!sideBySide.matches) return;
    let current = null;
    for (const entry of document.querySelectorAll(".entry")) {
      if (entry.getBoundingClientRect().top < innerHeight * 0.22 + 40) current = entry;
    }
    if (current && current.getBoundingClientRect().bottom < innerHeight * 0.12) current = null;
    if (current === reading) return;
    reading?.classList.remove("reading");
    reading = current;
    reading?.classList.add("reading");
    const node = points.find((point) => point.id === current?.id);
    if (node) return visit(node, false);
    $("query").value = "";
    markExample("");
    map.home();
    say(hint, null, false);
  }
  addEventListener("scroll", () => {
    if (!queued) requestAnimationFrame(follow);
    queued = true;
  }, { passive: true });

  say(hint);
  return {
    map, points,
    showSkill(id) {
      if (!sideBySide.matches) $("map").scrollIntoView({ behavior: still.matches ? "auto" : "smooth" });
      visit(points.find((point) => point.id === id));
    },
  };
}

function fillSkills(groups, view) {
  if (!groups?.some((group) => group.items?.length)) return;
  for (const group of groups) {
    const list = make("dd");
    for (const skill of group.items ?? []) {
      const point = view?.points.find((other) => other.kind === "skill" && other.label === skill);
      const element = make(point ? "button" : "span", point ? "textual" : "", skill);
      if (point) {
        element.type = "button";
        element.addEventListener("click", () => view.showSkill(point.id));
      }
      list.append(element);
    }
    $("skills-list").append(make("dt", "", group.group), list);
  }
  $("skills").hidden = false;
}

/* Moving around: theme, "Go to" menu, section links */

function goTo(id) {
  const target = $(id);
  if (!target) return;
  target.scrollIntoView({ behavior: still.matches ? "auto" : "smooth" });
  (target.querySelector("h2, h3") ?? target).focus({ preventScroll: true });
}

function toggleTheme(view) {
  const root = document.documentElement;
  const dark = root.dataset.theme !== "dark";
  const change = () => {
    root.dataset.theme = dark ? "dark" : "light";
    $("theme").setAttribute("aria-pressed", String(dark));
    view?.map.recolour();
  };
  try { localStorage.setItem("theme", dark ? "dark" : "light"); } catch { /* storage is optional */ }
  if (!document.startViewTransition || still.matches) return change();
  // The new theme opens outwards from the button.
  const box = $("theme").getBoundingClientRect();
  root.style.setProperty("--from", `${box.left + box.width / 2}px ${box.top + box.height / 2}px`);
  document.startViewTransition(change);
}

function startMenu(profile, view) {
  const jump = (id) => () => goTo(id);
  const open = (link) => () => { location.href = link.href; };
  const actions = [
    ...["projects", "experience", "skills", "education", "credentials"].filter((id) => !$(id).hidden)
      .map((id) => [$(`${id}-title`).textContent, "Section", jump(id)]),
    ["Contact", "Section", jump("contact")],
    ...[...document.querySelectorAll("#projects .entry")].map((entry) => [entry.querySelector("h3").textContent, "Project", jump(entry.id)]),
    ...[...document.querySelectorAll("#experience .entry")].map((entry) => [entry.querySelector("h3").textContent, "Job", jump(entry.id)]),
    ...contactLinks(profile).map((link) => [link.textContent, "Link", open(link)]),
    ["Switch theme", "Setting", () => toggleTheme(view)],
  ];
  const items = actions.map(([label, kind, run]) => {
    const item = make("li");
    const button = make("button", "", label);
    button.type = "button";
    button.append(make("span", "", kind));
    button.addEventListener("click", () => { $("menu").close(); run(); });
    item.append(button);
    return item;
  });
  $("menu-list").append(...items);

  const shown = () => items.filter((item) => !item.hidden).map((item) => item.firstChild);
  const show = () => {
    $("menu-filter").value = "";
    for (const item of items) item.hidden = false;
    $("menu-empty").hidden = true;
    $("menu").showModal();
  };
  $("open-menu").addEventListener("click", show);
  $("menu-key").textContent = matchMedia("(hover: hover)").matches
    ? (/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : "Ctrl K") : "";
  addEventListener("keydown", (event) => {
    if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey)) return;
    event.preventDefault();
    if ($("menu").open) $("menu").close(); else show();
  });
  $("menu-filter").addEventListener("input", () => {
    const text = $("menu-filter").value.trim().toLowerCase();
    items.forEach((item, i) => { item.hidden = !actions[i].slice(0, 2).join(" ").toLowerCase().includes(text); });
    $("menu-empty").hidden = shown().length > 0;
  });
  $("menu").addEventListener("keydown", (event) => {
    const buttons = shown(), at = buttons.indexOf(document.activeElement);
    if (event.key === "ArrowDown") buttons[(at + 1) % buttons.length]?.focus();
    else if (event.key === "ArrowUp") (at <= 0 ? $("menu-filter") : buttons[at - 1]).focus();
    else if (event.key === "Enter" && at < 0) buttons[0]?.click();
    else return;
    event.preventDefault();
  });
  $("menu").addEventListener("click", (event) => { if (event.target === $("menu")) $("menu").close(); });
}

/* GitHub */

async function fetchRepos(user) {
  const key = `repos:${user}`;
  try {
    const saved = JSON.parse(sessionStorage.getItem(key));
    if (saved && Date.now() - saved.time < 60 * 60 * 1000) return saved.repos;
  } catch { /* storage is optional */ }

  const response = await fetch(
    `https://api.github.com/users/${encodeURIComponent(user)}/repos?sort=pushed&per_page=100`,
    { headers: { accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(10000) },
  );
  if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
  const repos = (await response.json()).map(({ name, html_url, description, language, pushed_at, fork, archived }) =>
    ({ name, html_url, description, language, pushed_at, fork, archived }));
  try {
    sessionStorage.setItem(key, JSON.stringify({ time: Date.now(), repos }));
  } catch { /* storage is optional */ }
  return repos;
}

async function addRepos(profile) {
  const user = profile.github;
  const skip = new Set([
    `${user}.github.io`,
    ...(profile.hiddenRepos ?? []),
    ...(profile.projects ?? []).map((project) => project.repo),
  ].filter(Boolean).map((name) => name.toLowerCase()));

  const note = $("github-note");
  try {
    const repos = (await fetchRepos(user))
      .filter((repo) => !repo.fork && !repo.archived && !skip.has(repo.name.toLowerCase()));
    const items = repos.map((repo, i) => {
      const item = make("li");
      const name = repo.name.replace(/[-_]+/g, " ");
      item.append(makeLink(name, repo.html_url) ?? name);
      item.append(make("span", "", [repo.description, repo.language, `updated ${new Date(repo.pushed_at).getFullYear()}`].filter(Boolean).join(", ")));
      item.hidden = i >= REPOS_SHOWN;
      return item;
    });
    $("repos").append(...items);
    $("repos-title").hidden = !items.length;
    $("more").hidden = items.length <= REPOS_SHOWN;
    $("more").textContent = `Show all ${items.length} repositories`;
    $("more").addEventListener("click", () => {
      for (const item of items) item.hidden = false;
      $("more").hidden = true;
      items[REPOS_SHOWN].querySelector("a")?.focus();
    });
  } catch {
    note.textContent = "GitHub’s list of other repositories didn’t load. ";
  }
  note.append(makeLink("See everything on GitHub", `https://github.com/${user}`));
}

async function start() {
  const response = await fetch("data/profile.json", { cache: "no-cache" });
  if (!response.ok) throw new Error(`profile.json answered ${response.status}`);
  const profile = await response.json();

  fillIntro(profile);
  fillSection("projects", (profile.projects ?? []).map((project) => makeProject(project, profile.github)));
  fillSection("experience", (profile.experience ?? []).map(makeJob));
  fillSection("education", (profile.education ?? []).map((entry, i) =>
    makeEntry(`education-${i}`, entry.course, [entry.school, entry.dates].filter(Boolean).join(", "))));
  fillSection("credentials", (profile.credentials ?? []).map((entry, i) =>
    makeEntry(`credential-${i}`, entry.title, entry.kind)));

  await document.fonts.load('600 16px "Mona Sans"').catch(() => {}); // names are measured, so wait for their font
  const view = startMap(profile);
  fillSkills(profile.skills, view);
  startMenu(profile, view);
  $("theme").setAttribute("aria-pressed", String(document.documentElement.dataset.theme === "dark"));
  $("theme").addEventListener("click", () => toggleTheme(view));
  await addRepos(profile);
}

start().catch((error) => {
  console.error(error);
  $("about").textContent = "The rest of this page didn’t load. Reload to try again, or visit github.com/satyakumaritekela.";
});
