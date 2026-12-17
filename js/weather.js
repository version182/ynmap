// Thời tiết điểm đến theo thời gian thực qua Open-Meteo (miễn phí, không cần API key)

const WMO_LABELS = [
  { codes: [0], icon: '☀️', text: 'Trời quang', isRain: false },
  { codes: [1, 2], icon: '⛅', text: 'Ít mây', isRain: false },
  { codes: [3], icon: '☁️', text: 'Nhiều mây', isRain: false },
  { codes: [45, 48], icon: '🌫️', text: 'Sương mù', isRain: false },
  { codes: [51, 53, 55, 56, 57], icon: '🌦️', text: 'Mưa phùn', isRain: true },
  { codes: [61, 63, 66, 80, 81], icon: '🌧️', text: 'Có mưa', isRain: true },
  { codes: [65, 67, 82], icon: '⛈️', text: 'Mưa lớn', isRain: true },
  { codes: [95, 96, 99], icon: '⛈️', text: 'Mưa giông', isRain: true }
];

export function describeWeatherCode(code) {
  const num = Number(code);
  const found = WMO_LABELS.find((item) => item.codes.includes(num));
  return found || { icon: '🌤️', text: 'Ổn định', isRain: false };
}

export async function fetchDestinationWeather(lat, lon, signal) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (typeof fetch !== 'function') return null;

  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&current=temperature_2m,precipitation,weather_code,wind_speed_10m&timezone=Asia%2FHo_Chi_Minh`;
  const timeoutCtrl = new AbortController();
  const timer = setTimeout(() => timeoutCtrl.abort(), 5000);
  const onOuterAbort = () => timeoutCtrl.abort();
  signal?.addEventListener?.('abort', onOuterAbort, { once: true });

  try {
    const res = await fetch(url, { signal: timeoutCtrl.signal });
    if (!res.ok) return null;
    const data = await res.json();
    const cur = data?.current;
    if (!cur || !Number.isFinite(cur.temperature_2m)) return null;

    const desc = describeWeatherCode(cur.weather_code);
    const tempC = Math.round(cur.temperature_2m);
    const windKmh = Number.isFinite(cur.wind_speed_10m) ? Math.round(cur.wind_speed_10m) : 0;
    const rainMm = Number.isFinite(cur.precipitation) ? cur.precipitation : 0;
    const isRain = desc.isRain || rainMm >= 0.2;
    const tip = isRain ? ' · Mang áo mưa' : (windKmh >= 28 ? ` · Gió mạnh ${windKmh} km/h` : (windKmh > 0 ? ` · Gió ${windKmh} km/h` : ''));

    return {
      tempC,
      windKmh,
      rainMm,
      icon: desc.icon,
      text: desc.text,
      isRain,
      label: `${desc.icon} Điểm đến: ${tempC}°C · ${desc.text}${tip}`
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener?.('abort', onOuterAbort);
  }
}
