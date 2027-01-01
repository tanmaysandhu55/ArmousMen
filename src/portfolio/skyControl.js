import { conditions } from '../arcCity/weather.js';
import { sound } from '../game/audio.js';
import './skyControl.css';

export function skyControl(host,city,invalidate=()=>{}) {
  const button=document.createElement('button');
  const panel=document.createElement('div');
  const weather=city.weather;
  button.className='sky-control';
  button.title='Weather and sound';
  button.setAttribute('aria-label',button.title);
  button.innerHTML='<svg viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.65" stroke-linecap="round" aria-hidden="true"><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/><circle cx="12" cy="12" r="5"/></svg>';
  panel.className='sky-menu';
  panel.popover='auto';
  panel.innerHTML='<label>Weather<select></select></label><button type="button"></button>';
  const select=panel.querySelector('select'), toggle=panel.querySelector('button');
  for(const key of ['auto',...Object.keys(conditions)])
    select.add(new Option(key==='auto'?'Day / night cycle':key[0].toUpperCase()+key.slice(1),key));
  function sync(){
    select.value=weather.mode;
    toggle.textContent=weather.audible?'City sound on':'City sound off';
    toggle.setAttribute('aria-pressed',weather.audible);
  }
  toggle.onclick=()=>{weather.toggleAudio(sound);sync();invalidate();};
  select.onchange=()=>{weather.select(select.value,true);invalidate();};
  panel.onbeforetoggle=sync;
  panel.addEventListener('keydown',e=>e.stopPropagation());
  panel.addEventListener('keyup',e=>e.stopPropagation());
  button.popoverTargetElement=panel;
  host.append(button,panel);
  sync();
}
