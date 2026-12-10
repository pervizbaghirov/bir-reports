/* Editor app: page list, form, live preview, zoom and PDF export. Depends on templates.js. */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const ICONS = {
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>',
  copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>',
  lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
  eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  eyeOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.6 5.1A10.4 10.4 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-2.2 3.2M6.6 6.6C3.7 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2M2 2l20 20"/></svg>',
  grip: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>',
  alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5h.01"/></svg>',
  list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 6h12M9 12h12M9 18h12"/><circle cx="4" cy="6" r="1" fill="currentColor"/><circle cx="4" cy="12" r="1" fill="currentColor"/><circle cx="4" cy="18" r="1" fill="currentColor"/></svg>',
  panel: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/></svg>',
  expand: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>',
  collapse: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/></svg>',
  image: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/></svg>',
};

const TEMPLATE_BY_ID = Object.fromEntries(TEMPLATES.map((t) => [t.id, t]));
const ZOOM = { min: 0.15, max: 1, initial: 0.4 };
const STORAGE_KEY = 'birReports.v3';

/* ---------- State ---------- */

const uid = () => Math.random().toString(36).slice(2, 9);
const newPage = (template) => ({
  id: uid(),
  tpl: template.id,
  data: Object.fromEntries(template.fields.map((f) => [f.key, structuredClone(f.default ?? '')])),
});

// Protected pages cannot be added, duplicated or moved, and deleting one notifies the manager;
// permanent ones (Cover, Thank You) cannot be deleted at all.
// Pinned pages are optional (added and deleted freely, at most once) but always sit right after
// the protected block, whenever they were added. Linked pages are generated from another page
// (see `linkedTo` in templates.js). Tail pages (`fromEnd`) keep a fixed place counted from the end
// of the deck. None of them can be dragged.
const isProtected = (page) => !!TEMPLATE_BY_ID[page.tpl].protected;
const isPermanent = (page) => !!TEMPLATE_BY_ID[page.tpl].permanent;
const isPinned = (page) => !!TEMPLATE_BY_ID[page.tpl].pinned;
const isLinked = (page) => !!TEMPLATE_BY_ID[page.tpl].linkedTo;
const isTail = (page) => !!TEMPLATE_BY_ID[page.tpl].fromEnd;
const isTopBlock = (page) => (isProtected(page) || isPinned(page)) && !isTail(page);
const isFixed = (page) => isProtected(page) || isPinned(page) || isLinked(page);
const BASE_TEMPLATES = TEMPLATES.filter((t) => t.base);
// Closest to the end first, so each later one is counted including those already placed.
const TAIL_TEMPLATES = TEMPLATES.filter((t) => t.fromEnd).sort((a, b) => a.fromEnd - b.fromEnd);

const sourcePage = (page, pages = state.pages) => pages.find((p) => p.tpl === TEMPLATE_BY_ID[page.tpl].linkedTo);
// A linked page shows its source page's data; every other page its own.
const pageData = (page, pages = state.pages) => (isLinked(page) ? sourcePage(page, pages).data : page.data);

// Keeps the fixed order whatever was added or deleted: the protected pages in TEMPLATES order, then
// pinned pages, then the optional pages as the user arranged them, then the tail pages at their
// place from the end (never inside the top block). Linked pages come and go with their source page.
function arrangePages() {
  const rank = (page) => (isPinned(page) ? TEMPLATES.length : 0) + TEMPLATES.indexOf(TEMPLATE_BY_ID[page.tpl]);
  const top = state.pages.filter(isTopBlock).sort((a, b) => rank(a) - rank(b));
  const pages = [...top, ...state.pages.filter((p) => !isTopBlock(p) && !isTail(p))];

  // The tail pages that exist close the deck in their `fromEnd` order, so a deleted one (e.g. Summary)
  // leaves no gap that added pages could fall into.
  const tail = [];
  TAIL_TEMPLATES.forEach((t) => {
    let page = state.pages.find((p) => p.tpl === t.id);
    if (t.linkedTo) {
      if (!pages.some((p) => p.tpl === t.linkedTo)) return;
      page ??= newPage(t);
    }
    if (page) tail.unshift(page);
  });
  state.pages = [...pages, ...tail];
}

const state = {
  reportName: '',
  zoom: ZOOM.initial,
  pages: [],
  selected: null,
  knownBase: [], // base designs already added once; a deleted one is not brought back
  navCollapsed: false, // page list shrunk to page numbers
  uploads: [], // uploaded screenshots in the screen list (see screenLibrary)
};

try {
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
  if (saved.knownProtected) { saved.knownBase = saved.knownProtected; delete saved.knownProtected; }
  Object.assign(state, saved);
} catch { /* first visit or storage unavailable */ }
state.pages = state.pages.filter((p) => TEMPLATE_BY_ID[p.tpl]);
// List items saved before their field had statuses were plain text.
state.pages.forEach((page) => TEMPLATE_BY_ID[page.tpl].fields.forEach((f) => {
  if (f.type !== 'list' || !f.statuses) return;
  page.data[f.key] = page.data[f.key].map((item) => (typeof item === 'string' ? { text: item, status: '' } : item));
}));
// Wireflow once had a links field with preset titles and an uploaded image. Now the Figma links are
// flows of their own (each flow's diagram is built from its link) and the other links start empty.
const OLD_LINK_TITLES = ['Useberry prototype link', 'Figma link (Verified)', 'Figma link (Unverified)'];
state.pages.filter((p) => p.tpl === 'wireflow').forEach((page) => {
  const { data } = page;
  if (data.prototype) { data.flows = [data.prototype]; delete data.prototype; } // one flow, while in testing
  if (data.flows) return;
  const links = (data.links || []).filter((link) => link.url.trim() || (link.title.trim() && !OLD_LINK_TITLES.includes(link.title)));
  const figma = links.find((link) => parseFigmaUrl(link.url));
  data.flows = [{ ...structuredClone(TEMPLATE_BY_ID.wireflow.fields[0].default[0]), url: figma?.url || '' }];
  data.links = links.filter((link) => link !== figma).slice(0, 3);
  delete data.image;
  delete data.imageFit;
});
// Grouped bars once kept a group's values by the series' position (v0, v1, …); they are now kept by
// the series' id (v_<id>), so removing or moving a series keeps every value with its own series.
state.pages.filter((p) => p.tpl === 'chartGroupedBars').forEach(({ data }) => {
  (data.series || []).forEach((series, k) => {
    if (series.id) return;
    series.id = uid();
    (data.categories || []).forEach((group) => {
      if (`v${k}` in group) group[`v_${series.id}`] = group[`v${k}`];
    });
  });
  (data.categories || []).forEach((group) => Object.keys(group).filter((key) => /^v\d+$/.test(key)).forEach((key) => delete group[key]));
});

// Detailed Information (both types) once had an uploaded image; it now shows screens from the screen
// list. An old image is kept in the list (not chosen: it was made for the whole slot).
state.pages.filter((p) => ['detailedInfo1', 'detailedInfo2'].includes(p.tpl)).forEach((page) => {
  const { data } = page;
  const [w, h] = page.tpl === 'detailedInfo1' ? [901, 881] : [1820, 926];
  if (data.image) state.uploads.push({ id: `up-${uid()}`, name: 'Uploaded image', image: data.image, w, h, device: 'web' });
  if ('imageVisible' in data) data.screensVisible = data.imageVisible;
  data.screens ??= [];
  data.legend ??= true; // Type 1 got a legend field later; it was always shown before
  delete data.image;
  delete data.imageFit;
  delete data.imageVisible;
});

// Newly released base designs join the deck at their place in the base order.
BASE_TEMPLATES.forEach((t, i) => {
  if (state.knownBase.includes(t.id)) return;
  if (!state.pages.some((p) => p.tpl === t.id)) state.pages.splice(i, 0, newPage(t));
  state.knownBase.push(t.id);
});
arrangePages();
state.selected ??= state.pages[0]?.id;

let saveTimer;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(persist, 300);
}

/* Images (screens, screenshots) are kept in the browser's IndexedDB, which holds hundreds of MB;
   localStorage (about 5 MB) keeps the rest of the report with a short reference in each image's
   place ("birimg:…"). In memory the report always has the images themselves, so nothing else
   needs to know. Without IndexedDB, images stay in localStorage as before. */
const IMAGE_REF = /^birimg:[a-z0-9]+$/;
const IMAGE_MIN_LENGTH = 2000; // smaller data URLs (e.g. icons) stay inline
const imageRefs = new Map(); // image data URL -> its reference, once it is in IndexedDB
let imageStoreOk = typeof indexedDB !== 'undefined';
let imageDbOpening;

function imageDb() {
  imageDbOpening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('birReports', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('images');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return imageDbOpening;
}

// Runs fn(store) in one transaction; resolves with what fn returns (a request's result, if a request).
async function imageTx(mode, fn) {
  const db = await imageDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('images', mode);
    const out = fn(tx.objectStore('images'));
    tx.oncomplete = () => resolve(out instanceof IDBRequest ? out.result : out);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

// Every string in the report, replaced by replace(value) where it returns something else.
function mapStrings(value, replace) {
  if (typeof value === 'string') return replace(value);
  if (Array.isArray(value)) return value.map((v) => mapStrings(v, replace));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, mapStrings(v, replace)]));
  return value;
}

let persisting = Promise.resolve();
function persist() {
  persisting = persisting.then(async () => {
    const fresh = [];
    const serialize = () => JSON.stringify(state, (key, value) => {
      if (!imageStoreOk || typeof value !== 'string' || value.length < IMAGE_MIN_LENGTH || !value.startsWith('data:image/')) return value;
      let ref = imageRefs.get(value);
      if (!ref) {
        ref = `birimg:${uid()}${uid()}`;
        imageRefs.set(value, ref);
        fresh.push([ref, value]);
      }
      return ref;
    });
    let json = serialize();
    if (fresh.length) {
      try {
        await imageTx('readwrite', (store) => fresh.forEach(([ref, image]) => store.put(image, ref)));
      } catch (e) {
        console.warn('Images could not be stored in IndexedDB; keeping them in localStorage', e);
        imageStoreOk = false;
        fresh.forEach(([, image]) => imageRefs.delete(image));
        json = serialize(); // images inline again
      }
    }
    try {
      localStorage.setItem(STORAGE_KEY, json);
      setSaveWarning(false);
    } catch (e) {
      console.warn('Autosave failed', e);
      setSaveWarning(true);
    }
  });
}

// Puts the images back in place of their references, before the first render. Images no longer
// used by the report are removed from IndexedDB.
async function restoreImages() {
  if (!imageStoreOk) return;
  let stored;
  try {
    const [keys, values] = await Promise.all([imageTx('readonly', (store) => store.getAllKeys()), imageTx('readonly', (store) => store.getAll())]);
    stored = new Map(keys.map((key, i) => [key, values[i]]));
  } catch (e) {
    console.warn('IndexedDB is not available; images stay in localStorage', e);
    imageStoreOk = false;
    return;
  }
  const used = new Set();
  const restore = (value) => {
    if (!IMAGE_REF.test(value)) return value;
    const image = stored.get(value);
    if (!image) return '';
    used.add(value);
    imageRefs.set(image, value);
    return image;
  };
  state.pages = mapStrings(state.pages, restore);
  state.uploads = mapStrings(state.uploads, restore);
  const unused = [...stored.keys()].filter((key) => !used.has(key));
  if (unused.length) imageTx('readwrite', (store) => unused.forEach((key) => store.delete(key))).catch(() => {});
}

// A lasting notice while the report cannot be saved (a toast would be missed).
function setSaveWarning(on) {
  let bar = $('#saveWarning');
  if (!on) { bar?.remove(); return; }
  if (bar) return;
  bar = document.createElement('div');
  bar.id = 'saveWarning';
  bar.setAttribute('role', 'alert');
  bar.textContent = 'Not saved: the browser could not store the report. Download the PDF before closing the page.';
  document.body.append(bar);
}

/* Screen list: the screens of every built flow on the Wireflow pages, then uploaded screenshots.
   Detailed Information pages choose their screens from it by id. */
function screenLibrary() {
  const flows = state.pages.filter((p) => p.tpl === 'wireflow').flatMap((p) => p.data.flows || []);
  const groups = flows.map((flow, i) => ({
    title: `Flow ${i + 1}`,
    device: deviceOf(flow),
    screens: (flow.screens || []).map((sc) => ({ ...sc, device: deviceOf(flow) })),
  })).filter((g) => g.screens.length);
  return [...groups, { title: 'Uploaded screenshots', uploads: true, screens: state.uploads }];
}
const screenById = (id) => screenLibrary().flatMap((g) => g.screens).find((sc) => sc.id === id);

const selectedPage = () => state.pages.find((p) => p.id === state.selected);
const indexOf = (id) => state.pages.findIndex((p) => p.id === id);
const coverTitle = () => (state.pages.find((p) => p.tpl === 'cover')?.data.title || '').replace(/\s+/g, ' ').trim();

/* ---------- Rendering ---------- */

// A page can render as several slides when its template splits overflowing content (e.g. hypotheses).
const slidesOf = (template, data) => (template.split ? template.split(data) : [data]);

function pageHtml(page, pages = state.pages) {
  const t = TEMPLATE_BY_ID[page.tpl];
  return slidesOf(t, pageData(page, pages)).map((data) => `<div class="page" data-id="${page.id}">${t.render(data)}</div>`).join('');
}

// Draws all slides, or only those of `pages` (in place) when just they changed.
function renderPreview(pages) {
  const preview = $('#preview');
  if (!pages) {
    preview.innerHTML = state.pages.map((page) => pageHtml(page)).join('');
  } else {
    pages.forEach((page) => {
      const old = $$(`.page[data-id="${page.id}"]`, preview);
      if (!old.length) return;
      const box = document.createElement('div');
      box.innerHTML = pageHtml(page);
      old[0].before(...box.children);
      old.forEach((el) => el.remove());
    });
  }
  $$('#preview .page').forEach((el) => el.classList.toggle('selected', el.dataset.id === state.selected));
  fitText(pages ? { querySelectorAll: (sel) => pages.flatMap((page) => $$(`.page[data-id="${page.id}"] ${sel}`, preview)) } : preview);
}

