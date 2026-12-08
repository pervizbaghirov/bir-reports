/*
 * PDF export without the print dialog: every slide is drawn as a 1920×1080 image and the images
 * are saved as one PDF file. Links on the slides stay clickable (added as link areas on top).
 * Uses html-to-image and jsPDF from js/vendor, loaded only the first time a PDF is made.
 * Depends on app.js (state, pageHtml, fitText) and templates.js (slideLanguage).
 */

const PDF_SLIDE = { width: 1920, height: 1080 };
const PDF_LIBRARIES = ['js/vendor/html-to-image.js', 'js/vendor/jspdf.umd.min.js'];

let pdfLibrariesLoading;
function loadPdfLibraries() {
  pdfLibrariesLoading ??= Promise.all(PDF_LIBRARIES.map((src) => new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.onload = resolve;
    script.onerror = () => reject(new Error(`Could not load ${src}`));
    document.head.append(script);
  })));
  return pdfLibrariesLoading;
}

// Clickable areas for the slide's web links, in slide pixels (links left empty in the form are skipped).
const slideLinks = (slide) => {
  const origin = slide.getBoundingClientRect();
  return [...slide.querySelectorAll('a[href^="http"]')].map((a) => {
    const r = a.getBoundingClientRect();
    return { x: r.left - origin.left, y: r.top - origin.top, width: r.width, height: r.height, url: a.href };
  });
};

// Translated text can run longer than the original: single-line text and fixed-height boxes that
// overflow get a smaller font (down to 60% of the design size) instead of being cut off.
const SHRINK_SINGLE_LINE = '.cover-subtitle, .cover-meta p, .slide-title, .branch span';
const SHRINK_BOX = '.rm-content';
function shrinkOverflow(root) {
  const shrink = (el, overflows) => {
    const designed = parseFloat(getComputedStyle(el).fontSize);
    let size = designed;
    while (overflows(el) && size > designed * 0.6) {
      size -= 1;
      el.style.fontSize = `${size}px`;
    }
  };
  root.querySelectorAll(SHRINK_SINGLE_LINE).forEach((el) => shrink(el, () => el.scrollWidth > el.clientWidth));
  root.querySelectorAll(SHRINK_BOX).forEach((el) => shrink(el, () => el.scrollHeight > el.clientHeight));
}

// pages: the pages to draw (a translated copy for translated PDFs); language: 'az' draws the fixed slide text in Azerbaijani.
async function downloadPdf(fileName, { pages = state.pages, language = 'en' } = {}) {
  await Promise.all([loadPdfLibraries(), document.fonts.ready]);
  const { toJpeg, getFontEmbedCSS } = window.htmlToImage;
  const { jsPDF } = window.jspdf;

  // Unzoomed copies of the slides, off screen, so they are drawn at full size.
  const stage = document.createElement('div');
  stage.style.cssText = 'position: fixed; left: -100000px; top: 0;';
  document.body.append(stage);
  try {
    slideLanguage = language; // only while the slides are built, so the editor preview is not affected
    try {
      stage.innerHTML = pages.map((page) => pageHtml(page, pages)).join('');
    } finally {
      slideLanguage = 'en';
    }
    fitText(stage);
    if (pages !== state.pages || language !== 'en') shrinkOverflow(stage);
    const slides = [...stage.querySelectorAll('.page')];
    await Promise.all([...stage.querySelectorAll('img')].map((img) => img.decode().catch(() => {})));

    const imageOptions = {
      ...PDF_SLIDE,
      pixelRatio: 1,
      quality: 0.92,
      backgroundColor: '#fff',
      style: { boxShadow: 'none' },
      fontEmbedCSS: await getFontEmbedCSS(slides[0]), // fonts are embedded once, not per slide
    };
    const pdf = new jsPDF({ orientation: 'landscape', unit: 'px', format: [PDF_SLIDE.width, PDF_SLIDE.height], hotfixes: ['px_scaling'] });
    for (const [i, slide] of slides.entries()) {
      if (i) pdf.addPage([PDF_SLIDE.width, PDF_SLIDE.height], 'landscape');
      pdf.addImage(await toJpeg(slide, imageOptions), 'JPEG', 0, 0, PDF_SLIDE.width, PDF_SLIDE.height);
      slideLinks(slide).forEach(({ x, y, width, height, url }) => pdf.link(x, y, width, height, { url }));
    }
    pdf.save(`${fileName}.pdf`);
  } finally {
    stage.remove();
  }
}
