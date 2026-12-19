/* Offline label utility for the person who prints bin stickers, separate from collection. */
(() => {
  'use strict';
  const pick=id=>document.getElementById(id);
  const form=pick('bt-form'),out=pick('bt-output'),view=pick('bt-preview'),info=pick('bt-identity'),status=pick('bt-status');
  let label=null;
  const code=value=>{
    if(typeof value!=='string'||!/^[A-Za-z0-9 -]+$/.test(value))throw Error('Use letters A–Z, numbers and hyphens for location codes.');
    return value.trim().toUpperCase().replace(/ +/g,'-');
  };
  form.addEventListener('submit',event=>{
    event.preventDefault();
    const fields=new FormData(form);
    try {
      const stream=fields.get('stream');if(!['0','1'].includes(stream))throw Error('Choose Wet or Dry.');
      label=window.BinAuditWarden.issueSelfTag({hostelName:code(fields.get('hostelName')),block:code(fields.get('block')),floor:fields.get('floor').trim(),wingName:code(fields.get('wingName')),stream:Number(stream)});
      const d=label.station;
      info.textContent=d.hostelName+' · Block '+d.block+' · Floor '+d.floor+' · '+label.wing.name+' · '+(d.stream===1?'Wet':'Dry')+' bin';
      view.replaceChildren(window.BinAuditWardenSetup.buildSelfTagLabel(label.tagPayload));
      out.hidden=false;status.textContent='';pick('bt-result').focus();
    } catch(error) {
      label=null;out.hidden=true;status.textContent=error.message||'Could not create this label.';
    }
  });
  form.addEventListener('input',()=>{
    if(!label)return;
    label=null;out.hidden=true;status.textContent='Location changed. Create a new label for this bin.';
  });
  pick('bt-print').addEventListener('click',()=>{
    if(!label)return;
    try{window.BinAuditWardenSetup.printSelfTag(label.tagPayload);}catch(error){status.textContent=error.message||'Could not open the print dialog.';}
  });
  pick('bt-download').addEventListener('click',()=>{
    if(!label)return;
    let url;
    try{
      const cut=window.BinAuditWardenSetup.buildSelfTagLabel(label.tagPayload),svg=cut.querySelector('svg'),box=svg.viewBox.baseVal;
      const width=parseFloat(cut.style.getPropertyValue('--tag-mm'));
      svg.setAttribute('width',width+'mm');svg.setAttribute('height',(width*box.height/box.width)+'mm');
      svg.removeAttribute('class');
      url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)],{type:'image/svg+xml'}));
      const link=document.createElement('a');link.href=url;link.download=label.station.code+'.svg';
      document.body.append(link);link.click();link.remove();status.textContent='Label file ready to save.';
    }catch(error){status.textContent=error.message||'Could not save this label.';}
    if(url)setTimeout(()=>URL.revokeObjectURL(url),30000);
  });
})();
