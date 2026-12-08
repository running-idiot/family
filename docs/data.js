function validateFamily(data) {
  const require = (condition, message) => { if (!condition) throw new Error(message); };
  const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
  const isText = value => typeof value === "string" && value.trim().length > 0;
  const isId = value => typeof value === "string" && /^[a-z0-9][a-z0-9-]*$/.test(value);
  require(isObject(data) && isObject(data.branches) && Array.isArray(data.people) && data.people.length > 0,
    "Укажите ветви (branches) и хотя бы одного человека (people).");
  const people = new Map();
  for (const person of data.people) {
    require(isObject(person) && isId(person.id) && isText(person.name), "У каждого человека должны быть id и имя (name).");
    const {id, branch, years, note, alias} = person;
    require(!people.has(id), "Идентификатор «" + id + "» встречается дважды.");
    require(isId(branch) && Object.hasOwn(data.branches, branch), "У «" + id + "» указана неизвестная ветвь.");
    require([years, note, alias].every(value => value === undefined || typeof value === "string"),
      "Годы, примечание и псевдоним в записи «" + id + "» должны быть текстом.");
    people.set(id, person);
  }
  for (const [id, branch] of Object.entries(data.branches)) {
    require(isId(id) && isObject(branch) && isText(branch.name) && typeof branch.place === "string"
      && typeof branch.color === "string" && /^#[0-9a-f]{6}$/i.test(branch.color) && people.has(branch.root),
      "Проверьте название, цвет и предка ветви «" + id + "».");
  }
  const families = data.families ?? [];
  const connections = data.connections ?? [];
  const sources = data.sources ?? [];
  require([families, connections, sources].every(Array.isArray), "Семьи, другие связи и источники должны быть списками.");
  const familyKeys = new Set();
  for (const family of families) {
    require(isObject(family) && Array.isArray(family.parents) && Array.isArray(family.children)
      && family.parents.length >= 1 && family.parents.length <= 2 && (family.adopted === undefined || typeof family.adopted === "boolean"),
      "Для каждой семьи укажите одного или двух родителей и список детей.");
    const members = [...family.parents, ...family.children];
    require(new Set(members).size === members.length && members.every(id => people.has(id)),
      "Повтор или неизвестный id в семье: " + members.join(", ") + ".");
    const key = JSON.stringify([[...family.parents].sort(), [...family.children].sort(), !!family.adopted]);
    require(!familyKeys.has(key), "Семья указана дважды: " + family.parents.join(", ") + ".");
    familyKeys.add(key);
  }
  for (const connection of connections) {
    require(isObject(connection) && people.has(connection.from) && people.has(connection.to)
      && connection.from !== connection.to && isText(connection.label) && isText(connection.note),
      "Укажите двух известных людей, название и пояснение для каждой дополнительной связи.");
  }
  for (const source of sources) {
    require(isObject(source) && isText(source.title) && isText(source.kind) && isText(source.note)
      && isText(source.url) && /^https:\/\//.test(source.url) && URL.canParse(source.url)
      && Array.isArray(source.people) && source.people.every(id => people.has(id)),
      "Проверьте название, описание, HTTPS-ссылку и id людей в источнике.");
  }
  return {people, families, connections, sources, branches: data.branches, layout: layoutFamily(people, families)};
}

function mergeFamily(base, changes) {
  if (!changes || typeof changes !== "object" || Array.isArray(changes)) throw new Error("Нужен JSON-объект.");
  if (Object.hasOwn(changes, "branches")) return changes;
  if (!base) throw new Error("Сначала загрузите полный файл родословной с полем branches.");
  const result = {...base};
  const lists = ["people", "families", "connections", "sources"];
  if (!Object.keys(changes).length || Object.keys(changes).some(key => !lists.includes(key))) {
    throw new Error("В файле дополнений допустимы поля people, families, connections и sources.");
  }
  for (const key of lists) {
    if (!Object.hasOwn(changes, key)) continue;
    if (!Array.isArray(changes[key])) throw new Error("Поле " + key + " должно быть списком.");
    result[key] = [...(base[key] ?? []), ...changes[key]];
  }
  return result;
}
