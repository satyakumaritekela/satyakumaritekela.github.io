// Fills the page from data/profile.json, then adds the newest public repositories from GitHub.
// Everything is written with textContent, and only https links are allowed.

const $ = (id) => document.getElementById(id);
const REPOS_SHOWN = 6; // repositories listed before "Show all"
const STOP_WORDS = new Set("a an and any app apps are do does for have i in is me my of on or project projects show something that the to using what with you your".split(" "));

let items = []; // every project on the page: { name, words, element, featured, ... }
let showAll = false;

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

function wordsIn(text) {
  return text.toLowerCase().split(/[^a-z0-9+#]+/).filter(Boolean);
}

/* Projects */

function makeItem({ name, url, live, year, updated, summary, tags = [], featured = false }) {
  const element = make("li");
  const heading = make("h3");
  heading.append(makeLink(name, live ?? url) ?? name);

  const details = make("div");
  if (summary) details.append(make("p", "summary", summary));
  const facts = [...tags, year, updated && `updated ${updated}`].filter(Boolean).join(", ");
  if (facts) details.append(make("p", "tags", facts));
  if (live) {
    const source = makeLink("See the code", url, "source");
    if (source) {
      source.setAttribute("aria-label", `See the code for ${name}`);
      details.append(source);
    }
  }
  element.append(heading, details);

  return {
    element, heading, featured, year,
    strongWords: wordsIn([name, ...tags].join(" ")),
    weakWords: wordsIn(summary ?? ""),
  };
}

// How well each project matches the search, from 0 to 1. The best match always gets 1.
function closenessTo(query) {
  const terms = wordsIn(query).filter((word) => !STOP_WORDS.has(word));
  const scores = items.map(() => 0);
  for (const term of terms) {
    const score = (same) => items.map((item) =>
      item.strongWords.some(same) ? 3 : item.weakWords.some(same) ? 1 : 0);
    let found = score((word) => word === term);
    // Half-typed words count only when no project has the exact word, so "java" is not "javascript".
    if (!found.some(Boolean) && term.length > 1) found = score((word) => word.startsWith(term));
    found.forEach((points, i) => { scores[i] += points; });
  }
  const best = Math.max(...scores, 1);
  return scores.map((score) => score / best);
}

// With no search, newer work is larger.
function closenessByYear() {
  const years = items.filter((item) => item.featured).map((item) => item.year ?? 0);
  const newest = Math.max(...years);
  return items.map((item) =>
    item.featured ? Math.max(0.2, 0.8 - (newest - (item.year ?? 0)) * 0.1) : 0);
}

function render() {
  const query = $("query").value.trim();
  const closeness = query ? closenessTo(query) : closenessByYear();
  const matches = closeness.filter(Boolean).length;
  const searching = Boolean(query) && matches > 0;

  const before = new Map(items.map(({ element, heading }) =>
    [element, element.isConnected && !element.hidden ? heading.getBoundingClientRect() : null]));

  const order = items.map((item, i) => ({ ...item, closeness: closeness[i] }));
  if (searching) order.sort((a, b) => b.closeness - a.closeness);

  let repos = 0;
  for (const { element, featured, closeness: value } of order) {
    element.style.setProperty("--closeness", value);
    element.classList.toggle("far", searching && value === 0);
    if (!featured) {
      if (searching) element.hidden = value === 0;
      else element.hidden = ++repos > REPOS_SHOWN && !showAll;
    }
  }
  $("projects").replaceChildren(...order.map((item) => item.element));
  animateFrom(before);

  $("more").hidden = searching || showAll || repos <= REPOS_SHOWN;
  $("more").textContent = `Show all ${repos} other repositories`;
  $("status").textContent = !query
    ? "My newest projects are larger. Search, and the closest match grows."
    : searching
      ? `${matches} ${matches === 1 ? "project matches" : "projects match"} “${query}”, closest first.`
      : `Nothing here matches “${query}”. Try a technology such as React, or one of the examples.`;
  for (const button of $("examples").children) {
    button.setAttribute("aria-pressed", String(button.textContent === query));
  }
}

// Slides each project name from where it was to where it is now.
function animateFrom(before) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  for (const { element, heading } of items) {
    const old = before.get(element);
    if (!old || element.hidden) continue;
    const now = heading.getBoundingClientRect();
    const lines = heading.firstChild.getClientRects?.().length;
    const scale = lines === 1 ? old.height / now.height : 1;
    if (old.top === now.top && scale === 1) continue;
    heading.animate(
      [{ transform: `translateY(${old.top - now.top}px) scale(${scale})` }, { transform: "none" }],
      { duration: 450, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
    );
  }
}

function search(text) {
  $("query").value = text;
  render();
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
  const repos = (await response.json()).map(({ name, html_url, description, language, topics, pushed_at, fork, archived }) =>
    ({ name, html_url, description, language, topics, pushed_at, fork, archived }));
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
    const repos = await fetchRepos(user);
    items.push(...repos
      .filter((repo) => !repo.fork && !repo.archived && !skip.has(repo.name.toLowerCase()))
      .map((repo) => makeItem({
        name: repo.name.replace(/[-_]+/g, " "),
        url: repo.html_url,
        summary: repo.description,
        tags: [repo.language, ...(repo.topics ?? [])].filter(Boolean),
        updated: new Date(repo.pushed_at).getFullYear(),
      })));
    note.textContent = "Other repositories are listed straight from GitHub, most recently updated first. ";
  } catch {
    note.textContent = "GitHub’s list of other repositories didn’t load. ";
  }
  note.append(makeLink("See everything on GitHub", `https://github.com/${user}`));
}

/* The rest of the page */

function fillIntro(profile) {
  $("name").textContent = profile.name;
  $("headline").textContent = profile.headline ?? "";
  $("about").textContent = profile.about ?? "";
  if (profile.photo?.src) {
    $("photo").src = profile.photo.src;
    $("photo").alt = profile.photo.alt ?? "";
    $("photo").hidden = false;
  }

  const contactLinks = () => {
    const links = (profile.links ?? []).map((link) => makeLink(link.label, link.url));
    if (/^[^\s@?&]+@[^\s@?&]+$/.test(profile.email ?? "")) {
      const email = make("a", "", "Email");
      email.href = `mailto:${profile.email}`;
      links.push(email);
    }
    return links.filter(Boolean);
  };
  const action = profile.action && makeLink(profile.action.label, profile.action.url, "button");
  $("actions").append(...[action].filter(Boolean), ...contactLinks());
  $("contact-links").append(...contactLinks());
  if (profile.contact) $("contact-text").textContent = profile.contact;
}

function fillHistory(id, entries, build) {
  if (!entries?.length) {
    document.querySelector(`nav a[href="#${id}"]`)?.remove();
    return;
  }
  $(`${id}-list`).append(...entries.flatMap(build));
  $(id).hidden = false;
}

function fillExperience(job) {
  const article = make("article");
  article.append(
    make("h3", "", job.role),
    make("p", "where", [job.company, job.dates].filter(Boolean).join(", ")),
  );
  if (job.highlights?.length) {
    const list = make("ul");
    list.append(...job.highlights.map((text) => make("li", "", text)));
    article.append(list);
  }
  return [article];
}

// A skill is clickable only when at least one featured project uses it.
function fillSkills(group) {
  const list = make("dd");
  for (const skill of group.items ?? []) {
    const words = wordsIn(skill);
    const used = items.some((item) => words.every((word) => item.strongWords.includes(word)));
    const element = make(used ? "button" : "span", used ? "skill" : "", skill);
    if (used) {
      element.type = "button";
      element.addEventListener("click", () => {
        search(skill);
        $("query").focus({ preventScroll: true });
        $("work").scrollIntoView();
      });
      $("skills-hint").hidden = false;
    }
    list.append(element);
  }
  return [make("dt", "", group.group), list];
}

async function start() {
  const response = await fetch("data/profile.json", { cache: "no-cache" });
  if (!response.ok) throw new Error(`profile.json answered ${response.status}`);
  const profile = await response.json();

  fillIntro(profile);
  items = (profile.projects ?? []).map((project) => makeItem({
    ...project,
    url: `https://github.com/${profile.github}/${project.repo}`,
    featured: true,
  }));
  fillHistory("experience", profile.experience, fillExperience);
  fillHistory("skills", profile.skills, fillSkills);
  fillHistory("education", profile.education, (entry) => fillExperience({
    role: entry.course, company: entry.school, dates: entry.dates,
  }));

  for (const example of profile.searchExamples ?? []) {
    const button = make("button", "", example);
    button.type = "button";
    button.addEventListener("click", () => search($("query").value === example ? "" : example));
    $("examples").append(button);
  }
  let typing;
  $("query").addEventListener("input", () => {
    clearTimeout(typing);
    typing = setTimeout(render, 150);
  });
  $("more").addEventListener("click", () => {
    showAll = true;
    const firstNew = items.find((item) => item.element.hidden);
    render();
    firstNew?.element.querySelector("a")?.focus();
  });

  render();
  await addRepos(profile);
  render();
}

start().catch((error) => {
  console.error(error);
  $("status").textContent = "This page’s content didn’t load. Reload to try again, or visit github.com/satyakumaritekela.";
});
