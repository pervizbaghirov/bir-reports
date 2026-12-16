/*
 * Presentation slide designs (1920×1080, built from the Birbank Figma file).
 * To add a design, append an object to TEMPLATES:
 *   id         unique key
 *   name       label shown in the editor
 *   base       part of the default deck, added once in TEMPLATES order
 *   protected  can't be added, duplicated or moved; deleting it notifies the manager
 *   permanent  protected page that can't be deleted at all
 *   pinned     optional, at most once, can't be moved: always placed right after the protected pages
 *   linkedTo   id of the page this one is generated from: it exists exactly while that page does, shows that
 *              page's data, has no fields and can't be added, moved, duplicated or deleted by hand
 *   fromEnd    position counted from the end of the deck (3 = third from last); such a page can't be moved
 *   linkedNote linked pages: what to do on the source page, shown in the editor
 *   split      optional (data) => [data, ...]: spreads content that doesn't fit over several identical slides
 *   fields     form inputs, all required: { key, label, type: text | links | richtext | list | table | screens | prototype | legend | …, default?, max?, toggle?, hint? }
 *              list     numbered rich text items: { min, itemLabel, fit, maxLines? } (fit = space for one item);
 *                       with `statuses` each item is { text, status } and gets a color choice under it
 *                       (`statusName` names that choice in error messages, default "color")
 *              paged    richtext: one item per line, overflow goes to extra slides; fit = space per slide,
 *                       countLabel = [singular, plural] for the counter; bullets: false hides the list button
 *              fit      richtext: { className, width, height, lineHeight? } of the slide box the text must fit in;
 *                       with lineHeight a "limit reached" note shows once no further line fits
 *              placeholder  grey hint shown in an empty input
 *              max      text: character limit, sized so the text fits its slot; links: maximum number of links
 *              titleMax links: character limit of a link title
 *              toggle   show/hide switch; a hidden field is optional and left out of the slide
 *              addable  starts absent: an "Add" button adds it (then it is required), a delete icon removes it
 *              removable starts present (required) but can be removed with a delete icon and added back (`addLabel`)
 *              legend   (type) true/false: the Success / Challenging / Fail legend, removed and added back with buttons
 *              prototype (type) Figma prototype flows; each flow's screens and connections come from a
 *                       .birflow file of the Figma plugin (see figma.js) and are drawn on a slide of its own;
 *                       max = number of flows, labelMax = arrow label limit
 *              screens  (type) 1 to `max` screens chosen from the screen list: the wireflows' screens and
 *                       uploaded screenshots (screenLibrary in app.js); stored as screen ids
 *   render     (data, ctx) => HTML; ctx = { pageNo, total }
 *              Mark single-line text with `data-fit data-fit-min="<px>"` to shrink its font until it fits.
 */

/* Fixed slide text in Azerbaijani, used when a PDF is made in Azerbaijani (see translate.js).
   English is the default; slideText() returns the text in the language being rendered. */
const SLIDE_TEXT_AZ = {
  Researcher: 'Tədqiqatçı',
  Designer: 'Dizayner',
  Intern: 'Təcrübəçi',
  Tribe: 'Tribe', // team terms are kept as used in the bank
  Squad: 'Squad',
  Date: 'Tarix',
  Quarter: 'Rüb',
  Wireflow: 'Wireflow', // design term, kept
  'Research Methodology': 'Tədqiqat metodologiyası',
  'Research Goals': 'Tədqiqatın məqsədləri',
  'Research Method': 'Tədqiqat metodu',
  Segmentation: 'Seqmentasiya',
  'Sample Size': 'Seçmənin həcmi',
  Hypotheses: 'Fərziyyələr',
  'Research Questions': 'Tədqiqat sualları',
  'Rainbow Sheet': 'Rainbow cədvəli',
  'Task name': 'Tapşırığın adı',
  Success: 'Uğurlu',
  Challenging: 'Çətin',
  Fail: 'Uğursuz',
  'Task Results': 'Tapşırıqların nəticələri',
  'Detailed Information': 'Ətraflı məlumat',
  Summary: 'Yekun',
  Results: 'Nəticələr',
  Recommendations: 'Tövsiyələr',
  'Hypotheses Results': 'Fərziyyələrin nəticələri',
  Approved: 'Təsdiqləndi',
  'Not enough data': 'Məlumat kifayət deyil',
  Rejected: 'Təsdiqlənmədi',
  'Thank You!': 'Təşəkkür edirik!',
};
let slideLanguage = 'en';
const slideText = (text) => (slideLanguage === 'az' && SLIDE_TEXT_AZ[text]) || text;

const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const withBreaks = (s) => escapeHtml(s).replace(/\n/g, '<br>');

// Show/hide state of a toggleable or addable field is stored as `<key>Visible` in the page data.
// Toggleable fields start shown; addable fields start absent.
const isShown = (data, field) => (field.addable
  ? data[`${field.key}Visible`] === true
  : data[`${field.key}Visible`] !== false);

// The two faint diamond shapes behind every content slide.
const bgShapes = () => `
  <img class="bg-shape bg-shape-1" src="assets/shapes/bg-shape-1.svg" alt="">
  <img class="bg-shape bg-shape-2" src="assets/shapes/bg-shape-2.svg" alt="">`;

// Rich text keeps only paragraphs, line breaks, bold and bullet lists; everything else is unwrapped.
const RICH_TAGS = { P: 'p', DIV: 'p', BR: 'br', B: 'b', STRONG: 'b', UL: 'ul', LI: 'li' };

function sanitizeRichText(html) {
  const source = document.createElement('template');
  source.innerHTML = String(html ?? '');
  const clean = (node) => [...node.childNodes].map((child) => {
    if (child.nodeType === Node.TEXT_NODE) return escapeHtml(child.textContent);
    if (child.nodeType !== Node.ELEMENT_NODE || ['SCRIPT', 'STYLE'].includes(child.tagName)) return '';
    const tag = RICH_TAGS[child.tagName];
    if (child.tagName === 'SPAN' && /bold|[6-9]00/.test(child.style.fontWeight)) return `<b>${clean(child)}</b>`;
    if (!tag) return clean(child);
    return tag === 'br' ? '<br>' : `<${tag}>${clean(child)}</${tag}>`;
  }).join('');
  return clean(source.content);
}

// Off-screen slide used to measure how tall some content renders; returns the first element's height.
let measureRoot;
function measureHeight(html) {
  if (!measureRoot) {
    measureRoot = document.createElement('div');
    measureRoot.className = 'page measure';
    document.body.append(measureRoot);
  }
  measureRoot.innerHTML = html;
  return measureRoot.firstElementChild.scrollHeight;
}

const richTextIsEmpty = (html) => {
  const el = document.createElement('div');
  el.innerHTML = sanitizeRichText(html);
  return !el.textContent.trim();
};

// Each non-empty line of rich text as HTML (used for "one item per line" inputs):
// paragraphs and list items are lines, and so are runs of loose text separated by <br>.
function richTextLines(html) {
  const el = document.createElement('div');
  el.innerHTML = sanitizeRichText(html);
  const lines = [];
  let current = '';
  const flush = () => {
    if (!richTextIsEmpty(current)) lines.push(current);
    current = '';
  };
  el.childNodes.forEach((node) => {
    if (node.nodeName === 'P') { flush(); current = node.innerHTML; flush(); }
    else if (node.nodeName === 'UL') { flush(); node.querySelectorAll('li').forEach((li) => { current = li.innerHTML; flush(); }); }
    else if (node.nodeName === 'BR') flush();
    else current += node.nodeType === Node.TEXT_NODE ? escapeHtml(node.textContent) : node.outerHTML;
  });
  flush();
  return lines;
}

// Groups items (by index) into slides: items keep their order, each slide holds as many as fit
// in `area` px with `gap` px between them. An item taller than the area gets a slide of its own.
function paginate(heights, area, gap) {
  const slides = [[]];
  let used = 0;
  heights.forEach((height, i) => {
    const needed = slides.at(-1).length ? gap + height : height;
    if (used + needed > area && slides.at(-1).length) {
      slides.push([]);
      used = height;
    } else {
      used += needed;
    }
    slides.at(-1).push(i);
  });
  return slides;
}

// Returns an absolute http(s) URL (adding https:// when the scheme is missing), or '' if invalid.
function normalizeUrl(raw) {
  const value = String(raw ?? '').trim();
  if (!value) return '';
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(value) ? value : `https://${value}`);
    return ['http:', 'https:'].includes(url.protocol) && url.hostname.includes('.') ? url.href : '';
  } catch {
    return '';
  }
}

/* Device mockups. A screen is shown in the frame of its device: a phone, a tablet, or a browser
   window for web. `ratio` is the usual screen height ÷ width, used when a screen's own shape is
   outside `ratios`; `bar` is the browser's top bar, and the frame sizes are parts of the mockup
   width. `perRow`: most screens in one row of a wireflow. */
const DEVICES = {
  mobile: { label: 'Mobile', ratio: 812 / 375, ratios: [1.6, 2.4], bar: 0, border: 0.03, radius: 0.13, inner: 0.1, perRow: 6 },
  tablet: { label: 'Tablet', ratio: 4 / 3, ratios: [0.65, 1.5], bar: 0, border: 0.025, radius: 0.06, inner: 0.035, perRow: 4 },
  web: { label: 'Web', ratio: 900 / 1440, ratios: [0.5, 0.8], bar: 0.04, border: 0.004, radius: 0.015, inner: 0.011, perRow: 3 },
};
const deviceOf = (screen) => (DEVICES[screen.device] ? screen.device : 'mobile');

// Height ÷ width of a screen as shown: its own shape, unless that is unusual for its device
// (a long scrolling page then shows its top part).
function screenRatio(screen) {
  const { ratio, ratios } = DEVICES[deviceOf(screen)];
  const own = screen.h / screen.w;
  return own >= ratios[0] && own <= ratios[1] ? own : ratio;
}
// Height ÷ width of the whole mockup, the browser bar included.
const frameRatio = (screen) => screenRatio(screen) + DEVICES[deviceOf(screen)].bar;

