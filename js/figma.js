/*
 * Wireflow from a Figma prototype: reads the prototype's screens and the connections between them
 * (clicks that navigate to, swap to or open another screen) through the Figma REST API, straight
 * from the browser. The API needs the user's own Figma personal access token (read-only file
 * content); it is kept in this browser only, never in the report or on the server.
 * Depends on templates.js (normalizeUrl) and app.js ($, showToast) at call time.
 */

const FIGMA_API = 'https://api.figma.com/v1';
const FIGMA_TOKEN_KEY = 'birReports.figmaToken';
const FLOW_MAX_SCREENS = 16;
const FLOW_RANGE_MIN = 3; // a flow with at least this many screens can show only some of them
const FLOW_IMAGE_MAX = 1000; // longest side of a stored screen image, in px
const NAVIGATIONS = ['NAVIGATE', 'SWAP', 'OVERLAY'];

const figmaToken = () => {
  try { return localStorage.getItem(FIGMA_TOKEN_KEY) || ''; } catch { return ''; }
};
const setFigmaToken = (token) => {
  try {
    if (token) localStorage.setItem(FIGMA_TOKEN_KEY, token);
    else localStorage.removeItem(FIGMA_TOKEN_KEY);
  } catch { /* storage unavailable: the token lasts until the page is closed */ }
};

// { key, start, page } from a Figma link (proto, design or file; branches use the branch key), or null.
function parseFigmaUrl(raw) {
  let url;
  try { url = new URL(normalizeUrl(raw)); } catch { return null; }
  if (!/(^|\.)figma\.com$/.test(url.hostname)) return null;
  const parts = url.pathname.split('/').filter(Boolean);
  const at = parts.findIndex((p) => ['proto', 'design', 'file'].includes(p));
  if (at < 0 || !parts[at + 1]) return null;
  const branch = parts.indexOf('branch', at);
  const key = branch > at && parts[branch + 1] ? parts[branch + 1] : parts[at + 1];
  const nodeId = (name) => decodeURIComponent(url.searchParams.get(name) || '').replace(/-/g, ':');
  return { key, start: nodeId('starting-point-node-id') || nodeId('node-id'), page: nodeId('page-id') };
}

// The start screen named in a link, if it names one (a link to a whole page or file does not).
const linkStart = (link) => (link.start && link.start !== link.page ? link.start : '');

// Figma's own server errors (5xx) are often momentary: such requests are tried up to 3 times.
async function figmaGet(path, attempt = 1) {
  let response;
  try {
    response = await fetch(`${FIGMA_API}${path}`, { headers: { 'X-Figma-Token': figmaToken() } });
  } catch {
    throw new Error('Could not reach Figma. Check the internet connection.');
  }
  if (response.status >= 500 && attempt < 3) {
    await new Promise((resolve) => { setTimeout(resolve, 2000 * attempt); });
    return figmaGet(path, attempt + 1);
  }
  if (response.status === 403) throw new Error('Figma refused the token: it has expired, is wrong, or cannot open this file.');
  if (response.status === 404) throw new Error('Figma could not find this file. Check the link.');
  if (response.status === 429) throw new Error('Figma is limiting requests. Try again in a minute.');
  if (!response.ok) throw new Error(`Figma error ${response.status}. Try again later.`);
  return response.json();
}

// The prototype flows of a file ({ id, name } of each start screen): those of the page in the link,
// else of every page. Reads only the page list, so nothing is downloaded before a flow is chosen.
async function flowChoices(key, pageId) {
  const { document: doc } = await figmaGet(`/files/${key}?depth=1`);
  const page = doc.children.find((pg) => pg.id === pageId && pg.flowStartingPoints?.length);
  const points = (page ? [page] : doc.children).flatMap((pg) => pg.flowStartingPoints || []);
  if (!points.length) throw new Error('This file has no prototype flow. In Figma, open the prototype of a flow and copy its link.');
  return points.map((fp) => ({ id: fp.nodeId, name: fp.name || 'Flow' }));
}

