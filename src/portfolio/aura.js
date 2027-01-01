import { askAura } from './auraAnswers.js';
import './aura.css';

const emblem = `<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" aria-hidden="true">
  <circle cx="20" cy="20" r="18" stroke-dasharray="39 5 8 5"/>
  <path stroke-width="2.1" d="M9 27 20 8l11 19-11-6z"/>
  <path d="m15 28 5-3 5 3-5 4z" fill="currentColor"/>
</svg>`;

export function createAura(suspendFlight) {
  const dialog = document.createElement('dialog');
  dialog.id = 'aura';
  dialog.setAttribute('aria-labelledby','aura-name');
  dialog.innerHTML = `
    <header>${emblem}<div><h2 id="aura-name">AURA</h2><small>Arc City guide</small></div>
      <button class="close" aria-label="Close AURA" title="Close (Esc)">&#215;</button>
    </header>
    <div class="answers" aria-live="polite" aria-atomic="true"></div>
    <form>
      <label for="aura-query">Ask about Tanmay or the city</label>
      <div><input id="aura-query" maxlength="200" autocomplete="off" placeholder="What did Tanmay build?" required>
      <button aria-label="Ask AURA">&#8594;</button></div>
      <small>Answers come from this portfolio. Questions stay on this device.</small>
    </form>`;
  document.body.append(dialog);
  const answers = dialog.querySelector('.answers');
  const input = dialog.querySelector('input');
  const contacts = document.querySelector('#profile .contacts');
  const links = {
    resume:contacts.querySelector('[download]'),
    github:contacts.querySelector('[href^="https://github.com"]'),
    email:contacts.querySelector('[href^="mailto:"]'),
  };
  let navigate, topic;
  function row(tag,text,action) {
    const node = document.createElement(tag);
    node.textContent = text;
    if (action) node.onclick = action;
    answers.append(node);
    return node;
  }
  function suggest() {
    for (const question of ['Show me the projects','What skills does Tanmay use?','Where does he work?','Where can I try a demo?','How can I contact him?']) {
      row('button',question,()=>ask(question));
    }
  }
  let reading=false;
  const stopReading=()=>{
    if (reading) window.speechSynthesis?.cancel();
    reading=false;
  };
  dialog.addEventListener('close',stopReading);
  function home() {
    if (dialog.open) stopReading();
    answers.replaceChildren();
    topic = null;
    row('h3','Where should we go?');
    suggest();
    if (dialog.open) answers.querySelector('button').focus({preventScroll:true});
    answers.scrollTop = 0;
  }
  function ask(question) {
    if (!question) return;
    stopReading();
    const result = askAura(question,topic);
    topic = result.topic;
    input.value = '';
    answers.replaceChildren();
    row('button','All topics',home).className = 'back';
    row('h3',question);
    if (result.source) row('small',result.source);
    row('p',result.text);
    if ('speechSynthesis' in window && 'SpeechSynthesisUtterance' in window) {
      const read=row('button','Read aloud',()=>{
        if (reading) {
          stopReading();
          read.textContent='Read aloud';
          return;
        }
        const utterance=new SpeechSynthesisUtterance(result.text);
        utterance.lang='en-IN';
        utterance.onend=utterance.onerror=()=>{reading=false;read.textContent='Read aloud';};
        reading=true;
        read.textContent='Stop reading';
        speechSynthesis.speak(utterance);
      });
    }
    for (const key of result.links ?? []) {
      const link = links[key].cloneNode(true);
      if (key==='email') link.textContent = link.href.slice(7);
      answers.append(link);
    }
    if (result.suggest) suggest();
    for (const stop of result.destinations ?? []) {
      const label = stop.group==='Rooftops' ? stop.title+' demo' : stop.title;
      row('button',label,()=>{
        dialog.close();
        navigate(stop);
      });
    }
    answers.scrollTop = 0;
    // Release the mobile keyboard so all route choices are reachable.
    if (matchMedia('(pointer:coarse)').matches || document.activeElement!==input) {
      answers.querySelector('.back').focus({preventScroll:true});
    }
  }
  dialog.querySelector('form').onsubmit = event=>{
    event.preventDefault();
    ask(input.value.trim());
  };
  dialog.querySelector('.close').onclick = ()=>dialog.close();
  dialog.addEventListener('click',event=>{
    if (event.target!==dialog) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX<box.left || event.clientX>box.right || event.clientY<box.top || event.clientY>box.bottom) dialog.close();
  });
  home();

  function launcher(go) {
    const button = document.createElement('button');
    button.className = 'ask-aura';
    button.title = 'Ask AURA (/)';
    button.setAttribute('aria-keyshortcuts','/');
    button.setAttribute('aria-haspopup','dialog');
    button.innerHTML = emblem+'AURA';
    button.onclick = ()=>{
      if (dialog.open) return;
      navigate = go;
      suspendFlight();
      dialog.showModal();
      if (matchMedia('(pointer:fine)').matches) input.focus();
    };
    return button;
  }
  return { launcher, get active(){return dialog.open;} };
}
