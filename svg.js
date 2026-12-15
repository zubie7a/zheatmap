import L from 'leaflet';

export function routeSvg(map, routes) {
  const size = map.getSize();
  const bounds = L.bounds([0, 0], size);
  const paths = [];
  routes.eachLayer(route => {
    const {color, weight, opacity} = route.options;
    if (!opacity) return;
    const commands = [];
    // Leaflet 1.9's canvas renderer draws these simplified layer-pixel paths.
    // Its canvas extends beyond the viewport, so clip each segment again.
    for (const part of route._parts) {
      let previous;
      for (let i = 1; i < part.length; i++) {
        const a = map.layerPointToContainerPoint(part[i-1]);
        const b = map.layerPointToContainerPoint(part[i]);
        const visible = L.LineUtil.clipSegment(a, b, bounds);
        if (!visible) continue;
        const [start, end] = visible;
        if (!previous?.equals(start)) commands.push(`M${start.x} ${start.y}`);
        commands.push(`L${end.x} ${end.y}`);
        previous = end;
      }
    }
    if (commands.length) paths.push(`<path stroke="${color}" stroke-width="${weight}" stroke-opacity="${opacity}" d="${commands.join('')}"/>`);
  });
  if (!paths.length) return null;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size.x}" height="${size.y}" viewBox="0 0 ${size.x} ${size.y}" fill="none" stroke-linecap="round" stroke-linejoin="round">\n${paths.join('\n')}\n</svg>`;
}
