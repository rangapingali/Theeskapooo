const {
  PDFDocument, PDFArray, PDFDict, PDFName, PDFNumber, PDFRef, PDFStream, degrees,
  pushGraphicsState, translate, scale, drawObject, popGraphicsState
} = require('pdf-lib');
const core = require('../print-core.js');
const fail = message => Object.assign(Error(message), { httpStatus: 422 });

// Text and images underneath invisible hyperlink targets are already on the page.
// Never copy interactive actions, and never discard a potentially visible mark.
function invisibleLink(annotation) {
  if (!(annotation instanceof PDFDict)) return false;
  const read = key => annotation.lookup(PDFName.of(key));
  if (read('Subtype') !== PDFName.of('Link') || read('AP')) return false;
  const flags = read('F');
  if (flags && (!(flags instanceof PDFNumber) || (flags.asNumber() & 4))) return false;
  const style = read('BS'), border = read('Border');
  const width = style instanceof PDFDict ? style.lookup(PDFName.of('W')) :
    !style && border instanceof PDFArray && border.size() >= 3 ? border.lookup(2) : null;
  return width instanceof PDFNumber && width.asNumber() === 0;
}

function numberArray(array) {
  if (!(array instanceof PDFArray) || array.size() < 4) return null;
  const values = [0, 1, 2, 3].map(index => array.lookup(index));
  return values.every(value => value instanceof PDFNumber) ? values.map(value => value.asNumber()) : null;
}

function normalAppearance(annotation) {
  const appearances = annotation.lookup(PDFName.of('AP'));
  if (!(appearances instanceof PDFDict)) return null;
  const normalRef = appearances.get(PDFName.of('N'));
  const normal = appearances.lookup(PDFName.of('N'));
  if (normal instanceof PDFStream) return { appearance: normal, ref: normalRef };
  if (!(normal instanceof PDFDict)) return null;
  const state = annotation.lookup(PDFName.of('AS'));
  if (state instanceof PDFName) {
    const selected = normal.lookup(state);
    if (selected instanceof PDFStream) return { appearance: selected, ref: normal.get(state) };
  }
  const entry = normal.entries().find(([key]) => normal.lookup(key) instanceof PDFStream);
  if (!entry) return null;
  const [key, ref] = entry;
  return { appearance: normal.lookup(key), ref };
}

function flattenAnnotation(page, annotation, normal) {
  const rect = numberArray(annotation.lookup(PDFName.of('Rect')));
  if (!rect || !normal) throw fail('This PDF has an annotation that cannot be flattened safely.');
  const { appearance, ref } = normal;
  const bbox = numberArray(appearance.dict.lookup(PDFName.of('BBox')));
  if (!bbox) throw fail('This PDF has an annotation that cannot be flattened safely.');
  const [x1, y1, x2, y2] = bbox;
  const width = rect[2] - rect[0], height = rect[3] - rect[1];
  const appearanceWidth = x2 - x1, appearanceHeight = y2 - y1;
  if (![width, height, appearanceWidth, appearanceHeight].every(Number.isFinite) ||
      width <= 0 || height <= 0 || appearanceWidth <= 0 || appearanceHeight <= 0) {
    throw fail('This PDF has an annotation that cannot be flattened safely.');
  }
  const appearanceRef = ref instanceof PDFRef ? ref : appearance.dict.context.register(appearance);
  const name = page.node.newXObject('FlatAnnot', appearanceRef);
  page.pushOperators(
    pushGraphicsState(),
    translate(rect[0], rect[1]),
    scale(width / appearanceWidth, height / appearanceHeight),
    translate(-x1, -y1),
    drawObject(name),
    popGraphicsState()
  );
}

function annotationRect(rect, asset, rotation, scale, options) {
  const r = rotation * Math.PI / 180, c = Math.cos(r), n = Math.sin(r);
  const corners = [[0,0],[asset.width,0],[0,asset.height],[asset.width,asset.height]]
    .map(([x,y]) => [x*c-y*n,x*n+y*c]);
  const minX = Math.min(...corners.map(point => point[0]));
  const minY = Math.min(...corners.map(point => point[1]));
  const points = [[rect[0],rect[1]],[rect[2],rect[1]],[rect[0],rect[3]],[rect[2],rect[3]]]
    .map(([x,y]) => [x*c-y*n,x*n+y*c])
    .map(([x,y]) => [options.x+(x-minX)*scale,options.y+(y-minY)*scale]);
  return [
    Math.min(...points.map(point => point[0])), Math.min(...points.map(point => point[1])),
    Math.max(...points.map(point => point[0])), Math.max(...points.map(point => point[1]))
  ];
}

function copyAnnotation(page, annotation, asset, rotation, scale, options) {
  const rect = numberArray(annotation.lookup(PDFName.of('Rect')));
  if (!rect) return;
  annotation.delete(PDFName.of('P'));
  annotation.set(PDFName.of('Rect'), page.doc.context.obj(annotationRect(rect,asset,rotation,scale,options)));
  page.node.addAnnot(page.doc.context.register(annotation));
}

function selected(range, total) {
  core.pageCount(range, total);
  const indices = new Set();
  for (const part of (range.trim() || `1-${total}`).split(',')) {
    const [a, b = a] = part.trim().split('-').map(Number);
    for (let i = a; i <= b; i++) indices.add(i - 1);
  }
  return [...indices].sort((a, b) => a - b);
}

