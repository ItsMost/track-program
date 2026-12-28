// Newer Node versions define their own (empty) localStorage, which hides the
// browser one that jsdom provides. Put jsdom's back for screen tests.
const page = globalThis.jsdom?.window;
if (page) {
  for (const name of ['localStorage', 'sessionStorage']) {
    Object.defineProperty(globalThis, name, { value: page[name], configurable: true });
  }
}
