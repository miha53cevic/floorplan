// What `floorplan guide` prints: guide.md with one version of its mocks paragraph, picked by the
// reader's Live mocks setting (settings.json's `liveMocks`).

const BLOCK = /<!-- mocks:(fit|live) -->\n([\s\S]*?)<!-- \/mocks:\1 -->\n/g;

/** The guide with the `live` or the `fit` mocks block kept, its markers gone, and the other dropped. */
export function guideText(guide: string, liveMocks: boolean): string {
  const keep = liveMocks ? 'live' : 'fit';
  return guide.replace(BLOCK, (_all, kind: string, body: string) => (kind === keep ? body : ''));
}
