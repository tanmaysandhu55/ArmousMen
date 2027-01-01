// Reuse the engine's noise buffer and master gain. No network requests or
// separate audio context, and no sound until the visitor enables it.
export function createAmbience(sound) {
  const {ctx,master,noiseBuffer}=sound;
  const bus=ctx.createGain();
  bus.connect(master);
  bus.gain.value=0;
  function band(type,hz,q) {
    const source=ctx.createBufferSource(), filter=ctx.createBiquadFilter();
    const gain=ctx.createGain(), pan=ctx.createStereoPanner();
    source.buffer=noiseBuffer;
    source.loop=true;
    filter.type=type;
    filter.frequency.value=hz;
    filter.Q.value=q;
    gain.gain.value=0;
    source.connect(filter).connect(gain).connect(pan).connect(bus);
    source.start(0,Math.random()*noiseBuffer.duration);
    return (volume,position,frequency)=>{
      const now=ctx.currentTime;
      gain.gain.setTargetAtTime(volume,now,.15);
      pan.pan.setTargetAtTime(position,now,.12);
      if(frequency) filter.frequency.setTargetAtTime(frequency,now,.12);
    };
  }
  const rain=band('highpass',1600,.3), pavement=band('bandpass',590,.65);
  const traffic=band('lowpass',340,.9), rail=band('bandpass',83,1.45);
  const thunder=band('lowpass',96,1.15);
  let lastThunder,roll=-10,muted=false;
  function mute() {
    if(!muted) bus.gain.setTargetAtTime(0,ctx.currentTime,.06);
    muted=true;
  }
  function update(stage,transit,sequence,train) {
    const now=ctx.currentTime, wet=train?0:stage.u.weather.value.y;
    const {position:p,matrixWorld:matrix}=stage.camera;
    const side=(x,z)=>((x-p.x)*matrix.elements[0]+(z-p.z)*matrix.elements[2])/
      Math.max(1,Math.hypot(x-p.x,z-p.z));
    let car,nearest=10000;
    for(const c of transit.cars) {
      const dist=(c.x-p.x)**2+(c.z-p.z)**2;
      if(dist<nearest){nearest=dist;car=c;}
    }
    const metro=train??transit.metro;
    const proximity=Math.max(0,1-Math.hypot(p.x-metro.x,train?0:p.y-12,p.z+68)/100);
    const street=train?0:1/(1+Math.max(0,p.y)/25);
    if(muted || lastThunder===undefined) bus.gain.setTargetAtTime(1,now,.18);
    muted=false;
    traffic(street*.23,0);
    pavement(street*(car?.v??0)*.027/(1+nearest*.012),car?side(car.x,car.z):0,480+wet*340);
    rail(proximity*Math.min(1,Math.abs(metro.v)/17)*.93,side(metro.x,-68),76+Math.abs(metro.v)*1.6);
    rain(wet*(.039+.063*street),.07*Math.sin(now*.9));
    if(lastThunder!==undefined && sequence!==lastThunder)roll=now;
    lastThunder=sequence;
    thunder(wet*1.85*Math.exp(-(now-roll)*1.47),-.37,76+67*Math.exp(-(now-roll)));
  }
  return {update,mute};
}
