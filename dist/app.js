'use strict';

const atlas = window.atlasData;
const { regions, extras, memberships } = window.regionalData;
const countries = { ...atlas.countries, ...extras };
const topicData = window.topicData;
const polishAdmin = window.polishAdmin;
const items = { ...countries, ...topicData.entries, ...polishAdmin.entries };
const elements = id => document.getElementById(id);
const svgNamespace = 'http://www.w3.org/2000/svg';
const number = new Intl.NumberFormat('pl-PL');
const currencies = new Intl.DisplayNames(['pl'], { type: 'currency' });
const itemList = Object.entries(items).sort(([, a], [, b]) => a.name.localeCompare(b.name, 'pl'));
const administrativeMaps = Object.fromEntries(polishAdmin.scopes.map(scope => [scope.id, {
  kind: scope.kind,
  quizCodes: scope.codes,
  geometry: Object.fromEntries(scope.codes.map(code => [code, polishAdmin.geometry[code]])),
  contextGeometry: scope.province
    ? Object.fromEntries(Object.entries(polishAdmin.provinceGeometry).filter(([code]) => code !== scope.province))
    : undefined,
  bounds: scope.bounds
}]));
const maps = {
  world: { ...atlas, bounds: [10, 12, 940, 486], quizCodes: itemList.filter(([code]) => countries[code]?.quiz).map(([code]) => code) },
  ...regions,
  ...topicData.maps,
  ...administrativeMaps
};
const topics = {
  country: { list: 'Kraje', placeholder: 'Wpisz nazwę kraju', label: 'Nazwa kraju', all: 'world', selected: 'Wybrany kraj', guessed: 'Odgadnięty kraj', icon: 'globe' },
  continent: { list: 'Kontynenty', placeholder: 'Wpisz nazwę kontynentu', label: 'Nazwa kontynentu', all: 'continents', selected: 'Wybrany kontynent', guessed: 'Odgadnięty kontynent', icon: 'globe' },
  capital: { list: 'Stolice', placeholder: 'Wpisz nazwę stolicy', label: 'Nazwa stolicy', all: 'cap-world', selected: 'Wybrana stolica', guessed: 'Odgadnięta stolica', icon: 'pin' },
  voivodeship: { list: 'Województwa', placeholder: 'Wpisz nazwę województwa', label: 'Nazwa województwa', all: 'poland', selected: 'Wybrane województwo', guessed: 'Odgadnięte województwo', icon: 'area' },
  county: { list: 'Powiaty', placeholder: 'Wpisz nazwę powiatu', label: 'Nazwa powiatu', all: 'powiat-world', selected: 'Wybrany powiat', guessed: 'Odgadnięty powiat', icon: 'area' },
  municipality: { list: 'Gminy', placeholder: 'Wpisz nazwę gminy', label: 'Nazwa gminy', all: 'gmina-world', selected: 'Wybrana gmina', guessed: 'Odgadnięta gmina', icon: 'area' },
  ocean: { list: 'Oceany', placeholder: 'Wpisz nazwę oceanu', label: 'Nazwa oceanu', all: 'oceans', selected: 'Wybrany ocean', guessed: 'Odgadnięty ocean', icon: 'globe' },
  sea: { list: 'Morza', placeholder: 'Wpisz nazwę morza', label: 'Nazwa morza', all: 'sea-world', selected: 'Wybrane morze', guessed: 'Odgadnięte morze', icon: 'globe' }
};

