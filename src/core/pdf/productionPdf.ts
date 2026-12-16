import { activePanels, getArtboard, toPortableJson, wallKindOf } from '../configuration';
import { imageCache } from '../render/imageCache';
import { measureElement } from '../render/panelRenderer';
import { BRAND } from '../../brand';
import type { Configuration, DesignElement, PanelDefinition, ProductDefinition, Quote } from '../types';
import { assetThumbPng, brandMarkPng, panelProofPng, previewCard } from './pdfImages';

export interface PdfPreview {
  label: string;
  dataUrl: string;
}

export interface ProductionPdfInput {
  product: ProductDefinition;
  config: Configuration;
  quote: Quote | null;
  configurationId: string;
  previews: PdfPreview[];
}

type RGB = readonly [number, number, number];
const INK: RGB = [17, 18, 20];
const INK_2: RGB = [57, 59, 65];
const MUTED: RGB = [128, 130, 138];
const FAINT: RGB = [168, 172, 182];
const LINE: RGB = [229, 227, 222];
const SOFT: RGB = [247, 246, 243];
const BRAND_C: RGB = [47, 91, 255];
const BRAND_SOFT: RGB = [234, 239, 255];
const SUCCESS: RGB = [31, 157, 85];
const WHITE: RGB = [255, 255, 255];
const STUDIO = '#ecebe7';