// Screens a screen leads to (clicks that navigate to, swap to or open another screen),
// from the top of the screen to the bottom, so the diagram keeps that order.
function linksOf(screen) {
  const found = [];
  const walk = (node) => {
    if (node.visible === false) return;
    (node.interactions || []).flatMap((i) => i.actions || [])
      .filter((a) => a?.type === 'NODE' && a.destinationId && NAVIGATIONS.includes(a.navigation))
      .forEach((a) => found.push({ to: a.destinationId, y: node.absoluteBoundingBox?.y ?? 0 }));
    if (node.transitionNodeID) found.push({ to: node.transitionNodeID, y: node.absoluteBoundingBox?.y ?? 0 });
    node.children?.forEach(walk);
  };
  walk(screen);
  return [...new Set(found.sort((a, b) => a.y - b.y).map((f) => f.to))].filter((to) => to !== screen.id);
}

// The flow's device, from the usual width of its frames: phone frames are narrower than 600 px,
// tablet frames narrower than 1100 px, anything wider is web.
function flowDevice(screens) {
  const widths = screens.map((s) => s.w).sort((a, b) => a - b);
  const width = widths[Math.floor(widths.length / 2)];
  if (width < 600) return 'mobile';
  return width < 1100 ? 'tablet' : 'web';
}

// Every screen is shown at one device size (`view`): the top of a long (scrolling) screen is kept,
// a shorter one gets white below. Picked from the screens: the most common size shaped like the
// device's screen, else the first screen's width at the device's usual proportions (DEVICES).
function deviceSize(screens, device) {
  const { ratio, ratios } = DEVICES[device];
  const fitting = screens.filter((s) => s.h / s.w >= ratios[0] && s.h / s.w <= ratios[1]);
  const counts = {};
  fitting.forEach((s) => { const k = `${s.w}x${s.h}`; counts[k] = (counts[k] || 0) + 1; });
  const common = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0];
  if (common) { const [w, h] = common.split('x').map(Number); return { w, h }; }
  const w = screens[0].w;
  return { w, h: Math.round(w * ratio) };
}