// The pages whose slides change with `page`: itself and the pages generated from it. Wireflow and
// Detailed Information pages share the screen list, so a change there redraws everything.
const SHARED_TEMPLATES = ['wireflow', 'detailedInfo1', 'detailedInfo2'];
const affectedPages = (page) => (SHARED_TEMPLATES.includes(page.tpl)
  ? null
  : [page, ...state.pages.filter((p) => TEMPLATE_BY_ID[p.tpl].linkedTo === page.tpl)]);

// Shrinks [data-fit] text 1px at a time from its designed size until it fits on one line, and cuts
// [data-clamp] text that is taller than its box (see clampText).
function fitText(root) {
  $$('[data-clamp]', root).forEach(clampText);
  // [data-ellipsis]: one line that ends with "…" where it runs out of room (drawn into the text itself,
  // so the PDF shows it too).
  $$('[data-ellipsis]', root).forEach((el) => {
    if (el.scrollWidth <= el.clientWidth) return;
    let text = el.textContent;
    while (text.length > 1 && el.scrollWidth > el.clientWidth) {
      text = text.slice(0, -1);
      el.textContent = `${text.trimEnd()}…`;
    }
  });
  // [data-fit-lines="n"]: wraps onto at most n lines, shrinking 1px at a time down to data-fit-min.
  // Words are not split while shrinking can make them fit; at the smallest size a too long word is.
  $$('[data-fit-lines]', root).forEach((el) => {
    el.style.fontSize = '';
    el.style.overflowWrap = '';
    el.style.maxHeight = '';
    const lines = Number(el.dataset.fitLines);
    const min = Number(el.dataset.fitMin) || 0;
    let size = parseFloat(getComputedStyle(el).fontSize);
    const lineHeight = parseFloat(getComputedStyle(el).lineHeight) / size;
    const tooBig = () => el.scrollHeight > size * lineHeight * lines + 1 || el.scrollWidth > el.clientWidth;
    while (tooBig() && size > min) {
      size -= 1;
      el.style.fontSize = `${size}px`;
    }
    if (el.scrollWidth > el.clientWidth) el.style.overflowWrap = 'anywhere';
    // Still too long at the smallest size: the lines that fit, ending with "…".
    if (el.scrollHeight > size * lineHeight * lines + 1) {
      el.style.maxHeight = `${size * lineHeight * lines}px`;
      clampText(el);
    }
  });
  $$('[data-fit]', root).forEach((el) => {
    el.style.fontSize = '';
    const min = Number(el.dataset.fitMin) || 0;
    let size = parseFloat(getComputedStyle(el).fontSize);
    while (el.scrollWidth > el.clientWidth && size > min) {
      size -= 1;
      el.style.fontSize = `${size}px`;
    }
  });
}

// Text taller than its box (max-height) loses words from the end until it fits, and ends with "…".
function clampText(el) {
  if (el.scrollHeight <= el.clientHeight + 1) return;
  const texts = () => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const list = [];
    while (walker.nextNode()) list.push(walker.currentNode);
    return list.filter((t) => t.textContent.trim());
  };
  for (let guard = 0; el.scrollHeight > el.clientHeight + 1 && guard < 3000; guard += 1) {
    const last = texts().at(-1);
    if (!last) break;
    const words = last.textContent.replace(/…$/, '').trimEnd().split(/\s+/);
    if (words.length > 1) {
      last.textContent = `${words.slice(0, -1).join(' ')}…`;
    } else {
      // The last word goes, with the paragraph or bullet it leaves empty.
      let node = last;
      while (node.parentNode !== el && node.parentNode.textContent.trim() === node.textContent.trim()) node = node.parentNode;
      node.parentNode.removeChild(node);
    }
  }
  const end = texts().at(-1);
  if (end && !end.textContent.endsWith('…')) end.textContent = `${end.textContent.trimEnd()}…`;
}

// Slides per page, kept until the page (or one it depends on) changes: counting means laying out
// the content, which is too slow to redo for every page on every key press.
const slideCounts = new Map();
const slideCountOf = (p) => {
  if (!slideCounts.has(p.id)) slideCounts.set(p.id, slidesOf(TEMPLATE_BY_ID[p.tpl], pageData(p)).length);
  return slideCounts.get(p.id);
};

function renderList() {
  $('#pageList').innerHTML = state.pages.map((p, i) => {
    const slideCount = slideCountOf(p);
    return `
    <div class="page-item${p.id === state.selected ? ' active' : ''}" data-id="${p.id}" draggable="${!isFixed(p)}" title="${TEMPLATE_BY_ID[p.tpl].name}">
      <span class="num">${i + 1}</span>
      <span class="name">${TEMPLATE_BY_ID[p.tpl].name}</span>
      ${slideCount > 1 ? `<span class="slides" title="Content continues on ${slideCount} slides">×${slideCount}</span>` : ''}
      ${pageShowsErrors(p) ? `<span class="warn" title="This page has empty or invalid fields">${ICONS.alert}</span>` : ''}
      ${isProtected(p) ? `<span class="lock" title="${isPermanent(p) ? 'Fixed page: it cannot be moved or deleted' : 'Protected page'}">${ICONS.lock}</span>` : ''}
      ${isLinked(p) ? `<span class="lock" title="Generated from the ${pageLabel(sourcePage(p))} page">${ICONS.lock}</span>` : ''}
      ${isLinked(p) || isPermanent(p) ? '' : `<span class="tools">
        ${isFixed(p) ? '' : `<button class="icon-btn" data-action="duplicate" title="Duplicate">${ICONS.copy}</button>`}
        <button class="icon-btn" data-action="remove" title="Delete">${ICONS.trash}</button>
      </span>`}
    </div>`;
  }).join('');
}

function renderEditor() {
  const editor = $('#editor');
  const page = selectedPage();
  // Redrawing the same page keeps the form where it was scrolled to.
  const scroll = editor.dataset.page === page?.id ? editor.scrollTop : 0;
  editor.innerHTML = '';
  editor.dataset.page = page?.id || '';
  if (!page) return;

  const t = TEMPLATE_BY_ID[page.tpl];
  const update = (key, value, rerenderEditor = false) => {
    page.data[key] = value;
    const pages = affectedPages(page);
    if (pages) pages.forEach((p) => slideCounts.delete(p.id)); else slideCounts.clear();
    renderPreview(pages || undefined);
    renderList();
    save();
    if (rerenderEditor) renderEditor();
  };

  editor.insertAdjacentHTML('beforeend', `<h2><span>${indexOf(page.id) + 1}</span>${t.name}</h2>`);
  if (isLinked(page)) {
    const source = sourcePage(page);
    editor.insertAdjacentHTML('beforeend', `
      <p class="notice">This page is generated from the <b>${pageLabel(source)}</b> page and has no inputs of its own.
        ${t.linkedNote}</p>
      <button type="button" class="btn secondary" id="openSource">Open ${pageLabel(source)}</button>`);
    $('#openSource', editor).addEventListener('click', () => select(source.id));
  } else if (!t.fields.length) {
    editor.insertAdjacentHTML('beforeend', '<p class="notice">This page is fixed: its content cannot be changed.</p>');
  }
  t.fields.forEach((field) => editor.append(createField(field, page, update)));
  editor.scrollTop = scroll;
}

function render() {
  slideCounts.clear();
  arrangePages();
  if (!state.pages.some((p) => p.id === state.selected)) state.selected = state.pages[0]?.id;
  renderList();
  renderEditor();
  renderPreview();
  save();
}

function select(id, { scroll = true } = {}) {
  // The layout board's selection and large view belong to the page they were made on.
  if (state.selected !== id) { board.selected = null; board.expanded = false; board.tool = 'move'; }
  if (state.selected && state.selected !== id) revealedPages.add(state.selected);
  state.selected = id;
  render();
  if (scroll) $(`#preview .page[data-id="${id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* ---------- Form fields ---------- */

const linkError = (field, link) => {
  if (!link.title.trim()) return 'Link title cannot be empty';
  if (link.title.length > field.titleMax) return `Link title can be at most ${field.titleMax} characters`;
  if (!normalizeUrl(link.url)) return 'Enter a valid link, for example, https://figma.com/...';
  return '';
};

// Every field is required unless switched off with its show/hide toggle, and must fit its limits.
// A links field may be empty; each link it has must be complete.
// A field whose slide box depends on the page (`fit` as a function of the data) with that box worked out.
const resolveField = (field, data) => (typeof field.fit === 'function' ? { ...field, fit: field.fit(data) } : field);

function fieldError(fieldDef, data) {
  const field = resolveField(fieldDef, data);
  if (!isShown(data, field) || field.type === 'legend') return '';
  const value = data[field.key];
  if (field.type === 'links') {
    if (value.length > field.max) return `At most ${field.max} links`;
    return value.map((link) => linkError(field, link)).find(Boolean) || '';
  }
  if (field.type === 'prototype') {
    const flowError = (flow, i) => {
      const prefix = value.length > 1 ? `Flow ${i + 1}: ` : '';
      if (!flow.url.trim()) return `${prefix}Enter the Figma prototype link`;
      if (!parseFigmaUrl(flow.url)) return `${prefix}Enter a Figma link, for example, https://www.figma.com/proto/...`;
      if (!flow.screens.length || flow.builtFrom !== flow.url) return `${prefix}Build the wireflow from the Figma link`;
      return '';
    };
    return value.map(flowError).find(Boolean) || '';
  }
  if (field.type === 'table') {
    if (value.length < field.min) return `Add at least ${field.min} ${rowNoun(field, field.min)}`;
    const columns = tableColumns(field, data);
    for (let i = 0; i < value.length; i += 1) {
      const prefix = value.length > 1 ? `${field.rowLabel} ${i + 1}: ` : '';
      for (const col of columns) {
        const cell = value[i][col.key];
        if (col.type === 'text' && !col.optional && !String(cell ?? '').trim()) return sentence(`${prefix}fill in the ${(col.errorLabel || col.label).toLowerCase()}`);
        if (col.type === 'text' && col.max && String(cell ?? '').length > col.max) return sentence(`${prefix}the ${(col.errorLabel || col.label).toLowerCase()} can be at most ${col.max} characters`);
        if (col.type === 'number' && !(cell !== '' && Number(cell) >= 0 && Number(cell) <= 100)) return sentence(`${prefix}enter a percentage from 0 to 100 for ${col.label}`);
      }
    }
    if (field.positive && !value.some((row) => Number(row.value) > 0)) return 'At least one value must be more than 0';
    if (field.total && tableTotal(value) !== field.total) return `The values must add up to ${field.total}% (now ${tableTotal(value)}%)`;
    return '';
  }
  if (field.format === 'date' && String(value ?? '').trim() && !isValidDate(value)) {
    return /^\d{2}\.\d{2}\.\d{4}$/.test(String(value).trim())
      ? 'This date does not exist. Check the day and the month.'
      : 'Enter the date as DD.MM.YYYY, for example, 08.12.2026';
  }
  if (field.type === 'screens') {
    const count = value.filter(screenById).length;
    if (count < field.min) return `Choose 1 to ${field.max} screens`;
    if (count > field.max) return `At most ${field.max} screens`;
    const long = field.notes && value.some((id) => (data.screenMarks?.[id] || []).some((m) => (m.note?.text || '').length > field.noteMax));
    return long ? `A note can be at most ${field.noteMax} characters` : '';
  }
  if (field.type === 'richtext') {
    if (richTextIsEmpty(value)) return 'This field is required';
    if (richTextUsage(field, value) > 1 && !field.clip) {
      return field.paged ? `One ${field.countLabel[0]} is too long for a slide` : 'The text does not fit in the card';
    }
    return '';
  }
  if (field.type === 'rainbow') return sentence(value.map((sheet, i) => rainbowSheetError(field, sheet, i, value.length)).find(Boolean));
  if (field.type === 'taskInfos') return sentence(value.map((info, i) => taskInfoError(field, info, i, value.length, data)).find(Boolean));
  if (field.type === 'list') {
    const label = field.itemLabel.toLowerCase();
    const texts = value.map((item) => listItemText(field, item));
    if (value.length < field.min) return `Add at least ${field.min} ${label}`;
    if (texts.some(richTextIsEmpty)) return `Every ${label} must be filled in`;
    const tooLong = texts.findIndex((text) => richTextUsage(field, text) > 1);
    if (tooLong >= 0) return `${field.itemLabel} ${tooLong + 1} can be at most ${field.maxLines} lines on the slide`;
    if (field.statuses && value.some((item) => !field.statuses[item.status])) return `Choose a ${field.statusName || 'color'} for every ${label}`;
    return '';
  }
  if (!String(value ?? '').trim()) return 'This field is required';
  if (field.max && String(value).length > field.max) return `At most ${field.max} characters`;
  return '';
}
// Sum of a table's `value` column, without floating-point noise (0.1 + 0.2 → 0.3).
const tableTotal = (rows) => Math.round(rows.reduce((sum, row) => sum + (Number(row.value) || 0), 0) * 100) / 100;

