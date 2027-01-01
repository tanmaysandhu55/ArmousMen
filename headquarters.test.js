import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from 'three';
import { exhibits, frameExhibit, nearbyExhibit, WALL } from './src/portfolio/exhibits.js';

test('approaching each bay on foot or in flight selects only that exhibit', () => {
  for (const [index,bay] of exhibits.entries()) {
    for (const y of [.35, WALL.y]) {
      assert.equal(nearbyExhibit({ x:bay.x, y, z:-27 }),index);
    }
    for (const [y,z] of [[2,-46],[18,-29],[1,16],[1,-12]]) {
      assert.equal(nearbyExhibit({ x:bay.x, y, z }),-1);
    }
  }
});

for (const [width,height,top,w,h] of [
  [1280,720,67,807,653], [3440,1440,67,2830,1373],
  [390,844,88,390,270], [740,375,45,355,330],
]) {
  test(`all three framed Spire murals stay clear of the UI at ${width}x${height}`, () => {
    for (const bay of exhibits) {
      const shot = frameExhibit(bay,width,height,{left:0,top,width:w,height:h});
      const camera = new PerspectiveCamera(shot.fov,width/height,.09,4200);
      camera.position.set(shot.x,shot.y,shot.z);
      camera.setViewOffset(width,height,shot.offsetX,shot.offsetY,width,height);
      camera.updateMatrixWorld();
      for (const sx of [-1,1]) for (const sy of [-1,1]) {
        const point = new Vector3(bay.x+sx*(bay.width/2+.12),WALL.y+sy*(WALL.height/2+.12),WALL.z);
        point.project(camera);
        const x = width*(1+point.x)/2, y = height*(1-point.y)/2;
        assert.ok(x>0 && x<w && y>top && y<top+h && Math.abs(point.z)<1,bay.name);
      }
    }
  });
}
