// Only activate remote submission on the published assistant. No GitHub credential here.
(() => {
  'use strict';
  const endpoint=document.currentScript.dataset.endpoint;
  if(location.origin!=='https://healer20021108.github.io' ||
      !/^https:\/\/umaspark-island-reports\.[a-z0-9-]+\.workers\.dev\/reports$/.test(endpoint)) return;

  function serialize({report:r,attach}) {
    const {createdAt,kind,turnNumber,turn,previous,preference,missedSkill,capture:c}=r;
    const capture=c?{source:c.source,at:c.at,crop:c.crop,slot:c.slot,raw:c.raw,reviewed:c.reviewed,
      ticketConfirmed:c.ticketConfirmed,frame:attach?c.frame.toDataURL('image/jpeg',0.89):null}:null;
    if(capture?.frame?.length>950000) capture.frame=c.frame.toDataURL('image/jpeg',0.70);
    return JSON.stringify({schema:'umaspark-island-submit-v1',createdAt,kind,turnNumber,turn,previous,
      preference,missedSkill,suggestion:r.advice.best?.id??null,level:r.assessment.level,capture});
  }
  window.IslandDelivery={
    destination:()=>'開發者的私人 GitHub 回報庫',
    async send(snapshot) {
      snapshot.body??=serialize(snapshot);
      const response=await fetch(endpoint,{
        method:'POST',headers:{'Content-Type':'application/json'},body:snapshot.body,
        cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
        signal:AbortSignal.timeout(30000)
      });
      if(response.status!==201) throw new Error('delivery');
      const result=await response.json();
      if(result.ok!==true || !/^[a-f0-9]{12}$/.test(result.id)) throw new Error('receipt');
      return result.id;
    }
  };
})();