// A real calendar date written as DD.MM.YYYY (31.02.2026 is not).
function isValidDate(text) {
  const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(String(text).trim());
  if (!match) return false;
  const [, d, m, y] = match.map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

// Messages are built as "Sheet 2: fill in …" or just "fill in …"; start them with a capital either way.
const sentence = (text = '') => text.charAt(0).toUpperCase() + text.slice(1);

// Number of lines plain text takes on the slide, measured in its real box ({ className, width }).
function plainTextLines(box, text) {
  const html = (content) => `<p class="${box.className}" style="width:${box.width}px">${content}</p>`;
  const lineHeight = measureHeight(html('X'));
  return text ? Math.round(measureHeight(html(withBreaks(text))) / lineHeight) : 0;
}

// Description and details are required; the participant colors are optional, but once added
// the number of participants and each participant's color must be chosen.
function taskInfoError(field, info, index, count, data) {
  const name = count > 1 ? `Task information ${index + 1}: ` : '';
  if (!info.title.trim()) return `${name}fill in the task description`;
  if (plainTextLines(field.titleBox(data), info.title) > field.titleMaxLines) {
    return `${name}the task description can be at most ${field.titleMaxLines} lines`;
  }
  if (richTextIsEmpty(info.details)) return `${name}fill in the details`;
  if (info.participants && !info.participants.length) return `${name}select the number of participants`;
  if (info.participants?.some((s) => !TASK_RESULT_COLORS[s])) return `${name}choose a color for every participant`;
  return '';
}

function rainbowSheetError(field, sheet, index, count) {
  const name = count > 1 ? `Sheet ${index + 1}: ` : '';
  if (!normalizeUrl(sheet.link)) return `${name}enter a valid Figma prototype link`;
  if (!sheet.participants.length) return `${name}select the number of participants`;
  if (sheet.participants.some((p) => !p.info.trim())) return `${name}fill in the information for every participant`;
  if (!sheet.tasks.length) return `${name}add at least 1 task`;
  if (sheet.tasks.some((t) => !t.text.trim())) return `${name}fill in every task`;
  const tall = sheet.tasks.findIndex((t) => rbTaskLines(t.text) > RB_TASK_MAX_LINES);
  if (tall >= 0) return `${name}task ${tall + 1} can be at most ${RB_TASK_MAX_LINES} lines on the slide`;
  if (sheet.tasks.some((t) => t.results.some((r) => !RAINBOW_STATUSES[r]))) return `${name}choose a result color for every participant and task`;
  return '';
}

const isPageInvalid = (page) => TEMPLATE_BY_ID[page.tpl].fields.some((f) => fieldError(f, page.data));

// An input shows its error only after the user has clicked into it and left it empty or invalid,
// or once they leave the page (switching pages, adding a page) or try to download the PDF.
// Fields made of several inputs (links, lists, rainbow sheets) track each input on its own,
// so a filled input is never marked because a sibling is empty. None of this blocks navigation.
const COMPOSITE_TYPES = ['links', 'list', 'rainbow', 'taskInfos'];
const touchedInputs = new Set();
const revealedPages = new Set();
let showAllErrors = false;
const touchKey = (page, field, part = '') => `${page.id}:${field.key}${part ? `:${part}` : ''}`;
const errorVisible = (page, field, part = '') => showAllErrors
  || revealedPages.has(page.id)
  || touchedInputs.has(touchKey(page, field, part));
const pageShowsErrors = (page) => TEMPLATE_BY_ID[page.tpl].fields
  .some((f) => errorVisible(page, f) && fieldError(f, page.data));

// Red border on one input of a composite field while that input itself is empty or invalid,
// once the user has left it (or errors were revealed for the whole page).
function trackPart(parts, part, el, isBad) {
  const update = () => el.classList.toggle('bad', isBad() && parts.shows(part));
  el.addEventListener('focusout', (e) => {
    if (el.contains(e.relatedTarget)) return;
    parts.touch(part);
    update();
  });
  el.addEventListener('input', update);
  el.addEventListener('click', update);
  update();
}

// Rich text is measured in an off-screen copy of its slide box: the limit is the box, not a character count.
// Height of rich text when rendered in its slide box.
function richTextHeight(field, html) {
  const { className, width } = field.fit;
  return measureHeight(`<div class="${className}" style="width:${width}px;height:auto">${html}</div>`);
}

// Share of the slide box the text fills. For a paged field only a single line has to fit on a slide,
// since extra lines move to new slides.
function richTextUsage(field, html) {
  if (field.paged) return Math.max(0, ...richTextLines(html).map((line) => richTextHeight(field, `<p>${line}</p>`) / field.fit.height));
  return richTextHeight(field, sanitizeRichText(html)) / field.fit.height;
}

// Message once the text has filled its box, i.e. there is no room left for another line.
function richTextLimitNote(field, html) {
  const { height, lineHeight } = field.fit;
  if (!lineHeight || field.paged || richTextIsEmpty(html)) return '';
  if (height - richTextHeight(field, sanitizeRichText(html)) >= lineHeight) return '';
  return field.maxLines ? `Limit reached: ${field.maxLines} lines` : 'Limit reached: the card is full';
}

/* ---------- "Limit reached" notes under inputs ---------- */

// A note when the text is wider than its slot on the slide, where it would end with "…".
function watchTextWidth(input, { font, width }, anchor) {
  const note = createLimitNote();
  anchor.after(note);
  const update = () => setLimitNote(note, textWidth(input.value, font) > width
    ? 'Too wide for the slide: it will end with …'
    : '');
  input.addEventListener('input', update);
  update();
}

function createLimitNote() {
  const note = document.createElement('div');
  note.className = 'limit-note';
  note.hidden = true;
  return note;
}

const setLimitNote = (note, message) => {
  note.textContent = message;
  note.hidden = !message;
};

// Puts a note after `anchor` (default: the input) that appears once the input reaches its maxlength.
function watchCharLimit(input, { label = 'Character', anchor = input } = {}) {
  const note = createLimitNote();
  anchor.after(note);
  const update = () => setLimitNote(note, input.value.length >= input.maxLength
    ? `${label} limit reached (${input.maxLength}/${input.maxLength})`
    : '');
  input.addEventListener('input', update);
  update();
}

const counterText = (field, value) => {
  if (field.paged) {
    const count = richTextLines(value).length;
    return `${count} ${field.countLabel[count === 1 ? 0 : 1]}`;
  }
  if (field.type === 'richtext') {
    const used = richTextUsage(field, value);
    if (field.clip && used > 1) return 'Too long: ends with … on the slide';
    return `${Math.round(used * 100)}% of space used`;
  }
  if (field.type === 'screens' && field.max === Infinity) return `${value.length} screen${value.length === 1 ? '' : 's'}`;
  if (field.type === 'table' && field.total) return `${value.length}/${field.max} · total ${tableTotal(value)}%`;
  return `${['links', 'prototype', 'screens', 'table'].includes(field.type) ? value.length : String(value ?? '').length}/${field.max}`;
};

function createField(fieldDef, page, update) {
  const { data } = page;
  const field = resolveField(fieldDef, data);
  const shown = isShown(data, field);
  if ((field.addable || field.removable) && !shown) return createAddButton(field, page, update);
  if (field.type === 'legend') return createLegendField(field, data, update);
  const wrap = document.createElement('div');
  wrap.className = `field${shown ? '' : ' off'}`;
  wrap.innerHTML = `
    <div class="field-head">
      <label>${field.label}</label>
      ${field.max || field.type === 'richtext' ? '<span class="count"></span>' : ''}
      ${field.removable ? `<button type="button" class="icon-btn remove-field" title="Remove ${field.label.toLowerCase()}">${ICONS.trash}</button>` : ''}
    </div>`;
  $('.remove-field', wrap)?.addEventListener('click', () => update(`${field.key}Visible`, false, true));

  const refresh = () => {
    const error = fieldError(field, data);
    wrap.classList.toggle('invalid', !!error && errorVisible(page, field));
    $('.error-text', wrap).textContent = error;
    const count = $('.count', wrap);
    if (count) count.textContent = counterText(field, data[field.key]);
  };

  let input;
  if (field.type === 'richtext') {
    input = createRichTextInput(field, data[field.key], (value) => { update(field.key, value); refresh(); });
  } else if (field.type === 'prototype') {
    input = createPrototypeInput(field, data[field.key], (value, structural) => {
      update(field.key, value, structural);
      if (!structural) refresh();
    }, () => data[field.key]);
  } else if (field.type === 'table') {
    input = createTableInput(field, data, (value, structural) => {
      if (field.prunes) {
        const keep = new Set(value.map((row) => `v_${row.id}`));
        (data[field.prunes] || []).forEach((row) => Object.keys(row).forEach((k) => { if (k.startsWith('v_') && !keep.has(k)) delete row[k]; }));
      }
      update(field.key, value, structural);
      if (!structural) refresh();
    });
  } else if (field.type === 'screens') {
    // A quiet change (typing a note) redraws the slides but not the form.
    input = createScreensInput(field, data, (changes, quiet = false) => {
      Object.assign(data, changes);
      update(field.key, data[field.key], !quiet);
      if (quiet) refresh();
    });
  } else if (COMPOSITE_TYPES.includes(field.type)) {
    // Adding or removing an item rebuilds the form; typing only refreshes the error and counter.
    const create = {
      links: createLinksInput, list: createListInput, rainbow: createRainbowInput, taskInfos: createTaskInfosInput,
    }[field.type];
    const parts = {
      shows: (part) => errorVisible(page, field, part),
      touch: (part) => touchedInputs.add(touchKey(page, field, part)),
      data,
    };
    input = create(field, data[field.key], (value, structural) => {
      update(field.key, value, structural);
      if (!structural) refresh();
    }, parts);
  } else {
    input = createTextInput(field, data[field.key], (value) => { update(field.key, value); refresh(); });
    input.disabled = !shown;
  }

  if (field.toggle && field.type === 'richtext') {
    // A rich text box has its own toolbar: its show/hide switch sits at the toolbar's right end.
    $('.rt-toolbar', input).insertAdjacentHTML('beforeend', `<button type="button" class="rt-toggle" title="${shown ? 'Hide on the slide' : 'Show on the slide'}">${shown ? ICONS.eye : ICONS.eyeOff}</button>`);
    $('.rt-toggle', input).addEventListener('click', () => update(`${field.key}Visible`, !shown, true));
    wrap.append(input);
  } else if (field.toggle || field.addable) {
    const box = document.createElement('div');
    box.className = 'input-toggle';
    box.innerHTML = field.addable
      ? `<button type="button" class="icon-btn" title="Remove ${field.label.toLowerCase()}">${ICONS.trash}</button>`
      : `<button type="button" class="icon-btn" title="${shown ? 'Hide on the slide' : 'Show on the slide'}">${shown ? ICONS.eye : ICONS.eyeOff}</button>`;
    box.prepend(input);
    $('button', box).addEventListener('click', () => update(`${field.key}Visible`, !shown, true));
    wrap.append(box);
  } else {
    wrap.append(input);
  }
  if (field.type === 'text' && field.max && shown) watchCharLimit(input, { anchor: input.closest('.input-toggle') || input });
  if (field.fitWidth && shown) watchTextWidth(input, field.fitWidth, input.closest('.input-toggle') || input);
  wrap.insertAdjacentHTML('beforeend', '<div class="error-text"></div>');
  if (field.hint) wrap.insertAdjacentHTML('beforeend', `<div class="hint">${field.hint}</div>`);
  // Single-input fields are marked as a whole; composite fields mark their own inputs (see trackPart).
  if (!COMPOSITE_TYPES.includes(field.type)) {
    wrap.addEventListener('focusout', (e) => {
      if (wrap.contains(e.relatedTarget)) return;
      touchedInputs.add(touchKey(page, field));
      refresh();
      renderList();
    });
  }
  refresh();
  if (input.tokenField) {
    const group = document.createElement('div');
    group.className = 'field-group';
    group.append(input.tokenField, wrap);
    return group;
  }
  return wrap;
}

// The Success / Challenging / Fail legend: shown as a preview with a delete icon, or an "Add legend" button.
function createLegendField(field, data, update) {
  const wrap = document.createElement('div');
  wrap.className = 'field';
  wrap.innerHTML = data[field.key]
    ? `<div class="field-head"><label>${field.label}</label></div>
       <div class="legend-preview">
         ${Object.values(TASK_RESULT_COLORS).map((s) => `<span><i style="background:${s.color}"></i>${s.label}</span>`).join('')}
         <button type="button" class="icon-btn" title="Remove legend">${ICONS.trash}</button>
       </div>`
    : '<button type="button" class="add-link">+ Add legend</button>';
  $('button', wrap).addEventListener('click', () => update(field.key, !data[field.key], true));
  return wrap;
}

// An optional field that is not on the slide yet: just an "Add …" button.
function createAddButton(field, page, update) {
  const wrap = document.createElement('div');
  wrap.className = 'field';
  wrap.innerHTML = `<button type="button" class="add-link">+ ${field.addLabel}</button>`;
  $('button', wrap).addEventListener('click', () => {
    update(`${field.key}Visible`, true, true);
    $(`#editor [data-key="${field.key}"]`)?.focus();
  });
  return wrap;
}

function createTextInput(field, value, onChange) {
  const el = document.createElement('input');
  el.value = value ?? '';
  el.dataset.key = field.key;
  if (field.placeholder) el.placeholder = field.placeholder;
  if (field.max) el.maxLength = field.max;
  if (field.format === 'date') {
    // Digits only; the dots are put in while typing: 08122026 → 08.12.2026.
    el.inputMode = 'numeric';
    el.addEventListener('input', () => {
      const digits = el.value.replace(/\D/g, '').slice(0, 8);
      const formatted = [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join('.');
      if (formatted !== el.value) el.value = formatted;
    });
  }
  el.addEventListener('input', () => onChange(el.value));
  return el;
}

// Small rich text editor: bold and (unless field.bullets is false) bullet lists.
// An edit that would overflow the slide box is undone; a note shows once the box is full.
function createRichTextInput(field, value, onChange) {
  const wrap = document.createElement('div');
  wrap.className = 'rt-wrap';
  const el = document.createElement('div');
  el.className = 'rt';
  el.innerHTML = `
    <div class="rt-toolbar">
      <button type="button" data-cmd="bold" title="Bold (⌘B)"><b>B</b></button>
      ${field.bullets === false ? '' : `<button type="button" data-cmd="insertUnorderedList" title="Bullet list">${ICONS.list}</button>`}
    </div>
    <div class="rt-editor rich" contenteditable="true"></div>`;
  const note = createLimitNote();
  wrap.append(el, note);
  setLimitNote(note, richTextLimitNote(field, value));

  const editor = $('.rt-editor', el);
  editor.innerHTML = sanitizeRichText(value);
  editor.dataset.placeholder = field.placeholder || '';
  editor.classList.toggle('as-lines', !!field.paged);
  const markEmpty = () => editor.classList.toggle('is-empty', richTextIsEmpty(editor.innerHTML));
  markEmpty();
  let lastFits = richTextUsage(field, value) <= 1;

  const syncToolbar = () => $$('[data-cmd]', el).forEach((btn) => {
    btn.classList.toggle('on', document.queryCommandState(btn.dataset.cmd));
  });

  $('.rt-toolbar', el).addEventListener('mousedown', (e) => e.preventDefault()); // keep the text selection
  $('.rt-toolbar', el).addEventListener('click', (e) => {
    const btn = e.target.closest('[data-cmd]');
    if (!btn) return;
    editor.focus();
    document.execCommand(btn.dataset.cmd);
    syncToolbar();
  });

  editor.addEventListener('focus', () => {
    document.execCommand('defaultParagraphSeparator', false, 'p');
    // One-item-per-line inputs start with a paragraph so even the first line shows its bullet.
    if (field.paged && !editor.firstElementChild) {
      editor.innerHTML = `<p>${editor.innerHTML || '<br>'}</p>`;
      getSelection().selectAllChildren(editor.firstElementChild);
      getSelection().collapseToEnd();
    }
  });
  editor.addEventListener('keyup', syncToolbar);
  editor.addEventListener('mouseup', syncToolbar);
  const tooLongToast = () => showToast(field.maxLines
    ? `${field.label}: at most ${field.maxLines} lines on the slide`
    : `${field.label}: the text does not fit on the slide`);
  const fitsNow = () => richTextUsage(field, sanitizeRichText(editor.innerHTML)) <= 1;
  // Pasted text goes in as far as it fits: the longest start of it that still fits the slide.
  let pasting = false;
  editor.addEventListener('paste', (e) => {
    e.preventDefault();
    const text = e.clipboardData.getData('text/plain');
    pasting = true;
    document.execCommand('insertText', false, text);
    if (!fitsNow() && lastFits) {
      document.execCommand('undo');
      let lo = 0;
      let hi = text.length - 1;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        document.execCommand('insertText', false, text.slice(0, mid));
        const fits = fitsNow();
        document.execCommand('undo');
        if (fits) lo = mid; else hi = mid - 1;
      }
      if (lo) document.execCommand('insertText', false, text.slice(0, lo));
      tooLongToast();
    }
    pasting = false;
    editor.dispatchEvent(new Event('input'));
  });
  editor.addEventListener('input', (e) => {
    if (pasting) return;
    const html = sanitizeRichText(editor.innerHTML);
    const fits = richTextUsage(field, html) <= 1;
    if (!fits && lastFits) {
      // Typing over the limit takes back only the characters (or line break) just typed. The
      // browser's undo would take back a whole run of typing, words that fit included.
      // Run just after this event: an edit command started inside another one would be ignored.
      const { inputType, data } = e;
      queueMicrotask(() => {
        if (['insertText', 'insertParagraph', 'insertLineBreak'].includes(inputType)) {
          const count = inputType === 'insertText' ? Math.max(1, (data || '').length) : 1;
          for (let i = 0; i < count; i += 1) document.execCommand('delete');
        } else {
          document.execCommand('undo');
        }
      });
      tooLongToast();
      return;
    }
    lastFits = fits;
    markEmpty();
    setLimitNote(note, richTextLimitNote(field, html));
    onChange(html);
  });
  return wrap;
}

/* ---------- Drag to reorder (lists, participants, tasks) ---------- */

// Number badge with a grip icon; the grip only appears when there is something to reorder.
const dragHandle = (label, canMove) => `
  <span class="list-handle${canMove ? '' : ' fixed'}"${canMove ? ' title="Drag to reorder"' : ''}>
    ${canMove ? ICONS.grip : ''}<span class="list-num">${label}</span>
  </span>`;

const moveItem = (array, from, to) => array.splice(to, 0, ...array.splice(from, 1));

// Makes `rows` draggable by their .list-handle (so text inside them stays selectable) and calls
// onMove(from, to) with the item's new index when it is dropped before or after another row.
function enableDragReorder(rows, onMove) {
  let from = null;
  const clearMarkers = () => rows.forEach((r) => r.classList.remove('drop-before', 'drop-after'));

  rows.forEach((row, i) => {
    row.classList.add('sortable-row');
    $('.list-handle:not(.fixed)', row)?.addEventListener('mousedown', () => { row.draggable = true; });
    row.addEventListener('dragstart', (e) => {
      e.stopPropagation();
      from = i;
      row.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
    });
    row.addEventListener('dragend', () => {
      row.draggable = false;
      row.classList.remove('dragging');
      from = null;
      clearMarkers();
    });
    row.addEventListener('dragover', (e) => {
      if (from === null || from === i) return;
      e.preventDefault();
      const rect = row.getBoundingClientRect();
      clearMarkers();
      row.classList.add(e.clientY < rect.top + rect.height / 2 ? 'drop-before' : 'drop-after');
    });
    row.addEventListener('drop', (e) => {
      if (from === null || from === i) return;
      e.preventDefault();
      onMove(from, i - (from < i ? 1 : 0) + (row.classList.contains('drop-after') ? 1 : 0));
    });
  });
}

// List items are HTML strings, or { text, status } objects when the field has `statuses`.
const listItemText = (field, item) => (field.statuses ? item.text : item);
const newListItem = (field) => (field.statuses ? { text: '', status: '' } : '');

// Numbered list of rich text items (bold only), with add / remove, a minimum count and drag-to-reorder.
// With `statuses`, every item also gets its color choice right under the text.
function createListInput(field, items, onChange, parts) {
  const el = document.createElement('div');
  el.className = 'list-items';

  const rows = items.map((item, i) => {
    const row = document.createElement('div');
    row.className = 'list-row';
    row.innerHTML = dragHandle(i + 1, items.length > 1);
    const body = document.createElement('div');
    body.className = 'list-body';
    const itemField = { ...field, label: `${field.itemLabel} ${i + 1}`, bullets: false };
    const text = createRichTextInput(itemField, listItemText(field, item), (html) => {
      if (field.statuses) item.text = html; else items[i] = html;
      onChange(items);
    });
    body.append(text);
    trackPart(parts, `text-${i}`, text, () => {
      const html = listItemText(field, items[i]);
      return richTextIsEmpty(html) || richTextUsage(field, html) > 1;
    });
    if (field.statuses) {
      const picker = createStatusPicker(field.statuses, item);
      body.append(picker);
      trackPart(parts, `status-${i}`, picker, () => !field.statuses[item.status]);
    }
    row.append(body);
    if (items.length > field.min) {
      row.insertAdjacentHTML('beforeend', `<button type="button" class="icon-btn" title="Remove ${field.itemLabel.toLowerCase()}">${ICONS.trash}</button>`);
      $('.icon-btn', row).addEventListener('click', () => onChange(items.filter((_, j) => j !== i), true));
    }
    el.append(row);
    return row;
  });
  enableDragReorder(rows, (from, to) => { moveItem(items, from, to); onChange(items, true); });

  el.insertAdjacentHTML('beforeend', `<button type="button" class="add-link">+ Add ${field.itemLabel.toLowerCase()}</button>`);
  $('.add-link', el).addEventListener('click', () => {
    onChange([...items, newListItem(field)], true);
    $$('#editor .list-row .rt-editor').at(-1)?.focus();
  });

  // A color change updates the item in place (the form keeps its scroll position) and saves.
  el.addEventListener('status-change', () => onChange(items));
  return el;
}

// Three labelled color buttons; the chosen one is filled, the others are outlined.
function createStatusPicker(statuses, item) {
  const el = document.createElement('div');
  el.className = 'status-picker';
  el.innerHTML = Object.entries(statuses).map(([key, s]) => `
    <button type="button" data-status="${key}" class="${item.status === key ? 'on' : ''}" style="--status:${s.color}" title="${s.label}">
      <i></i>${s.short || s.label}
    </button>`).join('');
  el.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-status]');
    if (!btn) return;
    item.status = btn.dataset.status;
    $$('[data-status]', el).forEach((b) => b.classList.toggle('on', b === btn));
    el.dispatchEvent(new Event('status-change', { bubbles: true }));
  });
  return el;
}