function normalized(value) {
  return value.toLocaleLowerCase('pl').normalize('NFD')
    .replace(/\p{Diacritic}/gu, '').replace(/ł/g, 'l').replace(/[’']/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

function namesFor(item) {
  return [item.name, item.official, ...item.aliases].filter(Boolean).map(normalized);
}

const itemNames = new Map(itemList.map(([code, item]) => [code, namesFor(item)]));
const searchNames = new Map(itemList.map(([code, item]) =>
  [code, [...itemNames.get(code), ...(item.searchAliases || []).map(normalized)]]));
const answerMaps = {};
for (const [region, data] of Object.entries(maps)) {
  const answers = new Map();
  const administrative = data.kind === 'county' || data.kind === 'municipality';
  for (const code of data.quizCodes) {
    for (const name of itemNames.get(code)) {
      const candidates = answers.get(name);
      if (!candidates) answers.set(name, [code]);
      else if (administrative && !candidates.includes(code)) candidates.push(code);
    }
  }
  if (!administrative) {
    for (const code of data.quizCodes) answers.set(normalized(items[code].name), [code]);
  }
  answerMaps[region] = answers;
}

const key = 'geolab-atlas-v1';
function readState() {
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    return saved && typeof saved === 'object' ? saved : {};
  } catch {
    return {};
  }
}

function freshQuiz() {
  return { id: crypto.randomUUID?.() || String(Date.now()), codes: [], started: false, elapsedMs: 0, finishedAt: null };
}

function restoredQuiz(saved, availableCodes) {
  if (!saved || typeof saved.id !== 'string' || !Array.isArray(saved.codes)) return freshQuiz();
  const allowed = new Set(availableCodes);
  const codes = [...new Set(saved.codes.filter(code => allowed.has(code)))];
  return {
    id: saved.id,
    codes,
    started: saved.started === true || codes.length > 0 || Boolean(saved.finishedAt),
    elapsedMs: Number.isFinite(saved.elapsedMs) ? Math.max(0, saved.elapsedMs) : 0,
    finishedAt: Number.isFinite(saved.finishedAt) && saved.codes.length ? saved.finishedAt : null
  };
}

function restoredResults(saved) {
  return Array.isArray(saved)
    ? saved.filter(result => result && typeof result.id === 'string' &&
      Number.isFinite(result.at) && Number.isInteger(result.score) &&
      Number.isInteger(result.total) && result.score > 0 && result.score <= result.total)
    : [];
}

const saved = readState();
const attempts = Object.fromEntries(Object.entries(maps).map(([region, data]) =>
  [region, restoredQuiz(saved.attempts?.[region] || (region === 'world' ? saved.quiz : null), data.quizCodes)]));
let history = restoredResults(saved.history);
let mode = saved.mode === 'test' ? 'test' : 'learn';
let activeRegion = Object.hasOwn(maps, saved.region) ? saved.region : 'world';
if (mode === 'test' && !maps[activeRegion].quizCodes.length) activeRegion = 'world';
let quiz = attempts[activeRegion];
let selected = null;
let quizHint = null;
let runningSince = null;
let storageAvailable = true;

function elapsedMs() {
  return quiz.elapsedMs + (runningSince === null ? 0 : Math.max(0, Date.now() - runningSince));
}

function stopTimer() {
  quiz.elapsedMs = elapsedMs();
  runningSince = null;
}

function saveState() {
  const results = new Map(restoredResults(readState().history).map(item => [item.id, item]));
  for (const item of history) results.set(item.id, item);
  history = [...results.values()].sort((a, b) => b.at - a.at);
  try {
    const snapshots = { ...attempts, [activeRegion]: { ...quiz, elapsedMs: elapsedMs() } };
    localStorage.setItem(key, JSON.stringify({ attempts: snapshots, history, mode, region: activeRegion }));
    storageAvailable = true;
  } catch {
    storageAvailable = false;
  }
}

const map = elements('world-map');
const stage = elements('map-stage');
const tooltip = elements('map-tooltip');
const regionView = elements('region-view');
let mapGroup = elements('poland-map-options');
for (const kind of ['county', 'municipality']) {
  const section = document.createElement('optgroup');
  const label = topics[kind].list;
  section.label = 'Polska · ' + label;
  for (const scope of polishAdmin.scopes.filter(candidate => candidate.kind === kind)) {
    const option = document.createElement('option');
    option.value = scope.id;
    option.textContent = label + ' · ' + scope.label;
    section.append(option);
  }
  mapGroup.after(section);
  mapGroup = section;
}
const mapParts = new Map();
const markerParts = [];
const maxZoom = 22;
let base;
let view;

function regionLabel(region = activeRegion) {
  return Array.from(regionView.options).find(option => option.value === region)?.textContent || 'Cały świat';
}

function svg(tag, attributes = {}) {
  const node = document.createElementNS(svgNamespace, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}

function icon(name) {
  const item = svg('svg', { class: 'icon', 'aria-hidden': 'true' });
  item.append(svg('use', { href: '#i-' + name }));
  return item;
}

function flagImage(code, descriptive = false) {
  const image = document.createElement('img');
  image.src = 'assets/flags/' + code.toLowerCase() + '.svg';
  image.alt = descriptive ? 'Flaga — ' + countries[code].name : '';
  return image;
}

function currentTopic() {
  return topics[maps[activeRegion].kind || 'country'];
}

function flagFor(code) {
  return items[code].flagCode || (countries[code]?.flag ? code : null);
}

function renderMap() {
  const { geometry = {}, markers = {}, base: context, coast, kind = 'country' } = maps[activeRegion];
  mapParts.clear();
  markerParts.length = 0;
  stage.dataset.kind = kind;

  const contextMap = maps[context || activeRegion];
  const background = document.createDocumentFragment();
  for (const d of Object.values(contextMap.contextGeometry || {})) {
    background.append(svg('path', { d, class: 'map-context-neutral' }));
  }
  if (context) {
    for (const d of Object.values(contextMap.geometry)) background.append(svg('path', { d, class: 'map-context-land' }));
  }
  elements('map-context').replaceChildren(background);
  elements('context-legend').hidden = !contextMap.contextGeometry;
  elements('map-coastline').replaceChildren(...(coast ? [svg('path', { d: coast, class: 'map-coast' })] : []));

  const shapes = document.createDocumentFragment();
  const dots = document.createDocumentFragment();
  const codes = new Set([...Object.keys(geometry), ...Object.keys(markers)]);
  for (const code of codes) {
    const item = items[code];
    const tone = [...code].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 2;
    const attributes = { 'data-code': code, 'data-region': activeRegion === 'world' || kind === 'continent' ? item.region : activeRegion, 'data-tone': tone };
    const parts = [];
    if (geometry[code]) {
      const shape = svg('path', { ...attributes, d: geometry[code], class: 'map-land', 'aria-label': item.name });
      shapes.append(shape);
      parts.push(shape);
    }

    if (markers[code]) {
      const [x, y] = markers[code];
      const marker = svg('g', { ...attributes, transform: 'translate(' + x + ' ' + y + ')', class: 'map-marker' });
      marker.setAttribute(geometry[code] ? 'aria-hidden' : 'aria-label', geometry[code] ? 'true' : item.name);
      const hit = svg('circle', { class: 'map-marker-hit', r: 5.2 });
      const dot = svg('circle', { class: 'map-marker-dot', r: 2.35 });
      marker.append(hit, dot);
      dots.append(marker);
      markerParts.push({ hit, dot, hitRadius:kind === 'capital' ? 8 : 6, radius:kind === 'capital' ? 4 : kind === 'country' ? 3.25 : 2.65 });
      parts.push(marker);
    }
    mapParts.set(code, parts);
  }
  elements('map-countries').replaceChildren(shapes);
  elements('map-markers').replaceChildren(dots);

  map.setAttribute('aria-label', 'Interaktywna mapa: ' + regionLabel());
}

const zoomIn = elements('zoom-in');
const zoomOut = elements('zoom-out');
const zoomReset = elements('zoom-reset');
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function setView(x, y, zoom) {
  const width = base.width / zoom;
  const height = base.height / zoom;
  view = {
    x: clamp(x, base.x, base.x + base.width - width),
    y: clamp(y, base.y, base.y + base.height - height),
    width, height, zoom
  };
  map.setAttribute('viewBox', [view.x, view.y, width, height].join(' '));
  map.toggleAttribute('data-zoomed', zoom > 1);
  zoomIn.disabled = zoom >= maxZoom;
  zoomOut.disabled = zoom <= 1;
  zoomReset.disabled = zoom <= 1;
  const unitsPerPixel = width / (map.clientWidth || 960);
  for (const { hit, dot, hitRadius, radius } of markerParts) {
    hit.setAttribute('r', hitRadius * unitsPerPixel);
    dot.setAttribute('r', radius * unitsPerPixel);
  }
  tooltip.hidden = true;
}

function sizeMap(reset = false) {
  const data = maps[activeRegion];
  const [x, y, width, height] = data.bounds || maps[data.base].bounds;
  const aspect = (map.clientWidth || 960) / (map.clientHeight || 510);
  const frameWidth = Math.max(width, height * aspect);
  const frameHeight = Math.max(height, width / aspect);
  base = { x: x + (width - frameWidth) / 2, y: y + (height - frameHeight) / 2, width: frameWidth, height: frameHeight };
  if (reset || !view || view.zoom === 1) setView(base.x, base.y, 1);
  else centerView(view.x + view.width / 2, view.y + view.height / 2, view.zoom);
}

function centerView(x, y, zoom) {
  setView(x - base.width / (2 * zoom), y - base.height / (2 * zoom), zoom);
}

function zoomMap(factor, anchor) {
  const zoom = clamp(view.zoom * factor, 1, maxZoom);
  const x = anchor?.x ?? view.x + view.width / 2;
  const y = anchor?.y ?? view.y + view.height / 2;
  const ratio = view.zoom / zoom;
  setView(x - (x - view.x) * ratio, y - (y - view.y) * ratio, zoom);
}

function localPoint(event) {
  return new DOMPoint(event.clientX, event.clientY).matrixTransform(map.getScreenCTM().inverse());
}

regionView.addEventListener('change', () => changeRegion(regionView.value));
zoomIn.addEventListener('click', () => zoomMap(1.55));
zoomOut.addEventListener('click', () => zoomMap(1 / 1.55));
zoomReset.addEventListener('click', () => {
  quizHint = null;
  setView(base.x, base.y, 1);
  syncMapState();
});
map.addEventListener('wheel', event => {
  if (!event.deltaY) return;
  event.preventDefault();
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? map.clientHeight : 1;
  const delta = clamp(event.deltaY * unit, -300, 300);
  zoomMap(Math.exp(-delta * .002), localPoint(event));
}, { passive: false });
map.addEventListener('keydown', event => {
  if (event.key === '+' || event.key === '=') zoomMap(1.55);
  else if (event.key === '-') zoomMap(1 / 1.55);
  else {
    const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!direction || view.zoom === 1) return;
    const step = view.width / 22;
    setView(view.x + direction[0] * step, view.y + direction[1] * step, view.zoom);
  }
  event.preventDefault();
});

let drag = null;
let suppressClick = false;
map.addEventListener('pointerdown', event => {
  suppressClick = false;
  if (view.zoom === 1 || event.button !== 0 || !event.isPrimary) return;
  const rect = map.getBoundingClientRect();
  drag = { id: event.pointerId, startX: event.clientX, startY: event.clientY, x: view.x, y: view.y, unit: view.width / rect.width };
});
map.addEventListener('pointermove', event => {
  if (drag?.id === event.pointerId) {
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (suppressClick || Math.hypot(dx, dy) > 5) {
      if (!suppressClick) map.setPointerCapture(event.pointerId);
      suppressClick = true;
      map.classList.add('is-dragging');
      setView(drag.x - dx * drag.unit, drag.y - dy * drag.unit, view.zoom);
      return;
    }
  }

  const code = event.target.closest('[data-code]')?.dataset.code;
  if (mode === 'test' || !code || event.pointerType === 'touch') {
    tooltip.hidden = true;
    return;
  }
  const rect = stage.getBoundingClientRect();
  tooltip.textContent = items[code].name;
  tooltip.hidden = false;
  const x = clamp(event.clientX - rect.left + 12, 8, rect.width - tooltip.offsetWidth - 8);
  const y = clamp(event.clientY - rect.top - 37, 8, rect.height - tooltip.offsetHeight - 8);
  tooltip.style.transform = 'translate(' + x + 'px, ' + y + 'px)';
});

for (const type of ['pointerup', 'pointercancel', 'lostpointercapture', 'pointerleave']) {
  map.addEventListener(type, () => {
    tooltip.hidden = true;
    drag = null;
    map.classList.remove('is-dragging');
  });
}
map.addEventListener('click', event => {
  if (suppressClick) return;
  const code = event.target.closest('[data-code]')?.dataset.code;
  if (mode === 'test') {
    quizHint = code !== quizHint && maps[activeRegion].quizCodes.includes(code) ? code : null;
    if (quizHint !== null && listPanel.hidden) toggleMapList(true, false);
    else syncMapState();
    scrollToListItem(quizHint);
    return;
  }
  if (code) selectMapItem(code);
  else closeMapItem();
});

function setText(id, text) {
  elements(id).textContent = text;
}

function syncMapState() {
  const guesses = new Set(quiz.codes);
  const review = mode === 'test' && quiz.finishedAt;
  const targets = review ? new Set(maps[activeRegion].quizCodes) : null;
  for (const [code, parts] of mapParts) {
    for (const part of parts) {
      part.classList.toggle('is-selected', mode === 'learn' && code === selected);
      part.classList.toggle('is-guessed', mode === 'test' && guesses.has(code));
      part.classList.toggle('is-hint', mode === 'test' && code === quizHint);
      part.classList.toggle('is-missed', Boolean(targets?.has(code) && !guesses.has(code)));
      if (!part.hasAttribute('aria-hidden')) {
        if (mode === 'learn' || review || guesses.has(code)) part.setAttribute('aria-label', items[code].name);
        else part.removeAttribute('aria-label');
      }
    }
  }
  const active = mode === 'test' ? quizHint : selected;
  for (const [code, button] of listButtons) button.setAttribute('aria-pressed', String(code === active));
}

function renderCountry() {
  const { name, official, continent, capitals, population, area, currency, capitalLabel } = countries[selected];
  setText('country-name', name);
  setText('country-official', official && normalized(official) !== normalized(name) ? official : '');
  setText('country-continent', memberships[selected]?.join(' · ') || continent);
  setText('capital-label', capitalLabel || (capitals.length > 1 ? 'Stolice i siedziby władz' : 'Stolica'));
  setText('country-capital', capitals[0] || 'Brak danych');
  const firstCapital = elements('country-capital');
  while (firstCapital.nextElementSibling) firstCapital.nextElementSibling.remove();
  for (const capital of capitals.slice(1)) {
    const row = document.createElement('dd');
    row.textContent = capital;
    firstCapital.parentElement.append(row);
  }
  setText('country-population', population ? number.format(population.value) : 'Brak danych');
  setText('population-year', population ? '(' + population.year + ')' : '');
  setText('country-area', area ? number.format(area) + ' km²' : 'Brak danych');
  const money = currency.map(code => {
    const label = currencies.of(code);
    return label === code ? code : label + ' (' + code + ')';
  });
  setText('country-currency', money.join(', ') || 'Brak danych');
}

function renderTopicItem() {
  const item = items[selected];
  setText('country-name', item.name);
  setText('country-official', item.subtitle || '');
  setText('country-continent', item.label);
  const rows = item.facts.map(([label, value, symbol]) => {
    const row = document.createElement('div');
    row.className = 'fact';
    const badge = document.createElement('span');
    badge.className = 'fact-icon';
    badge.append(icon(symbol));
    const details = document.createElement('div');
    const term = document.createElement('dt');
    const description = document.createElement('dd');
    term.textContent = label;
    description.textContent = value;
    details.append(term, description);
    row.append(badge, details);
    return row;
  });
  elements('topic-facts').replaceChildren(...rows);
}

const countryPanel = elements('learn-panel');
function closeMapItem() {
  selected = null;
  countryPanel.hidden = true;
  syncMapState();
}

function selectMapItem(code, moveToItem = false) {
  selected = code;
  const isCountry = Object.hasOwn(countries, code);
  const flag = flagFor(code);
  const badge = elements('country-flag');
  badge.classList.toggle('is-symbol', !flag);
  badge.replaceChildren(flag ? flagImage(flag, true) : icon(currentTopic().icon));
  const status = elements('country-status');
  status.textContent = items[code].status || '';
  status.hidden = !status.textContent;
  elements('country-facts').hidden = !isCountry;
  elements('topic-facts').hidden = isCountry || !items[code].facts?.length;
  if (isCountry) renderCountry();
  else renderTopicItem();
  countryPanel.hidden = false;
  syncMapState();
  if (moveToItem) focusMapItem(code);
}

function focusMapItem(code) {
  const marker = maps[activeRegion].markers?.[code];
  if (marker) {
    centerView(...marker, maps[activeRegion].kind === 'capital' ? 16 : 7);
    return;
  }
  const bounds = mapParts.get(code)[0].getBBox();
  const limit = Object.hasOwn(countries, code) || Object.hasOwn(administrativeMaps, activeRegion) ? maxZoom : 7;
  const zoom = clamp(Math.min(base.width * .55 / bounds.width, base.height * .57 / bounds.height), 1.15, limit);
  centerView(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2, zoom);
}

const listPanel = elements('map-list-panel');
const listToggle = elements('map-list-toggle');
const listRows = elements('map-item-list');
const listButtons = new Map();
const [missingHeading, foundHeading] = ['Nieodgadnięte', 'Odgadnięte'].map(label => {
  const heading = document.createElement('li');
  heading.className = 'map-list-section';
  heading.textContent = label;
  return heading;
});

let renderedList = null;

function renderMapList() {
  if (listPanel.hidden) return;
  const testing = mode === 'test';
  const guesses = new Set(quiz.codes);
  const review = testing && Boolean(quiz.finishedAt);
  const scope = mode + '/' + activeRegion + (review ? '/review' : '');

  if (scope !== renderedList) {
    const targets = new Set(maps[activeRegion].quizCodes);
    const codes = testing && !review ? [...mapParts.keys()].filter(code => targets.has(code))
      : itemList.filter(([code]) => mapParts.has(code) && (!testing || targets.has(code))).map(([code]) => code);
    const rows = document.createDocumentFragment();
    listButtons.clear();
    for (const [index, code] of codes.entries()) {
      const row = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'map-list-item';
      button.dataset.position = index + 1;
      button.addEventListener('click', () => {
        if (mode === 'test') {
          quizHint = quizHint === code ? null : code;
          if (quizHint !== null) focusMapItem(code);
          syncMapState();
        } else {
          selectMapItem(code, true);
        }
        if (window.matchMedia?.('(max-width: 760px)').matches) stage.scrollIntoView({ block: 'nearest' });
      });
      listButtons.set(code, button);
      row.append(button);
      rows.append(row);
    }
    if (testing) {
      rows.prepend(missingHeading);
      rows.append(foundHeading);
    }
    listRows.replaceChildren(rows);
    if (review) listRows.scrollTop = 0;
    renderedList = scope;
  }

  setText('map-list-title', currentTopic().list);
  setText('map-list-count', testing ? 'Odgadnięte ' + guesses.size + ' z ' + listButtons.size : number.format(listButtons.size) + ' na mapie');
  elements('map-list-help').hidden = !testing || review || guesses.size === listButtons.size;
  missingHeading.hidden = guesses.size === listButtons.size;
  foundHeading.hidden = guesses.size === 0;
  for (const [code, button] of listButtons) {
    const state = !testing ? 'named' : guesses.has(code) ? 'found' : review ? 'missed' : 'blank';
    if (button.dataset.state === state) continue;
    button.dataset.state = state;
    button.classList.toggle('is-found', state === 'found');
    button.classList.toggle('is-blank', state === 'blank');
    button.classList.toggle('is-missed', state === 'missed');
    if (testing) {
      if (state === 'found') listRows.append(button.parentElement);
      else listRows.insertBefore(button.parentElement, foundHeading);
    }
    if (state === 'blank') {
      button.setAttribute('aria-label', 'Pokaż na mapie pozycję ' + button.dataset.position + ' do odgadnięcia');
      const blank = document.createElement('span');
      blank.className = 'map-list-blank';
      blank.setAttribute('aria-hidden', 'true');
      button.replaceChildren(icon('pin'), blank);
    } else {
      button.removeAttribute('aria-label');
      button.replaceChildren(icon(state === 'found' ? 'check' : 'pin'), items[code].listName || items[code].name);
    }
  }
}

function scrollToListItem(code) {
  const button = listButtons.get(code);
  if (!button) return;
  const row = button.getBoundingClientRect();
  const viewport = listRows.getBoundingClientRect();
  if (row.top < viewport.top) listRows.scrollTop -= viewport.top - row.top;
  else if (row.bottom > viewport.bottom) listRows.scrollTop += row.bottom - viewport.bottom;
}

function toggleMapList(open, revealPanel = true) {
  listPanel.hidden = !open;
  listToggle.setAttribute('aria-expanded', String(open));
  listToggle.lastElementChild.textContent = open ? 'Ukryj listę' : 'Pokaż listę';
  if (open) renderMapList();
  else {
    renderedList = null;
    listButtons.clear();
    listRows.replaceChildren();
  }
  sizeMap();
  syncMapState();
  if (open && revealPanel && window.matchMedia?.('(max-width: 760px)').matches) listPanel.scrollIntoView({ block: 'nearest' });
}

listToggle.addEventListener('click', () => toggleMapList(listPanel.hidden));
elements('map-list-close').addEventListener('click', () => {
  toggleMapList(false);
  listToggle.focus();
});

elements('close-country').addEventListener('click', () => {
  closeMapItem();
  map.focus();
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !countryPanel.hidden && elements('country-options').hidden) closeMapItem();
});

const search = elements('country-search');
const options = elements('country-options');
let matches = [];
let optionIndex = -1;

function closeSearch() {
  options.hidden = true;
  search.setAttribute('aria-expanded', 'false');
  search.removeAttribute('aria-activedescendant');
  optionIndex = -1;
}

function renderOptions() {
  const query = normalized(search.value);
  const results = [];
  if (query) {
    for (const [code] of itemList) {
      if (!mapParts.has(code)) continue;
      const hits = searchNames.get(code);
      const rank = hits.includes(query) ? 0
        : hits.some(name => name.startsWith(query)) ? 1
        : hits.some(name => name.includes(query)) ? 2 : 3;
      if (rank < 3) results.push({ code, rank });
    }
  }
  matches = results.sort((a, b) => a.rank - b.rank).slice(0, 12).map(match => match.code);
  options.replaceChildren();
  optionIndex = -1;
  search.removeAttribute('aria-activedescendant');
  if (!query) {
    closeSearch();
    return;
  }
  for (const code of matches) {
    const li = document.createElement('li');
    li.id = 'option-' + code;
    li.dataset.code = code;
    li.setAttribute('role', 'option');
    li.setAttribute('aria-selected', 'false');
    const flag = flagFor(code);
    if (flag) li.append(flagImage(flag));
    li.append(items[code].listName || items[code].name);
    options.append(li);
  }
  if (!matches.length) {
    const li = document.createElement('li');
    li.setAttribute('role', 'option');
    li.setAttribute('aria-disabled', 'true');
    li.textContent = 'Brak wyników';
    options.append(li);
  }
  options.hidden = false;
  search.setAttribute('aria-expanded', 'true');
}

function chooseOption(code) {
  selectMapItem(code, true);
  search.value = '';
  closeSearch();
}

search.addEventListener('input', renderOptions);
search.addEventListener('focus', renderOptions);
search.addEventListener('blur', closeSearch);
search.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    closeSearch();
    return;
  }
  if (options.hidden || !matches.length) return;
  if (event.key === 'Enter') chooseOption(matches[Math.max(0, optionIndex)]);
  else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    const step = event.key === 'ArrowDown' ? 1 : -1;
    optionIndex = optionIndex < 0 ? (step > 0 ? 0 : matches.length - 1) : (optionIndex + step + matches.length) % matches.length;
    for (let i = 0; i < options.children.length; i++) {
      options.children[i].setAttribute('aria-selected', String(i === optionIndex));
    }
    const option = options.children[optionIndex];
    search.setAttribute('aria-activedescendant', option.id);
    option.scrollIntoView({ block: 'nearest' });
  } else return;
  event.preventDefault();
});
options.addEventListener('pointerdown', event => {
  event.preventDefault();
});
options.addEventListener('click', event => {
  const code = event.target.closest('li')?.dataset.code;
  if (code) chooseOption(code);
});

