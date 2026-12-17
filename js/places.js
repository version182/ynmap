function validLatLon(lat, lon) {
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
}

function extractPlaceNameFromUrl(text) {
  const m = text.match(/\/maps\/place\/([^/@?]+)/i);
  if (!m) return '';
  try {
    return decodeURIComponent(m[1].replace(/\+/g, ' ')).trim();
  } catch {
    return '';
  }
}

export function parseDirectLocationInput(raw) {
  const text = String(raw || '').trim();
  if (!text) return null;

  // Link rút gọn Google Maps không chứa tọa độ trực tiếp trong URL
  if (/^https?:\/\/(?:maps\.app\.goo\.gl|goo\.gl\/maps)\//i.test(text)) {
    return {
      shortLink: true,
      error: 'Link rút gọn chưa chứa tọa độ. Hãy mở link đó trong trình duyệt rồi dán URL đầy đủ hoặc tọa độ (ví dụ: 16.0678, 108.2208).'
    };
  }

  // 1. Tọa độ thuần: "16.0678, 108.2208" hoặc "16.0678 108.2208"
  const coordOnly = text.match(/^\s*(-?\d{1,2}(?:\.\d+)?)\s*°?\s*[NnSs]?\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*°?\s*[EeWw]?\s*$/);
  if (coordOnly) {
    const lat = Number(coordOnly[1]);
    const lon = Number(coordOnly[2]);
    if (validLatLon(lat, lon)) {
      return { lat, lon, name: `Tọa độ (${lat.toFixed(4)}, ${lon.toFixed(4)})` };
    }
  }

  // 2. Link Google Maps có ghim chính xác !3d<lat>!4d<lon>
  const gmapsPin = text.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/);
  if (gmapsPin) {
    const lat = Number(gmapsPin[1]);
    const lon = Number(gmapsPin[2]);
    if (validLatLon(lat, lon)) {
      const place = extractPlaceNameFromUrl(text);
      return { lat, lon, name: place || `Điểm Google Maps (${lat.toFixed(4)}, ${lon.toFixed(4)})` };
    }
  }

  // 3. Link Google Maps / Apple Maps có tham số q=, query=, destination=, ll=
  const paramMatch = text.match(/[?&](?:q|query|destination|ll)=(-?\d{1,2}\.\d+)(?:,|%2C)(-?\d{1,3}\.\d+)/i);
  if (paramMatch) {
    const lat = Number(paramMatch[1]);
    const lon = Number(paramMatch[2]);
    if (validLatLon(lat, lon)) {
      const place = extractPlaceNameFromUrl(text);
      return { lat, lon, name: place || `Điểm từ link bản đồ (${lat.toFixed(4)}, ${lon.toFixed(4)})` };
    }
  }

  // 4. Link Google Maps có @lat,lon
  const atMatch = text.match(/@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/);
  if (atMatch) {
    const lat = Number(atMatch[1]);
    const lon = Number(atMatch[2]);
    if (validLatLon(lat, lon)) {
      const place = extractPlaceNameFromUrl(text);
      return { lat, lon, name: place || `Điểm Google Maps (${lat.toFixed(4)}, ${lon.toFixed(4)})` };
    }
  }

  // 5. Link OpenStreetMap #map=zoom/lat/lon
  const osmMatch = text.match(/#map=\d+(?:\.\d+)?\/(-?\d{1,2}\.\d+)\/(-?\d{1,3}\.\d+)/);
  if (osmMatch) {
    const lat = Number(osmMatch[1]);
    const lon = Number(osmMatch[2]);
    if (validLatLon(lat, lon)) {
      return { lat, lon, name: `Điểm OpenStreetMap (${lat.toFixed(4)}, ${lon.toFixed(4)})` };
    }
  }

  return null;
}