// Rainbow sheets. Per sheet, in order: the prototype link, a dropdown for the number of participants,
// then (once a number is chosen) Participant information, Tasks and Color selection.
function createRainbowInput(field, sheets, onChange, parts) {
  const el = document.createElement('div');
  el.className = 'rb';
  const structural = () => onChange(sheets, true);

  sheets.forEach((sheet, s) => {
    const count = sheet.participants.length;
    const card = document.createElement('div');
    card.className = 'rb-card';
    card.innerHTML = `
      ${sheets.length > 1 ? `
        <div class="rb-card-head">
          <b>Sheet ${s + 1}</b>
          <button type="button" class="icon-btn" data-remove-sheet title="Remove sheet">${ICONS.trash}</button>
        </div>` : ''}
      <label class="rb-label">Figma prototype link</label>
      <input class="rb-link" placeholder="https://figma.com/proto/..." inputmode="url">

      <label class="rb-label">Number of participants</label>
      <select class="rb-count">
        <option value="" disabled ${count ? '' : 'selected'}>Select the number of participants</option>
        ${Array.from({ length: field.maxParticipants }, (_, i) => `
          <option value="${i + 1}" ${count === i + 1 ? 'selected' : ''}>${i + 1}</option>`).join('')}
      </select>

      ${count ? `
        <div class="rb-section">Participant information</div>
        <div class="rb-participants">
          ${sheet.participants.map((_, p) => `
            <div class="rb-participant">
              ${dragHandle(`P${p + 1}`, count > 1)}
              <div class="rb-input"><textarea rows="2" maxlength="${field.infoMax}" placeholder="Participant information"></textarea></div>
              ${count > 1 ? `<button type="button" class="icon-btn" data-remove-participant="${p}" title="Remove participant">${ICONS.trash}</button>` : ''}
            </div>`).join('')}
        </div>

        <div class="rb-section">Tasks</div>
        <div class="rb-tasks">
          ${sheet.tasks.map((_, t) => `
            <div class="rb-task-top">
              ${dragHandle(t + 1, sheet.tasks.length > 1)}
              <div class="rb-input"><textarea rows="2" maxlength="${field.taskMax}" placeholder="Task description"></textarea></div>
              ${sheet.tasks.length > 1 ? `<button type="button" class="icon-btn" data-remove-task="${t}" title="Remove task">${ICONS.trash}</button>` : ''}
            </div>`).join('')}
          <button type="button" class="add-link" data-add-task>+ Add task</button>
        </div>

        <div class="rb-section">Color selection</div>
        <div class="rb-colors">
          ${sheet.tasks.map((task, t) => `
            <div class="rb-color-row">
              <div class="rb-color-task"><span class="list-num">${t + 1}</span><span>${escapeHtml(task.text) || `Task ${t + 1}`}</span></div>
              <div class="rb-results">
                ${task.results.map((r, p) => `
                  <button type="button" class="rb-chip" data-task="${t}" data-participant="${p}"
                    style="${RAINBOW_STATUSES[r] ? `background:${RAINBOW_STATUSES[r].color}` : ''}"
                    title="P${p + 1}: ${RAINBOW_STATUSES[r]?.label || 'choose a result'}">P${p + 1}</button>`).join('')}
              </div>
            </div>`).join('')}
        </div>` : ''}`;

    // Text inputs get their values via JS (no HTML escaping needed) and save without rebuilding the form.
    const link = $('.rb-link', card);
    link.value = sheet.link;
    link.addEventListener('input', () => { sheet.link = link.value; onChange(sheets); });
    link.addEventListener('change', () => {
      const normalized = normalizeUrl(link.value);
      if (normalized && normalized !== link.value) { link.value = sheet.link = normalized; onChange(sheets); }
    });
    $('.rb-count', card).addEventListener('change', (e) => {
      const next = Number(e.target.value);
      sheet.participants = Array.from({ length: next }, (_, i) => sheet.participants[i] || { info: '' });
      sheet.tasks.forEach((task) => { task.results = Array.from({ length: next }, (_, i) => task.results[i] || ''); });
      structural();
    });
    $$('.rb-participant textarea', card).forEach((input, p) => {
      input.value = sheet.participants[p].info;
      input.addEventListener('input', () => { sheet.participants[p].info = input.value; onChange(sheets); });
      watchCharLimit(input);
      trackPart(parts, `info-${s}-${p}`, input, () => !sheet.participants[p].info.trim());
    });
    $$('.rb-task-top textarea', card).forEach((input, t) => {
      input.value = sheet.tasks[t].text;
      input.addEventListener('input', () => {
        // A task can take at most RB_TASK_MAX_LINES lines in its cell on the slide.
        if (rbTaskLines(input.value) > RB_TASK_MAX_LINES && rbTaskLines(sheet.tasks[t].text) <= RB_TASK_MAX_LINES) {
          const caret = input.selectionStart - (input.value.length - sheet.tasks[t].text.length);
          input.value = sheet.tasks[t].text;
          input.setSelectionRange(caret, caret);
          showToast(`Task ${t + 1}: at most ${RB_TASK_MAX_LINES} lines on the slide`);
          return;
        }
        sheet.tasks[t].text = input.value;
        $$('.rb-color-task span:last-child', card)[t].textContent = input.value || `Task ${t + 1}`;
        onChange(sheets);
      });
      watchCharLimit(input);
      trackPart(parts, `task-${s}-${t}`, input, () => !sheet.tasks[t].text.trim());
    });
    trackPart(parts, `link-${s}`, link, () => !normalizeUrl(sheet.link));
    trackPart(parts, `count-${s}`, $('.rb-count', card), () => !sheet.participants.length);
    // Result chips are only marked once errors are revealed (page left or PDF attempted).
    $$('.rb-chip', card).forEach((chip) => {
      const result = sheet.tasks[chip.dataset.task].results[chip.dataset.participant];
      chip.classList.toggle('bad', !RAINBOW_STATUSES[result] && parts.shows(`results-${s}`));
    });

    // Reordering a participant moves its column of results with it.
    enableDragReorder($$('.rb-participant', card), (from, to) => {
      moveItem(sheet.participants, from, to);
      sheet.tasks.forEach((task) => moveItem(task.results, from, to));
      structural();
    });
    enableDragReorder($$('.rb-task-top', card), (from, to) => { moveItem(sheet.tasks, from, to); structural(); });

    card.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      if (btn.dataset.removeParticipant !== undefined) {
        const p = Number(btn.dataset.removeParticipant);
        sheet.participants.splice(p, 1);
        sheet.tasks.forEach((task) => task.results.splice(p, 1));
        structural();
      } else if (btn.dataset.removeTask !== undefined) {
        sheet.tasks.splice(Number(btn.dataset.removeTask), 1);
        structural();
      } else if (btn.dataset.addTask !== undefined) {
        sheet.tasks.push(newRainbowTask(count));
        structural();
      } else if (btn.dataset.removeSheet !== undefined) {
        sheets.splice(s, 1);
        structural();
      } else if (btn.classList.contains('rb-chip')) {
        openResultPicker(btn, (status) => {
          sheet.tasks[btn.dataset.task].results[btn.dataset.participant] = status;
          structural();
        });
      }
    });
    el.append(card);
  });

  el.insertAdjacentHTML('beforeend', '<button type="button" class="add-link" data-add-sheet>+ Add Rainbow Sheet</button>');
  $('[data-add-sheet]', el).addEventListener('click', () => { sheets.push(newRainbowSheet()); structural(); });
  return el;
}