const guessInput = elements('guess-input');
const guessForm = elements('guess-form');
const submitGuess = guessForm.querySelector('button');
const finish = elements('finish-test');
const pause = elements('pause-test');
const reset = elements('reset-test');
const feedback = elements('quiz-feedback');
const score = elements('score-count');
const progress = elements('quiz-progress');
let feedbackTimeout;

function formatTime(ms) {
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const remainder = String(seconds % 60).padStart(2, '0');
  if (minutes < 60) return String(minutes).padStart(2, '0') + ':' + remainder;
  return Math.floor(minutes / 60) + ':' + String(minutes % 60).padStart(2, '0') + ':' + remainder;
}

function renderTimer() {
  setText('quiz-time', formatTime(elapsedMs()));
}

function quizScore() {
  const recorded = quiz.finishedAt ? history.find(result => result.id === quiz.id) : null;
  return {
    count: recorded?.score ?? quiz.codes.length,
    target: recorded?.total ?? maps[activeRegion].quizCodes.length
  };
}

function renderQuiz() {
  const { count, target } = quizScore();
  const finished = Boolean(quiz.finishedAt);
  const paused = quiz.started && runningSince === null && !finished;
  const total = document.createElement('small');
  total.textContent = '/ ' + target;
  score.replaceChildren(number.format(count) + ' ', total);
  progress.max = target || 1;
  progress.value = count;
  finish.disabled = count === 0 || finished;
  pause.disabled = !quiz.started || finished;
  pause.replaceChildren(icon(paused ? 'play' : 'pause'), paused ? 'Wznów' : 'Pauza');
  reset.disabled = !quiz.started;
  guessInput.disabled = paused || finished;
  submitGuess.disabled = guessInput.disabled;
  const topic = currentTopic();
  setText('guess-label', topic.label);
  guessInput.placeholder = paused ? 'Test wstrzymany' : finished ? 'Test zakończony' : topic.placeholder + '…';
  renderTimer();
  if (mode === 'test' && finished && listPanel.hidden) toggleMapList(true, false);
  else renderMapList();
  syncMapState();
}

