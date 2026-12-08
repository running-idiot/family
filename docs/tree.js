const people = new Map(records.map(([id, branch, name, years, note]) => [id, {id, branch, name, years, note}]));
const alternateNames = new Map([
  ["bul-igor", "Кир Булычёв"],
  ["er-petr", "Анатолий Ильич Сикорский"],
  ["svetlana", "Светлана Дмитриевна Покревская"]
]);
const sortedPeople = [...people.values()].sort((a, b) => a.name.localeCompare(b.name, "ru"));
const chart = document.querySelector("#chart");
const profile = document.querySelector("#profile");
const branchNav = document.querySelector("#branches");
const treeSection = document.querySelector("#tree");
const query = document.querySelector("#query");
const svgNS = "http://www.w3.org/2000/svg";
const familyOf = (id) => families.filter(([, children]) => children.includes(id));
const familiesWith = (id) => families.filter(([parents]) => parents.includes(id));
const unique = (ids) => [...new Set(ids)];
const normalize = (value) => value.toLocaleLowerCase("ru").replaceAll("ё", "е").trim();
let chartCenter = null;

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

function renderChart(id, parents, partners, children) {
  const person = people.get(id);
  const grandparents = unique(parents.flatMap((parentId) => familyOf(parentId).flatMap(([ids]) => ids)));
  const rows = [grandparents, parents, [id, ...partners], children].filter((row) => row.length);
  const gap = 166;
  const cardWidth = 150;
  const cardHeight = 66;
  const rowHeight = 108;
  const width = Math.max(...rows.map((row) => row.length * gap)) + 24;
  const height = rows.length * rowHeight - 8;
  const positions = new Map();
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("width", width);
  svg.setAttribute("height", height);
  svg.setAttribute("aria-hidden", "true");
  chart.replaceChildren(svg);
  chart.style.width = width + "px";
  chart.style.height = height + "px";
  document.querySelector("#chart-name").textContent = person.name;

  rows.forEach((row, depth) => {
    row.forEach((memberId, column) => {
      const {name, years} = people.get(memberId);
      const x = width / 2 + (column - (row.length - 1) / 2) * gap;
      const y = 20 + depth * rowHeight;
      positions.set(memberId, {x, y});
      const button = personButton(memberId, "node");
      button.replaceChildren(element("strong", name));
      if (years) button.append(element("small", years));
      button.style.left = x - cardWidth / 2 + "px";
      button.style.top = y + "px";
      if (memberId === id) button.setAttribute("aria-current", "true");
      chart.append(button);
    });
  });

  for (const [familyParents, familyChildren, adopted] of families) {
    for (const child of familyChildren) {
      const end = positions.get(child);
      if (!end) continue;
      for (const parent of familyParents) {
        const start = positions.get(parent);
        if (!start || start.y >= end.y) continue;
        const path = document.createElementNS(svgNS, "path");
        const bottom = start.y + cardHeight;
        const middle = (bottom + end.y) / 2;
        path.setAttribute("d", ["M", start.x, bottom, "V", middle, "H", end.x, "V", end.y].join(" "));
        if (adopted) path.classList.add("adopted");
        svg.append(path);
      }
    }
  }
  const scroller = document.querySelector("#chart-scroll");
  scroller.scrollLeft = positions.get(id).x - scroller.clientWidth / 2;
}

function addPeople(label, ids) {
  if (!ids.length) return;
  profile.append(element("h4", label));
  const group = element("div");
  ids.forEach((id) => group.append(personButton(id)));
  profile.append(group);
}

