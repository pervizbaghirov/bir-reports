/*
 * Translated PDFs without an AI service of our own: the report's text is copied as a ready-made
 * request, the user pastes it into a Claude chat, then pastes Claude's JSON reply back.
 * The translated text replaces the user's text in a copy of the pages; the fixed slide text comes
 * from SLIDE_TEXT_AZ (templates.js). Depends on templates.js (TEMPLATES, richTextIsEmpty).
 */

const TRANSLATIONS = {
  en: { name: 'English', fileSuffix: ' (EN)', target: 'formal, academic English' },
  az: { name: 'Azerbaijani', fileSuffix: ' (AZ)', target: 'formal, academic Azerbaijani (Azerbaijani Latin alphabet)' },
};

// Values that are choices, not text (result colors), and keys that hold links, images or settings.
const STATUS_VALUES = new Set(['success', 'challenging', 'fail']);
const SKIPPED_KEY = /^(url|link|image|builtFrom|start|screens|device|num|id|from|to|builtStart|choices|choicesFor|pick|imported|source)$|(Fit|Visible)$/; // Wireflow: only arrow labels

const isTranslatable = (value) => typeof value === 'string'
  && !STATUS_VALUES.has(value)
  && !/^(data:|https?:\/\/)/.test(value)
  && !richTextIsEmpty(value);

// Character limit of a value, where its slide slot has one (text inputs, link titles, rainbow cells).
function textLimit(field, path) {
  const last = path.at(-1);
  if (field.type === 'text' && path.length === 1) return field.max;
  if (field.type === 'links' && last === 'title') return field.titleMax;
  if (field.type === 'prototype' && last === 'label') return field.labelMax;
  if (field.notes && path[0] === 'screenMarks' && last === 'text') return field.noteMax;
  if (field.type === 'table') return tableColumns(field, {}).find((c) => c.key === last)?.max;
  if (field.type === 'rainbow') return { info: field.infoMax, text: field.taskMax }[last];
  return undefined;
}

// Every piece of user text, keyed "<page number>.<path>" (e.g. "4.hypotheses.0.text").
function collectTexts(pages) {
  const texts = {};
  const limits = {};
  pages.forEach((page, i) => {
    TEMPLATES.find((t) => t.id === page.tpl).fields.forEach((field) => {
      if (field.toggle && page.data[`${field.key}Visible`] === false) return; // hidden on the slide
      const walk = (value, path) => {
        if (SKIPPED_KEY.test(path.at(-1))) return;
        if (value && typeof value === 'object') {
          Object.entries(value).forEach(([key, child]) => walk(child, [...path, key]));
        } else if (isTranslatable(value)) {
          const id = [i + 1, ...path].join('.');
          texts[id] = value;
          const max = textLimit(field, path);
          if (max) limits[id] = max;
        }
      };
      walk(page.data[field.key], [field.key]);
      // Notes of the chosen screens' marks are kept outside the field value.
      if (field.notes) (page.data.screens || []).forEach((id) => walk(page.data.screenMarks?.[id] || [], ['screenMarks', id]));
    });
  });
  return { texts, limits };
}

// The request the user pastes into Claude.
function translationRequest(language, pages) {
  const { texts, limits } = collectTexts(pages);
  const limitLines = Object.entries(limits).map(([id, max]) => `- "${id}": at most ${max} characters`);
  return [
    `Translate the text of a UX research report into ${TRANSLATIONS[language].target}.`,
    '',
    'Rules:',
    `- Every value must end up in ${TRANSLATIONS[language].target}. Values already in that language are edited into a formal, academic style.`,
    '- Keep the meaning exactly. Do not add, remove or summarize anything.',
    '- Keep personal names, product and brand names (such as Birbank, Figma, Useberry), numbers, percentages and dates unchanged.',
    '- Keep the HTML tags (<p>, <b>, <ul>, <li>, <br>) and line breaks exactly where they are; translate only the text between them.',
    '- Every value must fit its slide: keep each translation about as long as the original.',
    ...(limitLines.length ? ['- These values have a hard character limit:', ...limitLines] : []),
    '- Reply with only the JSON object: the same keys, the translated values, nothing before or after it.',
    '',
    JSON.stringify(texts, null, 2),
  ].join('\n');
}

// Reads Claude's reply. Throws an Error with a message for the user when it can't be used.
function parseTranslation(reply, pages) {
  const { texts } = collectTexts(pages);
  const start = reply.indexOf('{');
  const end = reply.lastIndexOf('}');
  let translated;
  try {
    translated = JSON.parse(reply.slice(start, end + 1));
  } catch {
    throw new Error('This is not Claude’s reply. Paste the whole reply, including the { } brackets.');
  }
  const missing = Object.keys(texts).filter((id) => typeof translated[id] !== 'string');
  if (missing.length) {
    throw new Error('The reply does not match the report (it may have changed). Copy the text again and get a new reply.');
  }
  return translated;
}

// Where a value is, for people: "Page 9, Subtitle", "Page 4, Hypotheses 2", "Page 12, Note 1".
function translationPlace(id, pages) {
  const [pageNo, key, ...rest] = id.split('.');
  const page = pages[pageNo - 1];
  const field = TEMPLATES.find((t) => t.id === page?.tpl)?.fields.find((f) => f.key === key);
  const label = key === 'screenMarks' ? 'Note' : field?.label || key;
  const item = rest.find((part) => /^\d+$/.test(part));
  return `Page ${pageNo}, ${label}${item !== undefined ? ` ${Number(item) + 1}` : ''}`;
}

// Translations longer than their slide slot allows: [{ id, where, length, max }].
function tooLongTranslations(translated, pages) {
  const { limits } = collectTexts(pages);
  return Object.entries(limits)
    .filter(([id, max]) => typeof translated[id] === 'string' && translated[id].length > max)
    .map(([id, max]) => ({ id, where: translationPlace(id, pages), length: translated[id].length, max }));
}

// A second request: only the values that are too long, to be shortened within their limits.
function shortenRequest(language, items, translated) {
  return [
    `Shorten these ${TRANSLATIONS[language].target} texts from a UX research report so that each one fits its slide.`,
    '',
    'Rules:',
    '- Keep the meaning and the language. Keep names, numbers, percentages and dates unchanged.',
    '- Keep the HTML tags exactly where they are.',
    '- Each value has a hard character limit:',
    ...items.map((item) => `- "${item.id}": at most ${item.max} characters`),
    '- Reply with only the JSON object: the same keys, the shortened values, nothing before or after it.',
    '',
    JSON.stringify(Object.fromEntries(items.map((item) => [item.id, translated[item.id]])), null, 2),
  ].join('\n');
}

// Reads Claude's reply to a shortening request: the shortened values by key.
function parseShortened(reply) {
  const start = reply.indexOf('{');
  const end = reply.lastIndexOf('}');
  let values;
  try {
    values = JSON.parse(reply.slice(start, end + 1));
  } catch {
    throw new Error('This is not Claude’s reply. Paste the whole reply, including the { } brackets.');
  }
  return Object.fromEntries(Object.entries(values).filter(([, value]) => typeof value === 'string'));
}

// A copy of the pages with the translated text in place.
function translatedPages(pages, translated) {
  const copy = structuredClone(pages);
  Object.entries(translated).forEach(([id, value]) => {
    const [pageNo, ...path] = id.split('.');
    const parent = path.slice(0, -1).reduce((obj, key) => obj?.[key], copy[pageNo - 1]?.data);
    if (parent && typeof parent[path.at(-1)] === 'string') parent[path.at(-1)] = value;
  });
  return copy;
}