function showFeedback(message, kind = '', temporary = false) {
  clearTimeout(feedbackTimeout);
  feedback.textContent = message;
  feedback.dataset.kind = kind;
  elements('map-notice').hidden = !message || mode !== 'test';
  if (temporary) feedbackTimeout = setTimeout(() => showFeedback(''), 3500);
}

function showQuizStatus() {
  if (mode !== 'test') {
    showFeedback('');
  } else if (quiz.finishedAt) {
    const { count, target } = quizScore();
    showFeedback('Zakończono test. Wynik ' + count + ' / ' + target + '.'
      + (storageAvailable ? ' Wynik zapisano w tej przeglądarce.' : ' Zapis w przeglądarce jest niedostępny.'), 'good');
  } else if (quiz.started && runningSince === null) {
    showFeedback('Test wstrzymany.');
  } else showFeedback('');
}

function finishQuiz() {
  if (!quiz.codes.length || quiz.finishedAt) return;
  stopTimer();
  quiz.finishedAt = Date.now();
  quizHint = null;
  history.unshift({
    id: quiz.id, at: quiz.finishedAt, score: quiz.codes.length, total: maps[activeRegion].quizCodes.length,
    region: activeRegion, elapsedMs: quiz.elapsedMs
  });
  saveState();
  renderQuiz();
  showQuizStatus();
  reset.focus();
}

