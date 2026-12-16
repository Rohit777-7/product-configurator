import type { Configuration } from '../core/types';

export interface SavedConfiguration {
  id: string;
  /** Shareable URL that reopens this configuration. */
  url: string;
}

export interface StoredDocument {
  url: string;
}

/**
 * Persists configurations and production documents (CRM / order-management
 * side). The returned id travels with the Shopify line item so the order can
 * be joined back to its configuration and PDF.
 */
export interface ConfigurationService {
  save(config: Configuration): Promise<SavedConfiguration>;
  load(id: string): Promise<Configuration | null>;
  uploadDocument(configId: string, kind: 'production-pdf' | 'preview', file: Blob): Promise<StoredDocument>;
}

export class HttpConfigurationService implements ConfigurationService {
  private baseUrl: string;
  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
  }
  async save(config: Configuration): Promise<SavedConfiguration> {
    const res = await fetch(`${this.baseUrl}/configurations${config.id ? `/${config.id}` : ''}`, {
      method: config.id ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(config),
    });
    if (!res.ok) throw new Error(`Configuration API ${res.status}`);
    return (await res.json()) as SavedConfiguration;
  }
  async load(id: string): Promise<Configuration | null> {
    const res = await fetch(`${this.baseUrl}/configurations/${encodeURIComponent(id)}`);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Configuration API ${res.status}`);
    return (await res.json()) as Configuration;
  }
  async uploadDocument(configId: string, kind: string, file: Blob): Promise<StoredDocument> {
    const form = new FormData();
    form.append('kind', kind);
    form.append('file', file);
    const res = await fetch(`${this.baseUrl}/configurations/${encodeURIComponent(configId)}/documents`, {
      method: 'POST',
      body: form,
    });
    if (!res.ok) throw new Error(`Document upload ${res.status}`);
    return (await res.json()) as StoredDocument;
  }
}

/** Mock: localStorage-backed, object URLs for documents. */
export class LocalConfigurationService implements ConfigurationService {
  private prefix = 'pc:configuration:';

  async save(config: Configuration): Promise<SavedConfiguration> {
    const id = config.id ?? `cfg_${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
    const stored = { ...config, id };
    try {
      localStorage.setItem(this.prefix + id, JSON.stringify(stored));
    } catch {
      // Quota exceeded (large inline images) – a real API would store assets in a CDN.
      console.warn('[mock] configuration too large for localStorage; keeping in memory only');
    }
    const url = new URL(window.location.href);
    url.searchParams.set('config', id);
    return { id, url: url.toString() };
  }

  async load(id: string): Promise<Configuration | null> {
    const raw = localStorage.getItem(this.prefix + id);
    return raw ? (JSON.parse(raw) as Configuration) : null;
  }

  async uploadDocument(_configId: string, _kind: string, file: Blob): Promise<StoredDocument> {
    return { url: URL.createObjectURL(file) };
  }
}
