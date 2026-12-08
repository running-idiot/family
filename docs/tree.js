let data, publishedData, model;
let people = new Map(), sortedPeople = [], branches, families, connections, sources;
let chartMode, activeLayout, kinEdges;
const chart = document.querySelector("#chart");
const profile = document.querySelector("#profile");
const branchNav = document.querySelector("#branches");
const viewport = document.querySelector("#chart-scroll");
const query = document.querySelector("#query");
const svgNS = "http://www.w3.org/2000/svg";
const familyOf = (id) => families.filter(([, children]) => children.includes(id));
const familiesWith = (id) => families.filter(([parents]) => parents.includes(id));
const unique = (ids) => [...new Set(ids)];
const normalize = (value) => value.toLocaleLowerCase("ru").replaceAll("ё", "е").trim();
const scaleOutput = document.querySelector("#zoom-level");
const modeButtons = [...document.querySelectorAll("[data-mode]")];
const resetLayoutButton = document.querySelector("#reset-layout");
const navigation = installNavigation(viewport, chart, scale => {
  const label = Math.round(scale * 100) + "%";
  if (scaleOutput.textContent !== label) scaleOutput.textContent = label;
}, moveKinCard);
document.querySelector("#zoom-in").addEventListener("click", () => navigation.zoom(1.25));
document.querySelector("#zoom-out").addEventListener("click", () => navigation.zoom(.8));
document.querySelector("#zoom-fit").addEventListener("click", navigation.fit);
chart.addEventListener("focusin", event => {
  const button = event.target.closest(".node:focus-visible");
  if (!button) return;
  const box = button.getBoundingClientRect();
  const frame = viewport.getBoundingClientRect();
  if (box.left < frame.left || box.right > frame.right || box.top < frame.top || box.bottom > frame.bottom || box.width < 100) {
    navigation.focus(button.dataset.focus);
  }
});

function element(tag, value = "", className = "") {
  const node = document.createElement(tag);
  node.textContent = value;
  node.className = className;
  return node;
}

function personButton(id, className = "") {
  const person = people.get(id);
  const button = element("button", person.name, className);
  button.type = "button";
  button.dataset.focus = id;
  button.style.setProperty("--branch", branches[person.branch].color);
  return button;
}

function personLink(id) {
  const link = element("a", people.get(id).name);
  link.href = "#person=" + id;
  link.dataset.focus = id;
  return link;
}

