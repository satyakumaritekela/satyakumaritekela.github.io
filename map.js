// The map: names placed by similarity, a cursor that travels between them, and a field of small
// vectors that always point at the cursor. Everything rests when nothing is moving.

import { flatten, similarity } from "./vectors.js";

const EDGE = 14; // px kept clear around the map
const GAP = 5; // px kept clear around each name
const still = matchMedia("(prefers-reduced-motion: reduce)");
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

export function createMap({ space, canvas, names, marker, points, onPick, onMove }) {
  const context = canvas.getContext("2d");
  const places = flatten(points);
  let width = 0, height = 0, colours = {};
  let mode = { type: "home" };
  let related = []; // [{ node, strength }] joined to the cursor by lines
  let ripple = -Infinity;
  let grabbed = null;
  let pointer = null; // where the mouse is, so the field can stir under it
  let frame = 0, last = 0, visible = true;

  const me = { x: 0, y: 0, vx: 0, vy: 0, goalX: 0, goalY: 0, r: 36 };
  const nodes = points.map((point, i) => {
    const element = document.createElement("button");
    element.type = "button";
    element.className = `name ${point.kind}`;
    element.textContent = point.label;
    element.tabIndex = i ? -1 : 0;
    names.append(element);
    return { ...point, element, place: places[i], x: 0, y: 0, vx: 0, vy: 0, scale: 0.6, goalX: 0, goalY: 0, goalScale: 1, w: 0, h: 0, stiffness: 90 + (i * 37) % 70 };
  });
  let shown = nodes; // on a phone, skills with a single project or job behind them are left out
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const likeness = new Map(nodes.map((a) => [a, new Map(nodes.map((b) => [b, a === b ? 1 : similarity(a.vector, b.vector)]))]));

  function measure() {
    width = space.clientWidth;
    height = space.clientHeight;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    me.r = marker.offsetWidth / 2 + 3;
    for (const node of nodes) {
      node.element.hidden = false;
      node.w = node.element.offsetWidth;
      node.h = node.element.offsetHeight;
    }
  }

  function readColours() {
    const style = getComputedStyle(space);
    colours = { tick: style.getPropertyValue("--tick"), accent: style.getPropertyValue("--accent") };
  }

  const homeOf = (node) => ({
    x: width / 2 + node.place.x * (width / 2 - EDGE - node.w / 2),
    y: height / 2 + node.place.y * (height / 2 - EDGE - node.h / 2),
  });

  // Works out where everything should be for the current mode.
  function plan() {
    const wanted = (node, i) => node === mode.node || (mode.scores && mode.scores[i] > Math.max(...mode.scores) * 0.2);
    shown = nodes.filter((node, i) => width > 480 || node.kind !== "skill" || node.users > 1 || wanted(node, i));
    for (const node of nodes) node.element.hidden = !shown.includes(node);

    const wished = new Map(nodes.map((node) => [node, { ...homeOf(node), scale: 1 }]));
    const centre = { x: width / 2, y: height / 2 };
    let ranked = [];

    if (mode.type === "search") {
      const best = Math.max(...mode.scores);
      const angleOf = (node) => Math.atan2(node.place.y, node.place.x);
      nodes.forEach((node, i) => {
        if (!shown.includes(node)) return;
        const strength = Math.sqrt(mode.scores[i] / best);
        // A skill has to be close. A project or job counts as soon as it mentions the words.
        if (strength > (node.kind === "skill" ? 0.45 : 0)) return ranked.push({ node, strength });
        // Everything unrelated drifts to the edges.
        const wish = wished.get(node), angle = angleOf(node);
        wish.x = centre.x + Math.cos(angle) * width * 0.62;
        wish.y = centre.y + Math.sin(angle) * height * 0.62;
        wish.scale = 0.85;
      });
      // The matches gather in a ring, in the order they already had around the centre.
      ranked.sort((a, b) => angleOf(a.node) - angleOf(b.node));
      const turn = ranked.length ? angleOf(ranked[0].node) : 0;
      ranked.forEach(({ node, strength }, i) => {
        const wish = wished.get(node), angle = turn + (i / ranked.length) * Math.PI * 2;
        const reach = me.r + 18 + (1 - strength) * height * 0.32;
        wish.x = centre.x + Math.cos(angle) * (reach + (node.w * 1.2) / 2);
        wish.y = centre.y + Math.sin(angle) * (reach + node.h / 2);
        wish.scale = 0.95 + strength * 0.35;
      });
      ranked.sort((a, b) => b.strength - a.strength);
      Object.assign(me, { goalX: centre.x, goalY: centre.y });
    } else if (mode.type === "item") {
      const item = mode.node, spot = wished.get(item);
      spot.scale = 1.4;
      ranked = shown.filter((node) => node !== item)
        .map((node) => ({ node, strength: likeness.get(item).get(node) }))
        .filter(({ strength }) => strength > 0.08)
        .sort((a, b) => b.strength - a.strength).slice(0, 6);
      const above = spot.y > height * 0.4 ? -1 : 1;
      const half = (item.w * spot.scale) / 2 + EDGE;
      spot.x = clamp(spot.x, half, width - half);
      spot.fixed = true;
      me.goalX = clamp(spot.x, me.r + EDGE, width - me.r - EDGE);
      me.goalY = clamp(spot.y + above * (me.r + item.h * 0.7 + 4), me.r + EDGE, height - me.r - EDGE);
      for (const { node, strength } of ranked) {
        const wish = wished.get(node), pull = 0.25 + strength * 0.4;
        wish.x += (me.goalX - wish.x) * pull;
        wish.y += (me.goalY - wish.y) * pull;
        wish.scale = 1 + strength * 0.4;
      }
      ranked.unshift({ node: item, strength: 1 });
    } else {
      if (mode.type === "home") Object.assign(me, { goalX: centre.x, goalY: centre.y });
      const range = Math.hypot(width, height) * 0.32;
      ranked = shown.map((node) => {
        const wish = wished.get(node);
        return { node, strength: 1 - Math.hypot(wish.x - me.goalX, wish.y - me.goalY) / range };
      }).filter(({ strength }) => strength > 0).sort((a, b) => b.strength - a.strength).slice(0, 5);
      if (mode.type === "home") ranked = [];
      for (const { node, strength } of ranked) wished.get(node).scale = 1 + strength * 0.4;
    }

    const close = new Set(ranked.map(({ node }) => node));
    settle(wished, close);
    related = ranked.filter(({ node }) => shown.includes(node));
    for (const node of nodes) {
      const wish = wished.get(node);
      Object.assign(node, { goalX: wish.x, goalY: wish.y, goalScale: wish.scale });
      node.element.classList.toggle("near", close.has(node));
      node.element.classList.toggle("far", ranked.length > 0 && !close.has(node));
    }
  }

  // Gives each name the free spot closest to where it wants to be, so names never cover each
  // other or the cursor. The chosen name goes first, then matches, projects, jobs and skills.
  // On a very small map the last few may find no room, and are left out until there is some.
  function settle(wished, close) {
    const importance = (node) => (wished.get(node).fixed ? 0 : close.has(node) ? 1 : { project: 2, job: 3, skill: 4 }[node.kind]);
    const taken = [{ x: me.goalX, y: me.goalY, w: me.r + 4, h: me.r + 2 }];
    for (const node of [...shown].sort((a, b) => importance(a) - importance(b))) {
      const spot = wished.get(node);
      const w = (node.w * spot.scale) / 2 + GAP, h = (node.h * spot.scale) / 2 + 1;
      const inX = (x) => clamp(x, w + EDGE - GAP, width - w - EDGE + GAP), inY = (y) => clamp(y, h + 2, height - h - 2);
      const isFree = (x, y) => taken.every((box) => Math.abs(x - box.x) >= w + box.w || Math.abs(y - box.y) >= h + box.h);
      let x = inX(spot.x), y = inY(spot.y), found = Boolean(spot.fixed);
      search: for (let radius = 0; radius < width + height && !spot.fixed; radius += 7) {
        const turns = radius ? 24 : 1;
        for (let turn = 0; turn < turns; turn++) {
          const angle = (turn / turns) * Math.PI * 2;
          const tryX = inX(spot.x + Math.cos(angle) * radius), tryY = inY(spot.y + Math.sin(angle) * radius);
          if (isFree(tryX, tryY)) { x = tryX; y = tryY; found = true; break search; }
        }
      }
      Object.assign(spot, { x, y });
      node.element.hidden = !found;
      if (!found) {
        shown = shown.filter((other) => other !== node);
        continue;
      }
      taken.push({ x, y, w, h });
    }
  }

  /* Drawing */

  function draw(now) {
    context.clearRect(0, 0, width, height);
    context.lineCap = "round";

    context.strokeStyle = colours.accent;
    for (const { node, strength } of related) {
      const dx = node.x - me.x, dy = node.y - me.y;
      const inside = Math.max(
        1 - Math.min(((node.w * node.scale) / 2 + 3) / (Math.abs(dx) || 1), ((node.h * node.scale) / 2) / (Math.abs(dy) || 1)), 0);
      if (Math.hypot(dx, dy) * inside < me.r) continue;
      // No line when another name is in the way. The colour still shows the match.
      const blocked = shown.some((other) => other !== node && [0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1].some((share) =>
        Math.abs(me.x + dx * inside * share - other.x) < (other.w * other.scale) / 2 + 2 &&
        Math.abs(me.y + dy * inside * share - other.y) < (other.h * other.scale) / 2 - 2));
      if (blocked) continue;
      context.lineWidth = 1 + strength * 3;
      context.beginPath();
      context.moveTo(me.x, me.y);
      context.lineTo(me.x + dx * inside, me.y + dy * inside);
      context.stroke();
    }

    const spacing = 26, front = (now - ripple) * 0.7;
    const boxes = shown.map((node) => [node.x, node.y, (node.w * node.scale) / 2 + 5, (node.h * node.scale) / 2 + 3]);
    context.strokeStyle = colours.tick;
    context.lineWidth = 1.6;
    context.beginPath();
    for (let x = ((width % spacing) + spacing) / 2; x < width; x += spacing) {
      for (let y = ((height % spacing) + spacing) / 2; y < height; y += spacing) {
        if (boxes.some(([bx, by, bw, bh]) => Math.abs(x - bx) < bw && Math.abs(y - by) < bh)) continue;
        const dx = me.x - x, dy = me.y - y, distance = Math.hypot(dx, dy) || 1;
        if (distance < me.r + 6) continue;
        const wave = front < 1600 ? 9 * Math.exp(-(((distance - front) / 45) ** 2)) : 0;
        const near = pointer ? 5 * Math.exp(-(((x - pointer.x) ** 2 + (y - pointer.y) ** 2) / 5000)) : 0;
        const half = Math.min(2 + 6 * Math.exp(-distance / 110) + wave + near, (distance - me.r) / 2);
        const ux = (dx / distance) * half, uy = (dy / distance) * half;
        context.moveTo(x - ux, y - uy);
        context.lineTo(x + ux, y + uy);
      }
    }
    context.stroke();

    for (const node of nodes) {
      node.element.style.transform = `translate(${node.x - node.w / 2}px, ${node.y - node.h / 2}px) scale(${node.scale})`;
    }
    marker.style.transform = `translate(${me.x - marker.offsetWidth / 2}px, ${me.y - marker.offsetHeight / 2}px)`;
  }

  /* Motion: every point is on a spring to its goal. */

  function spring(body, stiffness, damping, seconds) {
    body.vx = (body.vx + (body.goalX - body.x) * stiffness * seconds) * Math.exp(-damping * seconds);
    body.vy = (body.vy + (body.goalY - body.y) * stiffness * seconds) * Math.exp(-damping * seconds);
    body.x += body.vx * seconds;
    body.y += body.vy * seconds;
    return Math.abs(body.vx) + Math.abs(body.vy) + Math.abs(body.goalX - body.x) + Math.abs(body.goalY - body.y);
  }

  function tick(now) {
    frame = 0;
    if (!visible || document.hidden) return;
    const seconds = Math.min((now - last) / 1000, 0.032);
    last = now;
    let energy = 0;
    if (still.matches) {
      for (const body of [me, ...nodes]) Object.assign(body, { x: body.goalX, y: body.goalY, vx: 0, vy: 0 });
      for (const node of nodes) node.scale = node.goalScale;
      ripple = -Infinity;
    } else {
      energy += spring(me, 130, 15, seconds);
      for (const node of nodes) {
        energy += spring(node, node.stiffness, 14, seconds);
        node.scale += (node.goalScale - node.scale) * Math.min(1, seconds * 10);
        energy += Math.abs(node.goalScale - node.scale) * 20;
      }
    }
    draw(now);
    if (energy > 2 || now - ripple < 1600) wake();
  }

  function wake() {
    if (frame || !visible || document.hidden) return;
    if (performance.now() - last > 100) last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  function change(next, wave = true) {
    mode = next;
    plan();
    if (wave) ripple = performance.now();
    wake();
  }

  /* Input */

  const pointIn = (event) => {
    const box = space.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };

  function carry(x, y) {
    me.goalX = clamp(x, me.r, width - me.r);
    me.goalY = clamp(y, me.r, height - me.r);
    change({ type: "free" }, false);
    onMove(related.map(({ node }) => node));
  }

  marker.addEventListener("pointerdown", (event) => {
    if (event.button) return;
    marker.setPointerCapture(event.pointerId);
    grabbed = { marker: true };
    marker.classList.add("held");
  });
  marker.addEventListener("pointermove", (event) => {
    if (!grabbed?.marker) return;
    const { x, y } = pointIn(event);
    carry(x, y);
    // Stay under the finger rather than trailing behind it.
    Object.assign(me, { x: me.goalX, y: me.goalY, vx: 0, vy: 0 });
  });
  for (const type of ["pointerup", "pointercancel"]) {
    marker.addEventListener(type, () => {
      if (!grabbed?.marker) return;
      grabbed = null;
      marker.classList.remove("held");
      ripple = performance.now();
      wake();
    });
  }
  marker.addEventListener("keydown", (event) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!step) return;
    event.preventDefault();
    carry(me.goalX + step[0] * 36, me.goalY + step[1] * 36);
  });

  canvas.addEventListener("click", (event) => {
    const { x, y } = pointIn(event);
    carry(x, y);
    ripple = performance.now();
  });

  space.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "mouse" || still.matches) return;
    pointer = pointIn(event);
    wake();
  });
  space.addEventListener("pointerleave", () => { pointer = null; wake(); });

  // Names can be pulled with a mouse. Similar names come along, then all spring back.
  let pulled = false;
  names.addEventListener("pointerdown", (event) => {
    pulled = false;
    const node = nodes.find(({ element }) => element === event.target);
    if (!node || event.pointerType !== "mouse" || event.button) return;
    grabbed = { node, start: pointIn(event) };
  });
  addEventListener("pointermove", (event) => {
    if (!grabbed?.node) return;
    const { x, y } = pointIn(event), dx = x - grabbed.start.x, dy = y - grabbed.start.y;
    if (!pulled && Math.hypot(dx, dy) < 5) return;
    pulled = true;
    plan();
    for (const node of nodes) {
      const share = likeness.get(grabbed.node).get(node);
      node.goalX += dx * share;
      node.goalY += dy * share;
    }
    wake();
  });
  addEventListener("pointerup", () => {
    if (!grabbed?.node) return;
    grabbed = null;
    if (pulled) { plan(); wake(); }
  });
  names.addEventListener("click", (event) => {
    const node = nodes.find(({ element }) => element === event.target);
    if (node && !pulled) onPick(node);
  });

  // One tab stop for all the names. Arrow keys go to the closest name in that direction.
  names.addEventListener("keydown", (event) => {
    const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    const from = nodes.find(({ element }) => element === document.activeElement);
    if (!direction || !from) return;
    event.preventDefault();
    let best = null, bestCost = Infinity;
    for (const node of shown) {
      const dx = node.goalX - from.goalX, dy = node.goalY - from.goalY;
      const along = dx * direction[0] + dy * direction[1], across = Math.abs(dx * direction[1]) + Math.abs(dy * direction[0]);
      const cost = along + across * 2;
      if (along > 2 && cost < bestCost) { best = node; bestCost = cost; }
    }
    best?.element.focus({ preventScroll: true });
  });
  names.addEventListener("focusin", (event) => {
    for (const { element } of nodes) element.tabIndex = element === event.target ? 0 : -1;
  });

  /* Lifecycle */

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    wake();
  }).observe(space);
  document.addEventListener("visibilitychange", wake);
  still.addEventListener("change", wake);
  new ResizeObserver(() => {
    if (space.clientWidth === width && space.clientHeight === height) return;
    const scaleX = space.clientWidth / (width || 1), scaleY = space.clientHeight / (height || 1);
    measure();
    if (mode.type === "free") { me.goalX *= scaleX; me.goalY *= scaleY; }
    plan();
    for (const body of [me, ...nodes]) Object.assign(body, { x: body.goalX, y: body.goalY });
    draw(performance.now());
    wake();
  }).observe(space);

  readColours();
  measure();
  plan();
  // Opening: every name flies out from the cursor.
  Object.assign(me, { x: me.goalX, y: me.goalY });
  for (const node of nodes) Object.assign(node, { x: me.x, y: me.y });
  names.classList.add("ready");
  marker.classList.add("ready");
  ripple = performance.now();
  wake();

  return {
    has: (id) => byId.has(id),
    visit: (id) => change({ type: "item", node: byId.get(id) }),
    home: () => change({ type: "home" }),
    search: (scores) => change({ type: "search", scores }),
    nearest: () => related.map(({ node }) => node),
    recolour: () => { readColours(); draw(performance.now()); },
  };
}
