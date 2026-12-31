import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { screenPipeline } from './src/arcCity/screen.js';
import { QUALITY_PRESETS } from './src/game/qualitySettings.js';

for (const hdr of [true,false]) test('single output and threshold through live bloom changes, HDR '+hdr,()=>{
  const passes=[];
  let target;
  const scene=new T.Scene();
  const renderer={
    setRenderTarget(next){target=next;},
    render(root){passes.push({target,mat:root.children[0]?.material});},
  };
  const pipeline=screenPipeline(renderer,hdr,{});
  const strength={};
  for(const key of ['high','low','medium','high']){
    const preset=QUALITY_PRESETS[key];
    pipeline.tune(preset);
    pipeline.resize(1280,720);
    passes.length=0;
    pipeline.render(scene,new T.Camera(),false);
    const blur=passes.slice(1,-1);
    assert.equal(blur.length,preset.bloomLevels);
    assert.equal(blur.filter(p=>p.mat.uniforms.cutoff.value>0).length,1);
    assert.equal(blur[0].target.texture.type,hdr?T.HalfFloatType:T.UnsignedByteType);
    assert.ok(blur.every(p=>!p.mat.toneMapped));
    assert.equal(passes.filter(p=>p.target===null).length,1);
    const output=passes.at(-1);
    assert.ok(output.mat.toneMapped);
    strength[key]=output.mat.uniforms.amount.value;
    for(const [i,p] of blur.entries()){
      assert.equal(p.target.width,1280>>(i+1));
      assert.equal(p.mat.uniforms.source.value,passes[i].target.texture);
      assert.equal(output.mat.uniforms['b'+(i+1)].value,p.target.texture);
    }
    pipeline.render(scene,new T.Camera(),true);
    assert.equal(passes.length,preset.bloomLevels+3);
  }
  assert.ok(strength.low<strength.medium && strength.medium<strength.high);
  pipeline.dispose();
});
