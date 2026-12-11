/*
 * Wireflow from a Figma prototype. The flow is exported in Figma with the Birreports Wireflow plugin
 * (figma-plugin/) as a .birflow file: its screens (images) and the clicks that lead from one screen
 * to another. Here the file is uploaded and turned into the wireflow. No Figma token and no Figma
 * API requests: the plugin works inside Figma and the images never leave the computer.
 * Depends on templates.js (normalizeUrl, DEVICES) and app.js ($, showToast) at call time.
 */

const FLOW_MAX_SCREENS = 16;
const FLOW_RANGE_MIN = 3; // a flow with at least this many screens can show only some of them
const FLOW_IMAGE_MAX = 1000; // longest side of a stored screen image, in px
const FLOW_PLUGIN_ZIP = 'figma-plugin/birreports-wireflow.zip';

// A Figma access token saved by an earlier version (flows were read through the Figma API) is no
// longer needed: it is removed from this browser.
try { localStorage.removeItem('birReports.figmaToken'); } catch { /* storage unavailable */ }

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
    el.onerror = () => reject(new FlowFileError('A screen image in the file could not be read. Export the flow again.'));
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


// A problem with the uploaded file itself, shown to the user as it is (other errors are bugs).
class FlowFileError extends Error {}
const NOT_A_FLOW_FILE = 'This is not a .birflow file. Export the flow with the Birreports Wireflow plugin in Figma.';

