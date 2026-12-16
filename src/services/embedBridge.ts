/**
 * iframe embedding protocol.
 *
 * Host page → configurator:  { source, type: 'set-option', groupId, valueId }
 *                             { source, type: 'set-theme', theme: 'light' | 'dark' }
 *                             { source, type: 'add-to-cart:result', requestId, ok, message }
 * Configurator → host page:  { source, type: 'ready' | 'resize' | 'quote' | 'add-to-cart', … }
 *
 * The allowed host origin is taken from `?parentOrigin=` (or the
 * VITE_EMBED_PARENT_ORIGIN env var); messages from any other origin are ignored.
 */

export const EMBED_SOURCE = 'product-configurator';

const param = (name: string) => new URLSearchParams(window.location.search).get(name);

export function isEmbedded(): boolean {
  return param('embed') === '1' || window.self !== window.top;
}

export function parentOrigin(): string {
  return param('parentOrigin') ?? import.meta.env.VITE_EMBED_PARENT_ORIGIN ?? '*';
}

export function postToParent(type: string, payload: Record<string, unknown> = {}) {
  if (window.self === window.top) return;
  window.parent.postMessage({ source: EMBED_SOURCE, type, ...payload }, parentOrigin());
}

export type HostCommand =
  | { type: 'set-option'; groupId: string; valueId: string }
  | { type: 'set-theme'; theme: 'light' | 'dark' };

/** Starts auto-resize reporting and listens for host commands. Returns a disposer. */
export function startEmbedBridge(onCommand: (cmd: HostCommand) => void): () => void {
  if (window.self === window.top) return () => {};

  const ro = new ResizeObserver(() => postToParent('resize', { height: document.documentElement.scrollHeight }));
  ro.observe(document.documentElement);

  const onMessage = (e: MessageEvent) => {
    const origin = parentOrigin();
    if (origin !== '*' && e.origin !== origin) return;
    const data = e.data as { source?: string; type?: string } & Record<string, unknown>;
    if (data?.source !== EMBED_SOURCE) return;
    if (data.type === 'set-option' && typeof data.groupId === 'string' && typeof data.valueId === 'string') {
      onCommand({ type: 'set-option', groupId: data.groupId, valueId: data.valueId });
    } else if (data.type === 'set-theme' && (data.theme === 'light' || data.theme === 'dark')) {
      onCommand({ type: 'set-theme', theme: data.theme });
    }
  };
  window.addEventListener('message', onMessage);
  postToParent('ready');

  return () => {
    ro.disconnect();
    window.removeEventListener('message', onMessage);
  };
}
