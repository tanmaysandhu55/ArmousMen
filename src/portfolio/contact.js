export function mailDraft(address,subject,message) {
  return 'mailto:'+address+'?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(message);
}

// Keep the note in this view. Only the explicit mail link opens an external app.
export function createContact(onEdit) {
  const contact=document.createElement('div');
  contact.className='tower-message';
  contact.hidden=true;
  const address=document.querySelector('#profile .contacts [href^="mailto:"]').getAttribute('href').slice(7);
  contact.innerHTML=`
    <label>Subject<input maxlength="90" placeholder="Project enquiry"></label>
    <label>Message<textarea rows="3" maxlength="600" placeholder="Hi Tanmay,"></textarea></label>
    <a>Open email draft ↗</a><span></span>`;
  const subject=contact.querySelector('input'), text=contact.querySelector('textarea');
  contact.querySelector('span').textContent=address;
  function update() {
    contact.querySelector('a').href=mailDraft(address,subject.value.trim() || 'Project enquiry',text.value);
  }
  contact.addEventListener('input',update);
  if(onEdit) contact.addEventListener('focusin',onEdit);
  update();
  return contact;
}
