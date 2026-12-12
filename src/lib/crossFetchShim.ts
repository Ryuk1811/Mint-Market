// Native browser fetch shim replacing cross-fetch/whatwg-fetch so browser
// bundles never run cross-fetch's prototype assignment on globalThis/Window
// (`this.fetch = false` throws TypeError when window.fetch is getter-only).
export const fetch: typeof globalThis.fetch = (...args) => globalThis.fetch(...args);
export const Headers = globalThis.Headers;
export const Request = globalThis.Request;
export const Response = globalThis.Response;

export default fetch;