// Task infos (Detailed Info): each has a description, rich-text details and optional participant
// colors (added / removed with a button). Infos can be added, removed (minimum 1) and reordered.
function createTaskInfosInput(field, infos, onChange, parts) {
  const el = document.createElement('div');
  el.className = 'ti-list';
  const structural = () => onChange(infos, true);

  const cards = infos.map((info, i) => {
    const count = info.participants?.length || 0;
    const card = document.createElement('div');
    card.className = 'ti-card';
    card.innerHTML = `
      <div class="ti-head">
        ${dragHandle(i + 1, infos.length > 1)}
        <b>Task information ${i + 1}</b>
        ${infos.length > 1 ? `<button type="button" class="icon-btn" data-remove-info title="Remove task information">${ICONS.trash}</button>` : ''}
      </div>
      <label class="rb-label">Task description</label>
      <textarea class="ti-title" rows="2" placeholder="Task description"></textarea>
      <label class="rb-label">Details</label>
      <div class="ti-details"></div>
      ${info.participants ? `
        <div class="rb-label rb-count-row">
          <span>Participants</span>
          <button type="button" class="icon-btn" data-remove-participants title="Remove participants">${ICONS.trash}</button>
        </div>
        <select class="rb-count">
          <option value="" disabled ${count ? '' : 'selected'}>Select the number of participants</option>
          ${Array.from({ length: field.maxParticipants }, (_, n) => `
            <option value="${n + 1}" ${count === n + 1 ? 'selected' : ''}>${n + 1}</option>`).join('')}
        </select>
        ${count ? `
          <div class="rb-results">
            ${info.participants.map((status, p) => `
              <button type="button" class="rb-chip" data-participant="${p}"
                style="${TASK_RESULT_COLORS[status] ? `background:${TASK_RESULT_COLORS[status].color};color:#fff` : ''}"
                title="P${p + 1}: ${TASK_RESULT_COLORS[status]?.label || 'choose a result'}">P${p + 1}</button>`).join('')}
          </div>` : ''}`
      : '<button type="button" class="add-link" data-add-participants>+ Add participants</button>'}`;

    // Description: plain text, at most 2 lines on the slide (typing past that is undone).
    const title = $('.ti-title', card);
    const titleNote = createLimitNote();
    title.after(titleNote);
    const titleLines = () => plainTextLines(field.titleBox(parts.data), info.title);
    const updateTitleNote = () => setLimitNote(titleNote,
      titleLines() >= field.titleMaxLines ? `Limit reached: ${field.titleMaxLines} lines` : '');
    title.value = info.title;
    title.addEventListener('input', () => {
      const previous = info.title;
      info.title = title.value;
      if (titleLines() > field.titleMaxLines && plainTextLines(field.titleBox(parts.data), previous) <= field.titleMaxLines) {
        info.title = previous;
        title.value = previous;
        showToast(`Task information ${i + 1}: the description can be at most ${field.titleMaxLines} lines`);
      }
      updateTitleNote();
      onChange(infos);
    });
    updateTitleNote();
    trackPart(parts, `title-${i}`, title, () => !info.title.trim() || titleLines() > field.titleMaxLines);

    const details = createRichTextInput({ ...field, label: `Task information ${i + 1} details`, placeholder: 'Details' }, info.details, (html) => {
      info.details = html;
      onChange(infos);
    });
    $('.ti-details', card).append(details);
    trackPart(parts, `details-${i}`, details, () => richTextIsEmpty(info.details));

    const select = $('.rb-count', card);
    if (select) {
      select.addEventListener('change', () => {
        const next = Number(select.value);
        info.participants = Array.from({ length: next }, (_, p) => info.participants[p] || '');
        structural();
      });
      trackPart(parts, `count-${i}`, select, () => !info.participants.length);
    }
    // Participant colors are only marked once errors are revealed (page left or PDF attempted).
    $$('.rb-chip', card).forEach((chip) => {
      chip.classList.toggle('bad', !TASK_RESULT_COLORS[info.participants[chip.dataset.participant]] && parts.shows(`colors-${i}`));
    });

    card.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      if (btn.dataset.removeInfo !== undefined) {
        infos.splice(i, 1);
        structural();
      } else if (btn.dataset.addParticipants !== undefined) {
        info.participants = [];
        structural();
      } else if (btn.dataset.removeParticipants !== undefined) {
        info.participants = null;
        structural();
      } else if (btn.classList.contains('rb-chip')) {
        openResultPicker(btn, (status) => {
          info.participants[btn.dataset.participant] = status;
          structural();
        }, TASK_RESULT_COLORS);
      }
    });
    el.append(card);
    return card;
  });
  enableDragReorder(cards, (from, to) => { moveItem(infos, from, to); structural(); });

  el.insertAdjacentHTML('beforeend', '<button type="button" class="add-link" data-add-info>+ Add task information</button>');
  $('[data-add-info]', el).addEventListener('click', () => {
    infos.push(newTaskInfo());
    structural();
    $$('#editor .ti-title').at(-1)?.focus();
  });
  return el;
}

// Small menu of the three result colors, opened under a participant chip.
function openResultPicker(anchor, onPick, statuses = RAINBOW_STATUSES) {
  $('.rb-picker')?.remove();
  const menu = document.createElement('div');
  menu.className = 'rb-picker';
  menu.innerHTML = Object.entries(statuses).map(([key, s]) => `
    <button type="button" data-status="${key}"><span style="background:${s.color}"></span>${s.label}</button>`).join('');
  const rect = anchor.getBoundingClientRect();
  menu.style.left = `${rect.left}px`;
  menu.style.top = `${rect.bottom + 4}px`;
  document.body.append(menu);

  const close = (e) => {
    if (menu.contains(e.target)) return;
    menu.remove();
    document.removeEventListener('mousedown', close);
  };
  setTimeout(() => document.addEventListener('mousedown', close));
  menu.addEventListener('click', (e) => {
    const option = e.target.closest('[data-status]');
    if (!option) return;
    menu.remove();
    document.removeEventListener('mousedown', close);
    onPick(option.dataset.status);
  });
}

function createLinksInput(field, links, onChange, parts) {
  const el = document.createElement('div');
  el.className = 'links';
  el.innerHTML = links.map(() => `
    <div class="link-row">
      <div class="link-inputs">
        <input class="link-title" placeholder="Enter the link title" maxlength="${field.titleMax}">
        <input class="link-url" placeholder="https://..." inputmode="url">
      </div>
      <button type="button" class="icon-btn" title="Remove link">${ICONS.trash}</button>
    </div>`).join('')
    + (links.length < field.max
      ? '<button type="button" class="add-link">+ Add link</button>'
      : `<div class="limit-note">Limit reached: ${field.max} links</div>`);

  $$('.link-row', el).forEach((row, i) => {
    const link = links[i];
    const [title, url] = $$('input', row);
    title.value = link.title;
    url.value = link.url;

    title.addEventListener('input', () => { link.title = title.value; onChange(links); });
    url.addEventListener('input', () => { link.url = url.value; onChange(links); });
    url.addEventListener('change', () => {
      const normalized = normalizeUrl(url.value);
      if (normalized && normalized !== url.value) { url.value = link.url = normalized; onChange(links); }
    });
    $('button', row).addEventListener('click', () => onChange(links.filter((_, j) => j !== i), true));
    watchCharLimit(title, { label: 'Link title', anchor: row });
    trackPart(parts, `title-${i}`, title, () => !link.title.trim());
    trackPart(parts, `url-${i}`, url, () => !normalizeUrl(link.url));
  });

  $('.add-link', el)?.addEventListener('click', () => {
    onChange([...links, { title: '', url: '' }], true);
    $$('#editor .link-title').at(-1)?.focus();
  });
  return el;
}

// Reading an uploaded screenshot (see prepareScreenshot).
const readAsDataUrl = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = reject;
  reader.readAsDataURL(file);
});

const loadImage = (src) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = reject;
  img.src = src;
});

/* ---------- Table (chart data) ---------- */

// Rows of inputs under column headings, a grip to reorder them (the chart follows the order), a delete
// icon per row and "+ Add …". Numbers are stored as
// numbers ('' while empty). A field with `rerender` redraws the form when a cell is left, so tables
// that take their columns from it (e.g. series names) follow.
const rowNoun = (field, n) => (n === 1 ? field.rowLabel : field.rowPlural || `${field.rowLabel}s`).toLowerCase();

function createTableInput(field, data, onChange) {
  const rows = data[field.key];
  const columns = tableColumns(field, data);
  const el = document.createElement('div');
  el.className = 'tbl';
  const movable = rows.length > 1;
  const grip = movable ? `<span class="list-handle tbl-grip" title="Drag to reorder">${ICONS.grip}</span>` : '';
  // Like the other lists, rows that cannot be removed (at the minimum) show no delete icon, and their
  // inputs take its room.
  const removable = rows.length > field.min;
  const remove = removable ? `<button type="button" class="icon-btn" title="Remove ${field.rowLabel.toLowerCase()}">${ICONS.trash}</button>` : '';
  const cell = (c) => `<input data-col="${c.key}" aria-label="${escapeHtml(c.label)}"${c.type === 'number' ? ' type="number" min="0" max="100" step="any" inputmode="decimal"' : ''}${c.max ? ` maxlength="${c.max}"` : ''} placeholder="${escapeHtml(c.placeholder || (c.type === 'number' ? '0' : ''))}">`;
  const more = rows.length < field.max
    ? `<button type="button" class="add-link">+ Add ${field.rowLabel.toLowerCase()}</button>`
    : `<div class="limit-note">Limit reached: ${field.max} ${rowNoun(field, field.max)}</div>`;
  if (field.cards) {
    // Many columns: each row is a card, its first column on top and the others wrapping below it,
    // each under its own heading.
    const [first, ...rest] = columns;
    el.innerHTML = `
      ${rows.map((_, i) => `
        <div class="tbl-card" data-row="${i}">
          <div class="tbl-card-head">${grip}${cell(first)}${remove}</div>
          <div class="tbl-card-values">
            ${rest.map((c) => `<label><span title="${escapeHtml(c.label)}">${escapeHtml(c.label)}</span>${cell(c)}</label>`).join('')}
          </div>
        </div>`).join('')}
      ${more}`;
  } else {
    el.style.setProperty('--cols', `${movable ? '18px ' : ''}${columns.map((c) => (c.type === 'number' ? '76px' : 'minmax(0, 1fr)')).join(' ')}${removable ? ' 24px' : ''}`);
    el.innerHTML = `
      <div class="tbl-row tbl-head">${movable ? '<span></span>' : ''}${columns.map((c) => `<span title="${escapeHtml(c.label)}">${escapeHtml(c.label)}</span>`).join('')}${removable ? '<span></span>' : ''}</div>
      ${rows.map((_, i) => `<div class="tbl-row" data-row="${i}">${grip}${columns.map(cell).join('')}${remove}</div>`).join('')}
      ${more}`;
  }

  // Cells that keep the table from being valid, outlined once the field shows its errors.
  const markBad = () => {
    const totalOff = field.total && tableTotal(rows) !== field.total;
    $$('[data-row]', el).forEach((rowEl) => {
      const row = rows[Number(rowEl.dataset.row)];
      $$('input[data-col]', rowEl).forEach((input) => {
        const col = columns.find((c) => c.key === input.dataset.col);
        const cell = row[col.key];
        const bad = col.type === 'number'
          ? !(cell !== '' && Number(cell) >= 0 && Number(cell) <= 100) || (totalOff && col.key === 'value')
          : (!col.optional && !String(cell ?? '').trim()) || (col.max && String(cell ?? '').length > col.max);
        input.classList.toggle('bad', !!bad);
      });
    });
  };
  el.addEventListener('input', markBad);
  queueMicrotask(markBad);

  $$('[data-row]', el).forEach((rowEl) => {
    const row = rows[Number(rowEl.dataset.row)];
    $$('[data-col]', rowEl).forEach((input) => {
      const col = columns.find((c) => c.key === input.dataset.col);
      input.value = row[col.key] ?? '';
      input.addEventListener('input', () => {
        // Values are percentages: anything above 100 becomes 100, below 0 becomes 0.
        if (col.type === 'number' && input.value !== '' && (Number(input.value) > 100 || Number(input.value) < 0)) {
          input.value = Math.min(100, Math.max(0, Number(input.value)));
        }
        row[col.key] = col.type === 'number' ? (input.value === '' ? '' : Number(input.value)) : input.value;
        onChange(rows);
      });
      if (field.rerender) input.addEventListener('change', () => onChange(rows, true));
    });
    $('.icon-btn[title^="Remove"]', rowEl)?.addEventListener('click', () => onChange(rows.filter((r) => r !== row), true));
  });
  if (movable) enableDragReorder($$('[data-row]', el), (from, to) => { moveItem(rows, from, to); onChange(rows, true); });
  $('.add-link', el)?.addEventListener('click', () => {
    const blank = { ...(field.rowIds ? { id: uid() } : {}), ...Object.fromEntries(columns.map((c) => [c.key, ''])) };
    onChange([...rows, blank], true);
    $$(`#editor .tbl [data-row="${rows.length}"] input`).at(0)?.focus();
  });
  return el;
}

