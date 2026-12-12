// What `floorplan guide` prints: guide.md with one version of its mocks paragraph, picked by the
// reader's Live mocks setting (settings.json's `liveMocks`).
// `open` records the setting in the plan's state (`guideLiveMocks`); when it has changed by the next send,
// `listen` prints the other version's passages once (`takeLiveMocks`, `liveMocksNote`), so a listening
// agent follows it without a new /floorplan.

const BLOCK = /<!-- mocks:(fit|live) -->\n([\s\S]*?)<!-- \/mocks:\1 -->\n/g;

/** The guide with the `live` or the `fit` mocks block kept, its markers gone, and the other dropped. */
export function guideText(guide: string, liveMocks: boolean): string {
  const keep = liveMocks ? 'live' : 'fit';
  return guide.replace(BLOCK, (_all, kind: string, body: string) => (kind === keep ? body : ''));
}

/** One version's mocks passages alone, in order: what `listen` hands an agent whose guide has the other. */
export function mocksPassages(guide: string, liveMocks: boolean): string {
  const keep = liveMocks ? 'live' : 'fit';
  return [...guide.matchAll(BLOCK)]
    .filter(([, kind]) => kind === keep)
    .map(([, , body]) => body!.trim())
    .join('\n\n');
}
