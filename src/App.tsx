import { useEffect, useState } from 'react';
import { installRipple } from './ui/ripple';
import { normalizeConfiguration } from './core/configuration';
import { ConfiguratorContext, createConfiguratorStore } from './core/store';
import { getProduct } from './products/registry';
import { Configurator } from './components/Configurator';
import { Preloader } from './components/Preloader';
import { draftKey } from './core/format';

function loadDraft(productId: string): unknown {
  try {
    const raw = localStorage.getItem(draftKey(productId));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/**
 * Entry point. The product is chosen by `?product=` so the same build can
 * serve any configurable product registered in `products/registry.ts`.
 */
export default function App() {
  const [store] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const product = getProduct(params.get('product'));
    const initial = params.has('fresh') ? undefined : normalizeConfiguration(product, loadDraft(product.id));
    return createConfiguratorStore(product, initial);
  });

  useEffect(() => installRipple(), []);

  return (
    <ConfiguratorContext.Provider value={store}>
      <Configurator />
      <Preloader />
    </ConfiguratorContext.Provider>
  );
}