guessForm.addEventListener('submit', event => {
  event.preventDefault();
  if (quiz.finishedAt || guessInput.disabled) return;
  const answer = normalized(guessInput.value);
  if (!answer) {
    showFeedback(currentTopic().placeholder + '.', 'error', true);
    return;
  }
  if (!quiz.started) {
    quiz.started = true;
    runningSince = Date.now();
    saveState();
    renderQuiz();
  }
  const matches = answerMaps[activeRegion].get(answer);
  if (!matches) {
    const outside = answerMaps[currentTopic().all].has(answer);
    showFeedback(outside ? 'Ta odpowiedź jest poza zakresem tego testu.' : 'Nie znaleziono takiej nazwy.', 'error', true);
    guessInput.select();
    return;
  }
  const remaining = matches.filter(code => !quiz.codes.includes(code));
  if (remaining.length > 1 && !remaining.includes(quizHint)) {
    showFeedback('Kilka jednostek ma tę nazwę. Wskaż jedną z nich na liście lub dopisz typ albo jednostkę nadrzędną.', 'error', true);
    guessInput.select();
    return;
  }
  const code = remaining.includes(quizHint) ? quizHint : remaining[0] ?? matches[0];
  guessInput.value = '';
  guessInput.focus();
  if (quiz.codes.includes(code)) {
    showFeedback(items[code].name + ' jest już na liście.', '', true);
    return;
  }
  quiz.codes.push(code);
  if (quizHint === code) quizHint = null;
  if (quiz.codes.length === maps[activeRegion].quizCodes.length) {
    finishQuiz();
  } else {
    showFeedback(items[code].name + ' — poprawna odpowiedź!', 'good', true);
    saveState();
    renderQuiz();
  }
});

