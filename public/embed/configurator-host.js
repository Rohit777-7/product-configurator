/*!
 * Product Configurator – host page bridge.
 *
 * Include this on the page that embeds the configurator iframe (a Shopify
 * product template, a landing page, …). It:
 *   • sizes the iframe from the configurator's `resize` messages
 *   • forwards `quote` messages (live price) to your callback
 *   • performs add-to-cart on the host origin and replies with the result
 *   • lets the host preselect options (`setOption`)
 *
 * Usage:
 *   ProductConfiguratorHost.mount({
 *     iframe: document.getElementById('configurator'),
 *     configuratorOrigin: 'https://configurator.example.com',
 *     addToCart: async (payload) => ({ ok: true, message: 'Added' }),
 *     onQuote: ({ total, currency }) => {},
 *   });
 */
(function () {
  var SOURCE = 'product-configurator';

  function mount(opts) {
    var iframe = opts.iframe;
    var origin = opts.configuratorOrigin || '*';
    var minHeight = opts.minHeight || 640;

    function post(msg) {
      msg.source = SOURCE;
      iframe.contentWindow.postMessage(msg, origin);
    }

    function onMessage(e) {
      if (e.source !== iframe.contentWindow) return;
      if (origin !== '*' && e.origin !== origin) return;
      var data = e.data || {};
      if (data.source !== SOURCE) return;

      if (data.type === 'resize' && opts.autoHeight !== false) {
        iframe.style.height = Math.max(minHeight, data.height) + 'px';
      } else if (data.type === 'quote' && opts.onQuote) {
        opts.onQuote({ total: data.total, currency: data.currency });
      } else if (data.type === 'ready' && opts.onReady) {
        opts.onReady();
      } else if (data.type === 'add-to-cart') {
        Promise.resolve()
          .then(function () {
            return opts.addToCart(data.payload);
          })
          .then(function (res) {
            post({ type: 'add-to-cart:result', requestId: data.requestId, ok: !!res.ok, message: res.message });
          })
          .catch(function (err) {
            post({ type: 'add-to-cart:result', requestId: data.requestId, ok: false, message: String(err && err.message || err) });
          });
      }
    }

    window.addEventListener('message', onMessage);
    return {
      setOption: function (groupId, valueId) {
        post({ type: 'set-option', groupId: groupId, valueId: valueId });
      },
      destroy: function () {
        window.removeEventListener('message', onMessage);
      },
    };
  }

  /** Default Shopify implementation: AJAX Cart API on the storefront origin. */
  function shopifyAddToCart(payload) {
    var root = (window.Shopify && window.Shopify.routes && window.Shopify.routes.root) || '/';
    return fetch(root + 'cart/add.js', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    }).then(function (res) {
      return res.json().then(function (body) {
        if (!res.ok) return { ok: false, message: body.description || 'Could not add to cart' };
        document.dispatchEvent(new CustomEvent('cart:refresh', { bubbles: true }));
        return { ok: true, message: 'Added to cart' };
      });
    });
  }

  window.ProductConfiguratorHost = { mount: mount, shopifyAddToCart: shopifyAddToCart };
})();
