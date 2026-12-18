import { cpSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const output = process.env.YNMAP_TEST_DIR || 'dist';
mkdirSync(output, { recursive: true });

for (const path of ['cameras-hcm.json', 'cameras-danang.json', 'CAMERA-NOTICES.md', 'road-vn.json', 'rules', 'index.html', 'js', 'css', 'manifest.webmanifest', 'sw.js', 'icons']) {
  if (existsSync(path)) cpSync(path, `${output}/${path}`, { recursive: true });
}

const stationsFile = `${output}/js/stations.js`;
const source = process.env.YNMAP_TEST_DIR ? `${output}/input.json` : 'stations-vn.json';
rmSync(`${output}/stations-vn.json`, { force: true });

let snapshot = null;
if (existsSync(source)) {
  try {
    const data = JSON.parse(readFileSync(source, 'utf8'));
    if (!Array.isArray(data.stations) || !data.stations.length || !data.stations.every((s) => Number.isFinite(s.lat) && Number.isFinite(s.lon))) {
      throw Error('Dữ liệu sai định dạng');
    }
    snapshot = data;
  } catch (error) {
    console.warn(error.message);
  }
}

if (snapshot) {
  const payload = JSON.stringify(snapshot);
  writeFileSync(`${output}/stations-vn.json`, payload);
  const version = createHash('sha256').update(payload).digest('hex').slice(0, 16);
  writeFileSync(stationsFile, readFileSync(stationsFile, 'utf8').replace("const version = 'dev';", `const version = '${version}';`));
  console.log('YNMAP V9.13 ·', snapshot.stations.length, 'trạm', version);
} else if (process.env.YNMAP_TEST_DIR) {
  writeFileSync(stationsFile, readFileSync(stationsFile, 'utf8').replace("const version = 'dev';", "const version = '';"));
} else {
  throw Error('Thiếu stations-vn.json trong thư mục gốc');
}

// ===== MÃ HÓA & NÉN TỰ ĐỘNG CHO BẢN BUILD (DIST) =====
function minifyCss(css) {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*([{}:;,>~])\s*/g, '$1')
    .replace(/;}/g, '}')
    .trim();
}

function minifyHtml(html) {
  return html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/>\s+</g, '><')
    .trim();
}

async function optimizeOutput() {
  if (process.env.YNMAP_SKIP_OBFUSCATE === '1' || process.env.YNMAP_TEST_DIR) return;

  // Nén CSS & HTML
  const cssPath = `${output}/css/style.css`;
  if (existsSync(cssPath)) writeFileSync(cssPath, minifyCss(readFileSync(cssPath, 'utf8')));
  const htmlPath = `${output}/index.html`;
  if (existsSync(htmlPath)) writeFileSync(htmlPath, minifyHtml(readFileSync(htmlPath, 'utf8')));

  // Tải javascript-obfuscator hoặc terser nếu có
  let JavaScriptObfuscator = null;
  let terser = null;
  try {
    JavaScriptObfuscator = require('javascript-obfuscator');
  } catch { /* fallback */ }
  try {
    terser = require('terser');
  } catch { /* fallback */ }

  const jsDir = `${output}/js`;
  if (!existsSync(jsDir)) return;
  const jsFiles = readdirSync(jsDir).filter((f) => f.endsWith('.js')).sort();

  let obfCount = 0;
  let mode = 'none';

  for (const file of jsFiles) {
    const full = `${jsDir}/${file}`;
    const raw = readFileSync(full, 'utf8');
    let code = raw;

    // Bước 1: nén biến cục bộ & loại bỏ chú thích bằng terser (giữ nguyên import/export ES Module)
    if (terser && typeof terser.minify === 'function') {
      const min = await terser.minify(code, {
        module: true,
        compress: { passes: 2, drop_debugger: true },
        mangle: true,
        format: { comments: false }
      });
      if (min.code) {
        code = min.code;
        mode = 'terser';
      }
    }

    // Bước 2: mã hóa chuỗi base64 & tên định danh hex (an toàn CSP, không dùng eval)
    if (JavaScriptObfuscator && typeof JavaScriptObfuscator.obfuscate === 'function') {
      const result = JavaScriptObfuscator.obfuscate(code, {
        compact: true,
        identifierNamesGenerator: 'hexadecimal',
        renameGlobals: false,
        stringArray: true,
        stringArrayEncoding: ['base64'],
        stringArrayThreshold: 0.75,
        stringArrayRotate: true,
        stringArrayShuffle: true,
        splitStrings: false,
        selfDefending: false,
        debugProtection: false,
        disableConsoleOutput: false,
        target: 'browser',
        sourceType: 'module'
      });
      code = result.getObfuscatedCode();
      mode = 'obfuscated';
    }

    if (code !== raw) {
      writeFileSync(full, code);
      obfCount++;
    }
  }

  // Nén sw.js (không đổi tên biến global của Service Worker)
  const swPath = `${output}/sw.js`;
  if (existsSync(swPath) && terser && typeof terser.minify === 'function') {
    const swMin = await terser.minify(readFileSync(swPath, 'utf8'), {
      compress: true,
      mangle: true,
      format: { comments: false }
    });
    if (swMin.code) writeFileSync(swPath, swMin.code);
  }

  if (obfCount) {
    console.log(`Đã bảo vệ ${obfCount} tệp JS (${mode}) + nén CSS/HTML.`);
  } else {
    console.log('Chưa cài terser/javascript-obfuscator — giữ nguyên bản build.');
  }
}

await optimizeOutput();