pause.addEventListener('click', () => {
  if (runningSince === null) runningSince = Date.now();
  else stopTimer();
  saveState();
  renderQuiz();
  showQuizStatus();
});
reset.addEventListener('click', () => {
  runningSince = null;
  quiz = freshQuiz();
  renderedList = null;
  quizHint = null;
  attempts[activeRegion] = quiz;
  guessInput.value = '';
  saveState();
  renderQuiz();
  showQuizStatus();
});
finish.addEventListener('click', finishQuiz);

function renderLegend() {
  const legend = elements('map-legend');
  legend.classList.toggle('is-test', mode === 'test');
  const topic = currentTopic();
  legend.lastElementChild.textContent = mode === 'test' ? topic.guessed : topic.selected;
}

function changeRegion(region, persist = true) {
  stopTimer();
  activeRegion = region;
  quizHint = null;
  quiz = attempts[region];
  regionView.value = region;
  closeMapItem();
  search.value = '';
  closeSearch();
  guessInput.value = '';
  renderMap();
  listRows.scrollTop = 0;
  renderLegend();
  sizeMap(true);
  renderQuiz();
  showQuizStatus();
  if (persist) saveState();
}

function setMode(nextMode, persist = true) {
  if (mode !== nextMode) {
    stopTimer();
    quizHint = null;
  }
  mode = nextMode;
  const isTest = mode === 'test';
  elements('learn-mode').setAttribute('aria-pressed', String(!isTest));
  elements('test-mode').setAttribute('aria-pressed', String(isTest));
  elements('learn-controls').hidden = isTest;
  elements('test-controls').hidden = !isTest;
  stage.classList.toggle('is-test', isTest);
  renderLegend();
  tooltip.hidden = true;
  closeSearch();
  if (isTest) closeMapItem();
  if (isTest && !maps[activeRegion].quizCodes.length) changeRegion('world', false);
  else {
    renderQuiz();
    showQuizStatus();
  }
  if (persist) saveState();
}
elements('learn-mode').addEventListener('click', () => setMode('learn'));
elements('test-mode').addEventListener('click', () => setMode('test'));
window.addEventListener('pagehide', saveState);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden || runningSince === null) return;
  stopTimer();
  saveState();
  renderQuiz();
  showQuizStatus();
});
setInterval(() => {
  if (runningSince !== null) renderTimer();
}, 300);