// Frame thickness of a mockup `w` px wide.
const frameBorder = (screen, w) => { const d = DEVICES[deviceOf(screen)]; return Math.max(d.bar ? 1.5 : 3, w * d.border); };

// A screen in its device mockup, placed at { x, y, w, h } (the mockup's outer box); `inside` is
// drawn over the screen (e.g. marks).
function mockup(screen, { x, y, w, h }, inside = '') {
  const device = deviceOf(screen);
  const d = DEVICES[device];
  return `
    <div class="wf-screen ${device}" data-screen="${escapeHtml(screen.id)}" style="left:${x}px; top:${y}px; width:${w}px; height:${h}px;
      border-width:${frameBorder(screen, w)}px; border-radius:${w * d.radius}px">
      ${d.bar ? `<div class="wf-bar" style="font-size:${w * d.bar}px"><i></i><i></i><i></i></div>` : ''}
      <img src="${screen.image}" alt="${escapeHtml(screen.name)}" style="border-radius:${w * d.inner}px">
      ${inside}
    </div>`;
}

/* Wireflow diagram: the prototype's screens in columns by how many steps they are from the start
   screen, joined by dashed arrows (a shared trunk from each screen, then one branch per target).
   With a screen range only those screens are drawn; "• • •" before or after them shows that the
   flow goes on. Screens are drawn in their device's mockup. A phone flow longer than 6 steps is
   split evenly over rows; web (3 a row) and tablet (4 a row) fill a row before starting the next.
   Everything is scaled to fit the 1820 × 926 slot. */
// gapX: space between columns for the arrows, about half a screen wide, within [min, max].
// stub: room for a "• • •" marker and its arrow, added to gapX.
const FLOW_BOX = { width: 1820, height: 926, gapX: { ratio: 0.45, min: 70, max: 200 }, gapY: 40, rowGap: 70, stub: 60 };

// Screens shown (1-based, inclusive): the whole flow unless a range was chosen.
function flowRange(flow) {
  const count = flow.screens?.length || 0;
  const from = Math.min(Math.max(1, flow.range?.from || 1), count);
  const to = Math.min(Math.max(from, flow.range?.to || count), count);
  return { from, to, count };
}

