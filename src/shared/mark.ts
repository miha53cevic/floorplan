// floorplan's mark: a room with its front door open at the bottom, the door in the accent.
// The page wears it only as its favicon, in the default theme's colors; docs/logo.svg (the README's) draws it on lens's README tile, 256 px.

export const MARK_VIEWBOX = '0 0 64 64';
export const MARK_WALLS = 'M20 58H6V6H58V58H34M36 6V34H58';
export const MARK_DOOR = 'M20 58A14 14 0 0 1 34 44V58';

// andromeda's text and accent; on a light browser theme the walls take its background, so they show
const stroke = 'fill="none" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"';
const FAVICON_SVG =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${MARK_VIEWBOX}">` +
  '<style>.w{stroke:#d5ced9}@media (prefers-color-scheme:light){.w{stroke:#23262e}}</style>' +
  `<path class="w" d="${MARK_WALLS}" ${stroke}/>` +
  `<path d="${MARK_DOOR}" stroke="#ffe66d" ${stroke}/></svg>`;

/** The favicon as a `data:` URL, for the page's `<link rel="icon">` (its CSP allows `img-src data:`). */
export const faviconHref = `data:image/svg+xml,${encodeURIComponent(FAVICON_SVG)}`;
