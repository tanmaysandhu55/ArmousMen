import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { FACADE_TILE, wallGrid } from './src/arcCity/atlas.js';
import { frontage } from './src/arcCity/architecture.js';
import { Batch } from './src/arcCity/geometry.js';
import { cityModels } from './src/arcCity/modelDetail.js';
import { buildDistricts } from './src/arcCity/districts.js';

test('wall sections end at whole bays and floor lines, even on narrow setbacks', () => {
  const grids = [[6,7], [5,6], [7,7], [4,5], [5,7], [6,8], [4,1]];
  for (const [index,tile] of Object.values(FACADE_TILE).slice(0,7).entries()) {
    for (const vertical of [false,true]) {
      for (const length of [3.4, 9.13, 14, 18.01, 29, 43.9, 78, 154]) {
        const grid = wallGrid(tile,length,vertical ? 25 : 17,vertical);
        const cells = grid.fraction * grids[index][+vertical];
        assert.ok(cells >= 1 && Number.isInteger(cells) && grid.fraction <= 1);
        assert.ok(Math.abs(grid.pitch * cells * grid.panels - length) < 1e-6);
      }
    }
  }
});

test('interleaved lots in a district receive contrasting wall styles', () => {
  for (const tile of Object.values(FACADE_TILE).slice(0,6)) {
    for (const high of [true,false]) {
      assert.notEqual(frontage(tile,0,high),frontage(tile,1,high));
    }
  }
});

test('street and roof fittings are instanced, switch with quality and leave the district solids alone', () => {
  const scene = new T.Scene(), quality = {key:'high'}, camera = new T.PerspectiveCamera();
  function build(models) {
    const solids = [];
    const ctx = {scene,quality,material:()=>new T.MeshStandardMaterial(),
      tick(fn){this.draw=fn;}, solid(...s){solids.push(s);}, contact(){}, light(){}};
    const batches = {models};
    for(const key of ['structure','facade','horizon','signs','neon','roads']) batches[key]=new Batch();
    buildDistricts(ctx,batches);
    const geometry = batches.structure.geometry();
    models?.attach(ctx,{geometry});
    return {solids,geometry,draw:ctx.draw};
  }
  const {solids,geometry,draw} = build(cityModels());
  assert.deepEqual(solids,build().solids);
  const names = ['Street entrances','Rooftop aerials','Solar arrays','Roof railings','Plant room fittings'];
  const inspect = (key,x,y,z) => {
    quality.key=key;
    camera.position.set(x,y,z);
    draw(0,0,camera);
    const counts=names.map(name=>{
      const obj = scene.getObjectByName(name);
      assert.ok(obj.count <= obj.instanceMatrix.count);
      assert.equal(obj.visible,obj.count>0);
      return obj.count;
    });
    assert.ok(geometry.drawRange.count <= geometry.index.count);
    return [geometry.drawRange.count,...counts];
  };
  const high=inspect('high',267,28,-238);
  assert.ok(high.every(n=>n>0));
  const low=inspect('low',267,28,-238);
  assert.ok(low[0] < high[0]);
  assert.ok(low.every((n,i)=>n<=high[i]));
  assert.ok(inspect('high',267,640,-238).slice(1).every(n=>n===0));
  assert.deepEqual(inspect('high',267,28,-238),high);
});