// A single line of text cut to `width` px, ending with "…" (for SVG text, which cannot do it itself).
// The cut is in the text, so the PDF shows the same.
const WF_LABEL_FONT = '600 22px Inter'; // .wf-arrows text
let measureCanvas;
// Width in px of one line of `text` in a CSS `font` (e.g. '600 24px Inter').
function textWidth(text, font) {
  measureCanvas ??= document.createElement('canvas').getContext('2d');
  measureCanvas.font = font;
  return measureCanvas.measureText(String(text ?? '')).width;
}
function fitLine(text, width, font) {
  if (textWidth(text, font) <= width) return text;
  let cut = text;
  while (cut.length > 1 && textWidth(`${cut.trimEnd()}…`, font) > width) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

function flowDiagram(flow) {
  const { screens, edges, start } = flow;
  const device = deviceOf(flow);
  // Layout sizes are the mockups' (a browser bar makes a web screen taller).
  const byId = Object.fromEntries(screens.map((s) => {
    const screen = { ...s, device };
    return [s.id, { ...screen, h: s.w * frameRatio(screen) }];
  }));
  // Steps from the start screen, over the whole flow (so a range keeps the flow's own columns).
  const depth = { [start]: 0 };
  const queue = [start];
  for (let i = 0; i < queue.length; i += 1) {
    edges.filter((e) => e.from === queue[i] && byId[e.to] && !(e.to in depth)).forEach((e) => {
      depth[e.to] = depth[queue[i]] + 1;
      queue.push(e.to);
    });
  }
  const { from, to } = flowRange(flow);
  const shownList = screens.slice(from - 1, to).map((s) => s.id);
  const shown = new Set(shownList);
  const byDepth = {};
  shownList.forEach((id) => { (byDepth[depth[id] ?? 0] ??= []).push(id); });
  const columns = Object.keys(byDepth).sort((a, b) => a - b).map((d) => byDepth[d]);
  const column = {};
  columns.forEach((ids, c) => ids.forEach((id) => { column[id] = c; }));
  // Shown screens reached from hidden ones, and shown screens that lead on to hidden ones.
  const unique = (ids) => [...new Set(ids)];
  const comesFrom = unique(edges.filter((e) => byId[e.from] && !shown.has(e.from) && shown.has(e.to)
    && (depth[e.from] ?? 0) < (depth[e.to] ?? 0)).map((e) => e.to));
  const leadsOn = unique(edges.filter((e) => byId[e.to] && shown.has(e.from) && !shown.has(e.to)
    && (depth[e.to] ?? 0) > (depth[e.from] ?? 0)).map((e) => e.from));

  const { width, height, gapY, rowGap, stub } = FLOW_BOX;
  const rowCount = Math.ceil(columns.length / DEVICES[device].perRow);
  const perRow = device === 'mobile' ? Math.ceil(columns.length / rowCount) : DEVICES[device].perRow;
  const rows = Array.from({ length: rowCount }, (_, r) => columns.slice(r * perRow, (r + 1) * perRow)).filter((r) => r.length);
  const bandHeight = (height - rowGap * (rows.length - 1)) / rows.length;
  // Room for the markers: before the first column of the first row, after the last column of the last row.
  const lead = (r) => (r === 0 && comesFrom.some((id) => column[id] === 0) ? 1 : 0);
  const tail = (r) => (r === rows.length - 1 && leadsOn.some((id) => column[id] === columns.length - 1) ? 1 : 0);

  const colWidth = (ids) => Math.max(...ids.map((id) => byId[id].w));
  const rowWidth = (row) => row.reduce((sum, ids) => sum + colWidth(ids), 0);
  // Gaps in the row, markers included. With several rows, one more gap (half on each side) leaves
  // room for the arrows that run on to the next row.
  const slots = (r) => rows[r].length - 1 + lead(r) + tail(r) + (rows.length > 1 ? 1 : 0);
  const widest = rows.reduce((a, _, r) => (rowWidth(rows[r]) > rowWidth(rows[a]) ? r : a), 0);
  const heightScale = Math.min(...columns.map((ids) => (bandHeight - gapY * (ids.length - 1)) / ids.reduce((sum, id) => sum + byId[id].h, 0)));
  // Long flows get narrower gaps, so the screens stay as large as possible.
  const { ratio, min, max } = FLOW_BOX.gapX;
  const avgWidth = rowWidth(rows[widest]) / rows[widest].length;
  const stubs = (r) => stub * (lead(r) + tail(r));
  const firstScale = Math.min((width - stubs(widest)) / (rowWidth(rows[widest]) + ratio * avgWidth * slots(widest)), heightScale);
  const gapX = Math.min(max, Math.max(min, ratio * avgWidth * firstScale));
  const scale = Math.min(...rows.map((row, r) => (width - gapX * slots(r) - stubs(r)) / rowWidth(row)), heightScale);

  // Screen boxes in slot pixels. Rows start at the same left edge; the whole diagram is centered.
  const box = {};
  const fullWidth = (r) => rowWidth(rows[r]) * scale + gapX * slots(r) + stubs(r);
  const usedWidth = Math.max(...rows.map((_, r) => fullWidth(r)));
  const usedHeight = rows.length * Math.max(...columns.map((ids) => ids.reduce((sum, id) => sum + byId[id].h * scale, 0) + gapY * (ids.length - 1)))
    + rowGap * (rows.length - 1);
  const rowHeight = (usedHeight - rowGap * (rows.length - 1)) / rows.length;
  const left = (width - usedWidth) / 2 + (rows.some((_, r) => lead(r)) ? gapX + stub : 0) + (rows.length > 1 ? gapX / 2 : 0);
  rows.forEach((row, r) => {
    const top = (height - usedHeight) / 2 + r * (rowHeight + rowGap);
    let x = left;
    row.forEach((ids) => {
      const cw = colWidth(ids) * scale;
      const colHeight = ids.reduce((sum, id) => sum + byId[id].h * scale, 0) + gapY * (ids.length - 1);
      let y = top + (rowHeight - colHeight) / 2;
      ids.forEach((id) => {
        const w = byId[id].w * scale;
        const h = byId[id].h * scale;
        box[id] = { x: x + (cw - w) / 2, y, w, h, right: x + cw, row: r, rowBottom: top + rowHeight };
        y += h + gapY;
      });
      x += cw + gapX;
    });
  });

  // Only forward connections are drawn (a "back" button would point into an earlier column).
  // An arrow to the next row runs down below its row, back to the left, then into the screen.
  const forward = edges.filter((e) => box[e.from] && box[e.to] && column[e.to] > column[e.from]);
  const arrows = forward.map((e) => {
    const a = box[e.from];
    const b = box[e.to];
    const y1 = a.y + a.h / 2;
    const y2 = b.y + b.h / 2;
    const elbow = a.right + gapX / 2;
    const end = b.x - 9; // the arrowhead reaches 7.5px past the line end
    let d = `M${a.x + a.w} ${y1} H${elbow} V${y2} H${end}`;
    let labelX = elbow;
    if (b.row > a.row) {
      const between = a.rowBottom + rowGap / 2;
      labelX = b.x - gapX / 2;
      d = `M${a.x + a.w} ${y1} H${elbow} V${between} H${labelX} V${y2} H${end}`;
    }
    const label = e.label ? `<text x="${labelX}" y="${y2 - 16}" text-anchor="middle">${escapeHtml(fitLine(e.label, gapX - 12, WF_LABEL_FONT))}</text>` : '';
    return `<path d="${d}" marker-end="url(#wf-arrow)"/>${label}`;
  });

  // "• • •" then an arrow into a screen reached from hidden screens; an arrow then "• • •" after
  // a screen that leads on to hidden ones.
  const dots = (cx, cy) => [-16, 0, 16].map((dx) => `<circle class="wf-dot" cx="${cx + dx}" cy="${cy}" r="5"/>`).join('');
  const markers = [
    // Only at the outer columns, where room was kept for them.
    ...comesFrom.filter((id) => column[id] === 0).map((id) => {
      const b = box[id];
      const y = b.y + b.h / 2;
      const cx = b.x - gapX - stub / 2;
      return `${dots(cx, y)}<path d="M${cx + stub / 2} ${y} H${b.x - 9}" marker-end="url(#wf-arrow)"/>`;
    }),
    ...leadsOn.filter((id) => column[id] === columns.length - 1).map((id) => {
      const a = box[id];
      const y = a.y + a.h / 2;
      const cx = a.right + gapX + stub / 2;
      return `<path d="M${a.x + a.w} ${y} H${cx - stub / 2 - 9}" marker-end="url(#wf-arrow)"/>${dots(cx, y)}`;
    }),
  ];

  return `
    <svg class="wf-arrows" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
      <defs><marker id="wf-arrow" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
        <path d="M0 0 10 5 0 10z"/></marker></defs>
      ${arrows.join('')}
      ${markers.join('')}
    </svg>
    ${Object.entries(box).map(([id, b]) => mockup(byId[id], b)).join('')}`;
}

const COVER_META = [
  { key: 'researcher', label: 'Researcher', placeholder: 'Full name', max: 26 },
  { key: 'designer', label: 'Designer', placeholder: 'Full name', max: 26 },
  { key: 'intern', label: 'Intern', placeholder: 'Full name', max: 26, toggle: true },
  { key: 'tribe', label: 'Tribe', placeholder: 'Tribe name', max: 26 },
  { key: 'squad', label: 'Squad', placeholder: 'Squad name', max: 26 },
  { key: 'date', label: 'Date', placeholder: 'DD.MM.YYYY', max: 10, format: 'date' }, // day.month.year
  { key: 'quarter', label: 'Quarter', placeholder: 'Quarter', max: 12 },
];

// Optional location label at the top right of the headline (icon + name).
const BRANCH_FIELD = {
  key: 'branch',
  label: 'Branch',
  type: 'text',
  addable: true,
  addLabel: 'Add branch',
  placeholder: 'Branch name',
  max: 40,
};

const METHODOLOGY_CARDS = [
  { key: 'goals', title: 'Research Goals', placeholder: 'Write the goals of the research…' },
  { key: 'method', title: 'Research Method', placeholder: 'Describe the research method…' },
  { key: 'segmentation', title: 'Segmentation', placeholder: 'List the user segments…' },
  { key: 'sampleSize', title: 'Sample Size', placeholder: 'Write the number of participants…' },
];

const HYP_AREA_HEIGHT = 866; // 1080 − 164 top − 50 bottom margin
const HYP_GAP = 35;
const HYP_TEXT_WIDTH = 1731; // 1820 − 65 number badge − 24 gap
const HYP_MAX_LINES = 2;
const HYP_LINE_HEIGHT = 28 * 1.45; // .hyp-text font size × line height

// Result chosen under each hypothesis; it colors the number on the Hypotheses Results slide.
// Keys match the Task Results ones so both slides share the legend icons.
const HYPOTHESIS_RESULTS = {
  success: { label: 'Approved', color: '#1EB649' },
  challenging: { label: 'Not enough data', short: 'Not enough', color: '#EAD324' }, // short: editor button
  fail: { label: 'Rejected', color: '#EC3342' },
};

// `color` fills the number badge (Hypotheses Results); without it the badge keeps its dark default.
const hypothesisItem = (n, item, color) => `
  <div class="hyp-item">
    <div class="hyp-num"${color ? ` style="background:${color}"` : ''}>${n}</div>
    <div class="rich hyp-text">${sanitizeRichText(item.text)}</div>
  </div>`;

// Hypotheses that don't fit continue on an identical slide; each slide gets [number, hypothesis] pairs.
function paginateHypotheses(hypotheses) {
  const heights = hypotheses.map((item, i) => measureHeight(
    `<div class="hyp-list" style="height:auto">${hypothesisItem(i + 1, item)}</div>`,
  ));
  return paginate(heights, HYP_AREA_HEIGHT, HYP_GAP)
    .map((indexes) => ({ items: indexes.map((i) => [i + 1, hypotheses[i]]) }));
}

const RQ_AREA = { width: 1772, height: 802 }; // card 1820 × 866 minus 24px / 32px padding
const RQ_GAP = 20;

/* Rainbow sheet: one or more tables (participants × tasks, each cell colored by result) */
const RAINBOW_STATUSES = {
  success: { label: 'Success', color: '#87FFA8' },
  challenging: { label: 'Challenging', color: '#FFF8C1' },
  fail: { label: 'Fail', color: '#FF9AA2' },
};
// Success / Challenging / Fail legend shown at the top right; `folder` holds that slide's colored icons,
// `statuses` gives the labels.
const statusLegend = (folder, statuses = RAINBOW_STATUSES) => `
  <div class="rb-legend">
    ${Object.entries(statuses).map(([key, s]) => `
      <div class="rb-legend-item">
        <img src="assets/${folder}/dot-${key}.svg" alt="">
        <span class="rb-dash"><img src="assets/${folder}/dash-${key}.svg" alt=""></span>
        <span>${slideText(s.label)}</span>
      </div>`).join('')}
  </div>`;

/* Task Results: numbered results in two columns, the number circle colored by result */
const TASK_RESULT_COLORS = {
  success: { label: 'Success', color: '#1EB649' },
  challenging: { label: 'Challenging', color: '#EAD324' },
  fail: { label: 'Fail', color: '#EC3342' },
};
const TR_AREA_HEIGHT = 866; // 1080 − 164 top − 50 bottom margin
const TR_GAP = 35;
const TR_COLUMN_WIDTH = (1820 - 35) / 2;
const TR_TEXT_WIDTH = TR_COLUMN_WIDTH - 65 - 24; // minus number circle and gap
const TR_MAX_LINES = 3;
const TR_LINE_HEIGHT = 28 * 1.45;

const taskResultItem = (n, result) => `
  <div class="tr-item">
    <div class="tr-num" style="background:${TASK_RESULT_COLORS[result.status]?.color || '#d4d4d8'}">${n}</div>
    <div class="rich tr-text">${sanitizeRichText(result.text)}</div>
  </div>`;

/* Detailed Info (type 1): task infos on the left, 1 to 3 screens on the right, chosen from the
   wireflows' screens and uploaded screenshots (see screenLibrary in app.js) */
const DI_AREA = { width: 904, height: 881 }; // 1080 − 149 top − 50 bottom margin
const DI_GAP = 25;
const DI_DETAILS_WIDTH = 884;
const DI_MAX_PARTICIPANTS = 20;
const DI_TITLE_MAX_LINES = 2;
const DI_WIDE_WIDTH = 1820; // content width when the image is removed

// The screens can be removed (and added back); without them the task infos use the full page width.
// `box`: the slot the screens are drawn in, and the gap between automatically placed screens.
const DI_SCREENS_FIELD = {
  key: 'screens', label: 'Screens', type: 'screens', min: 1, max: 3, default: [],
  box: { width: 901, height: 881, gap: 40 },
  removable: true, addLabel: 'Add screens',
  hint: 'Choose 1 to 3 screens. Screens of the wireflows appear here; a screenshot is uploaded to the list first.',
};
const diWide = (data) => !isShown(data, DI_SCREENS_FIELD);

// Type 2: any number of screens (none is fine), and marks can carry a numbered note.
const DI2_SCREENS_FIELD = {
  key: 'screens', label: 'Screens', type: 'screens', min: 0, max: Infinity, default: [],
  box: { width: 1820, height: 926, gap: 60 },
  notes: true, noteMax: 150,
  hint: 'Optional. Screens of the wireflows appear here; a screenshot is uploaded to the list first.',
};

// Automatic places of the chosen screens: one row of equal height or one column of equal width,
// whichever shows them larger, centered in the box.
function autoPlaces(screens, { width, height, gap }) {
  const ratios = screens.map(frameRatio);
  const gaps = gap * (screens.length - 1);
  const rowH = Math.min(height, (width - gaps) / ratios.reduce((sum, r) => sum + 1 / r, 0));
  const colW = Math.min(width, (height - gaps) / ratios.reduce((sum, r) => sum + r, 0));
  const inRow = ratios.reduce((sum, r) => sum + (rowH * rowH) / r, 0) >= ratios.reduce((sum, r) => sum + colW * colW * r, 0);
  const sizes = ratios.map((r) => (inRow ? { w: rowH / r, h: rowH } : { w: colW, h: colW * r }));
  let at = inRow
    ? (width - sizes.reduce((sum, b) => sum + b.w, 0) - gaps) / 2
    : (height - sizes.reduce((sum, b) => sum + b.h, 0) - gaps) / 2;
  return screens.map((screen, i) => {
    const { w, h } = sizes[i];
    const place = inRow ? { x: at, y: (height - h) / 2, w, h } : { x: (width - w) / 2, y: at, w, h };
    at += (inRow ? w : h) + gap;
    return place;
  });
}

// `previewScreens`: ready-made screens, used by the page picker's sample slides (see TEMPLATE_PREVIEWS).
const chosenScreens = (data, field) => (data.previewScreens || (data.screens || []).map((id) => screenById(id)).filter(Boolean)).slice(0, field.max);

// Where each chosen screen is drawn: where it was placed by hand (`screenLayout`: id -> { x, y, w },
// in slot px; a screen may stick out of the slot, the slot cuts it off), else its automatic place.
function screenPlaces(data, screens, box) {
  const auto = autoPlaces(screens, box);
  return screens.map((screen, i) => {
    const p = data.screenLayout?.[screen.id];
    return p ? { x: p.x, y: p.y, w: p.w, h: p.w * frameRatio(screen) } : auto[i];
  });
}

// The screen's inside (the part within the frame), where marks are measured.
function screenInside(screen, p) {
  const b = frameBorder(screen, p.w);
  return { x: p.x + b, y: p.y + b, w: p.w - 2 * b, h: p.h - 2 * b };
}

// Marks on a screen (`screenMarks`: id -> [{ status, x, y, w, h, note? }], parts of the screen inside
// the frame), outlined in the status colors of the legend.
const markColor = (mark) => TASK_RESULT_COLORS[mark.status]?.color || '#000';
const marksHtml = (marks = []) => marks.map((m, i) => `
  <div class="di-mark" data-mark="${i}" style="left:${m.x * 100}%; top:${m.y * 100}%; width:${m.w * 100}%; height:${m.h * 100}%;
    border-color:${markColor(m)}"></div>`).join('');

/* Notes: a mark's note is a numbered box in the mark's color, anywhere in the slot (`note`:
   { text, num?, x, y, w, h? } in slot px; the box grows past `h` when its text needs more room), joined to the mark by a line. The number is `num` when one was
   typed, else it counts the notes: screens, then marks, in order. The line meets the box at its first
   line of text. */
const NOTE = { width: 380, minHeight: 56, anchor: 28, margin: 40 };

// A new note's place: beside the screen, on the side of the slot the mark is nearer to.
function newNotePlace(rect, box) {
  const left = rect.x + rect.w / 2 < box.width / 2;
  const y = Math.min(Math.max(0, rect.y + rect.h / 2 - NOTE.anchor), box.height - NOTE.anchor * 2);
  return { x: left ? NOTE.margin : box.width - NOTE.margin - NOTE.width, y, w: NOTE.width };
}

// Marks of the drawn screens in slot px, with their screen and index.
function placedMarks(data, screens, places) {
  return screens.flatMap((screen, s) => {
    const inside = screenInside(screen, places[s]);
    return (data.screenMarks?.[screen.id] || []).map((m, i) => ({
      id: screen.id, i, mark: m,
      rect: { x: inside.x + m.x * inside.w, y: inside.y + m.y * inside.h, w: m.w * inside.w, h: m.h * inside.h },
    }));
  });
}

function notesHtml(data, screens, places, box) {
  const noted = placedMarks(data, screens, places).filter((p) => p.mark.note?.text?.trim());
  if (!noted.length) return '';
  const lines = noted.map(({ mark, rect }) => {
    const n = mark.note;
    const toRight = n.x + n.w / 2 < rect.x + rect.w / 2; // the note is left of the mark
    const sx = toRight ? n.x + n.w : n.x;
    const sy = n.y + NOTE.anchor;
    const ex = toRight ? rect.x : rect.x + rect.w;
    const ey = rect.y + rect.h / 2;
    const mid = (sx + ex) / 2;
    return `<path d="M${sx} ${sy} H${mid} V${ey} H${ex}" stroke="${markColor(mark)}"/>`;
  });
  return `
    <svg class="di-lines" viewBox="0 0 ${box.width} ${box.height}" style="width:${box.width}px; height:${box.height}px">${lines.join('')}</svg>
    ${noted.map(({ id, i, mark }, k) => `
      <div class="di-note" data-note="${escapeHtml(id)}" data-mark="${i}" style="left:${mark.note.x}px; top:${mark.note.y}px; width:${mark.note.w}px;${mark.note.h ? ` min-height:${mark.note.h}px;` : ''} border-color:${markColor(mark)}">
        <b class="di-note-num" style="background:${markColor(mark)}">${escapeHtml(mark.note.num || k + 1)}</b>${withBreaks(mark.note.text)}
      </div>`).join('')}`;
}

const screensHtml = (data, field, screens = chosenScreens(data, field)) => {
  const places = screenPlaces(data, screens, field.box);
  return screens.map((screen, i) => mockup(screen, places[i], marksHtml(data.screenMarks?.[screen.id]))).join('')
    + (field.notes ? notesHtml(data, screens, places, field.box) : '');
};


/* ---------- Charts (optional pages): pie, donut, bars, grouped bars ---------- */

// Chart colors, in order (the first series or slice gets the first).
const CHART_COLORS = [
  '#EDA9B7', '#46699E', '#F8DCA8', '#E3E3E3', '#8FB0D9', '#C9879A', '#7FB7A8', '#F2B999', '#2F4A73', '#B7A9D6',
  '#D96C82', '#6E8FC4', '#E8C27A', '#BDBDBD', '#5C86B8',
];
const CHART_MAX = 15; // slices or series of a chart, one color each
const num = (v) => (Number.isFinite(Number(v)) && v !== '' ? Math.min(100, Number(v)) : 0); // percentages, 0 to 100
const fmt = (v) => `${escapeHtml(String(num(v)))}%`; // every chart value is a percentage
const tableColumns = (field, data) => (typeof field.columns === 'function' ? field.columns(data) : field.columns);

// Headline, then a subtitle and descriptions beside the chart (both can be hidden). Everything below
// the headline starts 50px under it and stops 50px above the slide's bottom edge.
const CH_TOP = 50 + 44 * 1.45 + 50; // headline top + its line height + 50px
const CH_BOTTOM = 1080 - 50;
const CH_SUBTITLE = 52 + 20; // subtitle line and the gap under it
const CH_SIDE = { width: 700, height: CH_BOTTOM - CH_TOP };
// side: { width, height } of the subtitle and descriptions, or a function of the page data.
const chartTextFields = (side = CH_SIDE) => [
  { key: 'title', label: 'Headline', type: 'text', placeholder: 'Enter the headline' },
  { key: 'subtitle', label: 'Subtitle', type: 'text', max: 40, toggle: true, placeholder: 'Enter the subtitle', default: '' },
  {
    // Text that no longer fits (e.g. after adding slices) is cut on the slide and ends with "…".
    key: 'notes', label: 'Descriptions', type: 'richtext', toggle: true, clip: true, default: '',
    placeholder: 'Write the descriptions…',
    fit: typeof side === 'function'
      ? (data) => ({ className: 'rich ch-notes', width: side(data).width, height: side(data).height - CH_SUBTITLE })
      : { className: 'rich ch-notes', width: side.width, height: side.height - CH_SUBTITLE },
  },
];
const chartHead = (d) => `${bgShapes()}<div class="slide-head"><p class="slide-title">${escapeHtml(d.title)}</p></div>`;
const chartSide = (d, { x, y, width }) => {
  const subtitle = isShown(d, { key: 'subtitle' }) && d.subtitle;
  const notesHeight = CH_BOTTOM - y - (subtitle ? CH_SUBTITLE : 0);
  return `
  <div class="ch-side" style="left:${x}px; top:${y}px; width:${width}px">
    ${subtitle ? `<p class="ch-subtitle">${escapeHtml(d.subtitle)}</p>` : ''}
    ${isShown(d, { key: 'notes' }) ? `<div class="rich ch-notes" data-clamp style="max-height:${notesHeight}px">${sanitizeRichText(d.notes)}</div>` : ''}
  </div>`;
};

/* Pie and donut: slices from the top, clockwise, with no legend: each slice has a line from its
   edge to its caption, "51% (Name)", beside the chart. A caption wraps onto more lines, never cut
   (names are at most 50 characters). Captions on one side are kept apart; when they don't fit the
   height, their font gets smaller. The subtitle and descriptions, when shown, take a column on the
   left and the chart is centered in the rest; without them it is centered on the slide. */
const PIE = {
  side: 400, // width of the subtitle and descriptions column
  caption: 290, // width of a caption
  reach: 56, // from the circle to its captions
  hole: 0.55, // donut hole, of the radius
  fonts: [26, 22, 18], // caption sizes, the largest whose captions fit
  gap: 12, // between captions on one side
};

// Lines of `text` at most `width` px wide in `font`, broken between words (inside a word only when
// the word alone is wider).
function wrapLines(text, width, font) {
  const lines = [];
  let line = '';
  String(text).split(/\s+/).filter(Boolean).forEach((word) => {
    const next = line ? `${line} ${word}` : word;
    if (textWidth(next, font) <= width) { line = next; return; }
    if (line) lines.push(line);
    line = '';
    let rest = word;
    while (textWidth(rest, font) > width && rest.length > 1) {
      let cut = rest.length - 1;
      while (cut > 1 && textWidth(rest.slice(0, cut), font) > width) cut -= 1;
      lines.push(rest.slice(0, cut));
      rest = rest.slice(cut);
    }
    line = rest;
  });
  if (line) lines.push(line);
  return lines;
}

// Center and radius of the chart: as large as its captions on both sides and the height allow.
function pieGeometry(d) {
  const left = chartSideShown(d) ? 50 + PIE.side + 50 : 50;
  const width = 1870 - left;
  const r = Math.min((width - 2 * (PIE.caption + PIE.reach + 20)) / 2, (CH_BOTTOM - CH_TOP) / 2 - 30);
  return { cx: left + width / 2, cy: (CH_TOP + CH_BOTTOM) / 2, r };
}

// Captions on one side, top to bottom, near their slices but kept apart and within the chart area.
function placeCaptions(list) {
  list.sort((a, b) => a.y - b.y);
  list.forEach((l, i) => { if (i) l.y = Math.max(l.y, list[i - 1].y + (list[i - 1].h + l.h) / 2 + PIE.gap); });
  let limit = CH_BOTTOM;
  for (let i = list.length - 1; i >= 0; i -= 1) { list[i].y = Math.min(list[i].y, limit - list[i].h / 2); limit = list[i].y - list[i].h / 2 - PIE.gap; }
  let floor = CH_TOP;
  list.forEach((l) => { l.y = Math.max(l.y, floor + l.h / 2); floor = l.y + l.h / 2 + PIE.gap; });
}

function pieChart(d, { donut = false } = {}) {
  const slices = d.slices.map((s, i) => ({ ...s, v: Math.max(0, num(s.value)), color: CHART_COLORS[i % CHART_COLORS.length] }));
  const total = slices.reduce((sum, s) => sum + s.v, 0);
  const { cx, cy, r } = pieGeometry(d);
  const inner = donut ? r * PIE.hole : 0;
  const pt = (a, rad) => [cx + rad * Math.cos(a), cy + rad * Math.sin(a)];
  let angle = -Math.PI / 2;
  const parts = [];
  const labels = [];
  slices.forEach((s) => {
    if (!total || !s.v) return;
    const sweep = (s.v / total) * Math.PI * 2;
    const a0 = angle;
    const a1 = angle + sweep;
    angle = a1;
    const large = sweep > Math.PI ? 1 : 0;
    if (sweep >= Math.PI * 2 - 1e-6) {
      parts.push(donut
        ? `<circle cx="${cx}" cy="${cy}" r="${(r + inner) / 2}" fill="none" stroke="${s.color}" stroke-width="${r - inner}"/>`
        : `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${s.color}"/>`);
    } else {
      const [x0, y0] = pt(a0, r);
      const [x1, y1] = pt(a1, r);
      parts.push(donut
        ? (() => {
          const [ix1, iy1] = pt(a1, inner);
          const [ix0, iy0] = pt(a0, inner);
          return `<path d="M${x0} ${y0} A${r} ${r} 0 ${large} 1 ${x1} ${y1} L${ix1} ${iy1} A${inner} ${inner} 0 ${large} 0 ${ix0} ${iy0} Z" fill="${s.color}"/>`;
        })()
        : `<path d="M${cx} ${cy} L${x0} ${y0} A${r} ${r} 0 ${large} 1 ${x1} ${y1} Z" fill="${s.color}"/>`);
    }
    const mid = (a0 + a1) / 2;
    const name = String(s.label || '').trim();
    labels.push({ side: Math.cos(mid) >= 0 ? 1 : -1, mid, color: s.color, text: name ? `${num(s.value)}% (${name})` : `${num(s.value)}%` });
  });

  // The largest font whose captions fit the height on both sides.
  const sides = [1, -1].map((side) => labels.filter((l) => l.side === side));
  let size;
  let lineH;
  PIE.fonts.some((f) => {
    size = f;
    lineH = Math.round(f * 1.3);
    labels.forEach((l) => { l.lines = wrapLines(l.text, PIE.caption, `400 ${f}px Inter`); l.h = l.lines.length * lineH; });
    return sides.every((list) => list.reduce((sum, l) => sum + l.h + PIE.gap, -PIE.gap) <= CH_BOTTOM - CH_TOP);
  });
  labels.forEach((l) => { [, l.y] = pt(l.mid, r); });
  sides.forEach(placeCaptions);

  const captions = labels.map((l) => {
    const [px, py] = pt(l.mid, r);
    const [ex, ey] = pt(l.mid, r + 18); // the line leaves the slice straight out, then turns to the caption
    const x = cx + l.side * (r + PIE.reach);
    const first = l.y - l.h / 2 + lineH * 0.76; // first baseline
    return `<path d="M${px} ${py} L${ex} ${ey} L${x - l.side * 10} ${l.y}" stroke="${l.color}" class="ch-leader"/>
      <text x="${x}" text-anchor="${l.side > 0 ? 'start' : 'end'}" style="font-size:${size}px">${l.lines
        .map((line, i) => `<tspan x="${x}" y="${first + i * lineH}">${escapeHtml(line)}</tspan>`).join('')}</text>`;
  });
  return `
    <svg class="ch-svg" viewBox="0 0 1920 1080" style="width:1920px; height:1080px">
      ${parts.join('')}${captions.join('')}
    </svg>
    ${donut && isShown(d, { key: 'center' }) && d.center?.trim() ? `
      <div class="ch-center" style="left:${cx - inner}px; top:${cy - inner}px; width:${inner * 2}px; height:${inner * 2}px">
        <p data-fit-lines="3" data-fit-min="14" style="width:${inner * 1.5}px">${escapeHtml(d.center)}</p>
      </div>` : ''}`;
}

const sliceColumns = [
  { key: 'label', label: 'Legend', errorLabel: 'name', type: 'text', max: 28, placeholder: 'Name' }, // what fits on one legend line
  { key: 'value', label: 'Value, %', type: 'number' },
];
// Pie and donut slices have no legend: the name is written after the value beside the slice.
const pieSliceColumns = [{ ...sliceColumns[0], label: 'Name', max: 50 }, sliceColumns[1]];
const sliceField = (defaults) => ({
  key: 'slices', label: 'Slices', type: 'table', rowLabel: 'Slice', min: 2, max: CHART_MAX, columns: pieSliceColumns, positive: true, total: 100,
  hint: 'Values are percentages and must add up to 100%; each is written beside its slice with its name.', default: defaults,
});
// Pie pages: the subtitle and descriptions take the left column, from the top of the chart area.
const pieSide = () => ({ y: CH_TOP, width: PIE.side, height: CH_BOTTOM - CH_TOP });
const pieRender = (donut) => (d) => `
  ${chartHead(d)}
  ${chartSideShown(d) ? chartSide(d, { x: 50, y: CH_TOP, width: PIE.side }) : ''}
  ${pieChart(d, { donut })}`;

/* Grouped bars: one group per category, one bar per series, with a value axis on the left and the
   series legend below. The axis always runs from 0 to 100%. */
const GB = { x: 200, top: CH_TOP + 20, ticks: 5, bar: 44, minPlot: 600, sideGap: 60, legendItem: 280, legendRow: 34, legendGap: 14, legendColGap: 48 };
// Room under the axis: the group names, then the legend, wrapping onto more rows within the chart's width.
const gbLegendHeight = (n, width) => {
  const perRow = Math.max(1, Math.floor((width + GB.legendColGap) / (GB.legendItem + GB.legendColGap)));
  const rows = Math.ceil(n / perRow);
  return rows * GB.legendRow + (rows - 1) * GB.legendGap;
};

// Whether the subtitle or descriptions are on the slide.
const chartSideShown = (d) => !!((isShown(d, { key: 'subtitle' }) && d.subtitle?.trim())
  || (isShown(d, { key: 'notes' }) && !richTextIsEmpty(d.notes)));

/* Width of the grouped bars: the chart grows with its groups and series, up to two thirds of the
   content width while the subtitle or descriptions are shown (they keep at least the last third),
   or the full width when both are hidden. `withSide` assumes they are shown. */
function gbLayout(d, withSide = chartSideShown(d)) {
  const end = 50 + 1820;
  const series = Math.max(1, (d.series || []).length);
  const groups = Math.max(1, (d.categories || []).length);
  const natural = GB.x + groups * (series * (GB.bar + 10) + 60);
  const max = withSide ? 50 + (1820 * 2) / 3 : end;
  const right = Math.min(max, Math.max(GB.x + GB.minPlot, natural));
  const sideX = right + GB.sideGap;
  return { right, sideX, sideWidth: end - sideX };
}


// A group's value for a series is stored under the series' own id, so removing or moving a series
// never hands its values to another one.
const seriesKey = (series) => `v_${series.id}`;

function groupedBars(d) {
  const series = d.series.map((s, i) => ({ ...s, color: CHART_COLORS[i % CHART_COLORS.length] }));
  const top = 100; // values are percentages: the axis always runs from 0 to 100%
  const { x, ticks } = GB;
  const { right } = gbLayout(d);
  const bottom = CH_BOTTOM - gbLegendHeight(series.length, right - 50) - 70;
  const height = bottom - GB.top;
  const groupW = (right - x) / Math.max(1, d.categories.length);
  const gap = series.length > 4 ? 3 : 10;
  const bar = Math.min(GB.bar, (groupW * 0.85 - gap * (series.length - 1)) / series.length);
  const groupInner = bar * series.length + gap * (series.length - 1);
  const tickLabels = Array.from({ length: ticks }, (_, i) => {
    const v = (top * (i + 1)) / ticks;
    return `<p class="ch-tick" style="top:${bottom - (height * (i + 1)) / ticks - 16}px">${fmt(v)}</p>`;
  });
  const bars = d.categories.map((c, ci) => {
    const gx = x + ci * groupW + (groupW - groupInner) / 2;
    return series.map((s, k) => {
      const h = (Math.max(0, num(c[seriesKey(s)])) / top) * height;
      return `<div class="ch-bar" style="left:${gx + k * (bar + gap)}px; top:${bottom - h}px; width:${bar}px; height:${h}px; background:${s.color}"></div>`;
    }).join('') + `<p class="ch-cat" data-ellipsis style="left:${x + ci * groupW}px; top:${bottom + 14}px; width:${groupW}px">${escapeHtml(c.label)}</p>`;
  });
  return `
    <div class="ch-axis-y" style="left:${x}px; top:${GB.top - 20}px; height:${height + 20}px"></div>
    <div class="ch-axis-x" style="left:${x - 40}px; top:${bottom}px; width:${right - x + 40}px"></div>
    <div class="ch-ticks" style="width:${x - 50 - 16}px">${tickLabels.join('')}</div>
    ${bars.join('')}
    <div class="ch-legend row" style="left:50px; bottom:${1080 - CH_BOTTOM}px; width:${right - 50}px">
      ${series.map((s) => `<div class="ch-legend-item"><i class="dot" style="background:${s.color}"></i><span data-ellipsis>– ${escapeHtml(s.name)}</span></div>`).join('')}
    </div>`;
}

/* Bars: one bar per series, its value written above it, with the same value axis (0 to 100%) and
   legend as grouped bars. The values need not add up to 100%. */
const BARS = { bar: 120, slot: 200 };
function barsLayout(d, withSide = chartSideShown(d)) {
  const end = 50 + 1820;
  const natural = GB.x + Math.max(1, (d.bars || []).length) * BARS.slot;
  const max = withSide ? 50 + (1820 * 2) / 3 : end;
  const right = Math.min(max, Math.max(GB.x + GB.minPlot, natural));
  const sideX = right + GB.sideGap;
  return { right, sideX, sideWidth: end - sideX };
}

function barsChart(d) {
  const bars = d.bars.map((b, i) => ({ ...b, color: CHART_COLORS[i % CHART_COLORS.length] }));
  const { x, ticks } = GB;
  const { right } = barsLayout(d);
  const bottom = CH_BOTTOM - gbLegendHeight(bars.length, right - 50) - 40;
  const top = GB.top + 40; // room for the value above a full bar
  const height = bottom - top;
  const slot = (right - x) / Math.max(1, bars.length);
  const bar = Math.min(BARS.bar, slot * 0.6);
  const tickLabels = Array.from({ length: ticks }, (_, i) => `<p class="ch-tick" style="top:${bottom - (height * (i + 1)) / ticks - 16}px">${fmt((100 * (i + 1)) / ticks)}</p>`);
  const marks = bars.map((b, i) => {
    const h = (Math.max(0, num(b.value)) / 100) * height;
    const left = x + i * slot + (slot - bar) / 2;
    return `<div class="ch-bar" style="left:${left}px; top:${bottom - h}px; width:${bar}px; height:${h}px; background:${b.color}"></div>
      <p class="ch-cat" style="left:${x + i * slot}px; top:${bottom - h - 40}px; width:${slot}px">${b.value === '' ? '' : fmt(b.value)}</p>`;
  });
  return `
    <div class="ch-axis-y" style="left:${x}px; top:${top - 20}px; height:${height + 20}px"></div>
    <div class="ch-axis-x" style="left:${x - 40}px; top:${bottom}px; width:${right - x + 40}px"></div>
    <div class="ch-ticks" style="width:${x - 50 - 16}px">${tickLabels.join('')}</div>
    ${marks.join('')}
    <div class="ch-legend row" style="left:50px; bottom:${1080 - CH_BOTTOM}px; width:${right - 50}px">
      ${bars.map((b) => `<div class="ch-legend-item"><i class="dot" style="background:${b.color}"></i><span data-ellipsis>– ${escapeHtml(b.label)}</span></div>`).join('')}
    </div>`;
}

// New chart pages start empty: the fewest rows the table allows, to be filled in.
const emptySlices = () => [{ label: '', value: '' }, { label: '', value: '' }];

/* Sample content for the page picker's thumbnails, so each design can be told apart at a glance.
   Only the thumbnails use it; a new page starts empty. */
const PREVIEW_PHONE = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="375" height="812" viewBox="0 0 375 812">
  <rect width="375" height="812" fill="#fff"/><rect x="20" y="56" width="335" height="40" rx="12" fill="#ececf0"/>
  <rect x="20" y="116" width="335" height="190" rx="18" fill="#dbe3ef"/><rect x="20" y="330" width="200" height="18" rx="6" fill="#d9d9de"/>
  <rect x="20" y="360" width="150" height="14" rx="6" fill="#ececf0"/><rect x="20" y="400" width="335" height="90" rx="14" fill="#f2f2f5"/>
  <rect x="20" y="506" width="335" height="90" rx="14" fill="#f2f2f5"/><rect x="20" y="720" width="335" height="56" rx="16" fill="#46699E"/></svg>`)}`;
const previewScreen = (id) => ({ id, name: 'Screen', w: 375, h: 812, device: 'mobile', image: PREVIEW_PHONE });
const previewLines = (...lines) => lines.map((line) => `<p>${line}</p>`).join('');

const TEMPLATE_PREVIEWS = {
  methodology: {
    goals: previewLines('Understand how users pay for orders'), method: previewLines('Moderated usability test'),
    segmentation: previewLines('New and returning users'), sampleSize: previewLines('12 participants'), branch: 'Baku',
  },
  hypothesis: { hypotheses: ['Users prefer paying by card', 'The delivery step is unclear', 'Promo codes are hard to find'].map((text) => ({ text, status: '' })) },
  questions: { questions: previewLines('How do users choose a payment method?', 'Where do users stop during checkout?', 'Which delivery option is clearest?') },
  taskResults: {
    results: [['Find a product', 'success'], ['Add it to the bag', 'success'], ['Choose delivery', 'challenging'], ['Apply a promo code', 'fail']]
      .map(([text, status]) => ({ text, status })),
  },
  detailedInfo1: {
    legend: true,
    infos: [{
      title: 'Task 1: Choose a delivery method',
      details: '<ul><li>Most participants found the option quickly.</li><li>Two missed the pickup choice.</li></ul>',
      participants: ['success', 'success', 'challenging', 'fail'],
    }],
    previewScreens: [previewScreen('p1'), previewScreen('p2')],
    screenMarks: { p1: [{ status: 'fail', x: 0.06, y: 0.47, w: 0.88, h: 0.13 }] },
  },
  detailedInfo2: {
    title: 'Checkout: delivery method', legend: true,
    previewScreens: [previewScreen('p1')],
    screenMarks: {
      p1: [
        { status: 'fail', x: 0.06, y: 0.47, w: 0.88, h: 0.13, note: { text: 'Users missed the pickup option', x: 120, y: 380, w: 380 } },
        { status: 'success', x: 0.06, y: 0.87, w: 0.88, h: 0.09, note: { text: 'The main button was clear', x: 1320, y: 760, w: 380 } },
      ],
    },
  },
  summary: {
    results: previewLines('Most users paid by card', 'The delivery step caused delays'),
    recommendations: previewLines('Show the pickup option first', 'Make promo codes easier to find'),
  },
  chartPie: {
    title: 'Payment methods', subtitle: 'Card leads', notes: '<ul><li>Card payments are the most common.</li><li>QR payments grow fast.</li></ul>',
    slices: [{ label: 'Card', value: 45 }, { label: 'Cash', value: 15 }, { label: 'QR', value: 40 }],
  },
  chartDonut: {
    title: 'Delivery choice', subtitle: 'Courier leads', notes: '<ul><li>Most users chose a courier.</li></ul>', center: '100%',
    slices: [{ label: 'Courier', value: 40 }, { label: 'Pickup', value: 25 }, { label: 'Locker', value: 10 }, { label: 'Store', value: 25 }],
  },
  chartBars: {
    title: 'Preferred payment method', subtitle: 'Card leads', notes: '<ul><li>Participants could choose more than one.</li></ul>',
    bars: [{ label: 'Card', value: 75 }, { label: 'Cash', value: 30 }, { label: 'QR', value: 55 }, { label: 'Transfer', value: 20 }],
  },
  chartGroupedBars: {
    title: 'Task success by month', subtitle: 'Success grows', notes: '<ul><li>Card payments rise every month.</li></ul>',
    series: [{ id: 'a', name: 'Card' }, { id: 'b', name: 'Cash' }, { id: 'c', name: 'QR' }],
    categories: ['January', 'February', 'March', 'April'].map((label, i) => ({ label, v_a: 60 + i * 10, v_b: 40 - i * 5, v_c: 20 + i * 8 })),
  },
};

const newTaskInfo = () => ({ title: '', details: '', participants: null });

// One task info, or a continuation of it: `head` = false leaves out the description and participants.
const detailedInfoItem = (info, { head = true, details = sanitizeRichText(info.details) } = {}) => `
  <div class="di-item">
    ${head ? `<p class="di-title">${withBreaks(info.title)}</p>` : ''}
    ${head && info.participants ? `
      <div class="di-users">
        ${info.participants.map((status) => `
          <img class="di-user${TASK_RESULT_COLORS[status] ? '' : ' unset'}" src="assets/detailed-info/user-${TASK_RESULT_COLORS[status] ? status : 'success'}.svg" alt="">`).join('')}
      </div>` : ''}
    <div class="rich di-details">${details}</div>
  </div>`;

// Details split into separately placeable blocks: each paragraph, each bullet as its own list,
// and loose text (typed before any paragraph exists, or separated by line breaks) as a paragraph.
function richTextBlocks(html) {
  const el = document.createElement('div');
  el.innerHTML = sanitizeRichText(html);
  const blocks = [];
  let loose = '';
  const flush = () => {
    if (!richTextIsEmpty(loose)) blocks.push(`<p>${loose}</p>`);
    loose = '';
  };
  el.childNodes.forEach((node) => {
    if (node.nodeName === 'UL') { flush(); node.querySelectorAll('li').forEach((li) => blocks.push(`<ul>${li.outerHTML}</ul>`)); }
    else if (node.nodeName === 'P') { flush(); blocks.push(node.outerHTML); }
    else if (node.nodeName === 'BR') flush();
    else loose += node.nodeType === Node.TEXT_NODE ? escapeHtml(node.textContent) : node.outerHTML;
  });
  flush();
  return blocks;
}

// Task infos stack down the left column. Details have no length limit: whatever does not fit
// continues on the next (identical) slide, paragraph by paragraph / bullet by bullet.
function paginateTaskInfos(infos, wide) {
  const slides = [[]];
  let used = 0;
  const listHeight = (html) => measureHeight(`<div class="di-list${wide ? ' wide' : ''}" style="height:auto">${html}</div>`);
  infos.forEach((info) => {
    const blocks = richTextBlocks(info.details);
    const [first = '', ...rest] = blocks;
    const units = [
      { head: true, html: first, height: listHeight(detailedInfoItem(info, { details: first })) },
      ...rest.map((html) => ({ head: false, html, height: listHeight(`<div class="rich di-details">${html}</div>`) })),
    ];
    let fragment = null;
    units.forEach((unit) => {
      const slide = slides.at(-1);
      const gap = fragment ? 0 : (slide.length ? DI_GAP : 0);
      if (slide.length && used + gap + unit.height > DI_AREA.height) {
        slides.push([]);
        used = 0;
        fragment = null;
      }
      if (!fragment) {
        used += slides.at(-1).length ? DI_GAP : 0;
        fragment = { info, head: unit.head, blocks: [] };
        slides.at(-1).push(fragment);
      }
      fragment.blocks.push(unit.html);
      used += unit.height;
    });
  });
  return slides;
}

const RB_AREA_HEIGHT = 886; // 1080 − 144 top − 50 bottom margin
const RB_SHEET_GAP = 40;
const RB_MAX_PARTICIPANTS = 20;
const RB_TASK_MAX_LINES = 4;

// Lines a task's text takes in its cell on the slide (long words wrap too).
function rbTaskLines(text) {
  if (!String(text ?? '').trim()) return 0;
  const cell = (t) => `<div class="rb-row"><div class="rb-cell rb-first rb-task">${escapeHtml(t)}</div></div>`;
  const padding = measureHeight(cell('A')) - measureHeight(`<div class="rb-row"><div class="rb-cell rb-first rb-task" style="padding:0; border:0">A</div></div>`);
  const line = measureHeight(cell('A')) - padding;
  return Math.round((measureHeight(cell(text)) - padding) / line);
}

const newRainbowTask = (participants) => ({ text: '', results: Array(participants).fill('') });
const newRainbowSheet = () => ({ participants: [], tasks: [newRainbowTask(0)] }); // participant count is chosen first

const rbHeadRow = (sheet) => `
  <div class="rb-row rb-head">
    <div class="rb-cell rb-first">${slideText('Task name')}</div>
    ${sheet.participants.map((p) => `<div class="rb-cell">${withBreaks(p.info)}</div>`).join('')}
  </div>`;

const rbTaskRow = (sheet, task) => `
  <div class="rb-row">
    <div class="rb-cell rb-first rb-task">${escapeHtml(task.text)}</div>
    ${sheet.participants.map((_, i) => `
      <div class="rb-cell rb-result" style="background:${RAINBOW_STATUSES[task.results[i]]?.color || '#fff'}"></div>`).join('')}
  </div>`;

// Above 10 participants the columns get narrow, so header text and padding shrink to stay readable.
const rbSheetClass = (sheet) => `rb-sheet${sheet.participants.length > 10 ? ' dense' : ''}`;
const rbSheet = (sheet, tasks) => `<div class="${rbSheetClass(sheet)}">${rbHeadRow(sheet)}${tasks.map((t) => rbTaskRow(sheet, t)).join('')}</div>`;

// Sheets stack down the slide (50px bottom margin). A sheet that doesn't fit in the space left
// moves whole to a new slide; only a sheet taller than an entire slide is split, repeating its header row.
function paginateRainbow(sheets) {
  const slides = [[]];
  let used = 0;
  const startSlide = () => { slides.push([]); used = 0; };
  const startFragment = (sheet, headHeight) => {
    if (slides.at(-1).length) used += RB_SHEET_GAP;
    used += headHeight;
    const fragment = { sheet, tasks: [] };
    slides.at(-1).push(fragment);
    return fragment;
  };

  sheets.forEach((sheet) => {
    const headHeight = measureHeight(rbSheet(sheet, []));
    const rowHeights = sheet.tasks.map((task) => measureHeight(`<div class="${rbSheetClass(sheet)}">${rbTaskRow(sheet, task)}</div>`));
    const sheetHeight = headHeight + rowHeights.reduce((sum, h) => sum + h, 0);
    if (slides.at(-1).length && used + RB_SHEET_GAP + sheetHeight > RB_AREA_HEIGHT) startSlide();

    let fragment = startFragment(sheet, headHeight);
    rowHeights.forEach((height, i) => {
      if (fragment.tasks.length && used + height > RB_AREA_HEIGHT) {
        startSlide();
        fragment = startFragment(sheet, headHeight);
      }
      fragment.tasks.push(sheet.tasks[i]);
      used += height;
    });
  });
  return slides;
}

/* Summary: Results and Recommendation columns, one bullet per line; overflow continues on an identical slide */
const SM_COLUMN_WIDTH = (1820 - 35) / 2;
const SM_TEXT_WIDTH = SM_COLUMN_WIDTH - 36; // minus the bullet indent
const SM_LIST_HEIGHT = 866 - 60 - 24; // column minus the 60px heading and its gap
const SM_GAP = 20; // space between bullets (.rich li)
const SUMMARY_COLUMNS = [
  { key: 'results', title: 'Results', icon: 'assets/summary/icon-results.svg' },
  { key: 'recommendations', title: 'Recommendations', icon: 'assets/summary/icon-recommendation.svg' },
];
const summaryField = (key, label, noun) => ({
  key,
  label,
  type: 'richtext',
  bullets: false,
  paged: true,
  countLabel: [noun, `${noun}s`],
  placeholder: `Write one ${noun} per line…`,
  hint: 'Press Enter to start a new point. Points that do not fit continue on a new slide.',
  fit: { className: 'rich', width: SM_TEXT_WIDTH, height: SM_LIST_HEIGHT },
});

// Each column is paginated on its own; slide i shows page i of both (a column that ends earlier stays empty).
function paginateSummary(d) {
  const pages = SUMMARY_COLUMNS.map(({ key }) => {
    const lines = richTextLines(d[key]);
    const heights = lines.map((line) => measureHeight(`<ul class="rich" style="width:${SM_COLUMN_WIDTH}px"><li>${line}</li></ul>`));
    return paginate(heights, SM_LIST_HEIGHT, SM_GAP).map((indexes) => indexes.map((i) => lines[i]));
  });
  const count = Math.max(...pages.map((p) => p.length));
  return Array.from({ length: count }, (_, i) => ({
    columns: SUMMARY_COLUMNS.map((column, k) => ({ ...column, lines: pages[k][i] || [], first: i === 0 })),
  }));
}

// Grey panel art shared by the Cover and Thank You slides: shapes and the Bir logo.
const coverFrame = () => `
  <img class="cover-shape cover-shape-1" src="assets/cover/bg-shape-1.svg" alt="">
  <img class="cover-shape cover-shape-2" src="assets/cover/bg-shape-2.svg" alt="">
  <img class="cover-logo" src="assets/logo-bir.svg" alt="bir">`;

const TEMPLATES = [
  {
    id: 'cover',
    name: 'Cover',
    base: true,
    protected: true,
    permanent: true,
    fields: [
      { key: 'title', label: 'Task name', type: 'text', placeholder: 'Enter the task name', max: 35, fitWidth: { font: '700 96px Inter', width: 1700 } },
      { key: 'subtitle', label: 'Report type', type: 'text', placeholder: 'Enter the report type', max: 38, fitWidth: { font: '600 72px Inter', width: 1700 } },
      ...COVER_META.map((m) => ({ ...m, type: 'text', fitWidth: { font: '600 24px Inter', width: 395 } })),
    ],
    render: (d) => `
      <div class="slide-panel cover">
        ${coverFrame()}
        <div class="cover-headline">
          <p class="cover-title" data-fit data-fit-min="64">${escapeHtml(d.title)}</p>
          <p class="cover-subtitle">${escapeHtml(d.subtitle)}</p>
        </div>
        <div class="cover-meta">
          ${COVER_META.map((m) => `
            <div class="cover-meta-item ${m.key}${isShown(d, m) ? '' : ' is-hidden'}">
              <p>${slideText(m.label)}:</p>
              <p class="value">${escapeHtml(d[m.key])}</p>
            </div>`).join('')}
        </div>
      </div>`,
  },
  {
    id: 'wireflow',
    name: 'Wireflow',
    base: true,
    protected: true,
    fields: [
      {
        key: 'flows',
        label: 'Flows',
        type: 'prototype',
        max: 6,
        labelMax: 20,
        hint: 'The wireflow shows the screens of the prototype flow and the connections between them. Every flow gets a slide of its own.',
        default: [{ start: '', screens: [], edges: [] }], // more flows can be added, up to `max`
      },
      {
        key: 'links',
        label: 'Links',
        type: 'links',
        max: 3,
        titleMax: 25,
        default: [], // added on demand, shown on every Wireflow slide (for example, the Figma prototype link)
      },
    ],
    split: (d) => (d.flows?.length ? d.flows : [{}]).map((flow) => ({ ...d, flow })),
    render: (d) => {
      const proto = d.flow || {};
      const links = d.links || [];
      return `
      ${bgShapes()}
      <div class="wf-head">
        <p class="slide-title">${slideText('Wireflow')}</p>
        <div class="wf-links">
          ${links.map((link) => `
            <a class="wf-link" href="${escapeHtml(normalizeUrl(link.url))}" target="_blank" rel="noopener">${escapeHtml(link.title)}</a>`).join('')}
        </div>
      </div>
      <div class="wf-image">
        ${proto.screens?.length ? flowDiagram(proto) : '<span>Upload the .birflow file of the flow exported from Figma</span>'}
      </div>`;
    },
  },
  {
    id: 'methodology',
    name: 'Research Methodology',
    base: true,
    protected: true,
    fields: [
      ...METHODOLOGY_CARDS.map((card) => ({
        key: card.key,
        label: card.title,
        type: 'richtext',
        placeholder: card.placeholder,
        fit: { className: 'rich rm-content', width: 389, height: 703, lineHeight: 24 * 1.45 },
      })),
      BRANCH_FIELD,
    ],
    render: (d) => `
      ${bgShapes()}
      <div class="slide-head">
        <p class="slide-title">${slideText('Research Methodology')}</p>
        ${isShown(d, BRANCH_FIELD) ? `
          <div class="branch">
            <img src="assets/icon-location.svg" alt="">
            <span>${escapeHtml(d.branch)}</span>
          </div>` : ''}
      </div>
      <div class="rm-cards">
        ${METHODOLOGY_CARDS.map((card) => `
          <div class="rm-card">
            <div class="rm-card-title">${slideText(card.title)}</div>
            <div class="rich rm-content">${sanitizeRichText(d[card.key])}</div>
          </div>`).join('')}
      </div>`,
  },
  {
    id: 'hypothesis',
    name: 'Hypotheses',
    base: true,
    protected: true,
    fields: [{
      key: 'hypotheses',
      label: 'Hypotheses',
      type: 'list',
      min: 1,
      itemLabel: 'Hypothesis',
      placeholder: 'Write a hypothesis…',
      statuses: HYPOTHESIS_RESULTS,
      statusName: 'result',
      default: [{ text: '', status: '' }],
      maxLines: HYP_MAX_LINES,
      fit: { className: 'rich hyp-text', width: HYP_TEXT_WIDTH, height: Math.ceil(HYP_LINE_HEIGHT * HYP_MAX_LINES), lineHeight: HYP_LINE_HEIGHT },
    }],
    split: (d) => paginateHypotheses(d.hypotheses),
    render: (d) => `
      ${bgShapes()}
      <div class="slide-head"><p class="slide-title">${slideText('Hypotheses')}</p></div>
      <div class="hyp-list">${d.items.map(([n, item]) => hypothesisItem(n, item)).join('')}</div>`,
  },
  {
    id: 'questions',
    name: 'Research Questions',
    base: true,
    protected: true,
    fields: [{
      key: 'questions',
      label: 'Research questions',
      type: 'richtext',
      bullets: false,
      paged: true, // one question per line; lines that don't fit continue on extra slides
      countLabel: ['question', 'questions'],
      placeholder: 'Write one question per line…',
      hint: 'Press Enter to start a new question. Questions that do not fit continue on a new slide.',
      fit: { className: 'rich rq-list', width: RQ_AREA.width, height: RQ_AREA.height },
    }],
    split: (d) => {
      const lines = richTextLines(d.questions);
      const heights = lines.map((line) => measureHeight(`<ul class="rich rq-list" style="width:${RQ_AREA.width}px"><li>${line}</li></ul>`));
      return paginate(heights, RQ_AREA.height, RQ_GAP).map((indexes) => ({ lines: indexes.map((i) => lines[i]) }));
    },
    render: (d) => `
      ${bgShapes()}
      <div class="slide-head"><p class="slide-title">${slideText('Research Questions')}</p></div>
      <div class="rq-card">
        <ul class="rich rq-list">${d.lines.map((line) => `<li>${line}</li>`).join('')}</ul>
      </div>`,
  },
  {
    id: 'rainbow',
    name: 'Rainbow Sheet',
    base: true,
    protected: true,
    fields: [{
      key: 'sheets',
      label: 'Rainbow Sheets',
      type: 'rainbow',
      default: [newRainbowSheet()],
      maxParticipants: RB_MAX_PARTICIPANTS,
      infoMax: 40,
      taskMax: 150,
    }],
    split: (d) => paginateRainbow(d.sheets).map((fragments) => ({ fragments })),
    render: (d) => `
      ${bgShapes()}
      <div class="slide-head">
        <p class="slide-title">${slideText('Rainbow Sheet')}</p>
        ${statusLegend('rainbow')}
      </div>
      <div class="rb-sheets">${d.fragments.map((f) => rbSheet(f.sheet, f.tasks)).join('')}</div>`,
  },
  {
    id: 'taskResults',
    pinned: true, // always right after Rainbow Sheet
    name: 'Task Results',
    fields: [{
      key: 'results',
      label: 'Results',
      type: 'list',
      min: 1,
      itemLabel: 'Result',
      placeholder: 'Write the task result…',
      statuses: TASK_RESULT_COLORS,
      default: [{ text: '', status: '' }],
      maxLines: TR_MAX_LINES,
      fit: { className: 'rich tr-text', width: TR_TEXT_WIDTH, height: Math.ceil(TR_LINE_HEIGHT * TR_MAX_LINES), lineHeight: TR_LINE_HEIGHT },
    }],
    // Results fill the left column, then the right one; the rest continue on an identical slide.
    split: (d) => {
      const heights = d.results.map((result, i) => measureHeight(
        `<div class="tr-col" style="width:${TR_COLUMN_WIDTH}px">${taskResultItem(i + 1, result)}</div>`,
      ));
      const columns = paginate(heights, TR_AREA_HEIGHT, TR_GAP)
        .map((indexes) => indexes.map((i) => [i + 1, d.results[i]]));
      return Array.from({ length: Math.ceil(columns.length / 2) }, (_, s) => ({ columns: columns.slice(s * 2, s * 2 + 2) }));
    },
    render: (d) => `
      ${bgShapes()}
      <div class="slide-head">
        <p class="slide-title">${slideText('Task Results')}</p>
        ${statusLegend('task-results')}
      </div>
      <div class="tr-area">
        ${d.columns.map((column) => `
          <div class="tr-col">${column.map(([n, result]) => taskResultItem(n, result)).join('')}</div>`).join('')}
      </div>`,
  },
  {
    id: 'detailedInfo1',
    name: 'Detailed Information (Type 1)',
    fields: [
      { key: 'legend', label: 'Legend', type: 'legend', default: true },
      {
        key: 'infos',
        label: 'Task information',
        type: 'taskInfos',
        default: [newTaskInfo()],
        maxParticipants: DI_MAX_PARTICIPANTS,
        titleMaxLines: DI_TITLE_MAX_LINES,
        // The description wraps in the left column, or across the page when the image is removed.
        titleBox: (data) => ({ className: 'di-title', width: diWide(data) ? DI_WIDE_WIDTH : DI_AREA.width }),
        // Details have no limit (they continue on the next slide), so the box is unbounded.
        fit: { className: 'rich di-details', width: DI_DETAILS_WIDTH, height: Infinity },
      },
      DI_SCREENS_FIELD,
    ],
    // Content that doesn't fit continues on an identical slide (with the same screens).
    split: (d) => paginateTaskInfos(d.infos, diWide(d)).map((fragments) => ({ ...d, fragments })),
    render: (d) => `
      ${bgShapes()}
      <div class="slide-head">
        <p class="slide-title">${slideText('Detailed Information')}</p>
        ${d.legend ? statusLegend('task-results') : ''}
      </div>
      <div class="di-list${diWide(d) ? ' wide' : ''}">
        ${d.fragments.map((f) => detailedInfoItem(f.info, { head: f.head, details: f.blocks.join('') })).join('')}
      </div>
      ${diWide(d) ? '' : `
        <div class="di-image">
          ${chosenScreens(d, DI_SCREENS_FIELD).length ? screensHtml(d, DI_SCREENS_FIELD) : '<span>Choose 1 to 3 screens</span>'}
        </div>`}`,
  },
  {
    id: 'detailedInfo2',
    name: 'Detailed Information (Type 2)',
    fields: [
      // No character limit: one line on the slide, cut off with "…" where it runs out of room.
      { key: 'title', label: 'Header', type: 'text', placeholder: 'Enter the task header' },
      { key: 'legend', label: 'Legend', type: 'legend', default: true },
      DI2_SCREENS_FIELD,
    ],
    render: (d) => `
      ${bgShapes()}
      <div class="slide-head">
        <p class="slide-title">${escapeHtml(d.title)}</p>
        ${d.legend ? statusLegend('task-results') : ''}
      </div>
      <div class="wf-image">${screensHtml(d, DI2_SCREENS_FIELD)}</div>`,
  },
  {
    id: 'chartPie',
    name: 'Chart: Pie',
    fields: [...chartTextFields(pieSide), sliceField(emptySlices())],
    render: pieRender(false),
  },
  {
    id: 'chartDonut',
    name: 'Chart: Donut',
    fields: [
      ...chartTextFields(pieSide),
      // Up to 3 lines in the hole: the font shrinks from 64px to 14px as the text grows, then it ends with "…".
      { key: 'center', label: 'Center text', type: 'text', max: 40, toggle: true, placeholder: 'For example, 100%', default: '' },
      sliceField(emptySlices()),
    ],
    render: pieRender(true),
  },
  {
    id: 'chartBars',
    name: 'Chart: Bars',
    fields: [
      ...chartTextFields((data) => ({ width: barsLayout(data, true).sideWidth, height: CH_BOTTOM - CH_TOP })),
      {
        key: 'bars', label: 'Series', type: 'table', rowLabel: 'Series', rowPlural: 'Series', min: 1, max: CHART_MAX, columns: sliceColumns, positive: true,
        hint: 'Values are percentages; each is written above its bar. They do not need to add up to 100%.',
        default: [{ label: '', value: '' }],
      },
    ],
    render: (d) => `${chartHead(d)}${barsChart(d)}${chartSideShown(d) ? chartSide(d, { x: barsLayout(d).sideX, y: CH_TOP, width: barsLayout(d).sideWidth }) : ''}`,
  },
  {
    id: 'chartGroupedBars',
    name: 'Chart: Grouped bars',
    fields: [
      ...chartTextFields((data) => ({ width: gbLayout(data, true).sideWidth, height: CH_BOTTOM - CH_TOP })),
      {
        key: 'series', label: 'Series', type: 'table', rowLabel: 'Series', rowPlural: 'Series', min: 1, max: CHART_MAX, rerender: true, rowIds: true,
        prunes: 'categories', // a removed series' values are removed from the groups too
        columns: [{ key: 'name', label: 'Name (in the legend)', errorLabel: 'name', type: 'text', max: 15, placeholder: 'Name' }],
        default: [{ id: 's1', name: '' }],
      },
      {
        key: 'categories', label: 'Groups', type: 'table', rowLabel: 'Group', min: 1, max: 6, cards: true,
        columns: (data) => [
          { key: 'label', label: 'Group', type: 'text', max: 12, placeholder: 'Name' },
          ...(data.series || []).map((s, k) => ({ key: seriesKey(s), label: s.name?.trim() || `Series ${k + 1}`, type: 'number' })),
        ],
        default: [{ label: '' }],
      },
    ],
    render: (d) => `${chartHead(d)}${groupedBars(d)}${chartSideShown(d) ? chartSide(d, { x: gbLayout(d).sideX, y: CH_TOP, width: gbLayout(d).sideWidth }) : ''}`,
  },
  {
    id: 'summary',
    name: 'Summary',
    base: true,
    protected: true,
    fromEnd: 2, // second from last, right after Hypotheses Results
    fields: [summaryField('results', 'Results', 'result'), summaryField('recommendations', 'Recommendations', 'recommendation')],
    split: paginateSummary,
    render: (d) => `
      ${bgShapes()}
      <div class="slide-head"><p class="slide-title">${slideText('Summary')}</p></div>
      <div class="sm-area">
        ${d.columns.map((c) => `
          <div class="sm-col">
            ${c.first || c.lines.length ? `
              <div class="sm-head"><img src="${c.icon}" alt=""><span>${slideText(c.title)}</span></div>
              <ul class="rich">${c.lines.map((line) => `<li>${line}</li>`).join('')}</ul>` : ''}
          </div>`).join('')}
      </div>`,
  },
  {
    id: 'hypothesisResults',
    name: 'Hypotheses Results',
    linkedTo: 'hypothesis', // the Hypotheses page's items, numbers colored by the result chosen there
    fromEnd: 3,
    linkedNote: 'Choose a result for each hypothesis there. Each number on this page takes the color of its result.',
    fields: [],
    split: (d) => paginateHypotheses(d.hypotheses),
    render: (d) => `
      ${bgShapes()}
      <div class="slide-head">
        <p class="slide-title">${slideText('Hypotheses Results')}</p>
        ${statusLegend('task-results', HYPOTHESIS_RESULTS)}
      </div>
      <div class="hyp-list">
        ${d.items.map(([n, item]) => hypothesisItem(n, item, HYPOTHESIS_RESULTS[item.status]?.color || '#d4d4d8')).join('')}
      </div>`,
  },
  {
    id: 'thankYou',
    name: 'Thank You',
    base: true,
    protected: true,
    permanent: true,
    fromEnd: 1, // always the last page
    fields: [],
    render: () => `
      <div class="slide-panel">
        ${coverFrame()}
        <p class="thanks">${slideText('Thank You!')}</p>
      </div>`,
  },
];
