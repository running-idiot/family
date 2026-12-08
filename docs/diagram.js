// Derive generations from parent-to-child links, then place related people close together.
function layoutFamily(people, families, {alignPartners = true} = {}) {
  const ids = [...people.keys()];
  const group = new Map(ids.map(id => [id, id]));
  function root(id) {
    while (group.get(id) !== id) id = group.get(id);
    return id;
  }
  if (alignPartners) {
    for (const {parents} of families) {
      if (parents.length > 1) group.set(root(parents[1]), root(parents[0]));
    }
  }

  function generations(key) {
    const levels = new Map(ids.map(id => [key(id), 0]));
    const outgoing = new Map([...levels.keys()].map(id => [id, new Set()]));
    const inbound = new Map(levels);
    for (const {parents, children} of families) {
      for (const parent of parents) for (const child of children) {
        const from = key(parent), to = key(child);
        if (from === to) return null;
        if (outgoing.get(from).has(to)) continue;
        outgoing.get(from).add(to);
        inbound.set(to, inbound.get(to) + 1);
      }
    }
    const ready = [...inbound.keys()].filter(id => inbound.get(id) === 0);
    for (let i = 0; i < ready.length; i++) {
      const from = ready[i];
      for (const to of outgoing.get(from)) {
        levels.set(to, Math.max(levels.get(to), levels.get(from) + 1));
        inbound.set(to, inbound.get(to) - 1);
        if (inbound.get(to) === 0) ready.push(to);
      }
    }
    if (ready.length !== levels.size) return null;
    return new Map(ids.map(id => [id, levels.get(key(id))]));
  }

  const ranks = (alignPartners && generations(root)) || generations(id => id);
  if (!ranks) throw new Error("Связи родителей и детей замыкаются в круг.");
  const rows = Array.from({length: Math.max(0, ...ranks.values()) + 1}, () => []);
  const relatives = new Map(ids.map(id => [id, new Set()]));
  for (const {parents, children} of families) {
    for (const parent of parents) for (const member of alignPartners ? [...parents, ...children] : children) {
      if (parent === member) continue;
      relatives.get(parent).add(member);
      relatives.get(member).add(parent);
    }
  }
  for (const id of ids) rows[ranks.get(id)].push(id);
  const positions = new Map();
  const cardWidth = 180, cardHeight = 76, stepX = 204, stepY = 162;
  const width = Math.max(1, ...rows.map(row => row.length)) * stepX + 68;
  const height = rows.length * stepY + 36;
  function place(row, rank) {
    row.forEach((id, i) => positions.set(id, {
      x: width / 2 + (i - (row.length - 1) / 2) * stepX,
      y: 64 + rank * stepY
    }));
  }
  rows.forEach(place);
  for (let pass = 0; pass < 6; pass++) {
    const order = rows.map((_, i) => pass % 2 === 0 ? i : rows.length - i - 1);
    for (const rank of order) {
      const row = rows[rank];
      const target = new Map(row.map(id => {
        const xs = [...relatives.get(id)].map(relative => positions.get(relative).x);
        const current = positions.get(id).x;
        const average = xs.length ? xs.reduce((sum, x) => sum + x, current) / (xs.length + 1) : current;
        return [id, average];
      }));
      row.sort((a, b) => target.get(a) - target.get(b));
      place(row, rank);
    }
  }
  return {positions, width, height, cardWidth, cardHeight};
}

function drawKinship(svg, layout, families) {
  const {positions, cardHeight} = layout;
  const edges = new Map([...positions.keys()].map(id => [id, []]));
  const allEdges = [];
  function draw({parent, child, path}) {
    const from = positions.get(parent), to = positions.get(child);
    const direction = to.y >= from.y ? 1 : -1;
    const fromY = from.y + (direction > 0 ? cardHeight : 0);
    const toY = to.y + (direction < 0 ? cardHeight : 0);
    const bend = Math.max(25, Math.abs(toY - fromY) * .55) * direction;
    path.setAttribute("d", `M ${from.x} ${fromY} C ${from.x} ${fromY + bend} ${to.x} ${toY - bend} ${to.x} ${toY}`);
  }
  for (const {parents, children, adopted} of families) {
    for (const parent of parents) for (const child of children) {
      const path = document.createElementNS(svg.namespaceURI, "path");
      if (adopted) path.classList.add("adopted");
      const edge = {parent, child, path};
      allEdges.push(edge);
      edges.get(parent).push(edge);
      edges.get(child).push(edge);
      draw(edge);
      svg.append(path);
    }
  }
  return {
    update: id => edges.get(id).forEach(draw),
    highlight: id => {
      for (const edge of allEdges) edge.path.classList.toggle("incident", edge.parent === id || edge.child === id);
    }
  };
}

