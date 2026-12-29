import {texturePack} from './textures.mjs';
import {portable} from './portable.mjs';
import {mkdirSync} from 'node:fs';
import {build} from 'esbuild';
import {readFileSync as read,writeFileSync as write} from 'node:fs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import {palettes} from './designs.mjs';
const folder='scripts/samurai/';
const collection={};
const buttons=[];
const maps=texturePack();
mkdirSync('out/SamuraiPBR',{recursive:true});
for(const [id,colors] of Object.entries(palettes)){
  collection[id]={colors,data:read('out/'+id+'.glb').toString('base64')};
  const full=await portable(Buffer.from(collection[id].data,'base64'),id,maps);
  write('out/SamuraiPBR/'+id+'.glb',full);
  buttons.push('<button data-suit="'+id+'"><i style="--swatch:'+colors.glow+'"></i>'+id+'</button>');
}
const result=await build({entryPoints:[folder+'viewer.mjs'],bundle:true,format:'iife',write:false,minify:true,target:'es2022',define:{'import.meta.env.BASE_URL':"'./'"},loader:{'.vert':'text','.frag':'text','.glsl':'text'}});
const script=result.outputFiles[0].text.replaceAll('</script','<\\/script');
new Function(script);
const html=read(folder+'template.html','utf8').replace('TEXTURE_PACK',()=>JSON.stringify(maps)).replace('SUITS',()=>buttons.join('')).replace('DATA',()=>JSON.stringify(collection)).replace('APP_JS',()=>script);
for(const {data} of Object.values(collection)) assert.ok(html.includes(data));
const three=dirname(createRequire(import.meta.url).resolve('three'));
const notices=[resolve(three,'../LICENSE'),'public/MESHOPT_LICENSE.txt'].map(f=>read(f,'utf8')).join('\n');
write('out/SamuraiPreview.html',html+'\n<!--\n'+notices+'\n-->');
console.log('SamuraiPreview.html',read('out/SamuraiPreview.html').length,'bytes');
