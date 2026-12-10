/*
 * Birreports Wireflow: exports a prototype flow of the current page (its screens and the clicks that
 * lead from one screen to another) as a .birflow file, which Birreports turns into a wireflow.
 * It runs inside Figma, so it needs no access token and no Figma API requests (no rate limits), and
 * the screen images never leave the computer: the plugin has no network access.
 * The same rules as the link import in Birreports (js/figma.js): at most 16 screens, read one step
 * away from the start at a time; only forward arrows are kept.
 */

const MAX_SCREENS = 16;
const NAVIGATIONS = ['NAVIGATE', 'SWAP', 'OVERLAY'];
const IMAGE_MAX_WIDTH = 1000; // px; Birreports stores screens at most 1000 px on the longest side

figma.showUI(__html__, { width: 360, height: 300, themeColors: false });

// The screen a node belongs to: the frame placed directly on the page or in a section.
function screenOf(node) {
  let n = node;
  while (n && n.parent && n.parent.type !== 'PAGE' && n.parent.type !== 'SECTION') n = n.parent;
  return n && n.parent ? n : null;
}

// Nodes a screen leads to (clicks that navigate to, swap to or open another node), top to bottom.
function linksOf(screen) {
  const found = [];
  const walk = (node) => {
    if (node.visible === false) return;
    (node.reactions || []).forEach((reaction) => {
      const actions = reaction.actions || (reaction.action ? [reaction.action] : []);
      actions
        .filter((a) => a && a.type === 'NODE' && a.destinationId && NAVIGATIONS.includes(a.navigation))
        .forEach((a) => found.push({ to: a.destinationId, y: node.absoluteBoundingBox ? node.absoluteBoundingBox.y : 0 }));
    });
    if ('children' in node) node.children.forEach(walk);
  };
  walk(screen);
  return found.sort((a, b) => a.y - b.y).map((f) => f.to);
}

// The flows the user can pick: the prototype flows of the page, and the selected frame (if any).
function choices() {
  const list = figma.currentPage.flowStartingPoints.map((fp) => ({ id: fp.nodeId, name: fp.name || 'Flow' }));
  const picked = figma.currentPage.selection.length === 1 ? screenOf(figma.currentPage.selection[0]) : null;
  if (picked && !list.some((c) => c.id === picked.id)) list.push({ id: picked.id, name: `Selected: ${picked.name}` });
  return list;
}

const sendChoices = () => figma.ui.postMessage({ type: 'choices', choices: choices(), file: figma.root.name });

async function exportFlow(startId) {
  const startNode = await figma.getNodeByIdAsync(startId);
  const start = startNode && screenOf(startNode);
  if (!start) throw new Error('The start screen of the flow was not found.');

  const depth = { [start.id]: 0 };
  const order = [];
  const screens = {};
  let more = false;
  for (let level = [start]; level.length;) {
    const next = [];
    for (const screen of level) {
      order.push(screen.id);
      const box = screen.absoluteBoundingBox || { width: screen.width, height: screen.height };
      const links = [];
      for (const id of linksOf(screen)) {
        const node = await figma.getNodeByIdAsync(id);
        const target = node && screenOf(node);
        if (!target || target.id === screen.id || links.includes(target.id)) continue;
        links.push(target.id);
        if (target.id in depth) continue;
        if (Object.keys(depth).length >= MAX_SCREENS) { more = true; continue; }
        depth[target.id] = depth[screen.id] + 1;
        next.push(target);
      }
      screens[screen.id] = { node: screen, name: screen.name, w: Math.round(box.width), h: Math.round(box.height), links };
    }
    level = next;
  }

  // Only forward connections (to a later column): a "back" button would point backwards.
  const edges = [];
  order.forEach((from) => screens[from].links
    .filter((to) => screens[to] && depth[to] > depth[from])
    .forEach((to) => edges.push({ from, to })));

  const out = [];
  for (let i = 0; i < order.length; i += 1) {
    const s = screens[order[i]];
    figma.ui.postMessage({ type: 'progress', text: `Exporting screen ${i + 1} of ${order.length}` });
    const bytes = await s.node.exportAsync({
      format: 'PNG',
      constraint: { type: 'WIDTH', value: Math.max(1, Math.min(IMAGE_MAX_WIDTH, s.w)) },
      useAbsoluteBounds: true, // exactly the frame: nothing that sticks out of it
    });
    out.push({ id: order[i], name: s.name, w: s.w, h: s.h, bytes });
  }
  return { start: start.id, screens: out, edges, more };
}

figma.ui.onmessage = async (msg) => {
  if (msg.type === 'export') {
    try {
      const flow = await exportFlow(msg.start);
      figma.ui.postMessage({
        type: 'flow',
        flow: { ...flow, fileKey: figma.fileKey || '', fileName: figma.root.name, page: figma.currentPage.id, flowName: msg.name },
      });
    } catch (e) {
      figma.ui.postMessage({ type: 'error', text: e.message || String(e) });
    }
  } else if (msg.type === 'close') {
    figma.closePlugin();
  }
};

figma.on('selectionchange', sendChoices);
figma.on('currentpagechange', sendChoices);
sendChoices();
