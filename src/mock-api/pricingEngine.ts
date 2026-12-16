import type { Quote, QuoteLine, QuoteRequest } from '../core/types';
import { priceBooks } from './priceBook';

/**
 * MOCK SERVER LOGIC – the authoritative price calculation. Runs "server side"
 * (behind MockPricingService) so the UI only ever displays a quote.
 */

export class PricingError extends Error {}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function calculateQuote(req: QuoteRequest): Quote {
  const book = priceBooks[req.productId];
  if (!book) throw new PricingError(`No price book for product ${req.productId}`);

  const size = req.options.size;
  const frame = req.options.frame;
  const main = book.variants[size]?.[frame];
  if (!main) throw new PricingError(`Unavailable combination: ${size} / ${frame}`);

  const qty = Math.max(1, Math.floor(req.quantity));
  const lines: QuoteLine[] = [];
  const add = (line: Omit<QuoteLine, 'total'>) => {
    if (line.quantity > 0) lines.push({ ...line, total: round2(line.unitPrice * line.quantity) });
  };

  add({ code: `base:${size}:${frame}`, label: `${size} canopy tent · ${frame} frame`, kind: 'base', unitPrice: main.price, quantity: qty, shopifyVariantId: main.shopifyVariantId });

  for (const [groupId, values] of Object.entries(book.optionSurcharges)) {
    const item = values[req.options[groupId]];
    if (item && item.price > 0) {
      add({ code: `option:${groupId}:${req.options[groupId]}`, label: `${book.optionLabels[groupId]?.group ?? groupId}: ${book.optionLabels[groupId]?.values[req.options[groupId]] ?? req.options[groupId]}`, kind: 'option', unitPrice: item.price, quantity: qty, shopifyVariantId: item.shopifyVariantId });
    }
  }

  // Customisation fees, per tent.
  const customizedByGroup = new Map<string, number>();
  let panelsWithImages = 0;
  for (const p of req.customization.panels) {
    if (p.customized) customizedByGroup.set(p.group, (customizedByGroup.get(p.group) ?? 0) + 1);
    if (p.imageElements > 0) panelsWithImages++;
  }
  for (const [group, count] of customizedByGroup) {
    const fee = book.customization[group];
    if (fee) add({ code: `custom:${group}`, label: `${fee.label} × ${count} panel${count > 1 ? 's' : ''}`, kind: 'customization', unitPrice: fee.price, quantity: count * qty, shopifyVariantId: fee.shopifyVariantId });
  }
  if (panelsWithImages > 0) {
    add({ code: 'custom:prepress', label: `${book.imagePrepress.label} × ${panelsWithImages}`, kind: 'customization', unitPrice: book.imagePrepress.price, quantity: panelsWithImages * qty, shopifyVariantId: book.imagePrepress.shopifyVariantId });
  }

  for (const [addonId, perTent] of Object.entries(req.addons)) {
    if (!perTent) continue;
    const addon = book.addons[addonId];
    const item = addon?.bySize?.[size] ?? addon?.flat;
    if (!addon || !item) throw new PricingError(`Unknown add-on ${addonId}`);
    add({ code: `addon:${addonId}`, label: addon.label, kind: 'addon', unitPrice: item.price, quantity: perTent * qty, shopifyVariantId: item.shopifyVariantId });
  }

  if (req.options.production === 'rush') {
    add({ code: 'rush', label: 'Rush production (next business day)', kind: 'rush', unitPrice: book.rush.price, quantity: qty, shopifyVariantId: book.rush.shopifyVariantId });
  }

  const subtotal = round2(lines.reduce((s, l) => s + l.total, 0));
  const tier = book.volumeDiscounts.find((d) => qty >= d.minQty);
  const discount = tier ? round2((subtotal * tier.percent) / 100) : 0;
  if (tier) {
    lines.push({ code: `discount:volume:${tier.percent}`, label: `Volume discount (${tier.percent}% for ${tier.minQty}+)`, kind: 'discount', unitPrice: -discount, quantity: 1, total: -discount });
  }
  const total = round2(subtotal - discount);

  return {
    quoteId: `q_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    currency: book.currency,
    lines,
    unitPrice: round2(total / qty),
    subtotal,
    discount,
    total,
    shopifyVariantId: main.shopifyVariantId,
    expiresAt: new Date(Date.now() + 30 * 60_000).toISOString(),
  };
}
