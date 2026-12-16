import { getArtboard, optionLabel, toPortableJson } from '../configuration';
import { imageCache } from '../render/imageCache';
import { measureElement, renderPanelToCanvas } from '../render/panelRenderer';
import { BRAND } from '../../brand';
import type { Configuration, ProductDefinition, Quote } from '../types';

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

const money = (n: number, currency: string) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(n);
const inches = (n: number) => `${n.toFixed(1)}"`;

/**
 * Builds the production summary / customer proof.
 *
 * Structure (stable, so it can be parsed or attached to the Shopify order):
 *   1. Order sheet   – ids, 3D previews, selections, price breakdown
 *   2. Artwork pages – one block per panel with print-size artwork and a
 *                      measured element spec (fonts, colours, positions in inches)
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
  const M = 36;
  const created = new Date();

  doc.setProperties({
    title: `${product.name} – ${configurationId}`,
    subject: 'Production summary',
    keywords: `configuration:${configurationId} quote:${quote?.quoteId ?? 'n/a'} product:${product.id}`,
    creator: `${BRAND.name} configurator`,
  });

  const header = (title: string) => {
    doc.setFillColor(17, 24, 39);
    doc.rect(0, 0, PW, 54, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text(`${BRAND.name} · ${product.name} · ${title}`, M, 33);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(`Configuration ${configurationId}`, PW - M, 33, { align: 'right' });
    doc.setTextColor(17, 24, 39);
  };
  const footer = () => {
    const pages = doc.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
      doc.setPage(i);
      doc.setFontSize(8);
      doc.setTextColor(120, 120, 120);
      doc.text(`${configurationId} · generated ${created.toISOString()} · page ${i} of ${pages}`, PW / 2, PH - 18, { align: 'center' });
    }
  };
  const sectionTitle = (text: string, y: number) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(text.toUpperCase(), M, y);
    doc.setDrawColor(220, 220, 220);
    doc.line(M, y + 5, PW - M, y + 5);
    doc.setFont('helvetica', 'normal');
    return y + 20;
  };
  const row = (label: string, value: string, y: number, x = M, w = PW - M * 2) => {
    doc.setFontSize(9);
    doc.setTextColor(100, 100, 100);
    doc.text(label, x, y);
    doc.setTextColor(17, 24, 39);
    doc.text(value, x + w, y, { align: 'right' });
    return y + 14;
  };

  // ---------------------------------------------------------------- page 1
  header('Production summary');
  let y = 76;
  doc.setFontSize(9);
  doc.setTextColor(90, 90, 90);
  doc.text(
    [
      `Configuration ID: ${configurationId}`,
      `Quote ID: ${quote?.quoteId ?? '—'}`,
      `Created: ${created.toLocaleString()}`,
      `Shopify order: (linked via line item property _configuration_id)`,
    ],
    M,
    y,
  );
  y += 52;
  doc.setTextColor(17, 24, 39);

  const hero = previews[0];
  const others = previews.slice(1, 5);
  if (hero) {
    const w = PW - M * 2;
    const h = w * 0.5;
    doc.setFillColor(244, 245, 247);
    doc.rect(M, y, w, h, 'F');
    doc.addImage(hero.dataUrl, 'JPEG', M, y, w, h, undefined, 'FAST');
    y += h + 8;
  }
  if (others.length) {
    const gap = 8;
    const w = (PW - M * 2 - gap * (others.length - 1)) / others.length;
    const h = w * 0.75;
    others.forEach((p, i) => {
      const x = M + i * (w + gap);
      doc.setFillColor(244, 245, 247);
      doc.rect(x, y, w, h, 'F');
      doc.addImage(p.dataUrl, 'JPEG', x, y, w, h, undefined, 'FAST');
      doc.setFontSize(8);
      doc.text(p.label, x + 4, y + h - 5);
    });
    y += h + 18;
  }

  const colW = (PW - M * 2 - 24) / 2;
  let ly = sectionTitle('Selections', y);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('PRICE', M + colW + 24, y);
  doc.setFont('helvetica', 'normal');
  for (const g of product.optionGroups) ly = row(g.label, optionLabel(product, g.id, config.options[g.id]), ly, M, colW);
  ly = row('Quantity', String(config.quantity), ly, M, colW);
  for (const a of product.addons) if (config.addons[a.id]) ly = row(a.label, `× ${config.addons[a.id]} per tent`, ly, M, colW);

  let ry = y + 20;
  const rx = M + colW + 24;
  if (quote) {
    for (const l of quote.lines) {
      ry = row(`${l.label}${l.quantity > 1 ? ` (${l.quantity} × ${money(l.unitPrice, quote.currency)})` : ''}`, money(l.total, quote.currency), ry, rx, colW);
    }
    doc.setDrawColor(200, 200, 200);
    doc.line(rx, ry - 6, rx + colW, ry - 6);
    doc.setFont('helvetica', 'bold');
    row('Total', money(quote.total, quote.currency), ry + 4, rx, colW);
    doc.setFont('helvetica', 'normal');
  } else {
    row('Price', 'Quote unavailable', ry, rx, colW);
  }

  // ---------------------------------------------------------- artwork pages
  doc.addPage();
  header('Artwork');
  y = 76;
  const blockH = (PH - 76 - 40) / 2;
  let slot = 0;
  for (const panel of product.panels) {
    if (slot === 2) {
      doc.addPage();
      header('Artwork');
      slot = 0;
    }
    const top = 76 + slot * blockH;
    const design = config.panels[panel.id];
    const art = getArtboard(product, config.options, panel.id);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(panel.label, M, top + 10);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(90, 90, 90);
    doc.text(
      `Print size ${inches(art.printWidthIn)} × ${inches(art.printHeightIn)} · ${panel.shape} · background ${design.background.toUpperCase()}`,
      M,
      top + 24,
    );
    doc.setTextColor(17, 24, 39);

    // Artwork image, fitted into the left 55 % of the block.
    const boxW = (PW - M * 2) * 0.55;
    const boxH = blockH - 50;
    const scale = Math.min(boxW / art.aspect, boxH);
    const iw = scale * art.aspect;
    const ih = scale;
    const canvas = renderPanelToCanvas(design, panel.shape, art.aspect, 1400, config.assets);
    doc.setFillColor(244, 245, 247);
    doc.rect(M, top + 34, boxW, boxH, 'F');
    doc.addImage(canvas.toDataURL('image/png'), 'PNG', M + (boxW - iw) / 2, top + 34 + (boxH - ih) / 2, iw, ih, undefined, 'FAST');

    // Element spec, measured in physical inches.
    let ey = top + 44;
    const ex = M + boxW + 14;
    const ew = PW - M - ex;
    doc.setFontSize(8);
    if (!design.elements.length) doc.text('Solid colour – no artwork.', ex, ey);
    const pxW = 1000;
    const pxH = pxW / art.aspect;
    design.elements.forEach((el, i) => {
      const size = measureElement(el, pxW, pxH, config.assets);
      const wIn = (size.w / pxW) * art.printWidthIn;
      const hIn = (size.h / pxH) * art.printHeightIn;
      const lines: string[] = [
        `${i + 1}. ${el.type === 'text' ? `Text "${el.text.replace(/\n/g, ' / ')}"` : `Image ${config.assets[el.assetId]?.name ?? el.assetId}`}`,
        `   centre ${inches(el.x * art.printWidthIn)} from left, ${inches(el.y * art.printHeightIn)} from top`,
        `   size ${inches(wIn)} × ${inches(hIn)} · rotation ${Math.round(el.rotation)}°`,
      ];
      if (el.type === 'text') {
        lines.push(`   ${el.fontFamily} ${el.fontWeight === 700 ? 'Bold' : 'Regular'}${el.italic ? ' Italic' : ''} · fill ${el.color.toUpperCase()}${el.strokeColor ? ` · outline ${el.strokeColor.toUpperCase()}` : ''}`);
      } else if (el.flipX) {
        lines.push('   mirrored horizontally');
      }
      const wrapped = doc.splitTextToSize(lines.join('\n'), ew) as string[];
      if (ey + wrapped.length * 10 < top + blockH - 6) {
        doc.text(wrapped, ex, ey);
        ey += wrapped.length * 10 + 4;
      }
    });
    slot++;
  }

  // ---------------------------------------------------------- data appendix
  doc.addPage();
  header('Data');
  y = sectionTitle('Artwork assets', 80);
  const assets = Object.values(config.assets);
  if (!assets.length) {
    doc.setFontSize(9);
    doc.text('No uploaded assets.', M, y);
    y += 16;
  }
  for (const a of assets) {
    const img = imageCache.get(a);
    if (img) {
      const th = 36;
      const tw = Math.min(90, (th * a.width) / a.height);
      // The decoded image works for data URLs and hosted (CDN) assets alike.
      doc.addImage(img, 'PNG', M, y - 10, tw, th, undefined, 'FAST');
    }
    doc.setFontSize(9);
    doc.text(`${a.name} · ${a.width}×${a.height}px · ${a.mime} · id ${a.id}`, M + 100, y + 8);
    y += 46;
  }
  y = sectionTitle('Configuration JSON (schema v1)', y + 10);
  doc.setFont('courier', 'normal');
  doc.setFontSize(6.5);
  const json = JSON.stringify(toPortableJson({ ...config, id: configurationId }), null, 1);
  const jsonLines = doc.splitTextToSize(json, PW - M * 2) as string[];
  for (const line of jsonLines) {
    if (y > PH - 36) {
      doc.addPage();
      header('Data');
      doc.setFont('courier', 'normal');
      doc.setFontSize(6.5);
      y = 76;
    }
    doc.text(line, M, y);
    y += 7.5;
  }

  footer();
  return doc.output('blob');
}
