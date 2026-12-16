# Price locking with a Cart Transform Function (production option)

The demo cart uses *fee products* (one Shopify variant per chargeable line in the
quote), which works on every Shopify plan with the AJAX Cart API.

On Shopify Plus, the cleaner option is a **Cart Transform Function**
(`cart.transform.run`) that reads the hidden line-item properties written by the
configurator and sets the line price from the quote service:

```graphql
# input.graphql
query Input {
  cart {
    lines {
      id
      quantity
      quoteId: attribute(key: "_quote_id") { value }
      quoteTotal: attribute(key: "_quote_total") { value }
      merchandise { ... on ProductVariant { id } }
    }
  }
}
```

```js
// run.js – sketch
export function run(input) {
  const operations = input.cart.lines
    .filter((l) => l.quoteId?.value && l.quoteTotal?.value)
    .map((l) => ({
      update: {
        cartLineId: l.id,
        price: { adjustment: { fixedPricePerUnit: { amount: (Number(l.quoteTotal.value) / l.quantity).toFixed(2) } } },
      },
    }));
  return { operations };
}
```

Because a Function cannot call the network, the quote total must be **signed**
(e.g. `_quote_sig` = HMAC of quoteId+total with a shared secret stored in a
shop metafield) and verified inside the Function before the price is applied.
With this in place the fee lines are no longer needed: the configurator only
adds the main variant with its properties.

The `orders/create` webhook then uses `_configuration_id` to fetch the stored
configuration + production PDF from the configuration service, and writes the
PDF URL into an order metafield (`configurator.production_pdf`) so it is
visible in the admin and available to fulfilment.
