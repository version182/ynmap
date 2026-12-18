import { cpSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const output = process.env.YNMAP_TEST_DIR || 'dist';
if (!process.env.YNMAP_TEST_DIR) rmSync('dist',{recursive:true,force:true});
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
  console.log('YNMAP V9.18 ·', snapshot.stations.length, 'trạm', version);
} else if (process.env.YNMAP_TEST_DIR) {
  writeFileSync(stationsFile, readFileSync(stationsFile, 'utf8').replace("const version = 'dev';", "const version = '';"));
} else {
  throw Error('Thiếu stations-vn.json trong thư mục gốc');
}

// ===== MÃ HÓA & NÉN TỰ ĐỘNG CHO BẢN BUILD (DIST) =====
function minifyHtml(html) {
  return html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/>\s+</g, '><')
    .trim();
}

async function optimizeOutput() {
  if (process.env.YNMAP_TEST_DIR) return;
  const {resolve}=require('node:path');
  const esbuild=require('esbuild');
  const obfuscator=require('javascript-obfuscator');
  const terser=require('terser');
  const dir=output+'/js';
  const bundle=await esbuild.build({
    entryPoints:[dir+'/main.js'], bundle:true, write:false, format:'esm',
    target:'es2022', sourcemap:false, minify:true, legalComments:'none',
    plugins:[{name:'local-versions',setup(build){
      build.onResolve({filter:/^\.\.?\/.*\.js\?v=\d+$/},args=>({
        path:resolve(args.resolveDir,args.path.split('?')[0])
      }));
    }}]
  });
  const code=obfuscator.obfuscate(bundle.outputFiles[0].text,{
    compact:true,sourceMap:false,stringArray:true,stringArrayEncoding:['base64'],
    stringArrayThreshold:0.8,target:'browser',sourceType:'module'
  }).getObfuscatedCode();
  if(!code || code.includes('sourceMappingURL')) throw Error('Invalid bundle');
  const hash=createHash('sha256').update(code).digest('hex').slice(0,16);
  const entry='./js/app-'+hash+'.js';
  rmSync(dir,{recursive:true,force:true});
  mkdirSync(dir);
  writeFileSync(output+'/'+entry,code);
  const html=output+'/index.html', sw=output+'/sw.js';
  const page=readFileSync(html,'utf8').replace(/\.\/js\/main\.js\?v=\d+/,entry).replace('V9.17','V9.18');
  const worker=readFileSync(sw,'utf8').replace(/ynmap-shell-v\d+/,'ynmap-shell-v918-'+hash)
    .replace(/^\s*['"]\.\/js\/[^'"]+['"],/gm,'')
    .replace('const SHELL_ASSETS = [', 'const SHELL_ASSETS = ['+JSON.stringify(entry)+',');
  if(!page.includes(entry)||!worker.includes(entry))throw Error('Missing app entry');
  writeFileSync(html,minifyHtml(page));
  writeFileSync(sw,(await terser.minify(worker,{sourceMap:false})).code);
  for(const file of readdirSync(output+'/css').filter(f=>f.endsWith('.css'))){
    const path=output+'/css/'+file;
    writeFileSync(path,esbuild.transformSync(readFileSync(path,'utf8'),{loader:'css',minify:true}).code);
  }
  for(const file of readdirSync(output,{recursive:true})){
    if(/\.map$|\.m?js$/i.test(file)&&file!=='sw.js'&&'./'+file!==entry)throw Error('Unexpected public file '+file);
  }
  console.log('Protected bundle',entry);
}
await optimizeOutput();