/* ---------- Screen picker ---------- */

const SHOT_HEIGHT = 104; // thumbnail height in the screen list, px
const SCREENSHOT_MAX_RATIO = 2.4; // a longer screenshot is kept from the top only

// Device of an uploaded screenshot (and so its mockup), from its shape.
const shapeDevice = (w, h) => (h / w >= 1.55 ? 'mobile' : h / w >= 1.05 ? 'tablet' : 'web');

async function prepareScreenshot(file) {
  const img = await loadImage(await readAsDataUrl(file));
  const w = img.naturalWidth;
  const h = Math.min(img.naturalHeight, Math.round(w * SCREENSHOT_MAX_RATIO));
  const image = await storedImage(img.src, { w, h });
  return { id: `up-${uid()}`, name: file.name.replace(/\.[^.]+$/, '') || 'Screenshot', image, w, h, device: shapeDevice(w, img.naturalHeight) };
}

// The screen list grouped by flow, with "Upload" in the uploaded group, and the layout board below.
// A click on a screen chooses it (numbered in the order chosen) or takes it off; a screen can also be
// dragged onto the board. Uploads only join the list. commit(changes) saves page data and redraws.
function createScreensInput(field, data, commit) {
  const library = screenLibrary();
  const byId = Object.fromEntries(library.flatMap((g) => g.screens.map((sc) => [sc.id, sc])));
  const picked = data.screens.filter((id) => byId[id]);
  const full = picked.length >= field.max;
  const el = document.createElement('div');
  el.className = 'shots';
  const tile = (sc, group) => {
    const n = picked.indexOf(sc.id) + 1;
    const width = Math.round(SHOT_HEIGHT / screenRatio(sc));
    return `
      <div class="shot-item" style="width:${width}px">
        <button type="button" class="shot${n ? ' on' : ''}" data-id="${sc.id}" title="${escapeHtml(sc.name)}" draggable="${!full || n ? 'true' : 'false'}"
          style="width:${width}px; height:${SHOT_HEIGHT}px"${full && !n ? ' disabled' : ''}>
          <img src="${sc.image}" alt="">
          ${n ? `<span class="shot-num">${n}</span>` : ''}
        </button>
        ${group.uploads ? `
          <button type="button" class="shot-remove" data-id="${sc.id}" title="Remove from the list">${ICONS.trash}</button>` : ''}
      </div>`;
  };
  el.innerHTML = `
    ${library.length === 1 ? '<p class="shots-note">The screens of the wireflows appear here once a flow is built on the Wireflow page.</p>' : ''}
    ${library.map((group) => `
      <div class="shots-group">
        <div class="shots-head">${group.title}${group.device ? `<span>${DEVICES[group.device].label}</span>` : ''}</div>
        <div class="shots-grid">
          ${group.screens.map((sc) => tile(sc, group)).join('')}
          ${group.uploads ? `
            <label class="shot-upload" style="height:${SHOT_HEIGHT}px">${ICONS.image}<span>Upload</span>
              <input type="file" accept="image/*" multiple></label>` : ''}
        </div>
      </div>`).join('')}`;

  // Taking a screen off also takes it off the hand-made layout (its marks are kept for later).
  const takeOff = (id) => {
    const layout = data.screenLayout && { ...data.screenLayout };
    if (layout) delete layout[id];
    commit({ screens: picked.filter((x) => x !== id), screenLayout: layout && Object.keys(layout).length ? layout : null });
  };
  // Chooses a screen, or moves a chosen one, centered at `at` (slot px). With a point, or when the
  // layout is already by hand, every screen gets a hand-made place.
  const place = (id, at) => {
    const screen = byId[id];
    if (!picked.includes(id) && full) { showToast(`At most ${field.max} screens`); return; }
    const screens = picked.includes(id) ? picked : [...picked, id];
    if (!at && !data.screenLayout) { commit({ screens }); return; }
    const layout = { ...frozenLayout(data, picked.map((x) => byId[x]), field.box) };
    if (!layout[id] || at) {
      const others = Object.values(layout).filter((_, i) => Object.keys(layout)[i] !== id);
      const w = layout[id]?.w || (others.length ? others.reduce((sum, p) => sum + p.w, 0) / others.length : autoPlaces([screen], field.box)[0].w * 0.6);
      const h = w * frameRatio(screen);
      const center = at || { x: field.box.width / 2, y: field.box.height / 2 };
      layout[id] = { x: center.x - w / 2, y: center.y - h / 2, w };
    }
    board.selected = { id };
    commit({ screens, screenLayout: layout });
  };

  $$('.shot', el).forEach((btn) => {
    btn.addEventListener('click', () => (picked.includes(btn.dataset.id) ? takeOff(btn.dataset.id) : place(btn.dataset.id)));
    btn.addEventListener('dragstart', (e) => e.dataTransfer.setData('text/x-screen', btn.dataset.id));
  });
  $$('.shot-remove', el).forEach((btn) => btn.addEventListener('click', () => {
    state.uploads = state.uploads.filter((sc) => sc.id !== btn.dataset.id);
    if (picked.includes(btn.dataset.id)) takeOff(btn.dataset.id);
    else commit({});
  }));
  if (library.some((g) => g.screens.length)) el.append(createScreenBoard(field, data, picked.map((id) => byId[id]), commit, place));

  const upload = $('.shot-upload', el);
  const addFiles = async (files) => {
    const images = [...files].filter((file) => file.type.startsWith('image/'));
    if (!images.length) return;
    try {
      state.uploads.push(...await Promise.all(images.map(prepareScreenshot)));
      commit({});
      showToast(images.length === 1 ? 'Screenshot added to the list' : `${images.length} screenshots added to the list`);
    } catch (e) {
      console.error(e);
      showToast('Could not read the image');
    }
  };
  $('input', upload).addEventListener('change', (e) => addFiles(e.target.files));
  upload.addEventListener('dragover', (e) => { e.preventDefault(); upload.classList.add('over'); });
  upload.addEventListener('dragleave', () => upload.classList.remove('over'));
  upload.addEventListener('drop', (e) => { e.preventDefault(); upload.classList.remove('over'); addFiles(e.dataTransfer.files); });
  return el;
}

/* ---------- Layout board: screens placed by hand and color marks ---------- */

// Board state that outlives a redraw: the tool in use, what is selected, and whether it is enlarged.
const board = { tool: 'move', selected: null, expanded: false };
const MIN_SCREEN_WIDTH = 60; // slot px
const MIN_MARK_SIZE = 8; // slot px; a smaller drag is a click
const KEEP_INSIDE = 40; // slot px of a moved screen that stay in the slot

// The hand-made layout, or the automatic places as a starting point for one.
function frozenLayout(data, screens, box) {
  const places = screenPlaces(data, screens, box);
  return Object.fromEntries(screens.map((sc, i) => [sc.id, { x: places[i].x, y: places[i].y, w: places[i].w }]));
}