// Each entry is one output side. Null is an intentional blank back of a sheet.
function sidePlan(count, copies, duplex, collate) {
  const plan = [];
  if (collate) {
    for (let copy = 0; copy < copies; copy++) {
      for (let i = 0; i < count; i++) plan.push(i);
      if (duplex && count % 2 && copy < copies - 1) plan.push(null);
    }
  } else {
    const step = duplex ? 2 : 1;
    for (let i = 0; i < count; i += step) {
      for (let copy = 0; copy < copies; copy++) {
        plan.push(i);
        if (duplex) plan.push(i + 1 < count ? i + 1 : null);
      }
    }
    if (plan.at(-1) === null) plan.pop();
  }
  return plan;
}

async function prepare(bytes, name, settings) {
  const s = { ...core.defaults, ...settings };
  const image = /\.png$/i.test(name);
  const estimate = core.estimate(s, { image });
  if (s.size !== 'A4' || s.binding !== 'none' || !/\.(pdf|png)$/i.test(name)) throw fail('This document needs manual printing.');
  if (bytes.length > 25 * 1024 * 1024 || s.pages > 1000 || estimate.printedSides > 2000) throw fail('This job exceeds the prepared-PDF limit (1,000 source pages / 2,000 printed sides).');
  const out = await PDFDocument.create();
  const sources = [];
  if (image) {
    if (s.pages !== 1) throw fail('The image page count is incorrect.');
    selected(s.range, 1);
    // PNG can be embedded directly: do not depend on a native image library
    // being installed correctly on the operator's Windows laptop.
    if (bytes.length < 24 || !bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) || bytes.toString('ascii',12,16) !== 'IHDR') throw fail('PNG conversion failed: the file is not a valid PNG.');
    const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20);
    if (!width || !height || width * height > 25000000) throw fail('PNG conversion failed: image must contain at most 25 million pixels.');
    let asset;
    try { asset = await out.embedPng(bytes); }
    catch { throw fail('PNG conversion failed: the image is damaged or unsupported. Export it as a new PNG and try again.'); }
    for (let i = 0; i < s.copies; i++) sources.push({ asset, rotation: 0, preserved: [] });
  } else {
    let input;
    try { input = await PDFDocument.load(bytes); } catch { throw fail('This PDF cannot be prepared safely.'); }
    if (input.getPageCount() !== s.pages) throw fail('The document page count changed.');
    try { input.getForm().flatten(); } catch { throw fail('This PDF cannot be prepared safely.'); }
    const indices = selected(s.range, s.pages);
    const copiedPages = await out.copyPages(input, indices);
    for (const [position,index] of indices.entries()) {
      const page = input.getPage(index);
      const annotations = page.node.Annots();
      const copiedAnnotations = copiedPages[position].node.Annots();
      const preserved = [];
      for (let i = 0; i < (annotations?.size() || 0); i++) {
        const annotation = annotations.lookup(i);
        if (!annotation || invisibleLink(annotation)) continue;
        const normal = normalAppearance(annotation);
        if (normal) flattenAnnotation(page, annotation, normal);
        else if (copiedAnnotations) preserved.push(copiedAnnotations.lookup(i));
      }
      page.node.delete(PDFName.of('Annots'));
      sources.push({
        asset: page.node.Contents() ? await out.embedPage(page) : null,
        rotation: -page.getRotation().angle,
        preserved
      });
    }
  }
  const count = Math.ceil(sources.length / s.layout);
  const plan = sidePlan(count, image ? 1 : s.copies, s.sides === 'double', s.collate === 'on');
  const dims = s.orientation === 'landscape' ? [841.89, 595.28] : [595.28, 841.89];
  const cols = s.layout === 4 || (s.layout === 2 && s.orientation === 'landscape') ? 2 : 1;
  const rows = s.layout / cols;
  for (const side of plan) {
    const page = out.addPage(dims);
    if (side === null) continue;
    const cw = dims[0] / cols, ch = dims[1] / rows;
    sources.slice(side * s.layout, (side + 1) * s.layout).forEach(({ asset, rotation, preserved }, cell) => {
      if (!asset) return;
      const r = rotation * Math.PI / 180, c = Math.cos(r), n = Math.sin(r);
      const corners = [[0,0],[asset.width,0],[0,asset.height],[asset.width,asset.height]].map(([x,y]) => [x*c-y*n,x*n+y*c]);
      const minX = Math.min(...corners.map(p => p[0])), minY = Math.min(...corners.map(p => p[1]));
      const width = Math.max(...corners.map(p => p[0])) - minX, height = Math.max(...corners.map(p => p[1])) - minY;
      if (!Number.isFinite(width + height) || width <= 0 || height <= 0) throw fail('Invalid page dimensions.');
      // 6.35 mm margins: preserve the entire image and allow for non-borderless printers.
      const scale = Math.min((cw - 36) / width, (ch - 36) / height);
      const options = { x: cell % cols * cw + (cw-width*scale)/2-minX*scale, y: dims[1]-(Math.floor(cell/cols)+1)*ch+(ch-height*scale)/2-minY*scale, width: asset.width*scale, height: asset.height*scale, rotate: degrees(rotation) };
      if (image) page.drawImage(asset, options); else page.drawPage(asset, options);
      for (const annotation of preserved) copyAnnotation(page, annotation, asset, rotation, scale, options);
    });
  }
  // Content/layout is embedded. Device-level duplex/colour must still be selected in the print app.
  return Buffer.from(await out.save());
}
module.exports = { prepare, selected, sidePlan };