// The contents of a .birflow file from the Birreports Wireflow Figma plugin (figma-plugin/), checked.
// `source` names the flow (Figma file and start screen), so the same flow is not added twice.
async function readFlowFile(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { throw new FlowFileError(NOT_A_FLOW_FILE); }
  const size = (n) => typeof n === 'number' && Number.isFinite(n) && n > 0;
  const ok = data && data.format === 'birflow' && Array.isArray(data.screens) && data.screens.length && Array.isArray(data.edges)
    && data.screens.every((s) => s && s.id && size(s.w) && size(s.h) && /^data:image\//.test(s.image || ''));
  if (!ok) throw new FlowFileError(NOT_A_FLOW_FILE);
  const start = String(data.start || data.screens[0].id);
  const fileId = parseFigmaUrl(data.url)?.key || String(data.fileName || '');
  return { data, start, source: fileId ? `${fileId}|${start}` : '' };
}

// The flow of a checked .birflow file, as the field stores it. Arrow labels written before for the
// same arrows are kept. Only arrows that can be drawn are kept: each pair once, never to itself.
async function flowFromFile({ data, start, source }, fileName, previous = {}, onStep = () => {}) {
  const seen = new Set();
  const screensIn = data.screens.slice(0, FLOW_MAX_SCREENS)
    .map((s) => ({ id: String(s.id), name: String(s.name || 'Screen'), w: s.w, h: s.h, image: s.image }))
    .filter((s) => !seen.has(s.id) && seen.add(s.id));
  const device = flowDevice(screensIn);
  const view = deviceSize(screensIn, device);
  const labels = Object.fromEntries((previous.edges || []).map((e) => [`${e.from}>${e.to}`, e.label]));
  const pairs = new Set();
  const edges = data.edges
    .filter((e) => e && seen.has(String(e.from)) && seen.has(String(e.to)) && String(e.from) !== String(e.to))
    .map((e) => ({ from: String(e.from), to: String(e.to) }))
    .filter((e) => !pairs.has(`${e.from}>${e.to}`) && pairs.add(`${e.from}>${e.to}`))
    .map((e) => ({ ...e, label: labels[`${e.from}>${e.to}`] || '' }));
  onStep(`Loading screen images: 0 of ${screensIn.length}`);
  const screens = [];
  for (const s of screensIn) { // one at a time: the images are large
    // eslint-disable-next-line no-await-in-loop
    screens.push({ id: s.id, name: s.name, w: view.w, h: view.h, image: await storedImage(s.image, view) });
    onStep(`Loading screen images: ${screens.length} of ${screensIn.length}`);
  }
  return {
    source, builtStart: start, start: seen.has(start) ? start : screens[0].id, device, screens, edges,
    more: Boolean(data.more) || data.screens.length > FLOW_MAX_SCREENS, imported: fileName,
  };
}

/* ---------- Editor input ---------- */

// Uploads in progress, by flow: { step, started }. Kept outside the form, so leaving the page and
// coming back still shows the progress.
const activeBuilds = new Map();
// The last upload error of a flow ({ message } or { twin }: the flow it duplicates), shown until
// another file is uploaded. A duplicate's message names the twin's place now, and goes with it.
const buildErrors = new WeakMap();
const duplicateMessage = (twin, flows) => `This flow is already on the page as Flow ${flows.indexOf(twin) + 1}.`;

const formatBuilt = (flow) => `${DEVICES[deviceOf(flow)].label} · ${flow.screens.length} screen${flow.screens.length === 1 ? '' : 's'}, ${flow.edges.length} arrow${flow.edges.length === 1 ? '' : 's'}`;
const emptyFlow = () => ({ start: '', screens: [], edges: [] });

// One block per flow and "+ Add flow".
// onChange(flows, structural): structural rebuilds the form. current() returns the field's value now
// (an upload finishes later, when the form may have changed).
function createPrototypeInput(field, flows, onChange, current) {
  const el = document.createElement('div');
  el.className = 'proto';
  el.insertAdjacentHTML('beforeend', `
    <p class="proto-help">In Figma, export each flow with the <a href="${FLOW_PLUGIN_ZIP}" download>Birreports Wireflow plugin</a>, then upload its .birflow file here.</p>`);

  const blocks = flows.map((flow, i) => createFlowBlock(field, flow, i, flows, onChange, current));
  el.append(...blocks);
  // Flows are reordered by dragging their grip; the slides follow the same order.
  enableDragReorder(blocks, (from, to) => { moveItem(flows, from, to); onChange(flows, true); });

  if (flows.length < field.max) {
    el.insertAdjacentHTML('beforeend', '<button type="button" class="add-link proto-add">+ Add flow</button>');
    $('.proto-add', el).addEventListener('click', () => onChange([...flows, emptyFlow()], true));
  } else {
    el.insertAdjacentHTML('beforeend', `<div class="limit-note">Limit reached: ${field.max} flows</div>`);
  }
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
    <div class="proto-status">
      <span class="txt"></span>
      <button type="button" class="btn secondary proto-file">${flow.screens.length ? 'Replace file' : 'Upload .birflow'}</button>
      <input type="file" accept=".birflow,application/json" hidden>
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

  const status = $('.proto-status .txt', el);
  const fileBtn = $('.proto-file', el);
  const fileInput = $('.proto-status input', el);
  const setStatus = (text) => { status.textContent = text; };
  const setError = (text) => { setStatus(text); status.classList.add('error'); };
  const idle = () => {
    status.classList.remove('error');
    const error = buildErrors.get(flow);
    if (error?.twin && !current().includes(error.twin)) buildErrors.delete(flow); // the twin was removed
    else if (error) return setError(error.twin ? duplicateMessage(error.twin, current()) : error.message);
    if (!flow.screens.length) return setStatus('No flow uploaded yet.');
    return setStatus(`${formatBuilt(flow)}${flow.more ? ` (first ${FLOW_MAX_SCREENS} screens)` : ''}${flow.imported ? ` · ${flow.imported}` : ''}`);
  };
  idle();

  // While the file is being read: the spinner, the step and the seconds, read from activeBuilds.
  const watchBuild = () => {
    if (!activeBuilds.has(flow)) return;
    fileBtn.disabled = true;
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

  // The uploaded .birflow file replaces the flow; arrow labels of the same arrows are kept.
  fileBtn.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (!file || activeBuilds.has(flow)) return;
    const entry = { step: 'Reading the file', started: Date.now() };
    activeBuilds.set(flow, entry);
    buildErrors.delete(flow);
    watchBuild();
    try {
      const read = await readFlowFile(file);
      const twin = read.source && current().find((f) => f !== flow && f.source === read.source);
      if (twin) { buildErrors.set(flow, { twin }); return; }
      const built = await flowFromFile(read, file.name, flow, (text) => { entry.step = text; });
      if (!current().includes(flow)) return; // the flow was removed meanwhile
      // The screen range stays as far as the new flow has the screens.
      const n = built.screens.length;
      const keep = flow.range && { from: Math.min(flow.range.from, n), to: Math.min(flow.range.to, n) };
      ['choices', 'choicesFor', 'pick', 'builtFrom'].forEach((k) => delete flow[k]);
      Object.assign(flow, built, { range: keep && !(keep.from === 1 && keep.to === n) ? keep : null });
      showToast(`Wireflow uploaded: ${formatBuilt(built)}`);
    } catch (e) {
      if (!(e instanceof FlowFileError)) console.error(e); // a bug: the user gets a plain message
      buildErrors.set(flow, { message: e instanceof FlowFileError ? e.message : 'This file could not be read. Export the flow again with the Birreports Wireflow plugin.' });
    } finally {
      activeBuilds.delete(flow);
      if (current().includes(flow)) onChange(current(), true); // the form shows the result (also if it was redrawn)
    }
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
