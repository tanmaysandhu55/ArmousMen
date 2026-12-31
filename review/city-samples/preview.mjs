import fs from 'node:fs';
import {build} from 'esbuild';
const models=['samples/courier','samples/estate','samples/launch','transit/suv','samples/wardrobe']
  .map(id=>fs.readFileSync('public/models/'+id+'.glb','base64'));
const source=`import {show} from './review/city-samples/viewer.mjs';
show(${JSON.stringify(models)}).catch(error=>{
  document.querySelector('output').textContent=error.message;console.error(error);
});`;
const result=await build({stdin:{contents:source,resolveDir:process.cwd()},bundle:true,
  write:false,define:{'import.meta.env.BASE_URL': "'./'"},format:'iife',minify:true,target:'es2022',loader:{'.ktx2':'dataurl'}});
const html=`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Iron Men · City models</title>
<style>
body{background:#0b101c;color:#e6edf9;font:14px system-ui;margin:0}
canvas{display:block;width:100vw;height:100vh;touch-action:none}
nav,header,output{position:fixed;left:50%;transform:translateX(-50%);background:#0d1425ef;
padding:10px;border:1px solid #627a9577;border-radius:14px;box-shadow:0 6px 30px #0003}
header{top:16px;padding:10px 20px;white-space:nowrap}b{color:#ffd984;letter-spacing:.12em}
output{top:42%}nav{bottom:20px;width:max-content;max-width:94vw;display:flex;flex-wrap:wrap;gap:5px;justify-content:center}
button,select{padding:10px;background:#1e2a42;color:inherit;font:inherit;border-radius:8px;border:0;cursor:pointer}
button:hover,select:hover{background:#425370}button[aria-pressed=true]{background:#afebe6;color:#101d31}
</style>
<canvas></canvas><header><b>IRON MEN</b> &nbsp; / &nbsp; Drag to orbit · Scroll to zoom</header>
<output>Loading the waterfront…</output>
<nav>${['Crowd','Street','Walker','Drive','Harbour'].map(v=>'<button data-view="'+v+'">'+v+'</button>').join('')}
<button id="next" title="Next eight residents">Next 8</button>
<select id="motion" aria-label="Pedestrian motion"><option value="0">Idle</option><option value="1" selected>Walk</option><option value="2">Run</option></select>
<button id="compare" aria-pressed="true">Showing after</button><button id="pause">Pause</button></nav>
<script>${result.outputFiles[0].text.replace(/<\/script/gi,'<\\/script')}</script>`;
fs.mkdirSync('out',{recursive:true});
fs.writeFileSync('out/Waterfront.html',html);
