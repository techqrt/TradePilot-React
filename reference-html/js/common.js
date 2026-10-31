(function(){
  const COLORS=['#0866a5','#efb900','#0b6873','#6b4bb5','#177245','#b12d55'];
  function prefs(){
    const c=localStorage.getItem('tp_color'),s=localStorage.getItem('tp_scale');
    if(c) document.documentElement.style.setProperty('--brand',c);
    if(s) document.documentElement.style.setProperty('--fontScale',s);
  }
  function pageName(){return (location.pathname.split('/').pop()||'dashboard.html').toLowerCase()}
  function setupNav(){
    const current=pageName();
    document.querySelectorAll('.side-link[href]').forEach(a=>a.classList.remove('active'));
    document.querySelectorAll('.side-link[href]').forEach(a=>{
      const href=(a.getAttribute('href')||'').split('/').pop().toLowerCase();
      if(href===current && href!=='login.html') a.classList.add('active');
      if(href==='login.html') a.addEventListener('click',()=>localStorage.removeItem('tp_auth'));
    });
    const sidebar=document.querySelector('.sidebar'),toggle=document.getElementById('sidebarToggle'),overlay=document.getElementById('sidebarOverlay');
    const close=()=>{sidebar?.classList.remove('open');overlay?.classList.remove('show')};
    const open=()=>{sidebar?.classList.add('open');overlay?.classList.add('show')};
    if(toggle) toggle.addEventListener('click',()=>sidebar?.classList.contains('open')?close():open());
    if(overlay) overlay.addEventListener('click',close);
    document.querySelectorAll('.sidebar .side-link').forEach(a=>a.addEventListener('click',()=>{if(window.innerWidth<992)close()}));
  }
  window.tpToast=function(message){
    const x=document.getElementById('toast'); if(!x)return;
    x.textContent=message;x.classList.add('show');clearTimeout(window.__tpToast);
    window.__tpToast=setTimeout(()=>x.classList.remove('show'),2400);
  };
  window.tpTheme=function(c){if(!COLORS.includes(c))return;document.documentElement.style.setProperty('--brand',c);localStorage.setItem('tp_color',c);document.querySelectorAll('[data-color]').forEach(x=>x.classList.toggle('active',x.dataset.color===c));tpToast('UI color updated')};
  window.tpScale=function(s){document.documentElement.style.setProperty('--fontScale',s);localStorage.setItem('tp_scale',s);document.querySelectorAll('[data-scale]').forEach(x=>x.classList.toggle('active',x.dataset.scale===s));tpToast('Font size updated')};
  function setupSettings(){
    const c=localStorage.getItem('tp_color')||'#0866a5',s=localStorage.getItem('tp_scale')||'1';
    document.querySelectorAll('[data-color]').forEach(x=>x.addEventListener('click',()=>tpTheme(x.dataset.color)));
    document.querySelectorAll('[data-scale]').forEach(x=>x.addEventListener('click',()=>tpScale(x.dataset.scale)));
    document.querySelectorAll('[data-color]').forEach(x=>x.classList.toggle('active',x.dataset.color===c));
    document.querySelectorAll('[data-scale]').forEach(x=>x.classList.toggle('active',x.dataset.scale===s));
  }
  function setupActions(){
    document.querySelectorAll('form[data-demo-submit]').forEach(f=>f.addEventListener('submit',e=>{e.preventDefault();tpToast(f.dataset.demoSubmit||'Saved');setTimeout(()=>history.length>1?history.back():location.assign('dashboard.html'),700)}));
    document.querySelectorAll('[data-toast]').forEach(x=>x.addEventListener('click',e=>{if(x.tagName==='A')e.preventDefault();tpToast(x.dataset.toast)}));
    document.querySelectorAll('[data-copy]').forEach(x=>x.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(x.dataset.copy);tpToast('Copied to clipboard')}catch{tpToast('Copy is unavailable in this browser')}}));
    const search=document.querySelector('.top-search input');
    if(search){search.addEventListener('keydown',e=>{if(e.key==='Enter'&&search.value.trim())tpToast('Global search queued: '+search.value.trim())});}
    document.addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();search?.focus()}});
  }
  window.addEventListener('DOMContentLoaded',()=>{prefs(); if(pageName()!=='login.html' && localStorage.getItem('tp_auth')!=='1'){ location.href='login.html'; return; } setupNav();setupSettings();setupActions();});
})();
