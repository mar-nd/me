const $=s=>document.querySelector(s),E=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
(()=>{
const d=document.documentElement,th=$('#th'),mn=$('#mn'),nv=$('#nv');
const dark=()=>d.dataset.theme?d.dataset.theme==='dark':matchMedia('(prefers-color-scheme:dark)').matches;
if(th)th.onclick=()=>{const t=dark()?'light':'dark';d.dataset.theme=t;try{localStorage.setItem('theme',t)}catch(e){}};
if(mn&&nv)mn.onclick=()=>{const o=nv.classList.toggle('open');mn.setAttribute('aria-expanded',String(o))};
})();
