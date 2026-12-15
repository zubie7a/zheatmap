import L from 'leaflet';

function drawPreview(canvas, route, saved) {
  const ctx = canvas.getContext('2d');
  const bounds = route.getBounds();
  const project = point => L.CRS.EPSG3857.latLngToPoint(point, 18);
  const origin = project(bounds.getNorthWest());
  const size = project(bounds.getSouthEast()).subtract(origin);
  const scale = (canvas.width - 16) / (Math.max(size.x, size.y) || 1);
  ctx.translate((canvas.width - size.x * scale) / 2, (canvas.height - size.y * scale) / 2);
  ctx.strokeStyle = saved ? '#15965a' : '#ff0000';
  ctx.lineWidth = 3;
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const part of route.getLatLngs()) {
    part.forEach((point, index) => {
      const {x,y} = project(point).subtract(origin).multiplyBy(scale);
      if (index === 0) ctx.moveTo(x,y);
      else ctx.lineTo(x,y);
    });
  }
  ctx.stroke();
}

export function activityList(map, activities, savedRoutes) {
  const panel = document.querySelector('#history');
  const entries = document.querySelector('#entries');
  const controls = document.querySelector('nav');
  panel.hidden = false;
  const format = new Intl.DateTimeFormat(undefined, {dateStyle:'medium', timeStyle:'short'});

  // Keep the selection above the route canvas and out of exported images.
  map.createPane('selection').style.cssText = 'z-index:450; pointer-events:none';
  const renderer = L.svg({pane:'selection'});
  const highlight = L.layerGroup().addTo(map);
  let selected;
  function clear() {
    highlight.clearLayers();
    selected?.setAttribute('aria-pressed', 'false');
    selected = null;
  }
  function select(button, route, saved, fromMap = false) {
    const toggle = selected === button;
    clear();
    if (toggle && !fromMap) return;
    selected = button;
    button.setAttribute('aria-pressed','true');
    const options = {renderer, pane:'selection', interactive:false};
    for (const [color, weight] of [['white',8], [saved ? '#79ff86' : '#ff0000',4]]) {
      L.polyline(route.getLatLngs(), {...options, color, weight}).addTo(highlight);
    }
    if (fromMap) {
      panel.open = true;
      button.scrollIntoView({block:'center', inline:'nearest'});
      return;
    }
    const narrow = map.getSize().x <= 640;
    const left = Math.max(panel.offsetWidth, controls.offsetWidth) + 40;
    map.fitBounds(route.getBounds(), {
      paddingTopLeft:narrow ? [20,controls.offsetHeight + 28] : [left,45],
      paddingBottomRight:narrow ? [20,panel.offsetHeight + 36] : [55,45],
      maxZoom:17, animate:false
    });
  }
  const pending = new WeakMap();
  const previews = new IntersectionObserver(changes => {
    for (const {target, isIntersecting} of changes) {
      if (!isIntersecting) continue;
      const item = pending.get(target);
      if (!item) continue;
      drawPreview(target, item.route, item.saved);
      previews.unobserve(target);
      pending.delete(target);
    }
  }, {root:entries, rootMargin:'120px'});
  function makeRow({route, title, type, timestamp, meters, seconds, index}, saved) {
    const button = document.createElement('button');
    const name = document.createElement('b');
    name.textContent = title;
    const info = document.createElement('small');
    info.textContent = `${type} · ${timestamp == null ? 'Undated' : format.format(timestamp)}`;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 76;
    canvas.setAttribute('aria-hidden','true');
    pending.set(canvas, {route, saved});
    previews.observe(canvas);
    button.append(canvas, name, info);
    const stats = document.createElement('small');
    stats.className = 'stats';
    const values = [];
    if (Number.isFinite(meters)) values.push(`${(meters / 1000).toFixed(2)} km`);
    if (Number.isFinite(seconds)) {
      const total = Math.round(seconds);
      const hours = Math.floor(total / 3600);
      const minutes = Math.floor(total / 60) % 60;
      values.push(`${hours}:${String(minutes).padStart(2,'0')}:${String(total % 60).padStart(2,'0')} moving`);
    }
    stats.textContent = values.join(' · ');
    if (values.length) button.append(stats);
    button.title = title;
    button.setAttribute('aria-pressed','false');
    button.onclick = () => select(button, route, saved);
    return {button, route, timestamp, index, saved};
  }
  const activityRows = activities.map(item => makeRow(item, false));
  const routeRows = savedRoutes.map(item => makeRow(item, true));
  const undated = !savedRoutes.some(item => item.timestamp != null);
  const tabs = document.querySelector('#list-tabs');
  const order = document.querySelector('#order');
  let showingRoutes = false;
  const orders = ['newest','newest'];
  function sortRows() {
    const rows = showingRoutes ? routeRows : activityRows;
    orders[Number(showingRoutes)] = order.value;
    const direction = order.value === 'newest' ? -1 : 1;
    rows.sort((a,b) => {
      if (showingRoutes && a.timestamp == null && b.timestamp == null) return direction * (a.index - b.index);
      if (a.timestamp == null || b.timestamp == null) return (a.timestamp == null) - (b.timestamp == null);
      return direction * (a.timestamp - b.timestamp);
    });
    entries.replaceChildren(...rows.map(row => row.button));
    entries.scrollTop = 0;
  }
  function switchList(saved) {
    clear();
    showingRoutes = saved;
    panel.classList.toggle('show-routes', saved);
    document.querySelector('#activity-tab').setAttribute('aria-pressed', !saved);
    document.querySelector('#route-tab').setAttribute('aria-pressed', saved);
    order.setAttribute('aria-label', saved ? 'Route order' : 'Activity order');
    order.options[0].text = saved && undated ? 'Last exported' : 'Newest first';
    order.options[1].text = saved && undated ? 'First exported' : 'Oldest first';
    order.value = orders[Number(saved)];
    sortRows();
  }
  document.querySelector('#activity-tab').onclick = () => switchList(false);
  document.querySelector('#route-tab').onclick = () => switchList(true);
  order.onchange = sortRows;
  sortRows();
  map.on('click', ({layerPoint, originalEvent}) => {
    const tolerance = originalEvent?.pointerType === 'touch' ? 10 : 5;
    let nearest;
    let distance = Infinity;
    // Prefer the current tab when an activity and a saved route coincide.
    const groups = showingRoutes ? [routeRows, activityRows] : [activityRows, routeRows];
    for (const rows of groups) {
      for (const row of rows) {
        const {route} = row;
        if (!map.hasLayer(route) || !route.options.opacity) continue;
        const point = route.closestLayerPoint(layerPoint);
        if (point && point.distance < distance && point.distance <= tolerance + route.options.weight / 2) {
          nearest = row;
          distance = point.distance;
        }
      }
    }
    if (!nearest) return clear();
    if (nearest.saved !== showingRoutes) switchList(nearest.saved);
    select(nearest.button, nearest.route, nearest.saved, true);
  });
  function filter(group, saved = false) {
    const rows = saved ? routeRows : activityRows;
    for (const {button, route} of rows) {
      button.hidden = !group.hasLayer(route);
      if (button.hidden && selected === button) clear();
    }
  }
  function enableRoutes(enabled) {
    tabs.hidden = !enabled;
    if (!enabled && showingRoutes) switchList(false);
  }
  return {clear, filter, enableRoutes, switchList};
}
