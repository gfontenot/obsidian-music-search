// Obsidian provides `activeWindow` as a global; in Node tests it is the global object.
(globalThis as unknown as { activeWindow: typeof globalThis }).activeWindow = globalThis;
