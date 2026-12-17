const labels={left:'Rẽ trái',right:'Rẽ phải','slight left':'Chếch trái','slight right':'Chếch phải','sharp left':'Rẽ gắt trái','sharp right':'Rẽ gắt phải',straight:'Đi thẳng',uturn:'Quay đầu'};
const symbols={left:'←',right:'→','slight left':'↖','slight right':'↗','sharp left':'↙','sharp right':'↘',straight:'↑',uturn:'↶'};

let activeTurnPopup = null;

export function buildLaneStripElement(lanes) {
  if (!lanes?.some((l) => l.valid)) return null;
  const strip = document.createElement('div');
  strip.className = 'lane-strip';
  strip.append('Làn phù hợp ');
  for (const [i, l] of lanes.entries()) {
    const cell = document.createElement('b');
    cell.className = l.valid ? 'usable' : '';
    cell.textContent = (l.indications || []).map((d) => symbols[d] || (l.valid ? '✓' : '–')).join('') || (l.valid ? '↑' : '–');
    cell.title = 'Làn ' + (i + 1) + (l.valid ? ' · phù hợp' : '');
    cell.setAttribute('aria-label', cell.title);
    strip.append(cell);
  }
  return strip;
}

export function guidance(map, steps) {
  const list = document.getElementById('turn-list');
  const panel = document.getElementById('directions');
  panel.open = false;
  if (activeTurnPopup) { activeTurnPopup.remove(); activeTurnPopup = null; }
  panel.hidden = !steps.length;
  list.replaceChildren();

  function add(label, location, lanes) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = label;
    if (location) {
      btn.onclick = () => {
        map.easeTo({ center: location, zoom: 17.5, duration: 350 });
        const content = document.createElement('div');
        content.append(label);
        const stripEl = btn.querySelector('.lane-strip');
        if (stripEl) content.append(stripEl.cloneNode(true));
        if (activeTurnPopup) activeTurnPopup.remove();
        activeTurnPopup = new maplibregl.Popup({ offset: 14, maxWidth: '250px' })
          .setLngLat(location)
          .setDOMContent(content)
          .addTo(map);
      };
    }
    const strip = buildLaneStripElement(lanes);
    if (strip) btn.append(strip);
    list.append(btn);
  }

  steps.forEach((step, i) => {
    const m = step.maneuver;
    if (!m) return;
    let label = labels[m.modifier] || 'Đi tiếp';
    if (m.type === 'depart') label = i ? 'Rời trạm' : 'Xuất phát';
    if (m.type === 'arrive') label = i === steps.length - 1 ? 'Đến nơi' : 'Ghé trạm';
    if (['roundabout', 'rotary'].includes(m.type)) label = 'Vào vòng xuyến' + (m.exit ? ' · lối ra ' + m.exit : '');
    if (m.type === 'fork') label = m.modifier?.includes('left') ? 'Giữ trái' : m.modifier?.includes('right') ? 'Giữ phải' : 'Đi thẳng';
    if (m.type === 'merge') label = 'Nhập làn';
    const dist = step.distance >= 1000 ? (step.distance / 1000).toFixed(1) + ' km' : Math.round(step.distance) + ' m';
    const [first, ...others] = step.intersections || [];
    add(label + (step.name && m.type !== 'arrive' ? ' · ' + step.name : '') + (step.distance ? ' — ' + dist : ''), m.location, first?.lanes);
    for (const cross of others) {
      if (cross.lanes?.some((l) => l.valid)) add('Qua giao lộ' + (step.name ? ' · ' + step.name : ''), cross.location, cross.lanes);
    }
  });
}

const SOURCE_ID = 'ynmap-route-main';
const ALT_SOURCE_ID = 'ynmap-route-alt';
const ARROW_IMAGE_ID = 'ynmap-route-chevron';

function ensureChevronImage(map) {
  if (map.hasImage(ARROW_IMAGE_ID)) return;
  const size = 24;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(8, 5);
  ctx.lineTo(17, 12);
  ctx.lineTo(8, 19);
  ctx.stroke();
  const imgData = ctx.getImageData(0, 0, size, size);
  map.addImage(ARROW_IMAGE_ID, imgData, { pixelRatio: 2 });
}

export function routePainter(map, { onSelectAlternative } = {}) {
  let currentGeo = null;
  let altGeo = null;
  let altBound = false;

  function applyToMap() {
    if (!map.isStyleLoaded()) return;
    ensureChevronImage(map);

    const altData = {type:'FeatureCollection',features:altGeo||[]};
    const mainData = currentGeo
      ? { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: currentGeo }] }
      : { type: 'FeatureCollection', features: [] };

    if (map.getSource(ALT_SOURCE_ID)) {
      map.getSource(ALT_SOURCE_ID).setData(altData);
    } else {
      map.addSource(ALT_SOURCE_ID, { type: 'geojson', data: altData });
      map.addLayer({
        id: 'ynmap-alt-line',
        type: 'line',
        source: ALT_SOURCE_ID,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': ['get','color'], 'line-width': 5, 'line-opacity': 0.87 }
      });
      map.addLayer({
        id: 'ynmap-alt-hit',
        type: 'line',
        source: ALT_SOURCE_ID,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#000000', 'line-width': 20, 'line-opacity': 0 }
      });
      if (!altBound && onSelectAlternative) {
        altBound = true;
        map.on('click', 'ynmap-alt-hit', (e) => {
          if (!altGeo) return;
          e.originalEvent?.stopPropagation?.();
          if(map.queryRenderedFeatures(e.point,{layers:['ynmap-route-fill']}).length)return;
          onSelectAlternative(e.features?.[0]?.properties.index);
        });
        map.on('mouseenter', 'ynmap-alt-hit', () => { if (altGeo) map.getCanvas().style.cursor = 'pointer'; });
        map.on('mouseleave', 'ynmap-alt-hit', () => { map.getCanvas().style.cursor = ''; });
      }
    }

    if (map.getSource(SOURCE_ID)) {
      map.getSource(SOURCE_ID).setData(mainData);
      return;
    }

    map.addSource(SOURCE_ID, { type: 'geojson', data: mainData });
    const specs = [
      { id: 'ynmap-route-casing', color: '#ffffff', width: 13, opacity: 0.92 },
      { id: 'ynmap-route-border', color: '#103eaa', width: 9.5, opacity: 0.96 },
      { id: 'ynmap-route-fill', color: '#1765ef', width: 6.5, opacity: 1 }
    ];
    for (const spec of specs) {
      map.addLayer({
        id: spec.id,
        type: 'line',
        source: SOURCE_ID,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': spec.color, 'line-width': spec.width, 'line-opacity': spec.opacity }
      });
    }

    map.addLayer({
      id: 'ynmap-route-arrows',
      type: 'symbol',
      source: SOURCE_ID,
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': 90,
        'icon-image': ARROW_IMAGE_ID,
        'icon-size': 0.9,
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
        'icon-rotation-alignment': 'map'
      }
    });
  }

  map.on('style.load', applyToMap);

  return (geometry, steps = [], alternativeGeometry = null) => {
    currentGeo = geometry || null;
    altGeo = alternativeGeometry || null;
    if(map.isStyleLoaded())applyToMap();
    else map.once('idle',applyToMap);
    guidance(map, steps);
    return currentGeo;
  };
}
