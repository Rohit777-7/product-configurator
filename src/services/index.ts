import { createCartAdapter, type CartAdapter } from './cart';
import { HttpConfigurationService, LocalConfigurationService, type ConfigurationService } from './configurationService';
import { HttpPricingService, MockPricingService, type PricingService } from './pricing';

/**
 * Service container. Implementations are chosen from environment variables,
 * so connecting the real backend is configuration, not code:
 *
 *   VITE_PRICING_API_URL        → HttpPricingService     (else mock)
 *   VITE_CONFIGURATION_API_URL  → HttpConfigurationService (else localStorage)
 *   VITE_SHOPIFY_CART_ROOT      → ShopifyAjaxCartAdapter  (else mock / postMessage when embedded)
 */
export interface Services {
  pricing: PricingService;
  configurations: ConfigurationService;
  cart: CartAdapter;
}

export function createServices(): Services {
  const env = import.meta.env;
  return {
    pricing: env.VITE_PRICING_API_URL ? new HttpPricingService(env.VITE_PRICING_API_URL) : new MockPricingService(),
    configurations: env.VITE_CONFIGURATION_API_URL
      ? new HttpConfigurationService(env.VITE_CONFIGURATION_API_URL)
      : new LocalConfigurationService(),
    cart: createCartAdapter(),
  };
}

export const services = createServices();