function createScreenBoard(field, data, screens, commit, place) {
  const { box } = field;
  const { width, height } = box;
  const ids = screens.map((sc) => sc.id);
  if (board.selected && !ids.includes(board.selected.id)) board.selected = null;
  const el = document.createElement('div');
  el.className = `shot-board${board.expanded ? ' expanded' : ''}`;
  el.tabIndex = -1;
  el.innerHTML = `
    <div class="shot-panel">
      <div class="shots-head">Layout</div>
      <div class="shot-tools">
        <div class="segmented">
          <button type="button" data-tool="move">Move</button>
          ${Object.entries(TASK_RESULT_COLORS).map(([key, st]) => `
            <button type="button" data-tool="${key}"><i style="background:${st.color}"></i>${st.label}</button>`).join('')}
        </div>
        <button type="button" class="icon-btn shot-expand" title="${board.expanded ? 'Close the large view' : 'Open in a large view'}" aria-label="${board.expanded ? 'Close the large view' : 'Open in a large view'}">${board.expanded ? ICONS.collapse : ICONS.expand}</button>
      </div>
      <div class="shot-stage" style="aspect-ratio:${width} / ${height}"><div class="shot-canvas" style="width:${width}px; height:${height}px"></div></div>
      ${field.notes && board.selected?.mark !== undefined ? `
        <div class="shot-note">
          <span>Note for this mark <em>optional · shown in a numbered box joined to the mark</em></span>
          <div class="shot-note-row">
            <label class="shot-note-num"><em>Number</em><input maxlength="3" aria-label="Number on the note"></label>
            <label class="shot-note-text"><em>Text</em><textarea rows="2" maxlength="${field.noteMax}" placeholder="What happened here"></textarea></label>
          </div>
        </div>` : ''}
      <div class="shot-foot">
        <p>${board.tool === 'move'
          ? `Drag screens here from the list. Move a screen, or pull its corner to resize it; what sticks out of the box is cut off.${field.notes ? ' Click a mark to give it a note.' : ''}`
          : `Draw a box over part of a screen to mark it as ${{ success: 'a success', challenging: 'challenging', fail: 'a fail' }[board.tool]}. Drag a mark to move it, or its corner to resize it.`}</p>
        ${data.screenLayout ? '<button type="button" class="link-btn shot-reset">Reset layout</button>' : ''}
      </div>
    </div>`;
  const stage = $('.shot-stage', el);
  const canvas = $('.shot-canvas', el);
  $$('[data-tool]', el).forEach((btn) => {
    btn.classList.toggle('on', btn.dataset.tool === board.tool);
    btn.addEventListener('click', () => { board.tool = btn.dataset.tool; board.selected = board.tool === 'move' ? board.selected : null; commit({}); });
  });
  $('.shot-expand', el).addEventListener('click', () => { board.expanded = !board.expanded; commit({}); });
  $('.shot-reset', el)?.addEventListener('click', () => { board.selected = null; commit({ screenLayout: null }); });
  el.addEventListener('click', (e) => { if (e.target === el) { board.expanded = false; commit({}); } }); // backdrop

  // The board is drawn at the slot's own size and scaled down to the stage.
  let scale = 1;
  new ResizeObserver(() => {
    scale = stage.clientWidth / width;
    canvas.style.transform = `scale(${scale})`;
    canvas.style.setProperty('--s', scale);
  }).observe(stage);

  // `view`: the page data as drawn, with the change being dragged.
  let view = data;
  const placeOf = (id) => screenPlaces(view, screens, box)[ids.indexOf(id)];
  const draw = () => {
    const sel = board.selected;
    let overlay = '';
    if (sel && sel.mark === undefined && board.tool === 'move') {
      const p = placeOf(sel.id);
      overlay = `<div class="shot-sel" data-kind="screen" style="left:${p.x}px; top:${p.y}px; width:${p.w}px; height:${p.h}px"></div>
        <b class="shot-handle" style="left:${Math.min(p.x + p.w, width)}px; top:${Math.min(p.y + p.h, height)}px"></b>`;
    } else if (sel && sel.mark !== undefined) {
      const m = view.screenMarks?.[sel.id]?.[sel.mark];
      if (m) {
        const box = screenInside(screens[ids.indexOf(sel.id)], placeOf(sel.id));
        const r = { x: box.x + m.x * box.w, y: box.y + m.y * box.h, w: m.w * box.w, h: m.h * box.h };
        overlay = `<div class="shot-sel mark" data-kind="mark" style="left:${r.x}px; top:${r.y}px; width:${r.w}px; height:${r.h}px">
            <button type="button" class="shot-del" title="Remove mark">${ICONS.close}</button></div>
          <b class="shot-handle" style="left:${r.x + r.w}px; top:${r.y + r.h}px"></b>`;
      }
    }
    canvas.innerHTML = (screens.length ? screensHtml(view, field, screens) : '<p class="shot-empty">Drag screens here</p>') + overlay;
    // A selected note: outlined, with a handle on its bottom-right corner to resize it.
    const note = sel && $(`.di-note[data-note="${CSS.escape(sel.id)}"][data-mark="${sel.mark}"]`, canvas);
    if (note && sel.note) {
      note.classList.add('is-selected');
      if (!canvas.isConnected) { requestAnimationFrame(() => { if (canvas.isConnected) draw(); }); return; } // measured once on the page
      canvas.insertAdjacentHTML('beforeend', `<b class="shot-handle note-handle" style="left:${note.offsetLeft + note.offsetWidth}px; top:${note.offsetTop + note.offsetHeight}px"></b>`);
    }
  };
  draw();

  let frame;
  const redraw = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(draw); };
  const point = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
  };
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  const marksOf = (id) => [...(view.screenMarks?.[id] || [])];
  const withMarks = (id, marks) => ({ ...view.screenMarks, [id]: marks });
  const removeMark = () => {
    const { id, mark } = board.selected;
    const marks = marksOf(id);
    marks.splice(mark, 1);
    board.selected = null;
    commit({ screenMarks: withMarks(id, marks) });
  };

  // One drag at a time: `move(pt)` updates `view`, release saves it.
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    el.focus({ preventScroll: true });
    if (e.target.closest('.shot-del')) { removeMark(); return; }
    const start = point(e);
    const screenEl = e.target.closest('.wf-screen');
    const sel = board.selected;
    let move;
    const noteEl = e.target.closest('.di-note');
    if (e.target.closest('.note-handle') && sel?.note) {
      const marks0 = marksOf(sel.id);
      const n0 = marks0[sel.mark].note;
      const h0 = $('.di-note.is-selected', canvas)?.offsetHeight || NOTE.minHeight;
      move = (pt) => {
        const marks = marksOf(sel.id);
        marks[sel.mark] = { ...marks[sel.mark], note: { ...n0, w: clamp(n0.w + pt.x - start.x, 160, width - n0.x), h: clamp(h0 + pt.y - start.y, NOTE.minHeight, height - n0.y) } };
        view = { ...view, screenMarks: withMarks(sel.id, marks) };
      };
    } else if (noteEl) {
      // Select a note (and its mark) and move it.
      const id = noteEl.dataset.note;
      const i = Number(noteEl.dataset.mark);
      board.selected = { id, mark: i, note: true };
      const n0 = marksOf(id)[i].note;
      move = (pt) => {
        const marks = marksOf(id);
        marks[i] = { ...marks[i], note: { ...n0, x: clamp(n0.x + pt.x - start.x, 0, width - n0.w), y: clamp(n0.y + pt.y - start.y, 0, height - 60) } };
        view = { ...view, screenMarks: withMarks(id, marks) };
      };
    } else if (e.target.closest('.shot-handle') && sel) {
      if (sel.mark === undefined) {
        const layout = frozenLayout(view, screens, box);
        const p0 = layout[sel.id];
        const ratio = frameRatio(screens[ids.indexOf(sel.id)]);
        move = (pt) => {
          const w = Math.max(MIN_SCREEN_WIDTH, p0.w + pt.x - start.x, (p0.w * ratio + pt.y - start.y) / ratio);
          view = { ...view, screenLayout: { ...layout, [sel.id]: { ...p0, w } } };
        };
      } else {
        const box = screenInside(screens[ids.indexOf(sel.id)], placeOf(sel.id));
        const m0 = marksOf(sel.id)[sel.mark];
        move = (pt) => {
          const marks = marksOf(sel.id);
          marks[sel.mark] = {
            ...m0,
            w: clamp(m0.w + (pt.x - start.x) / box.w, MIN_MARK_SIZE / box.w, 1 - m0.x),
            h: clamp(m0.h + (pt.y - start.y) / box.h, MIN_MARK_SIZE / box.h, 1 - m0.y),
          };
          view = { ...view, screenMarks: withMarks(sel.id, marks) };
        };
      }
    } else if (e.target.closest('.shot-sel.mark')) {
      const box = screenInside(screens[ids.indexOf(sel.id)], placeOf(sel.id));
      const m0 = marksOf(sel.id)[sel.mark];
      move = (pt) => {
        const marks = marksOf(sel.id);
        marks[sel.mark] = { ...m0, x: clamp(m0.x + (pt.x - start.x) / box.w, 0, 1 - m0.w), y: clamp(m0.y + (pt.y - start.y) / box.h, 0, 1 - m0.h) };
        view = { ...view, screenMarks: withMarks(sel.id, marks) };
      };
    } else if (e.target.closest('.di-mark') && screenEl) {
      // An existing mark, with any tool: drag it to move it, or drag its bottom-right corner to resize it.
      const id = screenEl.dataset.screen;
      const i = Number(e.target.closest('.di-mark').dataset.mark);
      board.selected = { id, mark: i };
      const box = screenInside(screens[ids.indexOf(id)], placeOf(id));
      const m0 = marksOf(id)[i];
      const grab = 16 / scale;
      const corner = start.x > box.x + (m0.x + m0.w) * box.w - grab && start.y > box.y + (m0.y + m0.h) * box.h - grab;
      move = (pt) => {
        const dx = (pt.x - start.x) / box.w;
        const dy = (pt.y - start.y) / box.h;
        const marks = marksOf(id);
        marks[i] = corner
          ? { ...m0, w: clamp(m0.w + dx, MIN_MARK_SIZE / box.w, 1 - m0.x), h: clamp(m0.h + dy, MIN_MARK_SIZE / box.h, 1 - m0.y) }
          : { ...m0, x: clamp(m0.x + dx, 0, 1 - m0.w), y: clamp(m0.y + dy, 0, 1 - m0.h) };
        view = { ...view, screenMarks: withMarks(id, marks) };
      };
      draw();
    } else if (board.tool !== 'move' && screenEl) {
      // Draw a new mark on this screen.
      const id = screenEl.dataset.screen;
      const box = screenInside(screens[ids.indexOf(id)], placeOf(id));
      const from = { x: clamp((start.x - box.x) / box.w, 0, 1), y: clamp((start.y - box.y) / box.h, 0, 1) };
      const marks0 = marksOf(id);
      board.selected = null;
      move = (pt) => {
        const to = { x: clamp((pt.x - box.x) / box.w, 0, 1), y: clamp((pt.y - box.y) / box.h, 0, 1) };
        const mark = { status: board.tool, x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), w: Math.abs(to.x - from.x), h: Math.abs(to.y - from.y) };
        const big = mark.w * box.w >= MIN_MARK_SIZE && mark.h * box.h >= MIN_MARK_SIZE;
        view = { ...view, screenMarks: withMarks(id, big ? [...marks0, mark] : marks0) };
        board.selected = big ? { id, mark: marks0.length } : null;
      };
      // After drawing, the form is redrawn (commit), so a new mark's note input appears.
    } else if (board.tool === 'move' && (screenEl || e.target.closest('.shot-sel'))) {
      // Select and move a screen.
      const id = screenEl ? screenEl.dataset.screen : sel.id;
      board.selected = { id };
      const layout = frozenLayout(view, screens, box);
      const p0 = layout[id];
      const h = p0.w * frameRatio(screens[ids.indexOf(id)]);
      move = (pt) => {
        const x = clamp(p0.x + pt.x - start.x, KEEP_INSIDE - p0.w, width - KEEP_INSIDE);
        const y = clamp(p0.y + pt.y - start.y, KEEP_INSIDE - h, height - KEEP_INSIDE);
        view = { ...view, screenLayout: { ...layout, [id]: { ...p0, x, y } } };
      };
      draw();
    } else {
      if (board.selected) {
        const hadNoteInput = field.notes && board.selected.mark !== undefined;
        board.selected = null;
        if (hadNoteInput) commit({}); else draw();
      }
      return;
    }
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    let moved = false;
    const onMove = (ev) => { moved = true; move(point(ev)); redraw(); };
    const onUp = () => {
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      cancelAnimationFrame(frame);
      if (moved && view !== data) commit({ screenLayout: view.screenLayout ?? null, screenMarks: view.screenMarks || {} });
      else if (field.notes) commit({}); // the selection decides which note input the form shows
      else draw();
    };
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
  });

  el.addEventListener('keydown', (e) => {
    if (['Delete', 'Backspace'].includes(e.key) && board.selected?.mark !== undefined) { e.preventDefault(); removeMark(); }
    if (e.key === 'Escape' && board.expanded) { board.expanded = false; commit({}); }
  });

  // The selected mark's note: typing redraws the slides and the board, not the form.
  // The number is filled in automatically (shown as the placeholder) unless one is typed.
  const noteInput = $('.shot-note textarea', el);
  const numInput = $('.shot-note-num input', el);
  if (noteInput) {
    const { id, mark } = board.selected;
    const note = data.screenMarks?.[id]?.[mark]?.note;
    noteInput.value = note?.text || '';
    numInput.value = note?.num || '';
    const autoNumber = () => {
      const noted = placedMarks(data, screens, screenPlaces(data, screens, box)).filter((p) => p.mark.note?.text?.trim());
      const at = noted.findIndex((p) => p.id === id && p.i === mark);
      return String(at < 0 ? noted.length + 1 : at + 1);
    };
    numInput.placeholder = autoNumber();
    const save = (changes) => {
      const marks = [...(data.screenMarks?.[id] || [])];
      const m = marks[mark];
      if (!m) return;
      const s = screens[ids.indexOf(id)];
      const inside = screenInside(s, screenPlaces(data, screens, box)[ids.indexOf(id)]);
      const rect = { x: inside.x + m.x * inside.w, y: inside.y + m.y * inside.h, w: m.w * inside.w, h: m.h * inside.h };
      marks[mark] = { ...m, note: { text: '', ...(m.note || newNotePlace(rect, box)), ...changes } };
      commit({ screenMarks: { ...data.screenMarks, [id]: marks } }, true);
      view = data;
      draw();
      numInput.placeholder = autoNumber();
    };
    [noteInput, numInput].forEach((input) => input.addEventListener('keydown', (e) => e.stopPropagation())); // Delete edits the text, not the mark
    noteInput.addEventListener('input', () => save({ text: noteInput.value }));
    numInput.addEventListener('input', () => save({ num: numInput.value.trim() }));
  }

  // Keep the keyboard on the board after a redraw, so Delete still removes the selected mark.
  if (board.selected && !noteInput) requestAnimationFrame(() => { if (el.isConnected) el.focus({ preventScroll: true }); });

  // Screens dragged from the list land where they are dropped.
  stage.addEventListener('dragover', (e) => {
    if (!e.dataTransfer.types.includes('text/x-screen')) return;
    e.preventDefault();
    stage.classList.add('over');
  });
  stage.addEventListener('dragleave', () => stage.classList.remove('over'));
  stage.addEventListener('drop', (e) => {
    const id = e.dataTransfer.getData('text/x-screen');
    stage.classList.remove('over');
    if (!id) return;
    e.preventDefault();
    place(id, point(e));
  });
  return el;
}

/* ---------- Page list: collapse to page numbers ---------- */

function renderNav() {
  $('.app').classList.toggle('nav-collapsed', state.navCollapsed);
  const btn = $('#btnNav');
  btn.innerHTML = ICONS.panel;
  btn.title = state.navCollapsed ? 'Expand the page list' : 'Collapse the page list';
}

$('#btnNav').addEventListener('click', () => {
  state.navCollapsed = !state.navCollapsed;
  renderNav();
  save();
});
renderNav();

/* ---------- Page list: select, duplicate, remove, drag to reorder ---------- */

const pageList = $('#pageList');

pageList.addEventListener('click', (e) => {
  const item = e.target.closest('.page-item');
  if (!item) return;
  const i = indexOf(item.dataset.id);
  const action = e.target.closest('[data-action]')?.dataset.action;

  if (action === 'duplicate') {
    const copy = { ...structuredClone(state.pages[i]), id: uid() };
    state.pages.splice(insertIndexAfter(i), 0, copy);
    select(copy.id);
  } else if (action === 'remove') {
    requestDelete(item.dataset.id);
  } else {
    select(item.dataset.id);
  }
});

let draggedId = null;
const clearDropMarkers = () => $$('.drop-before, .drop-after').forEach((el) => el.classList.remove('drop-before', 'drop-after'));

pageList.addEventListener('dragstart', (e) => {
  const item = e.target.closest('.page-item');
  draggedId = item.dataset.id;
  item.classList.add('dragging');
  e.dataTransfer.effectAllowed = 'move';
});

pageList.addEventListener('dragend', () => {
  draggedId = null;
  $$('.dragging').forEach((el) => el.classList.remove('dragging'));
  clearDropMarkers();
});

// Page order after dropping the dragged page before/after `targetId`, or null when that would
// shift a protected or pinned page: those never change position.
function reorderedPages(targetId, after) {
  const next = [...state.pages];
  const [moved] = next.splice(indexOf(draggedId), 1);
  next.splice(next.findIndex((p) => p.id === targetId) + (after ? 1 : 0), 0, moved);
  return next.every((p, i) => !isFixed(p) || state.pages[i] === p) ? next : null;
}

pageList.addEventListener('dragover', (e) => {
  const item = e.target.closest('.page-item');
  if (!draggedId || !item || item.dataset.id === draggedId) return;
  const rect = item.getBoundingClientRect();
  const after = e.clientY >= rect.top + rect.height / 2;
  clearDropMarkers();
  if (!reorderedPages(item.dataset.id, after)) return; // no drop marker, drop not allowed
  e.preventDefault();
  item.classList.add(after ? 'drop-after' : 'drop-before');
});

pageList.addEventListener('drop', (e) => {
  const item = e.target.closest('.page-item');
  if (!draggedId || !item || item.dataset.id === draggedId) return;
  e.preventDefault();
  const next = reorderedPages(item.dataset.id, item.classList.contains('drop-after'));
  if (!next) return;
  const movedId = draggedId;
  state.pages = next;
  select(movedId);
});

/* ---------- Preview: click to select, Ctrl/⌘ + wheel or pinch to zoom ---------- */

const preview = $('#preview');

preview.addEventListener('click', (e) => {
  if (e.target.closest('a')) e.preventDefault(); // links open from the PDF, not while editing
  const page = e.target.closest('.page');
  if (page) select(page.dataset.id, { scroll: false });
});

