import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import { carve, boostPulse, FlightFlow, aboveChannel } from './src/game/flightFlow.js';
import { CombatEffects } from './src/game/combatEffects.js';

test('a forward carve redirects momentum without supplying free speed at 30/60/120 Hz',()=>{
  const aim = new T.Vector3(.6,0,-.8);
  for (const boost of [true,false]) {
    let baseline;
    for(const hz of [30,60,120]){
      const v = new T.Vector3(0,0,-90);
      for(let i=0;i<hz;i++) carve(v,aim,boost,1/hz);
      assert.ok(v.angleTo(aim)<.19);
      assert.ok(Math.abs(v.length()-90)<1e-8);
      baseline ??= v;
      assert.ok(v.distanceTo(baseline)<1e-6);
    }
  }
  for(const speed of [0,9,-100]){
    const v=new T.Vector3(0,0,-speed);
    carve(v,aim,false,1/60);
    assert.ok(v.equals(new T.Vector3(0,0,-speed)));
  }
});

test('boost has one bounded transient and the spray mask excludes land and bridge',()=>{
  assert.equal(boostPulse(0),0);
  assert.equal(boostPulse(.09),1);
  assert.equal(boostPulse(.55),0);
  assert.ok(!aboveChannel(-214,183) && !aboveChannel(40,137) && !aboveChannel(28,260));
  assert.ok(aboveChannel(0,170) && aboveChannel(283,277));
});

test('jet effects reuse the combat batch, taper on Low, and stop on land or cloak',()=>{
  const fx = new CombatEffects(new T.Group());
  const flow = new FlightFlow();
  const p = {
    jetFlight:true,velocity:new T.Vector3(0,0,-93),position:new T.Vector3(0,2,169),yaw:0,
    armor:{colors:{glow:'#88ddee'}},boostAge:.09,boosting:true,turnRate:1,
    parts:{armL:{shoulder:new T.Group()},armR:{shoulder:new T.Group()}},powers:{cloak:false},
  };
  const geometry=fx.batch.mesh.geometry;
  function draw(){
    fx.batch.count=0;
    flow.draw(p,fx);
    for(const a of fx.batch.buffers) assert.ok(a.array.subarray(0,fx.batch.count*a.itemSize).every(Number.isFinite));
    assert.equal(geometry,fx.batch.mesh.geometry);
    return fx.batch.count;
  }
  const high=draw();
  assert.ok(high>0 && high<=64);
  fx.low=true;
  assert.ok(draw()<high);
  p.turnRate=0; p.boosting=false; p.boostAge=1;
  assert.ok(draw()>0);
  p.position.y=21;
  assert.equal(draw(),0);
  p.position.y=1.2; p.powers.cloak=true;
  assert.equal(draw(),0);
  p.powers.cloak=false; p.grounded=true;
  assert.equal(draw(),0);
});
