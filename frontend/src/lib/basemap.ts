// Basemap settings shared by the India map and the Hyderabad map.

// Free vector tiles, no API key. "Positron" is a light, quiet basemap, so our colours stand out.
export const STYLE_URL = "https://tiles.openfreemap.org/styles/positron";

// The basemap's own country and disputed-area lines come from OpenStreetMap. We hide them
// and draw India's boundary as shown by the Survey of India (public/india-soi.geojson).
export const HIDDEN_BASEMAP_LAYERS = ["boundary_2", "boundary_disputed"];

// The font the Positron style ships, for our own map labels.
export const LABEL_FONT = ["Noto Sans Regular"];
