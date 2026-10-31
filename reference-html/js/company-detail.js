(() => {
  const RECORDS_KEY = 'tanshuOpportunityRecords';
  const $ = id => document.getElementById(id);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const dimensions = [
    ['Company Fit','Fit with Tanshu target customer profile'],['Product Fit','Best-fit Tanshu product/category and unmet need'],['Market Fit','Geography, demand and target segment'],['Sourcing Fit','Sourcing need, geography and supplier model'],['Price Fit','Price band and positioning compatibility'],['Channel Fit','Retail, ecommerce, wholesale, private label'],['Sustainability Fit','Verifiable sustainability alignment'],['Growth / Trigger Score','Launches, hiring, expansion, fairs and buying cycles'],['Decision-Maker Access','Access to relevant buyer/category contacts'],['Existing Relationship Strength','Prior conversations and engagement'],['Data / Evidence Confidence','Source reliability, freshness and corroboration']
  ];
  const groupFor = key => {
    if (/legal|trading|brand|domain|parent|subsidiar|duplicate|entity|registration|registry/i.test(key)) return 'entity';
    if (/source|evidence|confidence|research|trade|shipment|news|trigger|linkedin|directory|apollo|gleif|social|ocr|pdf|compliance|certification|website|supplier|customer|retail partner|sourcing country/i.test(key)) return 'research';
    if (/sales|priority|score|fit|buying|opportunity|recommended|pitch|next action|follow|meeting|quotation|outreach|owner|stage|order|objection|relationship|contact|decision maker|email|phone|channel/i.test(key)) return 'sales';
    return 'imported';
  };
  function getRecord() {
    let rows=[]; try { rows=JSON.parse(localStorage.getItem(RECORDS_KEY)||'[]'); } catch(e) {}
    const params=new URLSearchParams(location.search); const raw=params.get('record');
    if (raw !== null && /^\d+$/.test(raw) && rows[Number(raw)]) return {record:rows[Number(raw)],index:Number(raw),rows};
    const requested=(params.get('company')||'Westfield Home').toLowerCase();
    let idx=rows.findIndex(r=>(r.company||r.name||'').toLowerCase()===requested);
    if(idx>=0) return {record:rows[idx],index:idx,rows};
    const fallback={company:params.get('company')||'Westfield Home',country:'USA',website:'westfieldhome.com',product:'Furniture & Home Décor',status:'Research profile',scores:[96,94,88,84,78,91,72,89,76,62,89],rationales:[],overall:84,recommendedProduct:'Private-label wooden furniture',nextAction:'Send catalogue',pitch:'Position Tanshu as a flexible sourcing partner.'};
    return {record:fallback,index:-1,rows};
  }
  function scoreValue(r){return r.overall!=null?Number(r.overall):(r.scores?.length?Math.round(r.scores.reduce((a,b)=>a+Number(b||0),0)/r.scores.length):null)}
  function renderScores(r,index){
    const vals=dimensions.map((d,i)=>({name:d[0],desc:d[1],value:r.scores?.[i],reason:r.rationales?.[i]}));
    $('companyScoreCards').innerHTML=vals.map(x=>`<div class="col-6 col-md-4 col-xl-3"><div class="score-card h-100"><div class="small fw-bold">${esc(x.name)}</div><div class="value">${x.value==null?'—':esc(x.value)+'/100'}</div><div class="progress mt-2" style="height:5px"><div class="progress-bar" role="progressbar" style="width:${Math.max(0,Math.min(100,Number(x.value)||0))}%;background:var(--brand)"></div></div><div class="small text-secondary mt-2">${esc(x.desc)}</div></div></div>`).join('');
    $('scoreRationales').innerHTML=vals.some(x=>x.reason)?vals.filter(x=>x.reason).map(x=>`<div class="mb-2"><b>${esc(x.name)}:</b> ${esc(x.reason)}</div>`).join(''):'No scoring rationale saved yet. Open “Score / edit scores” to add evidence for each dimension.';
    const overall=scoreValue(r); $('editScoreLink').href=index>=0?`opportunity-score-detail.html?record=${index}`:'opportunity-scoring.html';
    $('salesRecommendation').innerHTML=`<div class="d-flex justify-content-between mb-2"><span>Overall opportunity score</span><strong class="text-primary">${overall==null?'Not scored':overall+'/100'}</strong></div><div class="mb-2"><span class="text-secondary">Recommended product</span><br><b>${esc(r.recommendedProduct||r.product||'Not selected')}</b></div><div class="mb-2"><span class="text-secondary">Pitch angle</span><br>${esc(r.pitch||'Not yet prepared')}</div><div class="mb-2"><span class="text-secondary">Next action</span><br><b>${esc(r.nextAction||'Research gap')}</b></div><div><span class="text-secondary">Scoring status</span><br><span class="pill ${r.status==='Scored'?'pill-green':'pill-yellow'}">${esc(r.status||'Pending')}</span></div>`;
  }
  function renderFields(r){
    const defaults={'Company Name':r.company||r.name||'Westfield Home','Website Domain':r.website||r.domain||'Not researched','Country':r.country||'Not researched','Corporate Office Address':r.headOffice||r.address||'Not researched','Primary Product Category':r.product||r.category||'Not researched','Status':r.status||'Imported','Opportunity Score':scoreValue(r)==null?'Not scored':scoreValue(r), 'Research Confidence':r.researchConfidence||'Pending evidence','Recommended Product Selection':r.recommendedProduct||'Not selected','Next Best Action':r.nextAction||'Research gap','Sales Thesis':r.pitch||'Not prepared'};
    const imported=Object.entries(r).filter(([k,v])=>!['scores','rationales'].includes(k)&&v!==''&&v!==null&&typeof v!=='object');
    const map=new Map(imported.map(([k,v])=>[k.replace(/_/g,' ').replace(/\b\w/g,c=>c.toUpperCase()),v]));
    Object.entries(defaults).forEach(([k,v])=>{if(!map.has(k))map.set(k,v)});
    const all=[...map.entries()];
    const render=(items)=>items.map(([k,v])=>`<div class="col-xl-3 col-lg-4 col-md-6"><div class="field-card"><label>${esc(k)}</label><b>${esc(v||'Not researched')}</b><em>${r.status==='Scored'&&/score|fit/i.test(k)?' · Scored':' · Record field'}</em></div></div>`).join('');
    const root=$('profileFields'); root.dataset.all=JSON.stringify(all); root.dataset.imported=JSON.stringify(all.filter(([k])=>Object.hasOwn(r,k.toLowerCase().replace(/[^a-z0-9]+/g,'_'))||Object.hasOwn(r,k.toLowerCase().replace(/ /g,'_'))));
    root.innerHTML=render(all);
    document.querySelectorAll('[data-detail-tab]').forEach(btn=>btn.addEventListener('click',()=>{
      document.querySelectorAll('[data-detail-tab]').forEach(b=>{b.classList.remove('btn-brand','text-white');b.classList.add('btn-outline-brand')});btn.classList.add('btn-brand','text-white');btn.classList.remove('btn-outline-brand');
      const type=btn.dataset.detailTab;let selected=all;
      if(type==='imported') selected=all.filter(([k])=>groupFor(k)==='imported');
      if(type==='entity') selected=all.filter(([k])=>groupFor(k)==='entity');
      if(type==='research') selected=all.filter(([k])=>groupFor(k)==='research');
      if(type==='sales') selected=all.filter(([k])=>groupFor(k)==='sales');
      root.innerHTML=render(selected);
    }));
    $('companyEvidence').innerHTML=`<div class="d-flex justify-content-between py-2 border-bottom"><span>Research confidence</span><b>${esc(r.researchConfidence||'Not assessed')}</b></div><div class="d-flex justify-content-between py-2 border-bottom"><span>Evidence status</span><b>${esc(r.evidenceStatus||'Pending source verification')}</b></div><div class="d-flex justify-content-between py-2 border-bottom"><span>Compliance review</span><b>${esc(r.complianceStatus||'Review required')}</b></div><div class="d-flex justify-content-between py-2"><span>Last researched</span><b>${esc(r.lastResearched||r.scoredAt||'Not yet researched')}</b></div><p class="mt-2 mb-0">${esc(r.evidenceNotes||'Evidence should capture source URL, retrieval date, supporting excerpt, confidence and any limitations for each material conclusion.')}</p>`;
    $('entityResolutionDetails').innerHTML=`<div class="mb-2"><b>Legal entity:</b> ${esc(r.legalEntity||r.company||r.name||'Unresolved')}</div><div class="mb-2"><b>Trading name:</b> ${esc(r.tradingName||'Not resolved')}</div><div class="mb-2"><b>Brands:</b> ${esc(r.brands||'Not researched')}</div><div class="mb-2"><b>Domains:</b> ${esc(r.website||r.domain||'Not resolved')}</div><div class="mb-2"><b>Parent / subsidiaries:</b> ${esc(r.parentCompany||'Not resolved')}</div><div><b>Duplicate candidates:</b> ${esc(r.duplicateCandidates||'No duplicate review saved')}</div>`;
    $('companyRecordStatus').textContent=r.status==='Scored'?'Scored company record':'Company intelligence record';
    const sourceNames=[['Government / Registries','Government registry records and legal identifiers'],['Trade Data','Shipment records, HS codes and trade relationships'],['GLEIF','LEI, legal entity and relationship information'],['Apollo','Company and decision-maker enrichment'],['Company Website','Website crawl, product pages, PDFs and documents'],['B2B Directories','Yellow Pages, Kompass, Europages, WLW and local directories'],['LinkedIn','Company page and relevant professional profiles'],['Retailer / Ecommerce','Retail partners, selling points and marketplace evidence'],['Trade Fairs','Parklife Design and relevant textile / industry fairs'],['News & Hiring Signals','Positive/negative events, expansion, hiring and buying triggers'],['Social / OSINT','Public social signals and open-source intelligence'],['LLM & 144-Field Engine','Normalized findings, extracted facts and field mapping']];
    $('sourceCoverageGrid').innerHTML=sourceNames.map(([n,d])=>{const key=n.toLowerCase().replace(/[^a-z0-9]+/g,'_');const status=r[key+'_status']||r[key.replace(/_$/, '')+'_status']||'Not checked';const detail=r[key+'_evidence']||r[key+'_notes']||'';return `<div class="col-sm-6 col-xl-4"><div class="field-card h-100"><div class="d-flex justify-content-between align-items-start gap-2"><b>${esc(n)}</b><span class="pill ${/verified|complete|found|checked/i.test(status)?'pill-green':'pill-yellow'}">${esc(status)}</span></div><div class="small text-secondary mt-2">${esc(detail||d)}</div></div></div>`}).join('');
  }
  document.addEventListener('DOMContentLoaded',()=>{const x=getRecord();const r=x.record;const name=r.company||r.name||'Company detail';document.title=name+' — Tanshu Vaidik Intelligence';const h=document.querySelector('.page h1');if(h)h.textContent=name;const meta=document.querySelector('.page .text-secondary.small.mb-0');if(meta)meta.textContent=[r.country||r.headOffice,r.product||r.category,r.website||r.domain].filter(Boolean).join(' · ');renderScores(r,x.index);renderFields(r);const metricCards=[...document.querySelectorAll('.page > .row.g-3.mb-3 .col-md-3')];if(metricCards.length){const vals=[scoreValue(r),r.accountFitScore??r.account_fit_score??r.scores?.[0],r.buyingIntentScore??r.buying_intent_score??r.scores?.[7],r.researchConfidence??r.dataConfidence??r.scores?.[10]];metricCards.forEach((card,i)=>{const n=card.querySelector('.metric-number');if(n&&vals[i]!=null&&vals[i]!=='')n.textContent=i===3&&String(vals[i]).includes('%')?vals[i]:String(vals[i])+(i===3&&Number(vals[i])<=100?'%':'');});}});
})();
