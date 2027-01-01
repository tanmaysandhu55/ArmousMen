import test from 'node:test';
import assert from 'node:assert/strict';
import { askAura } from './src/portfolio/auraAnswers.js';
import { stops } from './src/portfolio/itinerary.js';

const group = name => stops.filter(stop=>stop.group===name);

test('AURA uses the actual tour records for each gallery tab and landmark page',()=>{
  for (const stop of stops.slice(1)) {
    const answer = askAura('Show me '+stop.title);
    assert.equal(answer.destinations[0],stop,stop.title);
    if (stop.group!=='Contact') assert.equal(answer.text,stop.text);
  }
});

test('the example question and topic suggestions cover the whole portfolio',()=>{
  for (const [query,name] of [
    ['What did Tanmay build?', 'Projects'],
    ['What skills does Tanmay use?', 'Skills'],
    ['Where does he work?', 'Experience'],
    ['Where can I try a demo?', 'Rooftops'],
    ['Where does Tanmay study?', 'Education'],
    ['How can I contact him?', 'Contact'],
  ]) assert.deepEqual(askAura(query).destinations,group(name));
  assert.match(askAura('Who is Tanmay Sandhu?').text,/JIIT/);
});

test('project follow-ups keep the right tools, demo and return destination',()=>{
  for (const project of group('Projects')) {
    const first = askAura('Show me '+project.title);
    const tools = askAura('What tools did he use for it?',first.topic);
    assert.ok(tools.text.includes(project.tools[0]));
    assert.doesNotMatch(tools.text,/In development/);
    const demo = group('Rooftops').find(stop=>stop.label===project.label);
    assert.deepEqual(askAura('Can I try the demo?',tools.topic).destinations,[demo,project]);
    assert.equal(askAura('Take me to the '+demo.location).topic,demo);
    assert.equal(askAura(project.title+' demo').topic,demo);
  }
});

test('questions about a tool lead to relevant exhibits',()=>{
  for (const tool of ['Python','Three.js','JavaScript','SQL','C++']) {
    const matches = askAura('Show me '+tool).destinations;
    assert.ok(matches.length);
    assert.ok(matches.every(s=>s.tools.some(t=>t.includes(tool))));
  }
  assert.equal(askAura('Take me to the server lab').topic.location,'Server Operations Centre');
  assert.equal(askAura('Show me coursework').topic.label,'Coursework');
});

test('contact actions use the corresponding profile links',()=>{
  assert.deepEqual(askAura('R\u00e9sum\u00e9').links,['resume']);
  assert.deepEqual(askAura('Can I download his CV?').links,['resume']);
  assert.deepEqual(askAura('GitHub').links,['github']);
  assert.ok(askAura('What is his email?').links.includes('email'));
});

test('unlisted facts and unrelated questions do not invent answers',()=>{
  for (const q of ["What is Tanmay Sandhu's GPA?",'Salary at Cybrancee?','Phone number?']) {
    assert.match(askAura(q).text,/don't have/);
  }
  assert.equal(askAura('What is the weather today?').suggest,true);
  assert.equal(askAura('  ').suggest,true);
});