const rgb = (hex: string): RGB => {
  let h = hex.replace('#', '');
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const inches = (n: number) => `${n.toFixed(1)}"`;
const pad2 = (n: number) => String(n).padStart(2, '0');
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

interface Card {
  h: number;
  draw: (x: number, y: number, w: number) => void;
}

/**
 * Builds the production summary / customer proof.
 *
 * Structure (stable, so it can be parsed or attached to the Shopify order):
 *   1. Order sheet   – ids, 3D previews, specification, price breakdown
 *   2. Artwork pages – one block per panel: print-size artwork with dimension
 *                      lines and the safe area, where it sits on the product,
 *                      and a measured element spec (inches, fonts, colours);
 *                      closes with a proof-approval block
 *   3. Data appendix – assets and the machine-readable configuration JSON
 *
 * jsPDF is loaded on demand so it is not part of the initial bundle.
 */
export async function generateProductionPdf(input: ProductionPdfInput): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const { product, config, quote, configurationId, previews } = input;
  await imageCache.ready(Object.values(config.assets));

  const doc = new jsPDF({ unit: 'pt', format: 'a4', compress: true });
  const PW = doc.internal.pageSize.getWidth();
  const PH = doc.internal.pageSize.getHeight();
  const M = 40;
  const CW = PW - M * 2;
  const TOP = 92;
  const BOTTOM = PH - 50;
  const created = new Date();
  const dateStr = created.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const currency = quote?.currency ?? 'USD';
  const money = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(n);
  const mark = brandMarkPng(160);

  doc.setProperties({
    title: `${product.name} – ${configurationId}`,
    subject: 'Production summary',
    keywords: `configuration:${configurationId} quote:${quote?.quoteId ?? 'n/a'} product:${product.id}`,
    creator: `${BRAND.name} configurator`,
  });

  // ------------------------------------------------------------ primitives
  const fill = (c: RGB) => doc.setFillColor(c[0], c[1], c[2]);
  const stroke = (c: RGB, w = 0.6) => {
    doc.setDrawColor(c[0], c[1], c[2]);
    doc.setLineWidth(w);
  };
  const font = (size: number, style: 'normal' | 'bold' = 'normal', c: RGB = INK) => {
    doc.setFont('helvetica', style);
    doc.setFontSize(size);
    doc.setTextColor(c[0], c[1], c[2]);
  };
  const SPACE = 0.9;
  /** Small spaced capitals used for labels and section eyebrows. */
  const eyebrow = (text: string, x: number, y: number, c: RGB = MUTED, align: 'left' | 'right' = 'left') => {
    font(6.5, 'bold', c);
    const t = text.toUpperCase();
    const w = doc.getTextWidth(t) + SPACE * t.length;
    doc.text(t, align === 'right' ? x - w : x, y, { charSpace: SPACE });
    return w;
  };
  const hair = (x1: number, y1: number, x2: number, y2: number, c: RGB = LINE, w = 0.6) => {
    stroke(c, w);
    doc.line(x1, y1, x2, y2);
  };
  /** Truncates to a width in the current font. */
  const fit = (text: string, maxW: number) => {
    if (doc.getTextWidth(text) <= maxW) return text;
    let t = text;
    while (t.length > 1 && doc.getTextWidth(`${t}...`) > maxW) t = t.slice(0, -1);
    return `${t.trimEnd()}...`;
  };
  const swatch = (hex: string, x: number, y: number, size = 7) => {
    fill(rgb(hex));
    stroke([210, 208, 202]);
    doc.roundedRect(x, y, size, size, 1.6, 1.6, 'FD');
  };
  const sectionHead = (label: string, x: number, y: number, w: number) => {
    eyebrow(label, x, y, INK);
    hair(x, y + 6, x + w, y + 6, INK, 0.8);
  };

  // --------------------------------------------------------- page chrome
  const header = (section: string) => {
    doc.addImage(mark, 'PNG', M, 30, 24, 24);
    font(13.5, 'bold');
    doc.text(BRAND.name, M + 32, 41.5);
    font(7, 'normal', MUTED);
    doc.text(BRAND.descriptor, M + 32, 51);
    eyebrow(section, PW - M, 41.5, MUTED, 'right');
    font(8.5, 'bold');
    doc.text(configurationId, PW - M, 51.5, { align: 'right' });
    hair(M, 66, PW - M, 66);
    fill(BRAND_C);
    doc.rect(M, 65.2, 32, 1.6, 'F');
  };
  const newPage = (section: string) => {
    doc.addPage();
    header(section);
    return TOP;
  };
  const footer = () => {
    const n = doc.getNumberOfPages();
    for (let i = 1; i <= n; i++) {
      doc.setPage(i);
      hair(M, PH - 34, PW - M, PH - 34);
      font(7, 'normal', MUTED);
      doc.text(`${BRAND.name} · ${BRAND.descriptor}`, M, PH - 22);
      doc.text(`${product.name} · production proof · ${dateStr}`, PW / 2, PH - 22, { align: 'center' });
      font(7, 'bold', INK_2);
      doc.text(`${pad2(i)} / ${pad2(n)}`, PW - M, PH - 22, { align: 'right' });
    }
  };
  const pageTitle = (kicker: string, title: string, y: number) => {
    eyebrow(kicker, M, y, BRAND_C);
    font(20, 'bold');
    doc.text(title, M, y + 24);
    return y + 24;
  };

  // ================================================================ cover
  header('Production proof');
  let y = pageTitle('Order summary', product.name, TOP);
  font(10, 'normal', MUTED);
  const headline = product.optionGroups
    .slice(0, 3)
    .map((g) => g.values.find((v) => v.id === config.options[g.id])?.label ?? config.options[g.id])
    .join('   ·   ');
  doc.text(headline, M, y + 17);

  // Status pill, top right of the title block.
  {
    const label = 'AWAITING APPROVAL';
    font(6.5, 'bold', BRAND_C);
    const w = doc.getTextWidth(label) + 0.6 * label.length + 26;
    const px = PW - M - w;
    const py = y - 16;
    fill(BRAND_SOFT);
    doc.roundedRect(px, py, w, 18, 9, 9, 'F');
    fill(BRAND_C);
    doc.circle(px + 11, py + 9, 2.3, 'F');
    doc.text(label, px + 18, py + 11.4, { charSpace: 0.6 });
  }
  y += 32;

  // Reference strip.
  {
    const cells: [string, string][] = [
      ['Configuration', configurationId],
      ['Quote', quote?.quoteId ?? 'Pending'],
      ['Date', dateStr],
      ['Quantity', `${config.quantity} ${config.quantity === 1 ? 'tent' : 'tents'}`],
    ];
    fill(SOFT);
    doc.roundedRect(M, y, CW, 44, 8, 8, 'F');
    const cw = CW / cells.length;
    cells.forEach(([k, v], i) => {
      const x = M + i * cw + 14;
      eyebrow(k, x, y + 17);
      font(9.5, 'bold');
      doc.text(fit(v, cw - 24), x, y + 31);
      if (i) hair(M + i * cw, y + 11, M + i * cw, y + 33);
    });
    y += 56;
  }

  // Specification and price rows (measured first so the hero can flex).
  interface SpecRow {
    label: string;
    value: string;
    swatch?: string;
  }
  const spec: SpecRow[] = product.optionGroups.map((g) => {
    const v = g.values.find((o) => o.id === config.options[g.id]);
    return { label: g.label, value: v?.label ?? config.options[g.id], swatch: v?.swatch };
  });
  // Only printed panels: a wall panel is part of the order while its wall is.
  const printed = activePanels(product, config.addons);
  const customised = printed.filter((p) => config.panels[p.id].elements.length > 0).length;
  spec.push({ label: 'Custom panels', value: `${customised} of ${printed.length}` });
  for (const a of product.addons) {
    if (config.addons[a.id]) spec.push({ label: a.label, value: `${config.addons[a.id]} per tent` });
  }
  const ROW = 17;
  const priceRowsH = quote ? quote.lines.reduce((h, l) => h + ROW + (l.quantity > 1 ? 9 : 0), 0) + 62 : 30;
  const columnsH = 22 + Math.max(spec.length * ROW, priceRowsH);

  const hero = previews[0];
  const thumbs = previews.slice(1, 5);
  const TGAP = 10;
  const tw = (CW - TGAP * 3) / 4;
  const th = tw * 0.72;
  const thumbsH = thumbs.length ? th + 24 : 0;
  const heroH = Math.max(150, Math.min(CW * 0.5, BOTTOM - y - thumbsH - columnsH - 22));

  const tag = (text: string, x: number, ty: number) => {
    font(6.5, 'bold', INK);
    const t = text.toUpperCase();
    const w = doc.getTextWidth(t) + 0.6 * t.length + 16;
    fill(WHITE);
    doc.roundedRect(x, ty, w, 15, 7.5, 7.5, 'F');
    doc.text(t, x + 8, ty + 10, { charSpace: 0.6 });
  };

  if (hero) {
    const img = await previewCard(hero.dataUrl, CW / heroH, 1800, (1800 / CW) * 12, STUDIO);
    doc.addImage(img, 'JPEG', M, y, CW, heroH, undefined, 'FAST');
    tag(hero.label, M + 12, y + 12);
    font(6.5, 'normal', MUTED);
    doc.text('Rendered from the live 3D configuration', PW - M - 12, y + heroH - 11, { align: 'right' });
    y += heroH + 10;
  }
  if (thumbs.length) {
    for (let i = 0; i < thumbs.length; i++) {
      const p = thumbs[i];
      const x = M + i * (tw + TGAP);
      const img = await previewCard(p.dataUrl, tw / th, 640, (640 / tw) * 9, STUDIO);
      doc.addImage(img, 'JPEG', x, y, tw, th, undefined, 'FAST');
      font(7.5, 'bold', INK_2);
      doc.text(p.label, x + 2, y + th + 12);
      font(7, 'normal', FAINT);
      doc.text(`View ${pad2(i + 2)}`, x + tw - 2, y + th + 12, { align: 'right' });
    }
    y += thumbsH;
  }

  // Two columns: specification | price.
  y += 8;
  const GAP = 24;
  const lw = (CW - GAP) / 2;
  const rx = M + lw + GAP;
  const rw = CW - lw - GAP;
  sectionHead('Specification', M, y, lw);
  sectionHead('Price', rx, y, rw);

  let ly = y + 22;
  spec.forEach((r, i) => {
    font(8.5, 'normal', MUTED);
    doc.text(r.label, M, ly);
    font(8.5, 'bold');
    const value = fit(r.value, lw - 110);
    doc.text(value, M + lw, ly, { align: 'right' });
    if (r.swatch) swatch(r.swatch, M + lw - doc.getTextWidth(value) - 12, ly - 6.6);
    if (i < spec.length - 1) hair(M, ly + 6.5, M + lw, ly + 6.5);
    ly += ROW;
  });

  let py = y + 22;
  if (quote) {
    for (const l of quote.lines) {
      font(8.5, 'normal', INK_2);
      doc.text(fit(l.label, rw - 80), rx, py);
      font(8.5, 'bold', l.total < 0 ? SUCCESS : INK);
      doc.text(money(l.total), rx + rw, py, { align: 'right' });
      if (l.quantity > 1) {
        font(7, 'normal', MUTED);
        doc.text(`${l.quantity} × ${money(l.unitPrice)}`, rx, py + 9.5);
        py += 9;
      }
      hair(rx, py + 6.5, rx + rw, py + 6.5);
      py += ROW;
    }
    py += 4;
    fill(INK);
    doc.roundedRect(rx, py - 6, rw, 40, 9, 9, 'F');
    eyebrow('Total', rx + 14, py + 9, FAINT);
    font(7, 'normal', FAINT);
    doc.text(
      quote.unitPrice !== quote.total ? `${money(quote.unitPrice)} per tent` : 'Artwork setup included',
      rx + 14,
      py + 21,
    );
    font(16, 'bold', WHITE);
    doc.text(money(quote.total), rx + rw - 14, py + 19.5, { align: 'right' });
    py += 48;
    font(6.8, 'normal', MUTED);
    const until = new Date(quote.expiresAt);
    const valid = Number.isNaN(until.getTime())
      ? ''
      : ` · valid until ${until.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`;
    doc.text(`Quote ${quote.quoteId}${valid} · ${currency}`, rx, py);
  } else {
    font(8.5, 'normal', MUTED);
    doc.text('Quote unavailable. The price is confirmed at checkout.', rx, py);
  }

  // =========================================================== artwork
  let ay = newPage('Artwork');
  ay = pageTitle('Artwork & placement', 'Print-ready panels', ay);
  font(8, 'normal', MUTED);
  const intro = doc.splitTextToSize(
    'All sizes are in inches at print scale; element positions are centres, measured from the top-left corner of the panel. The dashed line marks the safe area: keep text and logos inside it so they stay clear of seams, hems and roof hip lines.',
    CW,
  ) as string[];
  doc.text(intro, M, ay + 16);
  ay += 16 + intro.length * 10 + 12;

  const groupLabel = (g: string) => product.panelGroups.find((p) => p.id === g)?.label ?? cap(g);

  /** Plan view of the product with this panel highlighted (front at the bottom). */
  const locator = (panel: PanelDefinition, x: number, y0: number, s: number) => {
    const x1 = x + s;
    const y1 = y0 + s;
    const cx = x + s / 2;
    const cy = y0 + s / 2;
    const tris: Record<string, [number, number, number, number]> = {
      front: [x, y1, x1, y1],
      back: [x, y0, x1, y0],
      left: [x, y0, x, y1],
      right: [x1, y0, x1, y1],
    };
    fill(SOFT);
    doc.rect(x, y0, s, s, 'F');
    if (panel.shape === 'triangle') {
      for (const [side, [ax, ay0, bx, by]] of Object.entries(tris)) {
        fill(side === panel.side || panel.side === 'top' ? BRAND_C : LINE);
        stroke(WHITE, 0.8);
        doc.triangle(ax, ay0, bx, by, cx, cy, 'FD');
      }
    } else {
      stroke(LINE, 2);
      doc.rect(x + 1, y0 + 1, s - 2, s - 2, 'S');
      const e = tris[panel.side];
      if (e) {
        const inset = 1;
        stroke(BRAND_C, 3.2);
        doc.line(
          e[0] + (e[0] === x ? inset : e[0] === x1 ? -inset : 0),
          e[1] + (e[1] === y0 ? inset : e[1] === y1 ? -inset : 0),
          e[2] + (e[2] === x ? inset : e[2] === x1 ? -inset : 0),
          e[3] + (e[3] === y0 ? inset : e[3] === y1 ? -inset : 0),
        );
        // A side wall hangs between two legs: mark them.
        if (panel.surface === 'wall') {
          fill(BRAND_C);
          doc.circle(e[0], e[1], 2.2, 'F');
          doc.circle(e[2], e[3], 2.2, 'F');
        }
      }
    }
    font(5, 'bold', FAINT);
    doc.text('FRONT', cx, y1 + 7, { align: 'center' });
  };

  const placementCard = (panel: PanelDefinition, background: string): Card => ({
    h: 62,
    draw: (x, y0, w) => {
      stroke(LINE);
      doc.roundedRect(x, y0, w, 62, 6, 6, 'S');
      locator(panel, x + 10, y0 + 10, 34);
      const tx = x + 58;
      eyebrow('Placement', tx, y0 + 17);
      font(8.5, 'bold');
      doc.text(fit(`${cap(panel.side)} · ${groupLabel(panel.group)}`, w - 68), tx, y0 + 28);
      eyebrow('Background', tx, y0 + 42);
      swatch(background, tx, y0 + 46.5);
      font(8, 'normal', INK_2);
      doc.text(background.toUpperCase(), tx + 11, y0 + 52.5);
    },
  });

  const elementCard = (
    el: DesignElement,
    n: number,
    art: { printWidthIn: number; printHeightIn: number; aspect: number },
  ): Card => {
    const pxW = 1000;
    const pxH = pxW / art.aspect;
    const size = measureElement(el, pxW, pxH, config.assets);
    const rows: { k: string; v: string; swatch?: string }[] = [
      { k: 'Centre', v: `x ${inches(el.x * art.printWidthIn)}   y ${inches(el.y * art.printHeightIn)}` },
      { k: 'Size', v: `${inches((size.w / pxW) * art.printWidthIn)} × ${inches((size.h / pxH) * art.printHeightIn)}` },
      { k: 'Rotation', v: `${Math.round(el.rotation)}°` },
    ];
    if (el.type === 'text') {
      rows.push({ k: 'Font', v: `${el.fontFamily} ${el.fontWeight === 700 ? 'Bold' : 'Regular'}${el.italic ? ' Italic' : ''}` });
      rows.push({ k: 'Fill', v: el.color.toUpperCase(), swatch: el.color });
      if (el.strokeColor && el.strokeWidth > 0) rows.push({ k: 'Outline', v: el.strokeColor.toUpperCase(), swatch: el.strokeColor });
    } else {
      const a = config.assets[el.assetId];
      if (a) rows.push({ k: 'Source', v: `${a.width} × ${a.height} px` });
      if (el.flipX) rows.push({ k: 'Mirrored', v: 'Horizontally' });
    }
    const h = 26 + rows.length * 11.5 + 4;
    const title =
      el.type === 'text' ? `"${el.text.replace(/\n/g, ' / ')}"` : (config.assets[el.assetId]?.name ?? el.assetId);
    return {
      h,
      draw: (x, y0, w) => {
        stroke(LINE);
        doc.roundedRect(x, y0, w, h, 6, 6, 'S');
        fill(BRAND_SOFT);
        doc.circle(x + 15, y0 + 13, 6.5, 'F');
        font(7, 'bold', BRAND_C);
        doc.text(String(n), x + 15, y0 + 15.5, { align: 'center' });
        const kind = el.type === 'text' ? 'TEXT' : 'IMAGE';
        const kw = eyebrow(kind, x + w - 10, y0 + 15.5, FAINT, 'right');
        font(8.5, 'bold');
        doc.text(fit(title, w - 44 - kw), x + 27, y0 + 16);
        let ry = y0 + 32;
        for (const r of rows) {
          eyebrow(r.k, x + 10, ry);
          font(8, 'normal', INK_2);
          let vx = x + 64;
          if (r.swatch) {
            swatch(r.swatch, vx, ry - 6.4);
            vx += 11;
          }
          doc.text(fit(r.v, x + w - 10 - vx), vx, ry);
          ry += 11.5;
        }
      },
    };
  };

  printed.forEach((panel, index) => {
    const design = config.panels[panel.id];
    const art = getArtboard(product, config.options, panel.id, config.addons);
    const wide = art.aspect > 3;

    // Artwork box, with room on the left / bottom for dimension lines.
    const boxW = wide ? CW : Math.round(CW * 0.52);
    const PAD = { l: 30, r: 16, t: 16, b: 30 };
    let iw = boxW - PAD.l - PAD.r;
    let ih = iw / art.aspect;
    const MAX_H = 176;
    if (ih > MAX_H) {
      ih = MAX_H;
      iw = ih * art.aspect;
    }
    const boxH = ih + PAD.t + PAD.b;

    // Info cards flow into columns, shortest first.
    const infoW = wide ? CW : CW - boxW - 16;
    const cols = Math.max(1, Math.floor((infoW + 10) / 168));
    const colW = (infoW - (cols - 1) * 10) / cols;
    const cards: Card[] = [placementCard(panel, design.background)];
    design.elements.forEach((el, i) => cards.push(elementCard(el, i + 1, art)));
    if (!design.elements.length) {
      cards.push({
        h: 30,
        draw: (x, y0, w) => {
          stroke(LINE);
          doc.roundedRect(x, y0, w, 30, 6, 6, 'S');
          font(8, 'normal', MUTED);
          doc.text('Solid colour, no artwork on this panel.', x + 10, y0 + 18);
        },
      });
    }
    const colH = new Array<number>(cols).fill(0);
    const placed = cards.map((c) => {
      const ci = colH.indexOf(Math.min(...colH));
      const at = { c, col: ci, top: colH[ci] };
      colH[ci] += c.h + 8;
      return at;
    });
    const infoH = Math.max(...colH) - 8;

    const titleH = 30;
    const bodyH = wide ? boxH + 12 + infoH : Math.max(boxH, infoH);
    const blockH = titleH + bodyH + 24;
    if (ay + blockH > BOTTOM && ay > TOP + 60) ay = newPage('Artwork');

    // Title row.
    fill(BRAND_SOFT);
    doc.roundedRect(M, ay, 24, 16, 4, 4, 'F');
    font(7.5, 'bold', BRAND_C);
    doc.text(pad2(index + 1), M + 12, ay + 11, { align: 'center' });
    font(12, 'bold');
    doc.text(panel.label, M + 32, ay + 12);
    font(8, 'normal', MUTED);
    const wall = wallKindOf(product, panel, config.addons);
    const shape = wall ? `${cap(wall)} wall` : panel.shape === 'triangle' ? 'Triangle' : 'Rectangle';
    doc.text(
      `${inches(art.printWidthIn)} × ${inches(art.printHeightIn)}   ·   ${shape}   ·   ${groupLabel(panel.group)}`,
      PW - M,
      ay + 12,
      { align: 'right' },
    );
    const by = ay + titleH;

    // Artwork on a soft card.
    fill(SOFT);
    doc.roundedRect(M, by, boxW, boxH, 8, 8, 'F');
    const ix = M + PAD.l + (boxW - PAD.l - PAD.r - iw) / 2;
    const iy = by + PAD.t;
    stroke([206, 204, 198], 0.5);
    doc.setLineDashPattern([2, 2], 0);
    doc.rect(ix, iy, iw, ih, 'S');
    doc.setLineDashPattern([], 0);
    doc.addImage(
      panelProofPng(design, panel.shape, art.aspect, 1600, config.assets),
      'PNG',
      ix,
      iy,
      iw,
      ih,
      undefined,
      'FAST',
    );

    // Dimension lines.
    const dimC: RGB = [150, 152, 160];
    const dy = iy + ih + 14;
    hair(ix, dy, ix + iw, dy, dimC, 0.6);
    hair(ix, dy - 3.5, ix, dy + 3.5, dimC, 0.6);
    hair(ix + iw, dy - 3.5, ix + iw, dy + 3.5, dimC, 0.6);
    font(7, 'bold', INK_2);
    const wl = inches(art.printWidthIn);
    const wlw = doc.getTextWidth(wl) + 10;
    fill(SOFT);
    doc.rect(ix + iw / 2 - wlw / 2, dy - 5, wlw, 10, 'F');
    doc.text(wl, ix + iw / 2, dy + 2.5, { align: 'center' });

    const dx = ix - 14;
    hair(dx, iy, dx, iy + ih, dimC, 0.6);
    hair(dx - 3.5, iy, dx + 3.5, iy, dimC, 0.6);
    hair(dx - 3.5, iy + ih, dx + 3.5, iy + ih, dimC, 0.6);
    const hl = inches(art.printHeightIn);
    const hlw = doc.getTextWidth(hl);
    fill(SOFT);
    doc.rect(dx - 5, iy + ih / 2 - hlw / 2 - 5, 10, hlw + 10, 'F');
    doc.text(hl, dx + 2.5, iy + ih / 2 + hlw / 2, { angle: 90 });

    // Info cards.
    const infoX = wide ? M : M + boxW + 16;
    const infoY = wide ? by + boxH + 12 : by;
    for (const p of placed) p.c.draw(infoX + p.col * (colW + 10), infoY + p.top, colW);

    ay += blockH;
    if (index < printed.length - 1) hair(M, ay - 12, PW - M, ay - 12, [238, 236, 232]);
  });

  // Proof approval.
  {
    const h = 150;
    if (ay + h > BOTTOM) ay = newPage('Artwork');
    else ay += 4;
    fill(SOFT);
    doc.roundedRect(M, ay, CW, h - 14, 10, 10, 'F');
    const x = M + 18;
    let yy = ay + 24;
    eyebrow('Proof approval', x, yy, BRAND_C);
    font(8, 'normal', INK_2);
    const note = doc.splitTextToSize(
      'Please check spelling, colours, placement and sizes. Production starts once this proof is approved. Printed fabric can differ slightly from on-screen colours.',
      CW - 36,
    ) as string[];
    doc.text(note, x, yy + 14);
    yy += 14 + note.length * 10 + 8;
    ['Approved as shown', 'Approved with changes noted', 'Revise and send a new proof'].forEach((t, i) => {
      const cx = x + i * ((CW - 36) / 3);
      fill(WHITE);
      stroke([190, 188, 182], 0.8);
      doc.roundedRect(cx, yy - 7.5, 9, 9, 2, 2, 'FD');
      font(8, 'normal', INK);
      doc.text(t, cx + 15, yy);
    });
    yy += 34;
    const fw = (CW - 36 - 32) / 3;
    ['Name', 'Signature', 'Date'].forEach((t, i) => {
      const fx = x + i * (fw + 16);
      hair(fx, yy, fx + fw, yy, [190, 188, 182], 0.8);
      eyebrow(t, fx, yy + 11);
    });
    ay += h;
  }

  // ====================================================== data appendix
  let dy = newPage('Data appendix');
  dy = pageTitle('Data appendix', 'Assets & configuration data', dy) + 26;

  const assets = Object.values(config.assets);
  sectionHead(`Artwork assets (${assets.length})`, M, dy, CW);
  dy += 20;
  const AC = [M, M + 56, M + 250, M + 330, M + 400];
  ['Preview', 'File', 'Pixels', 'Type', 'Asset ID'].forEach((t, i) => eyebrow(t, AC[i], dy));
  dy += 8;
  if (!assets.length) {
    font(8.5, 'normal', MUTED);
    doc.text('No uploaded assets.', M, dy + 16);
    dy += 28;
  }
  for (const a of assets) {
    const img = imageCache.get(a);
    if (dy + 52 > BOTTOM) dy = newPage('Data appendix');
    if (img) doc.addImage(assetThumbPng(img, a.width, a.height), 'PNG', M, dy + 6, 40, 40, undefined, 'FAST');
    stroke(LINE);
    doc.roundedRect(M, dy + 6, 40, 40, 4, 4, 'S');
    const ty = dy + 29;
    font(8.5, 'bold');
    doc.text(fit(a.name, AC[2] - AC[1] - 12), AC[1], ty);
    font(8, 'normal', INK_2);
    doc.text(`${a.width} × ${a.height}`, AC[2], ty);
    doc.text(a.mime.replace('image/', '').toUpperCase(), AC[3], ty);
    doc.setFont('courier', 'normal');
    doc.text(fit(a.id, PW - M - AC[4]), AC[4], ty);
    dy += 52;
    hair(M, dy, PW - M, dy);
  }

  dy += 28;
  if (dy + 80 > BOTTOM) dy = newPage('Data appendix');
  sectionHead('Configuration JSON · schema v1', M, dy, CW);
  font(7, 'normal', MUTED);
  doc.text('Machine-readable copy of this configuration. Re-import it in the configurator to restore the design.', M, dy + 18);
  dy += 28;

  const json = JSON.stringify(toPortableJson({ ...config, id: configurationId }), null, 1);
  doc.setFont('courier', 'normal');
  doc.setFontSize(6.2);
  const jcol = (CW - 12) / 2;
  const lines = doc.splitTextToSize(json, jcol - 22) as string[];
  const LH = 7.3;
  let idx = 0;
  while (idx < lines.length) {
    const perCol = Math.floor((BOTTOM - dy - 22) / LH);
    const remaining = lines.length - idx;
    const rows = Math.min(perCol, remaining);
    const used = Math.min(remaining, perCol * 2);
    const boxH = rows * LH + 20;
    for (let c = 0; c < 2 && c * perCol < used; c++) {
      fill(SOFT);
      doc.roundedRect(M + c * (jcol + 12), dy, jcol, boxH, 8, 8, 'F');
    }
    doc.setFont('courier', 'normal');
    doc.setFontSize(6.2);
    doc.setTextColor(INK_2[0], INK_2[1], INK_2[2]);
    for (let i = 0; i < used; i++) {
      const c = Math.floor(i / perCol);
      const r = i % perCol;
      doc.text(lines[idx + i], M + c * (jcol + 12) + 11, dy + 14 + r * LH);
    }
    idx += used;
    if (idx < lines.length) dy = newPage('Data appendix');
  }

  footer();
  return doc.output('blob');
}
