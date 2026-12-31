// Coordinates come from the Google Maps page address.
export function routeStops(url) {
  if (!url?.includes('/maps/dir/')) return null;
  const p=[...url.matchAll(/!1d(-?[\d.]+)!2d(-?[\d.]+)/g)].map(m=>({lat:+m[2],lng:+m[1]}));
  return p.length>1 ? p : null; // start, dragged points and stops, end
}
export function placeIn(url) {
  const m=url?.includes('/maps/place/') && url.match(/!3d(-?[\d.]+)!4d(-?[\d.]+)/);
  return m ? {lat:+m[1],lng:+m[2]} : null;
}
export function typed(text) {
  const m=text.match(/^\s*\(?(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\)?\s*$/);
  return m && Math.abs(+m[1])<=90 && Math.abs(+m[2])<=180 ? {lat:+m[1],lng:+m[2]} : null;
}