function showPerson(id, center) {
  const person = people.get(id);
  if (chartCenter !== center) {
    chartCenter = center;
    const parents = unique(familyOf(center).flatMap(([ids]) => ids));
    const household = familiesWith(center);
    const partners = unique(household.flatMap(([ids]) => ids)).filter((member) => member !== center);
    const children = unique(household.flatMap(([, ids]) => ids));
    renderChart(center, parents, partners, children);
    for (const button of branchNav.querySelectorAll("button")) {
      if (button.dataset.focus === center) button.setAttribute("aria-current", "true");
      else button.removeAttribute("aria-current");
    }
  }
  for (const node of chart.querySelectorAll(".node")) {
    const selected = node.dataset.focus === id;
    node.toggleAttribute("data-selected", selected && id !== center);
    node.setAttribute("aria-pressed", String(selected));
  }

  const parentFamilies = familyOf(id);
  const household = familiesWith(id);
  const siblings = unique(parentFamilies.flatMap(([ids]) => ids.flatMap((parentId) =>
    familiesWith(parentId).flatMap(([, children]) => children)))).filter((member) => member !== id);
  const partners = unique(household.flatMap(([ids]) => ids.filter((member) => member !== id)));
  const heading = element("h3", person.name);
  heading.tabIndex = -1;
  profile.replaceChildren(element("p", branches[person.branch].name, "eyebrow"), heading);
  if (person.years) profile.append(element("p", person.years, "years"));
  profile.append(element("p", person.note));
  if (id !== center) {
    const button = personButton(id, "recenter");
    button.textContent = "Показать семью на схеме";
    button.dataset.recenter = "";
    profile.append(button);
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
  } else {
    profile.append(element("p", "Источник — семейная запись 2007 года.", "connection-note"));
  }
}

function renderDirectory() {
  const search = normalize(query.value);
  const matches = sortedPeople.filter(({id, name, years}) =>
    normalize([name, alternateNames.get(id), years].join(" ")).includes(search));
  const list = document.querySelector("#directory-list");
  list.replaceChildren();
  for (const person of matches) {
    const item = element("li");
    const details = [alternateNames.get(person.id), branches[person.branch].name, person.years].filter(Boolean).join(" · ");
    item.append(personLink(person.id), element("span", details));
    list.append(item);
  }
  document.querySelector("#directory-count").textContent = matches.length
    ? "Записей в указателе — " + matches.length
    : "По этому запросу имена не найдены.";
}

for (const branch of Object.values(branches)) {
  const button = personButton(branch.root, "branch");
  button.dataset.recenter = "";
  button.replaceChildren(element("strong", branch.name), element("span", branch.place));
  branchNav.append(button);
}

const sourceList = document.querySelector("#source-list");
for (const source of sources) {
  const item = element("li");
  item.append(element("div", source.kind, "source-kind"), sourceLink(source), element("p", source.note));
  sourceList.append(item);
}

function readView() {
  const params = new URLSearchParams(location.hash.slice(1));
  const person = params.get("person");
  const view = params.get("view");
  const id = people.has(person) ? person : "svetlana";
  return {id, center: people.has(view) ? view : id};
}

document.addEventListener("click", (event) => {
  const trigger = event.target.closest("[data-focus]");
  if (!trigger || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  const id = trigger.dataset.focus;
  const recenter = trigger.hasAttribute("data-recenter");
  const center = recenter ? id : chartCenter;
  const previous = readView();
  if (previous.id !== id || previous.center !== center) {
    const params = new URLSearchParams({person: id});
    if (center !== id) params.set("view", center);
    history.pushState(null, "", "#" + params);
  }
  const fromProfile = profile.contains(trigger);
  const fromDirectory = trigger.closest("#directory");
  showPerson(id, center);
  if (recenter && fromProfile) {
    treeSection.scrollIntoView({block: "start"});
    chart.querySelector('[aria-current="true"]').focus({preventScroll: true});
  } else if (fromProfile || fromDirectory) {
    profile.querySelector("h3").focus({preventScroll: true});
    if (fromDirectory) profile.scrollIntoView({block: "nearest"});
  }
});

function restoreView() {
  const {id, center} = readView();
  showPerson(id, center);
}

window.addEventListener("popstate", restoreView);
document.querySelector("#query").addEventListener("input", renderDirectory);
restoreView();
renderDirectory();
