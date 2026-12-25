// Turns each project, job and skill into a vector of its words, and compares vectors by angle
// (cosine similarity). This is the same idea as the quote search, with word counts in place of a
// language model, so it needs no download and works for anything added to profile.json.

const STOP_WORDS = new Set(("a an and any app apps are as at by can do does for from have how i in into is it its me my of on one or " +
  "project projects show so something than that the their them then they this to using was what who with work you your").split(" "));

export function wordsIn(text) {
  return String(text ?? "").toLowerCase().split(/[^a-z0-9+#]+/).filter((word) => word && !STOP_WORDS.has(word));
}

function normalise(vector) {
  const length = Math.hypot(...vector.values()) || 1;
  return new Map([...vector].map(([word, value]) => [word, value / length]));
}

export function similarity(a, b) {
  let sum = 0;
  for (const [word, value] of a) sum += value * (b.get(word) ?? 0);
  return sum;
}

// entries: [{ id, kind, label, texts: [[text, weight], ...] }], skills: ["React", ...]
export function buildSpace(entries, skills) {
  const seenIn = new Map();
  const counts = entries.map(({ texts }) => {
    const count = new Map();
    for (const [text, weight] of texts) {
      for (const word of wordsIn(text)) count.set(word, Math.max(count.get(word) ?? 0, weight));
    }
    for (const word of count.keys()) seenIn.set(word, (seenIn.get(word) ?? 0) + 1);
    return count;
  });
  // Rare words say more about an entry than common ones.
  const rarity = (word) => Math.log(1 + entries.length / (seenIn.get(word) ?? 1));

  const points = entries.map((entry, i) => ({
    ...entry,
    vector: normalise(new Map([...counts[i]].map(([word, weight]) => [word, weight * rarity(word)]))),
  }));

  // A skill sits among the entries that use it. Skills nothing uses stay off the map.
  for (const label of skills) {
    const words = wordsIn(label);
    const users = points.filter((point) => point.kind !== "skill" && words.every((word) => point.vector.has(word)));
    if (!users.length) continue;
    const vector = new Map();
    for (const user of users) {
      for (const [word, value] of user.vector) vector.set(word, (vector.get(word) ?? 0) + value / users.length);
    }
    for (const word of words) vector.set(word, (vector.get(word) ?? 0) + 1);
    points.push({ id: `skill-${words.join("-")}`, kind: "skill", label, users: users.length, vector: normalise(vector) });
  }

  const vocabulary = [...seenIn.keys()];
  function search(text) {
    const vector = new Map();
    for (const word of wordsIn(text)) {
      const known = seenIn.has(word) ? [word]
        : word.length > 1 ? vocabulary.filter((other) => other.startsWith(word)) : [];
      for (const match of known) vector.set(match, rarity(match));
    }
    const query = normalise(vector);
    return points.map((point) => similarity(query, point.vector));
  }
  return { points, search };
}

// Flattens the space onto a plane so that distances stay as close as possible to 1 - similarity.
// The same content always gives the same map.
export function flatten(points) {
  const n = points.length;
  const places = points.map((_, i) => ({ x: Math.cos(i * 2.4) * Math.sqrt(i + 1), y: Math.sin(i * 2.4) * Math.sqrt(i + 1) }));
  const wanted = points.map((a) => points.map((b) => 0.15 + (1 - similarity(a.vector, b.vector)) ** 1.5));
  for (let round = 0; round < 240; round++) {
    const step = 0.5 * (1 - round / 240);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const dx = places[j].x - places[i].x, dy = places[j].y - places[i].y;
      const distance = Math.hypot(dx, dy) || 0.01;
      const push = ((distance - wanted[i][j]) / distance) * step * Math.min(1, 0.12 / wanted[i][j] ** 2);
      places[i].x += dx * push; places[i].y += dy * push;
      places[j].x -= dx * push; places[j].y -= dy * push;
    }
  }
  // Spread both axes over -1 to 1, so the map fills whatever shape it is drawn in.
  for (const axis of ["x", "y"]) {
    const order = [...places].sort((a, b) => a[axis] - b[axis]);
    const low = order[0][axis], range = order.at(-1)[axis] - low || 1;
    const spread = new Map(order.map((place, i) => [place, (i / (n - 1 || 1) + (place[axis] - low) / range) - 1]));
    for (const place of places) place[axis] = spread.get(place);
  }
  return places;
}
