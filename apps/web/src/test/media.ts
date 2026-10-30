import { vi } from "vitest";
export function stubMatchMedia(initial: boolean) {
  let matches = initial;
  const listeners = new Set<(event: MediaQueryListEvent) => void>();
  vi.stubGlobal("matchMedia", vi.fn((media: string) => ({
    get matches() { return matches; }, media, onchange: null,
    addEventListener: (_type: string, fn: (event: MediaQueryListEvent) => void) => listeners.add(fn),
    removeEventListener: (_type: string, fn: (event: MediaQueryListEvent) => void) => listeners.delete(fn),
  })));
  return { set(next: boolean) { matches = next; listeners.forEach(fn => fn({ matches: next } as MediaQueryListEvent)); }, listenerCount: () => listeners.size };
}