const resultsDialog = elements('results-dialog');
const sourcesDialog = elements('sources-dialog');

function resultTime(result) {
  return Number.isFinite(result.elapsedMs) && result.elapsedMs >= 0 ? result.elapsedMs : Infinity;
}

function showResults() {
  const savedResults = new Map([...restoredResults(readState().history), ...history].map(item => [item.id, item]));
  const bestByMap = new Map();
  for (const result of savedResults.values()) {
    const region = result.region || 'world';
    const best = bestByMap.get(region);
    if (!best || result.score > best.score ||
        (result.score === best.score && resultTime(result) < resultTime(best))) {
      bestByMap.set(region, result);
    }
  }

  const table = document.createElement('table');
  table.className = 'results-table';
  const heading = table.createTHead().insertRow();
  for (const label of ['Mapa', 'Najlepszy wynik', 'Czas']) {
    const cell = document.createElement('th');
    cell.scope = 'col';
    cell.textContent = label;
    heading.append(cell);
  }

  for (const group of regionView.querySelectorAll('optgroup')) {
    const options = [...group.children].filter(option => maps[option.value]?.quizCodes.length);
    if (!options.length) continue;
    const body = table.createTBody();
    const category = document.createElement('th');
    category.scope = 'rowgroup';
    category.colSpan = 3;
    category.className = 'results-category';
    category.textContent = group.label;
    body.insertRow().append(category);
    for (const option of options) {
      const row = body.insertRow();
      const label = option.textContent.replace(group.label.split(' · ').at(-1) + ' · ', '');
      const name = document.createElement('th');
      name.scope = 'row';
      name.textContent = label.charAt(0).toLocaleUpperCase('pl') + label.slice(1);
      row.append(name);
      const region = option.value;
      const best = bestByMap.get(region);
      if (!best && attempts[region].started) {
        const status = document.createElement('small');
        status.className = 'results-status';
        status.textContent = 'W trakcie';
        name.append(status);
      }
      row.insertCell().textContent = number.format(best?.score ?? 0) + ' / ' +
        number.format(best?.total ?? maps[region].quizCodes.length);
      const elapsed = best ? resultTime(best) : Infinity;
      row.insertCell().textContent = Number.isFinite(elapsed) ? formatTime(elapsed) : '—';
    }
  }
  elements('results-content').replaceChildren(table);
  resultsDialog.showModal();
}
elements('results-button').addEventListener('click', showResults);
elements('sources-button').addEventListener('click', () => sourcesDialog.showModal());

changeRegion(activeRegion, false);
setMode(mode, false);
new ResizeObserver(() => sizeMap()).observe(stage);