function installNavigation(viewport, layer, updateScale, moveCard) {
  const minScale = .025, maxScale = 1.65;
  const pointers = new Map();
  let x = 0, y = 0, scale = 1, bounds, moved = false, pickedCard = null;
  function draw() {
    layer.style.transform = "translate(" + x + "px," + y + "px) scale(" + scale + ")";
    updateScale(scale);
  }
  function fit() {
    if (!bounds) return;
    scale = Math.min(1, (viewport.clientWidth - 32) / bounds.width, (viewport.clientHeight - 32) / bounds.height);
    scale = Math.max(.001, scale);
    x = (viewport.clientWidth - bounds.width * scale) / 2;
    y = (viewport.clientHeight - bounds.height * scale) / 2;
    draw();
  }
  function zoom(factor, atX = viewport.clientWidth / 2, atY = viewport.clientHeight / 2) {
    if (!bounds) return;
    const floor = Math.min(minScale, scale);
    const next = Math.max(floor, Math.min(maxScale, scale * factor));
    x = atX - (atX - x) * next / scale;
    y = atY - (atY - y) * next / scale;
    scale = next;
    draw();
  }
  function focus(id, requestedScale = Math.max(.8, scale)) {
    const point = bounds?.positions.get(id);
    if (!point) return;
    scale = requestedScale;
    x = viewport.clientWidth / 2 - point.x * scale;
    y = viewport.clientHeight / 2 - (point.y + bounds.cardHeight / 2) * scale;
    draw();
  }
  function local(event) {
    const rect = viewport.getBoundingClientRect();
    return {x: event.clientX - rect.left, y: event.clientY - rect.top};
  }
  function midpoint(a, b) {
    return {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y)};
  }
  viewport.addEventListener("pointerdown", event => {
    if (event.button !== 0 || !bounds || pointers.size >= 2) return;
    if (!pointers.size) moved = false;
    pickedCard = !pointers.size && event.pointerType === "mouse"
      ? event.target.closest("[data-movable]") : null;
    pointers.set(event.pointerId, local(event));
  });
  viewport.addEventListener("pointermove", event => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    const point = local(event);
    const second = [...pointers].find(([id]) => id !== event.pointerId);
    if (!second && !moved && Math.hypot(point.x - previous.x, point.y - previous.y) < 4) return;
    moved = true;
    viewport.setPointerCapture(event.pointerId);
    viewport.classList.add("dragging");
    pointers.set(event.pointerId, point);
    if (second) {
      const before = midpoint(previous, second[1]);
      const after = midpoint(point, second[1]);
      if (before.distance > 0) zoom(after.distance / before.distance, before.x, before.y);
      x += after.x - before.x;
      y += after.y - before.y;
    } else if (pickedCard) {
      moveCard(pickedCard, (point.x - previous.x) / scale, (point.y - previous.y) / scale);
    } else {
      x += point.x - previous.x;
      y += point.y - previous.y;
    }
    draw();
  });
  function end(event) {
    pointers.delete(event.pointerId);
    if (!pointers.size) {
      pickedCard = null;
      viewport.classList.remove("dragging");
    }
  }
  viewport.addEventListener("pointerup", end);
  viewport.addEventListener("pointercancel", end);
  viewport.addEventListener("lostpointercapture", end);
  viewport.addEventListener("pointerleave", event => {
    if (!viewport.hasPointerCapture(event.pointerId)) end(event);
  });
  viewport.addEventListener("click", event => {
    if (moved && event.detail > 0) {
      event.preventDefault();
      event.stopPropagation();
      moved = false;
    }
  }, true);
  viewport.addEventListener("wheel", event => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const at = local(event);
    zoom(Math.exp(-Math.max(-180, Math.min(180, event.deltaY)) / 250), at.x, at.y);
  }, {passive: false});
  viewport.addEventListener("keydown", event => {
    const directions = {ArrowUp: [0, 60], ArrowDown: [0, -60], ArrowLeft: [60, 0], ArrowRight: [-60, 0]};
    const delta = directions[event.key];
    if (!delta) return;
    if (event.shiftKey && event.target.matches("[data-movable]")) {
      event.preventDefault();
      moveCard(event.target, -delta[0] / 6, -delta[1] / 6);
      return;
    }
    if (event.target !== viewport) return;
    event.preventDefault();
    x += delta[0];
    y += delta[1];
    draw();
  });
  return {fit, zoom, focus, use: size => { bounds = size; fit(); }};
}