// Screen image as a data URL at the device size (WebP when the browser can make it, else JPEG),
// longest side ≤ FLOW_IMAGE_MAX.
async function storedImage(src, view) {
  const img = await new Promise((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not load a screen image from Figma.'));
    el.src = src;
  });
  const scale = Math.min(1, FLOW_IMAGE_MAX / Math.max(view.w, view.h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(view.w * scale);
  canvas.height = Math.round(view.h * scale);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // Fit to the device width, from the top; whatever is below the device height is cut off.
  ctx.drawImage(img, 0, 0, canvas.width, (img.naturalHeight * canvas.width) / img.naturalWidth);
  const webp = canvas.toDataURL('image/webp', 0.85);
  return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', 0.88);
}

// Outlines (id and box) of the screens on a page: its frames, also inside sections. Null when the
// link names no page or the page can't be read (parts of screens then count as screens).
async function screenOutlines(key, pageId) {
  if (!pageId) return null;
  try {
    const { nodes } = await figmaGet(`/files/${key}/nodes?ids=${encodeURIComponent(pageId)}&depth=3`);
    const list = [];
    const collect = (node) => node.children?.forEach((child) => {
      if (child.type === 'SECTION') collect(child);
      else if (child.absoluteBoundingBox) list.push({ id: child.id, box: child.absoluteBoundingBox });
    });
    collect(nodes[pageId]?.document || {});
    return list;
  } catch {
    return null;
  }
}

// The screen whose outline holds the middle of `box`.
const screenAround = (screens, box) => {
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  return screens.find(({ box: b }) => x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height);
};

// Reads the prototype and returns the new field value. Arrow labels written before are kept.
// Only the flow's own screens are downloaded, one step away from the start at a time, so even
// very large Figma files are quick. onStep(text) reports progress.
// `startId`: the start screen of the flow chosen in the file.
async function buildFlow(url, previous = {}, onStep = () => {}, startId = '') {
  const link = parseFigmaUrl(url);
  if (!link) throw new Error('This is not a Figma link.');
  let start = startId || linkStart(link);
  if (!start) throw new Error('Choose the flow to draw.');
  const builtStart = start;

  // The page's screens (frames on the page or in its sections), only their outlines: a click can
  // lead to a part of a screen (e.g. a card inside it), which then counts as that screen.
  const outlines = screenOutlines(link.key, link.page);

  const all = {};
  const alias = {}; // part of a screen -> the screen
  const depth = { [start]: 0 };
  const order = [];
  let more = false;
  const add = (to, from) => {
    if (to in depth) return;
    if (Object.keys(depth).filter((id) => !alias[id]).length >= FLOW_MAX_SCREENS) { more = true; return; }
    depth[to] = from === undefined ? 0 : depth[from] + 1;
    return to;
  };
  for (let level = [start]; level.length;) {
    onStep(`Reading screens: ${order.length + level.length} found`);
    const [{ nodes }, screensOnPage] = await Promise.all([
      figmaGet(`/files/${link.key}/nodes?ids=${level.map(encodeURIComponent).join(',')}`),
      outlines,
    ]);
    const next = [];
    const owners = [];
    level.forEach((id) => {
      const node = nodes[id]?.document;
      const box = node?.absoluteBoundingBox;
      if (!node || node.type === 'CANVAS' || !box?.width || !box?.height) return;
      const owner = screensOnPage && !screensOnPage.some((sc) => sc.id === id) && screenAround(screensOnPage, box);
      if (owner) {
        alias[id] = owner.id;
        if (!(owner.id in depth)) { depth[owner.id] = depth[id]; owners.push(owner.id); }
        return;
      }
      all[id] = { id, name: node.name, w: box.width, h: box.height, links: linksOf(node) };
      order.push(id);
      all[id].links.forEach((to) => { if (add(to, id)) next.push(to); });
    });
    // Screens found through one of their parts are read in the same round, at the same distance.
    level = owners.concat(next);
  }
  const screenOf = (id) => alias[id] || id;
  start = screenOf(start);
  if (!all[start]) throw new Error('The start screen of the flow was not found. Copy the prototype link again.');
  order.forEach((id) => { all[id].links = [...new Set(all[id].links.map(screenOf))].filter((to) => to !== id); });

  // Only forward connections (to a later column): a "back" button would point backwards.
  const labels = Object.fromEntries((previous.edges || []).map((e) => [`${e.from}>${e.to}`, e.label]));
  const edges = order.flatMap((from) => all[from].links
    .filter((to) => all[to] && depth[to] > depth[from])
    .map((to) => ({ from, to, label: labels[`${from}>${to}`] || '' })));

  onStep(`Figma is drawing ${order.length} screen${order.length === 1 ? '' : 's'}`);
  const { images, err } = await figmaGet(`/images/${link.key}?ids=${order.map(encodeURIComponent).join(',')}&format=png&scale=1&use_absolute_bounds=true`); // exactly the frame: nothing that sticks out of it
  if (err) throw new Error(`Figma could not draw the screens: ${err}`);
  const device = flowDevice(order.map((id) => all[id]));
  const view = deviceSize(order.map((id) => all[id]), device);
  let loaded = 0;
  onStep(`Loading screen images: 0 of ${order.length}`);
  const screens = await Promise.all(order.map(async (id) => {
    if (!images[id]) throw new Error(`Figma could not draw the screen “${all[id].name}”.`);
    const image = await storedImage(images[id], view);
    loaded += 1;
    onStep(`Loading screen images: ${loaded} of ${order.length}`);
    return { id, name: all[id].name, w: view.w, h: view.h, image };
  }));
  return { url, builtFrom: url, builtStart, start, device, screens, edges, more };
}

/* ---------- Editor input ---------- */

// Builds in progress, by flow: { step, started, key, start }. Kept outside the form, so leaving the
// page and coming back still shows the build (and the same flow is never built twice at once).
const activeBuilds = new Map();
// The last build error of a flow, shown until its link changes or it is built again.
const buildErrors = new WeakMap();

const formatBuilt = (flow) => `${DEVICES[deviceOf(flow)].label} · ${flow.screens.length} screen${flow.screens.length === 1 ? '' : 's'}, ${flow.edges.length} arrow${flow.edges.length === 1 ? '' : 's'}`;
const emptyFlow = () => ({ url: '', builtFrom: '', start: '', screens: [], edges: [] });

// One block per flow and "+ Add flow". The Figma token is shared by all flows, so it gets a field of
// its own above them: returned as `tokenField` on the element (app.js places it).
// onChange(flows, structural): structural rebuilds the form. current() returns the field's value now
// (a build finishes later, when the form may have changed).
function createPrototypeInput(field, flows, onChange, current) {
  const el = document.createElement('div');
  el.className = 'proto';
  el.tokenField = createTokenField(() => {
    onChange(flows, true);
    // Build the flows whose link was pasted before the token.
    $$('#editor .proto-flow').forEach((block) => block.dispatchEvent(new Event('build-if-needed')));
  });

  const blocks = flows.map((flow, i) => createFlowBlock(field, flow, i, flows, onChange, current));
  el.append(...blocks);
  // Flows are reordered by dragging their grip; the slides follow the same order.
  enableDragReorder(blocks, (from, to) => { moveItem(flows, from, to); onChange(flows, true); });

  if (flows.length < field.max) {
    el.insertAdjacentHTML('beforeend', '<button type="button" class="add-link proto-add">+ Add flow</button>');
    $('.proto-add', el).addEventListener('click', () => {
      onChange([...flows, emptyFlow()], true);
      $$('#editor .proto-url').at(-1)?.focus();
    });
  } else {
    el.insertAdjacentHTML('beforeend', `<div class="limit-note">Limit reached: ${field.max} flows</div>`);
  }
  return el;
}

// "Figma access token": an input until a token is saved, then a short note with a Change button.
function createTokenField(onSaved) {
  const el = document.createElement('div');
  el.className = 'field';
  el.innerHTML = `<div class="field-head"><label>Figma access token</label></div>${figmaToken() ? `
    <div class="proto-token-saved">
      <span>Saved in this browser, used for every flow.</span>
      <button type="button" class="link-btn">Change</button>
    </div>` : `
    <div class="proto-token">
      <p>Birreports reads the prototypes with your Figma access token. It is entered once, used for every flow and kept only in this browser.</p>
      <div class="proto-token-row">
        <input type="password" placeholder="Paste the token" autocomplete="off">
        <button type="button" class="btn">Save</button>
      </div>
    </div>`}`;
  const input = $('input', el);
  const save = () => {
    if (!input.value.trim()) return;
    setFigmaToken(input.value.trim());
    onSaved();
  };
  $('.proto-token .btn', el)?.addEventListener('click', save);
  input?.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
  $('.proto-token-saved .link-btn', el)?.addEventListener('click', () => {
    setFigmaToken('');
    onSaved();
    $('#editor .proto-token input')?.focus();
  });
  return el;
}

function createFlowBlock(field, flow, index, flows, onChange, current) {
  const el = document.createElement('div');
  el.className = 'proto-flow';
  const names = Object.fromEntries(flow.screens.map((s) => [s.id, s.name]));
  const range = flowRange(flow);
  const shown = new Set(flow.screens.slice(range.from - 1, range.to).map((s) => s.id));
  // Arrow labels only for the arrows drawn (both screens shown); `i` keeps the index in flow.edges.
  const edgesShown = flow.edges.map((e, i) => ({ ...e, i })).filter((e) => shown.has(e.from) && shown.has(e.to));
  const screenOptions = (selected) => flow.screens.map((sc, i) => `
    <option value="${i + 1}"${i + 1 === selected ? ' selected' : ''}>${i + 1} · ${escapeHtml(sc.name)}</option>`).join('');
  el.innerHTML = `
    <div class="proto-flow-head">
      <span class="proto-flow-title">
        ${flows.length > 1 ? `<span class="list-handle" title="Drag to reorder">${ICONS.grip}</span>` : ''}
        Flow ${index + 1} · slide ${index + 1} of ${flows.length}
      </span>
      ${flows.length > 1 ? `<button type="button" class="icon-btn proto-remove" title="Remove flow">${ICONS.trash}</button>` : ''}
    </div>
    <input class="proto-url" placeholder="https://www.figma.com/proto/..." inputmode="url">
    ${flow.choices?.length > 1 && flow.choicesFor === flow.url ? `
      <label class="proto-choose">
        <span>This file has ${flow.choices.length} flows. Which one should be drawn?</span>
        <select class="proto-choice">
          <option value="">Choose a flow</option>
          ${flow.choices.map((c) => `<option value="${escapeHtml(c.id)}"${c.id === flow.pick ? ' selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}
        </select>
      </label>` : ''}
    <div class="proto-status">
      <span class="txt"></span>
      <button type="button" class="btn secondary proto-build">${flow.screens.length ? 'Rebuild' : 'Build wireflow'}</button>
    </div>
    ${flow.screens.length >= FLOW_RANGE_MIN ? `
      <div class="proto-range">
        <div class="proto-edges-head">Screens shown <span>${range.from === 1 && range.to === range.count ? `all ${range.count}` : `${range.to - range.from + 1} of ${range.count}`}</span></div>
        <div class="proto-range-row">
          <select class="proto-from" aria-label="First screen shown">${screenOptions(range.from)}</select>
          <span>to</span>
          <select class="proto-to" aria-label="Last screen shown">${screenOptions(range.to)}</select>
        </div>
      </div>` : ''}
    ${edgesShown.length ? `
      <div class="proto-edges">
        <div class="proto-edges-head">Arrow labels <span>optional</span></div>
        ${edgesShown.map((e) => `
          <label class="proto-edge">
            <span>${escapeHtml(names[e.from] || '?')} → ${escapeHtml(names[e.to] || '?')}</span>
            <input maxlength="${field.labelMax}" placeholder="Label, for example, Verified">
          </label>`).join('')}
      </div>` : ''}`;

  const urlInput = $('.proto-url', el);
  urlInput.value = flow.url;
  const status = $('.proto-status .txt', el);
  const buildBtn = $('.proto-build', el);
  const setStatus = (text) => { if (status) status.textContent = text; };
  const setError = (text) => { setStatus(text); status?.classList.add('error'); };
  const idle = () => {
    status?.classList.remove('error');
    if (buildErrors.has(flow)) return setError(buildErrors.get(flow));
    if (!flow.url.trim()) return setStatus('Paste the prototype link above.');
    if (flow.choices?.length > 1 && flow.choicesFor === flow.url && !flow.pick) return setStatus('Choose the flow to draw, then build it.');
    if (!flow.screens.length) return setStatus('Not built yet.');
    if (flow.builtFrom !== flow.url) return setStatus('The link changed: rebuild the wireflow.');
    return setStatus(`${formatBuilt(flow)}${flow.more ? ` (first ${FLOW_MAX_SCREENS} screens)` : ''}`);
  };
  idle();

  // While this flow is being built: the spinner, the step and the seconds, read from activeBuilds.
  const watchBuild = () => {
    if (!activeBuilds.has(flow)) return;
    buildBtn.disabled = true;
    el.classList.add('busy');
    let shown = false;
    const tick = () => {
      const entry = activeBuilds.get(flow);
      shown ||= el.isConnected;
      if (!entry || (shown && !el.isConnected)) { clearInterval(timer); return; } // done, or the form was redrawn
      setStatus(`${entry.step}… ${Math.round((Date.now() - entry.started) / 1000)} s`);
    };
    const timer = setInterval(tick, 1000);
    tick();
  };
  watchBuild();

  // Works out which flow to draw before anything is downloaded: the screen in the link, the only
  // flow of the file, or the one chosen in the picker. A flow that is already on the page is not
  // built twice.
  const prepare = async () => {
    if (activeBuilds.has(flow)) return;
    const link = parseFigmaUrl(flow.url);
    if (!link) return setError(flow.url.trim() ? 'This is not a Figma link. Copy the prototype link from Figma.' : 'Paste the prototype link above.');
    if (!figmaToken()) {
      setError('Save your Figma access token above first: the wireflow is read from Figma with it.');
      $('#editor .proto-token input')?.focus();
      return;
    }
    let start = linkStart(link);
    if (!start) {
      if (flow.choicesFor !== flow.url) {
        setStatus('Reading the flows in the file…');
        try {
          flow.choices = await flowChoices(link.key, link.page);
          flow.choicesFor = flow.url;
          flow.pick = '';
        } catch (e) {
          return setError(e.message);
        }
        if (!current().includes(flow)) return;
        if (flow.choices.length > 1) { onChange(current(), true); return; } // the redrawn block shows the picker
      }
      start = flow.choices.length === 1 ? flow.choices[0].id : flow.pick;
      if (!start) return setError('Choose the flow to draw first.');
    }
    const twin = current().findIndex((f) => f !== flow && f.builtFrom && parseFigmaUrl(f.url)?.key === link.key && f.builtStart === start);
    if (twin >= 0) return setError(`This flow is already on the page as Flow ${twin + 1}.`);
    const twinBuilding = current().findIndex((f) => f !== flow && activeBuilds.get(f)?.key === link.key && activeBuilds.get(f)?.start === start);
    if (twinBuilding >= 0) return setError(`This flow is being built as Flow ${twinBuilding + 1}.`);
    build(start, link.key);
  };
  const build = async (startId, key) => {
    if (activeBuilds.has(flow)) return;
    const entry = { step: 'Connecting to Figma', started: Date.now(), key, start: startId };
    activeBuilds.set(flow, entry);
    buildErrors.delete(flow);
    watchBuild();
    try {
      const built = await buildFlow(flow.url, flow, (text) => { entry.step = text; }, startId);
      if (!current().includes(flow)) return; // the flow was removed meanwhile
      // A link changed while building stays: the wireflow is from the old link, so it asks to rebuild.
      const urlNow = flow.url;
      Object.assign(flow, built, { url: urlNow });
      activeBuilds.delete(flow);
      onChange(current(), true);
      showToast(`Wireflow built: ${formatBuilt(built)}`);
    } catch (e) {
      console.error(e);
      activeBuilds.delete(flow);
      buildErrors.set(flow, e.message);
      if (current().includes(flow)) onChange(current(), true); // the form shows the error (also if it was redrawn)
      if (/token/.test(e.message)) showToast(e.message, 5000);
    } finally {
      activeBuilds.delete(flow);
    }
  };
  const needsBuild = () => parseFigmaUrl(flow.url) && flow.url !== flow.builtFrom;

  urlInput.addEventListener('input', () => { flow.url = urlInput.value; buildErrors.delete(flow); onChange(flows); idle(); });
  urlInput.addEventListener('change', () => {
    const normalized = normalizeUrl(urlInput.value);
    if (normalized && normalized !== urlInput.value) { urlInput.value = flow.url = normalized; onChange(flows); }
    if (needsBuild() && figmaToken()) prepare();
  });
  el.addEventListener('build-if-needed', () => { if (needsBuild()) prepare(); });
  buildBtn.addEventListener('click', prepare);
  $('.proto-choice', el)?.addEventListener('change', (e) => {
    flow.pick = e.target.value;
    onChange(flows);
    idle();
    if (flow.pick) prepare();
  });
  $('.proto-remove', el)?.addEventListener('click', () => onChange(flows.filter((f) => f !== flow), true));

  $$('.proto-edge input', el).forEach((input, n) => {
    const edge = flow.edges[edgesShown[n].i];
    input.value = edge.label;
    input.addEventListener('input', () => { edge.label = input.value; onChange(flows); });
  });

  // Screen range: picking a first screen after the last one (or the reverse) moves the other along.
  const fromSelect = $('.proto-from', el);
  const toSelect = $('.proto-to', el);
  const setRange = (from, to) => {
    flow.range = from === 1 && to === flow.screens.length ? null : { from, to };
    onChange(flows, true);
  };
  fromSelect?.addEventListener('change', () => {
    const from = Number(fromSelect.value);
    setRange(from, Math.max(from, Number(toSelect.value)));
  });
  toSelect?.addEventListener('change', () => {
    const to = Number(toSelect.value);
    setRange(Math.min(to, Number(fromSelect.value)), to);
  });
  return el;
}