let toastTimer;
function showToast(text, duration = 2500) {
  const toast = $('#toast');
  toast.textContent = text;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), duration);
}

function setZoom(next, clientX, clientY) {
  const prev = state.zoom;
  const zoom = Math.min(ZOOM.max, Math.max(ZOOM.min, next));
  if (zoom === prev) return;

  // Keep the point under the cursor fixed while zooming.
  const rect = preview.getBoundingClientRect();
  const x = (clientX ?? rect.left + rect.width / 2) - rect.left;
  const y = (clientY ?? rect.top + rect.height / 2) - rect.top;
  const anchorX = preview.scrollLeft + x;
  const anchorY = preview.scrollTop + y;

  state.zoom = zoom;
  document.documentElement.style.setProperty('--zoom', zoom);
  preview.scrollLeft = (anchorX * zoom) / prev - x;
  preview.scrollTop = (anchorY * zoom) / prev - y;

  showToast(`${Math.round(zoom * 100)}%`, 900);
  save();
}

preview.addEventListener('wheel', (e) => {
  if (!e.ctrlKey && !e.metaKey) return;
  e.preventDefault();
  setZoom(state.zoom * Math.exp(-e.deltaY * 0.01), e.clientX, e.clientY);
}, { passive: false });

document.addEventListener('keydown', (e) => {
  if (!e.ctrlKey && !e.metaKey) return;
  const actions = { '=': state.zoom * 1.15, '+': state.zoom * 1.15, '-': state.zoom / 1.15, '0': ZOOM.initial };
  if (!(e.key in actions)) return;
  e.preventDefault();
  setZoom(actions[e.key]);
});

/* ---------- Modals ---------- */

const openModal = (id) => $(id).classList.add('open');
const closeModals = () => $$('.modal-bg.open').forEach((m) => m.classList.remove('open'));

$$('.close-x').forEach((b) => { b.innerHTML = ICONS.close; });
$$('.modal-bg').forEach((bg) => bg.addEventListener('click', (e) => {
  if (e.target === bg || e.target.closest('.close-x, .close-x-btn')) closeModals();
}));

document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModals(); });

/* Add page */
// Protected designs come with the deck; a pinned design can be added again only after it was deleted.
// Optional designs can be added any number of times. Protected and pinned ones exist at most once,
// so they are offered only while missing (a deleted protected page can be added back).
// Permanent and linked pages are never added by hand.
const addableTemplates = () => TEMPLATES.filter((t) => !t.permanent && !t.linkedTo
  && !((t.protected || t.pinned) && state.pages.some((p) => p.tpl === t.id)));

$('#btnAdd').addEventListener('click', () => {
  if (state.selected) revealedPages.add(state.selected);
  render();
  $('#tplGrid').innerHTML = addableTemplates().map((t) => `
    <button class="tpl-card" data-tpl="${t.id}">
      <div class="tpl-thumb"><div class="page">${t.render(slidesOf(t, { ...newPage(t).data, ...TEMPLATE_PREVIEWS[t.id] })[0])}</div></div>
      <b>${t.name}</b>
    </button>`).join('') || '<p class="modal-text">No page designs available to add yet.</p>';
  openModal('#pickerModal');
  fitText($('#tplGrid'));
});

$('#tplGrid').addEventListener('click', (e) => {
  const card = e.target.closest('.tpl-card');
  if (!card) return;
  const page = newPage(TEMPLATE_BY_ID[card.dataset.tpl]);
  const i = indexOf(state.selected);
  state.pages.splice(i < 0 ? state.pages.length : insertIndexAfter(i), 0, page);
  closeModals();
  select(page.id);
});

/* ---------- Protected pages: deleting one notifies the manager ---------- */

const pageLabel = (page) => TEMPLATE_BY_ID[page.tpl].name;

// New pages are never inserted inside the protected and pinned block at the top.
function insertIndexAfter(i) {
  return Math.max(i + 1, state.pages.findLastIndex(isTopBlock) + 1);
}

let pendingAction = null;

// notify: { pageName, pageNo, reportName } when a protected page is deleted (the manager is emailed), otherwise null.
function confirmAction({ title, text, submitLabel, notify, apply }) {
  pendingAction = { notify, apply };
  $('#confirmTitle').textContent = title;
  $('#confirmText').innerHTML = text;
  $('#confirmSubmit').textContent = submitLabel;
  $('#lockedFields').hidden = !notify;
  $('#userName').required = !!notify;
  $('#userName').value = '';

  openModal('#confirmModal');
  (notify ? $('#userName') : $('#confirmSubmit')).focus();
}

// The page is deleted right away; the manager's email is for information only and is sent in
// the background, so a failed email never blocks the deletion.
$('#confirmForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const { notify, apply } = pendingAction;

  if (notify) {
    notifyManager({ userName: $('#userName').value.trim(), ...notify }).catch((err) => {
      console.error(err);
      showToast('The page was deleted, but the email to your manager could not be sent.', 4000);
    });
  }

  apply();
  pendingAction = null;
  closeModals();
  render();
});

function requestDelete(id) {
  const i = indexOf(id);
  const page = state.pages[i];
  if (isPermanent(page) || isLinked(page)) return;
  const linked = state.pages.filter((p) => TEMPLATE_BY_ID[p.tpl].linkedTo === page.tpl);
  confirmAction({
    title: 'Delete page',
    text: `<b>${i + 1}. ${escapeHtml(pageLabel(page))}</b> will be deleted${linked.map((p) => `, together with <b>${escapeHtml(pageLabel(p))}</b>`).join('')}. This cannot be undone.`,
    submitLabel: 'Delete',
    notify: isProtected(page) ? { pageName: pageLabel(page), pageNo: i + 1, reportName: coverTitle() } : null,
    apply: () => {
      state.pages.splice(indexOf(id), 1);
      if (state.selected === id) state.selected = state.pages[Math.max(0, i - 1)]?.id;
    },
  });
}


/* PDF export */
$('#btnPdf').addEventListener('click', () => {
  const incomplete = state.pages.filter(isPageInvalid);
  if (incomplete.length) {
    showAllErrors = true;
    render();
    const pages = incomplete.length === 1 ? '1 page has' : `${incomplete.length} pages have`;
    showToast(`${pages} empty or invalid fields. Complete the pages marked with “!”.`, 4000);
    return;
  }

  const input = $('#reportName');
  input.value = state.reportName || coverTitle();
  $('#pdfVersions').classList.remove('invalid');
  renderTranslationSteps();
  openModal('#pdfModal');
  input.select();
});

// Claude's pasted replies, kept while the page is open so closing the dialog loses nothing.
const translationReplies = { en: '', az: '' };
const shortenedReplies = { en: '', az: '' };
const TOO_LONG_ERROR = 'Some translations are too long for their slides. Shorten them below.'; // Claude's replies to "shorten these", by language
const chosenVersions = () => $$('#pdfVersions input:checked').map((box) => box.value);

// One step per translated version: copy the request for Claude, paste the reply back.
function renderTranslationSteps() {
  $('#translationSteps').innerHTML = chosenVersions().filter((v) => TRANSLATIONS[v]).map((lang) => `
    <div class="translation-step">
      <div class="field-head">
        <label for="reply-${lang}">${TRANSLATIONS[lang].name} translation</label>
        <button type="button" class="btn secondary" data-copy="${lang}">Copy text</button>
      </div>
      <ol>
        <li>Copy the text and paste it into a Claude chat.</li>
        <li>Paste Claude’s whole reply below.</li>
      </ol>
      <div class="field">
        <textarea id="reply-${lang}" data-lang="${lang}" placeholder="Paste Claude’s reply here…"></textarea>
        <p class="error-text"></p>
      </div>
      <div class="shorten" data-shorten-box="${lang}" hidden>
        <p class="shorten-text"></p>
        <ul class="shorten-list"></ul>
        <ol>
          <li><button type="button" class="link-btn" data-shorten="${lang}">Copy a request to shorten them</button> and paste it into the same Claude chat.</li>
          <li>Paste Claude’s reply below.</li>
        </ol>
        <div class="field">
          <textarea id="short-${lang}" data-short="${lang}" placeholder="Paste the shortened reply here…"></textarea>
          <p class="error-text"></p>
        </div>
      </div>
    </div>`).join('');
  $$('#translationSteps textarea[data-lang]').forEach((area) => { area.value = translationReplies[area.dataset.lang]; });
  $$('#translationSteps textarea[data-short]').forEach((area) => { area.value = shortenedReplies[area.dataset.short]; });
  Object.keys(TRANSLATIONS).forEach(checkTranslationLength);
}

// The reply with the shortened values in place; throws when either reply cannot be read.
function translationWithShortened(lang) {
  const translated = parseTranslation(translationReplies[lang], state.pages);
  if (!shortenedReplies[lang].trim()) return translated;
  const known = Object.keys(translated);
  const shortened = parseShortened(shortenedReplies[lang]);
  return { ...translated, ...Object.fromEntries(Object.entries(shortened).filter(([id]) => known.includes(id))) };
}

// Lists the translations that are longer than their slide allows, with a way to shorten them.
// Returns the list (empty when everything fits or the reply cannot be read yet).
function checkTranslationLength(lang) {
  const box = $(`[data-shorten-box="${lang}"]`);
  if (!box) return [];
  let items = [];
  let translated = {};
  try {
    translated = translationWithShortened(lang);
    items = tooLongTranslations(translated, state.pages);
  } catch { /* an unreadable reply is reported when the PDF is made */ }
  box.hidden = !items.length;
  box.translated = translated;
  box.items = items;
  if (!items.length) {
    // Shortened enough: the earlier "too long" error under the reply goes away.
    const field = $(`#reply-${lang}`)?.closest('.field');
    if (field && $('.error-text', field).textContent === TOO_LONG_ERROR) {
      field.classList.remove('invalid');
      $('.error-text', field).textContent = '';
    }
  }
  if (items.length) {
    $('.shorten-text', box).textContent = `${items.length === 1 ? 'One translation is' : `${items.length} translations are`} too long for the slide:`;
    $('.shorten-list', box).innerHTML = items.map((item) => `<li>${escapeHtml(item.where)} <span>${item.length}/${item.max}</span></li>`).join('');
  }
  return items;
}

$('#pdfVersions').addEventListener('change', () => {
  $('#pdfVersions').classList.remove('invalid');
  renderTranslationSteps();
});

$('#translationSteps').addEventListener('input', (e) => {
  const { lang, short } = e.target.dataset;
  if (lang) translationReplies[lang] = e.target.value;
  if (short) shortenedReplies[short] = e.target.value;
  e.target.closest('.field').classList.remove('invalid');
  checkTranslationLength(lang || short);
});

$('#translationSteps').addEventListener('click', async (e) => {
  const lang = e.target.closest('[data-copy]')?.dataset.copy;
  const shortLang = e.target.closest('[data-shorten]')?.dataset.shorten;
  if (!lang && !shortLang) return;
  try {
    if (shortLang) {
      const box = $(`[data-shorten-box="${shortLang}"]`);
      await navigator.clipboard.writeText(shortenRequest(shortLang, box.items, box.translated));
    } else {
      await navigator.clipboard.writeText(translationRequest(lang, state.pages));
    }
    showToast('Copied. Paste it into the Claude chat.');
  } catch {
    showToast('The text could not be copied. Please try again.', 4000);
  }
});

// Checks the chosen versions; returns [{ fileName, options }] for each PDF, or null (errors shown).
function pdfVersions(name) {
  const chosen = chosenVersions();
  if (!chosen.length) {
    $('#pdfVersions').classList.add('invalid');
    return null;
  }
  let valid = true;
  const versions = chosen.map((version) => {
    if (version === 'original') return { fileName: name, options: {} };
    try {
      parseTranslation(translationReplies[version], state.pages);
    } catch (err) {
      const field = $(`#reply-${version}`).closest('.field');
      $('.error-text', field).textContent = translationReplies[version].trim() ? err.message : 'Paste Claude’s reply here.';
      field.classList.add('invalid');
      valid = false;
      return null;
    }
    let translated;
    try {
      translated = translationWithShortened(version);
    } catch (err) {
      const field = $(`#short-${version}`).closest('.field');
      $('.error-text', field).textContent = err.message;
      field.classList.add('invalid');
      valid = false;
      return null;
    }
    // Every translated text must fit its slide before the PDF is made.
    if (checkTranslationLength(version).length) {
      const field = $(`#reply-${version}`).closest('.field');
      $('.error-text', field).textContent = TOO_LONG_ERROR;
      field.classList.add('invalid');
      valid = false;
      return null;
    }
    const pages = translatedPages(state.pages, translated);
    return { fileName: name + TRANSLATIONS[version].fileSuffix, options: { pages, language: version } };
  });
  return valid ? versions : null;
}

// Each chosen version is built in the browser and saved straight away (see pdf.js), named after the report.
$('#pdfForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  state.reportName = $('#reportName').value.trim();
  save();
  const versions = pdfVersions(state.reportName);
  if (!versions) return;
  closeModals();

  const button = $('#btnPdf');
  button.disabled = true;
  try {
    for (const [i, { fileName, options }] of versions.entries()) {
      showToast(versions.length > 1 ? `Preparing PDF ${i + 1} of ${versions.length}…` : 'Preparing the PDF…', 120000);
      await downloadPdf(fileName, options);
    }
    showToast(versions.length > 1 ? 'The PDFs have been downloaded.' : 'The PDF has been downloaded.');
  } catch (err) {
    console.error(err);
    showToast('The PDF could not be created. Please try again.', 4000);
  } finally {
    button.disabled = false;
  }
});

/* ---------- Init ---------- */

document.documentElement.style.setProperty('--zoom', state.zoom);
// The page is drawn once the images are back from IndexedDB and the fonts have loaded (text
// fitting and measuring need the real font).
Promise.allSettled([restoreImages(), document.fonts.ready]).then(() => render());