function sourceLink(source) {
  const link = element("a", source.title);
  link.href = source.url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

function drawFullLinks(svg, {positions, cardHeight}) {
  function line(points, kind = "") {
    const path = document.createElementNS(svgNS, "path");
    path.setAttribute("d", points.map(([x, y], i) => (i ? "L" : "M") + x + " " + y).join(" "));
    if (kind) path.classList.add(kind);
    svg.append(path);
  }

  for (const [familyParents, familyChildren, adopted] of families) {
    const starts = familyParents.map(id => positions.get(id));
    const jointX = starts.reduce((total, point) => total + point.x, 0) / starts.length;
    const jointY = Math.max(...starts.map(point => point.y)) + cardHeight + 22;
    for (const start of starts) {
      line([[start.x, start.y + cardHeight], [start.x, jointY]],
        starts.length === 2 ? "partner" : adopted ? "adopted" : "");
    }
    if (starts.length === 2) {
      line([[starts[0].x, jointY], [starts[1].x, jointY]], "partner");
      if (familyChildren.length) {
        const junction = document.createElementNS(svgNS, "circle");
        junction.setAttribute("class", "family-junction");
        junction.setAttribute("cx", jointX);
        junction.setAttribute("cy", jointY);
        junction.setAttribute("r", "3");
        svg.append(junction);
      }
    }
    for (const child of familyChildren) {
      const end = positions.get(child);
      const railY = end.y - 20;
      line([[jointX, jointY], [jointX, railY], [end.x, railY], [end.x, end.y]], adopted ? "adopted" : "");
    }
  }
  for (const [from, to] of connections) {
    const a = positions.get(from), b = positions.get(to);
    const reach = 39 + Math.abs(a.x - b.x) * .014;
    line([[a.x, a.y], [a.x, a.y - reach], [b.x, b.y - reach], [b.x, b.y]], "related");
  }
}

function getKinLayout() {
  const links = model.families.filter(({children}) => children.length);
  const ids = new Set(links.flatMap(({parents, children}) => [...parents, ...children]));
  const relatives = new Map([...people].filter(([id]) => ids.has(id)));
  return layoutFamily(relatives, links, {alignPartners: false});
}

function placeCard(button, point, cardWidth) {
  button.style.left = point.x - cardWidth / 2 + "px";
  button.style.top = point.y + "px";
}

function moveKinCard(button, dx, dy) {
  if (chartMode !== "kin") return;
  const {positions, width, height, cardWidth, cardHeight} = activeLayout;
  const id = button.dataset.focus;
  const point = positions.get(id);
  point.x = Math.min(width - cardWidth / 2, Math.max(cardWidth / 2, point.x + dx));
  point.y = Math.min(height - cardHeight, Math.max(0, point.y + dy));
  placeCard(button, point, cardWidth);
  kinEdges.update(id);
}

function renderChart(mode) {
  chartMode = mode;
  const kinMode = mode === "kin";
  if (kinMode && !model.kinLayout) model.kinLayout = getKinLayout();
  activeLayout = kinMode ? model.kinLayout : model.layout;
  const {positions, width, height, cardWidth} = activeLayout;
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("width", width);
  svg.setAttribute("height", height);
  svg.setAttribute("aria-hidden", "true");
  chart.replaceChildren(svg);
  chart.style.width = width + "px";
  chart.style.height = height + "px";
  if (kinMode) {
    svg.classList.add("kin-lines");
    kinEdges = drawKinship(svg, activeLayout, model.families);
  } else {
    kinEdges = null;
    drawFullLinks(svg, activeLayout);
  }
  for (const button of modeButtons) button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
  for (const item of document.querySelectorAll("[data-full-legend]")) item.hidden = kinMode;
  resetLayoutButton.hidden = !kinMode;
  document.querySelector("#kin-note").hidden = !kinMode;
  document.querySelector("#kin-empty").hidden = positions.size > 0;
  viewport.setAttribute("aria-describedby", kinMode ? "chart-note kin-note" : "chart-note");

  for (const [id, point] of [...positions].sort((a, b) => a[1].y - b[1].y || a[1].x - b[1].x)) {
    const {name, years} = people.get(id);
    const button = personButton(id, "node");
    button.replaceChildren(element("strong", name));
    if (years) button.append(element("small", years));
    if (kinMode) button.dataset.movable = "";
    placeCard(button, point, cardWidth);
    chart.append(button);
  }
  navigation.use(activeLayout);
}

function addPeople(label, ids) {
  if (!ids.length) return;
  profile.append(element("h4", label));
  const group = element("div");
  ids.forEach((id) => group.append(personButton(id)));
  profile.append(group);
}

function showPerson(id) {
  const person = people.get(id);
  if (!person) return;
  for (const node of chart.querySelectorAll(".node")) {
    node.setAttribute("aria-pressed", String(node.dataset.focus === id));
  }
  kinEdges?.highlight(id);

  const parentFamilies = familyOf(id);
  const household = familiesWith(id);
  const siblings = unique(parentFamilies.flatMap(([ids]) => ids.flatMap((parentId) =>
    familiesWith(parentId).flatMap(([, children]) => children)))).filter((member) => member !== id);
  const partners = unique(household.flatMap(([ids]) => ids.filter((member) => member !== id)));
  const heading = element("h3", person.name);
  heading.tabIndex = -1;
  profile.replaceChildren(element("p", branches[person.branch].name, "eyebrow"), heading);
  if (person.years) profile.append(element("p", person.years, "years"));
  if (person.note) profile.append(element("p", person.note));
  if (activeLayout.positions.has(id)) {
    const button = personButton(id, "recenter");
    button.textContent = "Найти на схеме";
    button.dataset.recenter = "";
    profile.append(button);
  } else {
    profile.append(element("p", "На схеме родства показаны люди, у которых в дереве указаны родители или дети.", "connection-note"));
  }
  addPeople("Родители", unique(parentFamilies.filter(([, , adopted]) => !adopted).flatMap(([ids]) => ids)));
  addPeople("Приёмные родители", unique(parentFamilies.filter(([, , adopted]) => adopted).flatMap(([ids]) => ids)));
  addPeople("Братья и сёстры", siblings);
  addPeople("Супруги и вторые родители", partners);
  addPeople("Дети", unique(household.filter(([, , adopted]) => !adopted).flatMap(([, ids]) => ids)));
  addPeople("Приёмные дети", unique(household.filter(([, , adopted]) => adopted).flatMap(([, ids]) => ids)));
  const related = connections.filter(([a, b]) => a === id || b === id);
  if (related.length) {
    profile.append(element("h4", "Другие связи"));
    for (const [a, b, label, note] of related) {
      const button = personButton(a === id ? b : a);
      profile.append(button, element("p", label + ". " + note, "connection-note"));
    }
  }
  const linked = sources.filter(({people: ids}) => ids.includes(id));
  if (linked.length) {
    profile.append(element("h4", "Внешние источники"));
    const list = element("ul");
    for (const source of linked) {
      const item = element("li");
      item.append(sourceLink(source), element("p", source.note));
      list.append(item);
    }
    profile.append(list);
  }
}

function renderDirectory() {
  if (!model) return;
  const search = normalize(query.value);
  const matches = sortedPeople.filter(({id, name, years}) =>
    normalize([name, people.get(id).alias, years].join(" ")).includes(search));
  const list = document.querySelector("#directory-list");
  list.replaceChildren();
  for (const person of matches) {
    const item = element("li");
    const details = [person.alias, branches[person.branch].name, person.years].filter(Boolean).join(" · ");
    item.append(personLink(person.id), element("span", details));
    list.append(item);
  }
  document.querySelector("#directory-count").textContent = matches.length
    ? "Записей в указателе — " + matches.length
    : "По этому запросу имена не найдены.";
}

function showTree(next) {
  const validated = validateFamily(next);
  data = next;
  model = validated;
  ({people, branches, sources} = model);
  families = model.families.map(({parents, children, adopted}) => [parents, children, adopted]);
  connections = model.connections.map(({from, to, label, note}) => [from, to, label, note]);
  sortedPeople = [...people.values()].sort((a, b) => a.name.localeCompare(b.name, "ru"));
  branchNav.replaceChildren();
  for (const branch of Object.values(branches)) {
    const button = personButton(branch.root, "branch");
    button.dataset.recenter = "";
    button.replaceChildren(element("strong", branch.name), element("span", branch.place));
    branchNav.append(button);
  }
  const sourceList = document.querySelector("#source-list");
  sourceList.replaceChildren();
  for (const source of sources) {
    const item = element("li");
    item.append(element("div", source.kind, "source-kind"), sourceLink(source), element("p", source.note));
    sourceList.append(item);
  }
  for (const button of document.querySelectorAll(".focus-actions button")) {
    button.hidden = !people.has(button.dataset.focus);
  }
  chartMode = null;
  renderDirectory();
  restoreView();
  document.querySelector("#export-data").disabled = false;
}

function readView() {
  const params = new URLSearchParams(location.hash.slice(1));
  const person = params.get("person");
  const id = people.has(person) ? person : people.has("svetlana") ? "svetlana" : people.keys().next().value;
  const requestedCenter = params.get("view") || id;
  return {
    id,
    center: people.has(requestedCenter) ? requestedCenter : null,
    initial: !person && !params.has("view"),
    mode: params.get("mode") === "kin" ? "kin" : "full"
  };
}

function restoreView() {
  if (!model) return;
  const {id, center, initial, mode} = readView();
  if (mode !== chartMode) renderChart(mode);
  showPerson(id);
  const target = activeLayout.positions.has(center) ? center : null;
  if (target) navigation.focus(target, initial ? 1 : undefined);
  else navigation.fit();
}

for (const button of modeButtons) {
  button.addEventListener("click", () => {
    if (!model || chartMode === button.dataset.mode) return;
    const {id} = readView();
    const params = new URLSearchParams({person: id, view: id, mode: button.dataset.mode});
    history.pushState(null, "", "#" + params);
    restoreView();
  });
}
resetLayoutButton.addEventListener("click", () => {
  const {id} = readView();
  model.kinLayout = null;
  renderChart("kin");
  showPerson(id);
  navigation.focus(id);
});

document.addEventListener("click", event => {
  const trigger = event.target.closest("[data-focus]");
  if (!trigger || !people.has(trigger.dataset.focus) || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  const id = trigger.dataset.focus;
  const fromDirectory = trigger.closest("#directory");
  const fromProfile = profile.contains(trigger);
  const recenter = activeLayout.positions.has(id) && (trigger.hasAttribute("data-recenter") || fromDirectory);
  const params = new URLSearchParams({person: id});
  params.set("view", recenter ? id : "all");
  if (chartMode === "kin") params.set("mode", "kin");
  const hash = "#" + params;
  if (location.hash !== hash) history.pushState(null, "", hash);
  showPerson(id);
  if (recenter) {
    navigation.focus(id);
    if (fromDirectory || fromProfile) {
      viewport.scrollIntoView({block: "nearest"});
      viewport.focus({preventScroll: true});
    }
  } else if (fromProfile || fromDirectory) {
    profile.querySelector("h3").focus({preventScroll: true});
    if (fromDirectory) profile.scrollIntoView({block: "nearest"});
  }
});

window.addEventListener("popstate", restoreView);
query.addEventListener("input", renderDirectory);
const importInput = document.querySelector("#import-data");
const dataStatus = document.querySelector("#data-status");
const reset = document.querySelector("#reset-data");
const initialMessage = dataStatus.textContent;
importInput.addEventListener("change", async () => {
  const file = importInput.files[0];
  if (!file) return;
  try {
    let patch;
    try { patch = JSON.parse((await file.text()).replace(/^\uFEFF/, "")); }
    catch (error) {
      if (error instanceof SyntaxError) throw new Error("Проверьте синтаксис JSON: имена полей в двойных кавычках, без запятой после последнего элемента.");
      throw error;
    }
    showTree(mergeFamily(data, patch));
    dataStatus.textContent = "Файл загружен. Записей в этом просмотре — " + people.size + ". Скачайте текущее дерево, чтобы сохранить изменения.";
    reset.hidden = !publishedData;
  } catch (error) {
    dataStatus.textContent = error.message;
  } finally {
    importInput.value = "";
  }
});
document.querySelector("#export-data").addEventListener("click", () => {
  const file = new Blob([JSON.stringify(data, null, 2) + "\n"], {type: "application/json"});
  const link = document.createElement("a");
  link.download = "family.json";
  link.href = URL.createObjectURL(file);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
});
reset.addEventListener("click", () => {
  showTree(publishedData);
  dataStatus.textContent = initialMessage;
  reset.hidden = true;
});

async function loadPublishedTree() {
  try {
    const response = await fetch("family.json", {cache: "no-cache"});
    if (!response.ok) throw new Error("HTTP " + response.status);
    const next = await response.json();
    if (!model) showTree(next);
    publishedData = next;
  } catch {
    if (!model) profile.textContent = "Данные дерева не загрузились. Откройте опубликованный сайт или загрузите полный family.json в разделе «Добавить в дерево».";
  }
}
loadPublishedTree();
