import { stops } from './itinerary.js';

// Keep destinations attached to the same records the pilot presents. This
// avoids a second set of stop numbers when the route order changes.
const group = name => stops.filter(stop=>stop.group===name);
const projects = group('Projects'), demos = group('Rooftops');
const skills = group('Skills'), experience = group('Experience');
const education = group('Education'), contact = group('Contact');

const byLabel = label => stops.find(stop=>stop.label===label);
const projectTerms = [
  ['Iron Men', /\b(iron ?m[ae]n|combat|rapier|reactor|game development)\b/],
  ['FloorPlan3D', /\b(floor ?plans?( ?3d)?|hackathon|flask|rooms|wall height)\b/],
  ['IPL prediction', /\b(ipl|cricket|batting|prediction|pandas|innings|scikit learn)\b/],
];
const skillTerms = [
  ['Systems', /\b(systems?|undo|redo|linked lists?|c plus plus)\b|\bc\+\+/],
  ['Databases', /\b(care ?pulse|sql|dbms|databases?|hospital)\b/],
  ['Graphics', /\b(graphics|canvas|arc city|posters?|murals?)\b/],
  ['Data analysis', /\b(spending|tracker|expenses?|matplotlib|data analysis|csv)\b/],
];

function normalize(text) {
  return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .replace(/[^a-z0-9+]+/g,' ').trim();
}

function details(stop) {
  const project = projects.find(item=>item.label===stop.label);
  const demo = demos.find(item=>item.label===stop.label);
  const destinations = project && demo ? [stop,stop===project ? demo : project] : [stop];
  return {text:stop.text, source:stop.location, destinations, topic:stop};
}

export function askAura(question, previous) {
  const q = normalize(question);
  if (/\b(gpa|cgpa|salary|phone|mobile number|birthday|age|availability|available)\b/.test(q)) {
    return {text:"I don't have that information in the portfolio. You can ask Tanmay directly.",destinations:contact};
  }
  const wantsDemo = /\b(demos?|try|interactive|rooftops?|simulation|simulator)\b/.test(q);
  if (/\b(resume|cv)\b/.test(q)) {
    return {text:"Download Tanmay's resume or open his contact details.",links:['resume'],destinations:contact};
  }
  if (/\b(github|git hub|repository|repositories|repos?)\b/.test(q)) {
    return {text:"Visit Tanmay's GitHub profile or explore a project here in Arc City.",links:['github'],destinations:projects};
  }
  if (/\b(contact|reach|email|e mail|message|hire|communication tower|get in touch)\b/.test(q)) {
    return {text:'Open the Communication Tower to draft an email to Tanmay. You review and send it in your email app.',links:['email','github'],destinations:contact};
  }
  if (/\b(controls?|keyboard|how (do i|to|can i) (fly|move|navigate|play|explore))\b/.test(q)) {
    return {text:'On the tour, press P to pause and use the arrow keys to change stops. Choose Take control for free flight. Move with WASD, rise with Space, descend with C and toggle jets with F. Press E for the gallery or M to cycle rooftop markers.',destinations:demos};
  }

  const destination = q.replace(/^(show me|take me to|open|visit|go to|fly to|where is) (the )?/,'');
  const direct = stops.find(s=>s.group!=='Plaza' && [s.title,s.label].some(value=>normalize(value)===destination))
    ?? demos.find(s=>(' '+q+' ').includes(' '+normalize(s.location)+' '));
  if (direct) return details(direct);
  const project = projectTerms.find(([,pattern])=>pattern.test(q));
  if (project) return details((wantsDemo ? demos : projects).find(stop=>stop.label===project[0]));
  if (/\b(server lab|racks?|player slots|server room|operations centre)\b/.test(q) ||
      (wantsDemo && /\b(servers?|cybrancee)\b/.test(q))) return details(byLabel('Server lab'));
  if (/\b(palworld|documentation|articles?|technical writ\w*|knowledge base)\b/.test(q)) {
    return {...details(byLabel('Documentation')),destinations:[byLabel('Documentation'),byLabel('Server lab')]};
  }
  if (/\b(work experience|experience|job|employer|cybrancee|servers?|hosting|career|where does he work)\b/.test(q)) {
    return {text:'Tanmay has worked at Cybrancee since January 2026. He configures game servers, troubleshoots performance issues and writes setup guides for server owners.',destinations:experience};
  }
  if (/\b(coursework|subjects?|curriculum|classes)\b/.test(q)) return details(byLabel('Coursework'));
  if (/\b(education|campus|degree|college|university|graduate\w*|graduation|jiit|jaypee|bca|study|studies|studying)\b/.test(q)) {
    return {...details(byLabel('Degree')),destinations:education};
  }
  const skill = skillTerms.find(([,pattern])=>pattern.test(q));
  if (skill) return details(byLabel(skill[0]));
  if (/\b(three js|threejs|javascript|python)\b/.test(q)) {
    const tool = q.includes('python') ? 'Python' : q.includes('javascript') ? 'JavaScript' : 'Three.js';
    const matches = [...projects,...skills].filter(item=>item.tools.includes(tool));
    return {text:tool+' is listed in '+matches.map(item=>item.title).join(' and ')+'. Open a stop to see how Tanmay used it.',destinations:matches};
  }
  if (/\b(ai|ml|machine learning)\b/.test(q)) {
    return {text:'FloorPlan3D uses AI to identify rooms in a floor plan. For IPL prediction, Tanmay compared classification and regression models using historical cricket data.',destinations:[byLabel('FloorPlan3D'),byLabel('IPL prediction')]};
  }
  if (/\b(skills?|languages?|technologies|tech stack|coding|tools?|was it built with)\b/.test(q)) {
    if (previous?.bay!==undefined && /\b(it|this|that|used|built with)\b/.test(q)) {
      return {text:previous.title+' uses '+previous.tools.filter(tool=>tool!=='In development').join(', ')+'.',destinations:[previous],topic:previous};
    }
    return {text:'Explore C and C++ through undo and redo, SQL in CarePulse, JavaScript in Arc City and Python in the spending tracker.',destinations:skills};
  }
  if (wantsDemo) {
    const related = previous && demos.find(item=>item.label===previous.label);
    if (related && /\b(it|its|this|that|the demo)\b/.test(q)) return details(related);
    return {text:'Try a rooftop experiment. Adjust the reactor speed, raise walls in a floor plan or change the number of innings in a batting average.',destinations:demos};
  }
  if (/\b(projects?|selected work|build|built|portfolio|work samples)\b/.test(q)) {
    return {text:'The three featured projects are Iron Men, a browser flight game, FloorPlan3D, a tool for exploring floor plans, and IPL prediction, a cricket modelling project.',destinations:projects};
  }
  if (q==='tanmay sandhu' || /\b(arc plaza|who is (he|tanmay)|about (him|tanmay)|introduce tanmay|bio|background)\b/.test(q)) {
    return {text:'Tanmay Sandhu studies computer applications at JIIT in Noida. He builds 3D browser experiences, works with machine learning and writes game server guides for Cybrancee.',destinations:[byLabel('Iron Men'),byLabel('Documentation'),byLabel('Degree')]};
  }
  return {text:"I can answer questions about Tanmay's portfolio and guide you around Arc City. Try asking about a project, his experience or a technical skill.",suggest:true};
}
