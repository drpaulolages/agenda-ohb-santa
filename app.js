(function(){
'use strict';
const $=s=>document.querySelector(s);
const STEPS=[['chegou','Chegou'],['liberado','Liberado'],['chamado','Chamado']];
const LATE_MIN=30;
let rows=[], filter=null, db=null, pending={}, armed=null, armTimer=null, meta={}, unsubs=[];

const hhmm=iso=>{if(!iso)return '';const d=new Date(iso);return d.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})};
const mins=(a,b)=>Math.max(0,Math.round((b-a)/60000));
const fmtMin=m=>m<60?`${m} min`:`${Math.floor(m/60)}h${String(m%60).padStart(2,'0')}`;
function state(p){if(p.faltou)return 'noshow';if(p.chamado)return 'done';if(p.liberado)return 'ready';if(p.chegou)return 'wait';return 'idle'}
const ST_TXT={noshow:'Não compareceu',idle:'Agendado',wait:'Aguardando enfermagem',ready:'Aguardando médico',done:'Chamado'};

function waitInfo(p,now){
  const s=state(p);
  if(s==='wait'){const m=mins(new Date(p.chegou),now);return {txt:`na recepção há ${fmtMin(m)}`,late:m>=LATE_MIN}}
  if(s==='ready'){const m=mins(new Date(p.liberado),now);return {txt:`liberado há ${fmtMin(m)}`,late:m>=LATE_MIN}}
  if(s==='done'&&p.chegou){const m=mins(new Date(p.chegou),new Date(p.chamado));return {txt:`esperou ${fmtMin(m)} no total`,late:false}}
  return null;
}

function render(){
  const now=new Date();
  const counts={idle:0,wait:0,ready:0,done:0,noshow:0};let tot=0,n=0;
  rows.forEach(p=>{counts[state(p)]++;if(!p.faltou&&p.chegou&&p.chamado){tot+=mins(new Date(p.chegou),new Date(p.chamado));n++}});
  Object.keys(counts).forEach(k=>$('#c-'+k).textContent=counts[k]);
  $('#c-avg').textContent=n?fmtMin(Math.round(tot/n)):'—';
  document.querySelectorAll('#summary [data-f]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.f===filter)));
  const list=$('#list');list.textContent='';
  const shown=rows.filter(p=>!filter||state(p)===filter);
  if(!rows.length){list.appendChild(emptyBox('Nenhum paciente na agenda de hoje','Toque em "Nova agenda do dia" e fotografe a lista impressa.'));return}
  if(!shown.length){list.appendChild(emptyBox('Ninguém nesta etapa agora','Toque no mesmo resumo de novo para ver a lista inteira.'));return}
  shown.forEach(p=>list.appendChild(rowEl(p,now)));
}
function emptyBox(h,t){const d=document.createElement('div');d.className='empty';const a=document.createElement('h3');a.textContent=h;const b=document.createElement('p');b.className='note';b.textContent=t;d.append(a,b);return d}

function rowEl(p,now){
  const s=state(p),w=waitInfo(p,now);
  const r=document.createElement('article');r.className='row st-'+s+(w&&w.late?' late':'');
  const t=document.createElement('div');t.className='time num';t.textContent=p.horario||'--:--';
  const who=document.createElement('div');who.className='who';
  const nm=document.createElement('div');nm.className='nm';nm.textContent=p.nome||'(sem nome)';
  const sub=document.createElement('div');sub.className='sub';
  const age=document.createElement('span');age.textContent=p.idade!=null&&p.idade!==''?`${p.idade} anos`:'';
  const pill=document.createElement('span');pill.className='st-pill st-'+s;pill.textContent=s==='noshow'?`Não compareceu · ${hhmm(p.faltou)}`:ST_TXT[s];
  sub.append(age);
  if(p.telefone){const tl=document.createElement('a');tl.className='fone';tl.href='tel:'+String(p.telefone).replace(/[^0-9+]/g,'');tl.textContent=p.telefone;sub.appendChild(tl)}
  /* etiquetas numa linha própria, separadas do nome: convênio (cor própria), tipo, situação e espera */
  const tags=document.createElement('div');tags.className='tags';
  if(p.convenio){const cv=document.createElement('span');cv.className='conv';cv.title='Convênio';cv.textContent=p.convenio;tags.appendChild(cv)}
  if(p.tipo){const tp=document.createElement('span');tp.className='tipo'+(p.tipo==='1ª vez'?' t1':p.tipo==='2ª vez'?' t2':'');tp.textContent=p.tipo;tags.appendChild(tp)}
  tags.appendChild(pill);
  if(w){const ws=document.createElement('span');ws.className='wait'+(w.late?' late':'');ws.textContent=w.txt;tags.appendChild(ws)}
  if(!sub.textContent.trim())sub.hidden=true;
  who.append(nm,sub,tags);
  const steps=document.createElement('div');steps.className='steps';
  if(s==='noshow'){
    const key=p.id+':faltou';const b=document.createElement('button');b.type='button';b.className='step noshow-undo'+(armed===key?' confirm':'');
    const l=document.createElement('span');const tt=document.createElement('span');tt.className='t';
    l.textContent=armed===key?'Desfazer falta?':'Desfazer falta';tt.textContent=armed===key?'toque de novo':'paciente chegou';
    b.append(l,tt);b.disabled=!!pending[p.id];b.setAttribute('aria-label',`Desfazer falta de ${p.nome}`);
    b.addEventListener('click',()=>onNoShow(p,true,key));steps.appendChild(b);
    r.append(t,who,steps);return r;
  }
  STEPS.forEach(([k,label],i)=>{
    const b=document.createElement('button');b.type='button';b.className='step';
    const done=!!p[k];const prevOk=i===0||!!p[STEPS[i-1][0]];const nextDone=i<2&&!!p[STEPS[i+1][0]];
    const key=p.id+':'+k;
    const l=document.createElement('span');const tt=document.createElement('span');tt.className='t';
    if(armed===key){b.classList.add('confirm');l.textContent='Desfazer?';tt.textContent='toque de novo'}
    else if(done){b.classList.add('done');l.textContent=label;tt.textContent=hhmm(p[k])}
    else{l.textContent=label;tt.textContent=prevOk?'tocar':'—';if(prevOk)b.classList.add('next')}
    b.append(l,tt);
    b.disabled=!!pending[p.id]||(!done&&!prevOk)||(done&&nextDone);
    b.title=done&&nextDone?'Desfaça a etapa seguinte primeiro':'';
    b.setAttribute('aria-label',`${label}: ${p.nome}${done?' às '+hhmm(p[k]):''}`);
    b.addEventListener('click',()=>onStep(p,k,done,key));
    steps.appendChild(b);
  });
  if(!p.chamado){
    const key=p.id+':faltou';const b=document.createElement('button');b.type='button';b.className='step noshow'+(armed===key?' confirm':'');
    const l=document.createElement('span');const tt=document.createElement('span');tt.className='t';
    l.textContent=armed===key?'Confirmar falta?':'Faltou';tt.textContent=armed===key?'toque de novo':'não compareceu';
    b.append(l,tt);b.disabled=!!pending[p.id];b.setAttribute('aria-label',`Marcar ${p.nome} como não compareceu`);
    b.addEventListener('click',()=>onNoShow(p,false,key));steps.appendChild(b);
  }
  r.append(t,who,steps);return r;
}

/* falta: pede um segundo toque para confirmar, nos dois sentidos */
async function onNoShow(p,undo,key){
  if(!db)return;
  if(armed!==key){armed=key;clearTimeout(armTimer);armTimer=setTimeout(()=>{armed=null;render()},4000);render();return}
  armed=null;clearTimeout(armTimer);
  pending[p.id]=true;render();
  try{await db.collection('pacientes').doc(p.id).update({faltou:undo?null:new Date().toISOString()})}
  catch(e){showBanner(e&&e.code==='permission-denied'?'Sua sessão expirou. Toque em "Sair" e entre de novo.':'Não foi possível salvar agora. Confira a internet e tente de novo.')}
  finally{delete pending[p.id];render()}
}

async function onStep(p,k,done,key){
  if(!db)return;
  if(done&&armed!==key){armed=key;clearTimeout(armTimer);armTimer=setTimeout(()=>{armed=null;render()},4000);render();return}
  armed=null;clearTimeout(armTimer);
  pending[p.id]=true;render();
  try{await db.collection('pacientes').doc(p.id).update({[k]:done?null:new Date().toISOString()})}
  catch(e){showBanner(e&&e.code==='permission-denied'?'Sua sessão expirou. Toque em "Sair" e entre de novo.':'Não foi possível salvar agora. Confira a internet e tente de novo.')}
  finally{delete pending[p.id];render()}
}
function showBanner(t){const b=$('#banner');b.textContent=t;b.hidden=!t}
document.querySelectorAll('#summary [data-f]').forEach(b=>b.addEventListener('click',()=>{filter=filter===b.dataset.f?null:b.dataset.f;render()}));

function setSync(kind){const t=$('#syncTag');t.className='tag'+(kind==='live'?' live':kind==='stale'?' stale':'');t.textContent=kind==='live'?'Ao vivo':kind==='stale'?'Sem conexão: dados podem estar desatualizados':'Conectando…'}
function applyMeta(){
  $('#exTag').hidden=!meta.exemplo;
  if(meta.data){const d=new Date(meta.data+'T12:00:00');$('#dayTitle').textContent='Agenda de '+d.toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'long'})}
  else $('#dayTitle').textContent='Agenda de hoje';
}

function subscribe(){
  unsubs.forEach(u=>u());unsubs=[];
  setSync('');
  unsubs.push(db.collection('pacientes').orderBy('horario').onSnapshot({includeMetadataChanges:true},snap=>{
    rows=snap.docs.map(d=>fixLegacy(Object.assign({id:d.id},d.data())));
    setSync(snap.metadata.fromCache?'stale':'live');showBanner('');
    render();
  },()=>{setSync('stale');showBanner('A conexão com a agenda caiu. Recarregue a página.')}));
  unsubs.push(db.collection('agenda').doc('dia').onSnapshot(s=>{meta=s.exists?s.data():{};applyMeta()},()=>{}));
}

/* ---------- login ---------- */
function boot(){
  const cfg=window.FIREBASE_CONFIG;
  if(!cfg||!cfg.apiKey||typeof firebase==='undefined'){$('#cfgMissing').hidden=false;return}
  firebase.initializeApp(cfg);
  db=firebase.firestore();
  try{db.enablePersistence({synchronizeTabs:true}).catch(()=>{})}catch(e){}
  firebase.auth().onAuthStateChanged(u=>{
    $('#loginPanel').hidden=!!u;$('#app').hidden=!u;
    if(u){subscribe();$('#btnNew').hidden=false;$('#btnAdd').hidden=false}
    else{unsubs.forEach(f=>f());unsubs=[];rows=[]}
  });
}
$('#loginForm').addEventListener('submit',async e=>{
  e.preventDefault();const st=$('#lgStatus');st.className='status';st.textContent='Entrando…';$('#btnLogin').disabled=true;
  try{await firebase.auth().signInWithEmailAndPassword($('#lgEmail').value.trim(),$('#lgPass').value);st.textContent=''}
  catch(err){st.className='status err';st.textContent=/wrong-password|invalid-credential|user-not-found|invalid-email/.test(err&&err.code||'')?'E-mail ou senha incorretos.':'Não foi possível entrar. Confira a internet e tente de novo.'}
  finally{$('#btnLogin').disabled=false}
});
$('#btnLogout').addEventListener('click',()=>firebase.auth().signOut());

/* ---------- nova agenda pela foto ---------- */
let photoFile=null, revRows=[], worker=null, reading=false, stopFlag=false, curTry=0;
const todayISO=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};
const normTime=v=>{const m=String(v||'').trim().match(/^(\d{1,2})\s*[:hH.]\s*(\d{2})?/);if(!m)return '';const h=+m[1],mi=+(m[2]||0);if(h>23||mi>59)return '';return `${String(h).padStart(2,'0')}:${String(mi).padStart(2,'0')}`};
const normAge=v=>{const n=parseInt(String(v??'').replace(/\D/g,''),10);return isNaN(n)||n>120?'':String(n)};

$('#btnNew').addEventListener('click',()=>{const p=$('#newPanel');p.hidden=false;$('#addPanel').hidden=true;$('#dayDate').value=$('#dayDate').value||todayISO();p.scrollIntoView({block:'start',behavior:'smooth'})});
$('#btnCancel').addEventListener('click',()=>{stopFlag=true;$('#newPanel').hidden=true});
$('#photo').addEventListener('change',e=>{
  photoFile=e.target.files&&e.target.files[0]||null;
  const th=$('#thumb');if(photoFile){th.src=URL.createObjectURL(photoFile);th.hidden=false}else th.hidden=true;
  $('#btnRead').disabled=!photoFile;setRead('Foto pronta. Toque em "Ler a lista".');
});
function setRead(t,err){const s=$('#readStatus');s.textContent=t;s.className='status'+(err?' err':'')}

/* prepara a foto: limita o tamanho (o iPhone recusa telas muito grandes) e, no modo "contraste", corrige sombra e brilho */
async function prepImage(file,mode){
  const bmp=await createImageBitmap(file);
  let sc=Math.min(3,3000/bmp.width);
  const MAXPX=9e6;if(bmp.width*sc*bmp.height*sc>MAXPX)sc=Math.sqrt(MAXPX/(bmp.width*bmp.height));
  const c=document.createElement('canvas');c.width=Math.round(bmp.width*sc);c.height=Math.round(bmp.height*sc);
  const g=c.getContext('2d');g.drawImage(bmp,0,0,c.width,c.height);
  const im=g.getImageData(0,0,c.width,c.height),d=im.data,W=c.width,H=c.height;
  const y=new Float32Array(W*H);
  for(let i=0,j=0;i<d.length;i+=4,j++)y[j]=0.299*d[i]+0.587*d[i+1]+0.114*d[i+2];
  let out=y;
  if(mode==='contraste'){
    /* limiar adaptativo: compara cada ponto com a média da vizinhança, o que anula a sombra e o reflexo da tela */
    const I=new Float64Array((W+1)*(H+1));
    for(let r=0;r<H;r++){let row=0;for(let x=0;x<W;x++){row+=y[r*W+x];I[(r+1)*(W+1)+x+1]=I[r*(W+1)+x+1]+row}}
    const R=Math.max(8,Math.round(W/40));out=new Float32Array(W*H);
    for(let r=0;r<H;r++){const y0=Math.max(0,r-R),y1=Math.min(H,r+R+1);
      for(let x=0;x<W;x++){const x0=Math.max(0,x-R),x1=Math.min(W,x+R+1);
        const m=(I[y1*(W+1)+x1]-I[y0*(W+1)+x1]-I[y1*(W+1)+x0]+I[y0*(W+1)+x0])/((y1-y0)*(x1-x0));
        out[r*W+x]=y[r*W+x]<m*0.88?0:255}}
  }
  for(let i=0,j=0;i<d.length;i+=4,j++)d[i]=d[i+1]=d[i+2]=out[j];
  g.putImageData(im,0,0);
  return c;
}

const TIPOS=['1ª vez','2ª vez','Seguimento'];
const fmtFone=d=>{d=String(d||'').replace(/\D/g,'');if(d.length===11)return `(${d.slice(0,2)}) ${d.slice(2,7)}-${d.slice(7)}`;if(d.length===10)return `(${d.slice(0,2)}) ${d.slice(2,6)}-${d.slice(6)}`;if(d.length===9)return `${d.slice(0,5)}-${d.slice(5)}`;if(d.length===8)return `${d.slice(0,4)}-${d.slice(4)}`;return d};
const CONN=['da','de','do','das','dos','e'];
const titleCase=t=>t.toLowerCase().replace(/(^|\s)(\S)/g,(m,a,b)=>a+b.toUpperCase()).split(' ').map(w=>CONN.includes(w.toLowerCase())?w.toLowerCase():w).join(' ');
/* convênios comuns; a chave é o nome sem acento e sem espaço */
const CONVS=[['unimed','Unimed'],['bradesco','Bradesco Saúde'],['sulamerica','SulAmérica'],['amil','Amil'],['cassi','Cassi'],['geap','Geap'],['hapvida','Hapvida'],['notredame','NotreDame Intermédica'],['intermedica','NotreDame Intermédica'],['portoseguro','Porto Seguro'],['goldencross','Golden Cross'],['mediservice','Mediservice'],['postalsaude','Postal Saúde'],['saudecaixa','Saúde Caixa'],['petrobras','Petrobras'],['careplus','Care Plus'],['omint','Omint'],['allianz','Allianz'],['prevent','Prevent Senior'],['assefaz','Assefaz'],['capesesp','Capesesp'],['ipsemg','Ipsemg'],['iamspe','Iamspe'],['planserv','Planserv'],['fusex','FUSEx'],['sus','SUS'],['particular','Particular'],['cortesia','Cortesia'],
  ['inas','Inas'],['gdfsaude','GDF Saúde'],['senado','Senado Federal'],['camara','Câmara dos Deputados'],['stf','STF-Med'],['stj','STJ'],['tst','TST'],['trt','TRT'],['tjdft','TJDFT'],['planassiste','Plan-Assiste'],['mpu','Plan-Assiste MPU'],['fascal','Fascal'],['conab','Conab'],['serpro','Serpro'],['caixa','Saúde Caixa'],['correios','Postal Saúde'],['postal','Postal Saúde'],['realgrandeza','Real Grandeza'],['evida','E-Vida'],['proasa','Proasa'],['affego','Affego'],['casembrapa','Casembrapa'],['embrapa','Casembrapa'],['bacen','Bacen'],['pasa','Pasa'],['life','Life Empresarial'],['saudeservidor','Saúde Servidor'],['anafe','Anafe'],['fapes','Fapes'],['abet','Abet']];
const convKey=t=>String(t||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z]/g,'');
function knownConv(t){const k=convKey(t);if(!k)return '';let hit=CONVS.find(([c])=>c.length<=5?k===c:k.startsWith(c));
  if(!hit&&/^(senado|s[e3]nad)/.test(k))hit=['senado','Senado Federal'];return hit?hit[1]:''}
/* agendas gravadas antes da correção: tira "Consulta" do nome e transforma o que vem depois em convênio, só na exibição */
function fixLegacy(p){
  const nm=String(p.nome||'');
  const m=nm.match(/(^|\s)cons[uvl][l1iíj][t+]a(?![A-Za-zÀ-ÿ])/i);
  if(!m)return p;
  const q=Object.assign({},p);
  q.nome=nm.slice(0,m.index).trim();
  const tail=nm.slice(m.index+m[0].length).trim();
  if(tail&&!q.convenio)q.convenio=knownConv(tail)||titleCase(tail);
  if(!q.nome)q.nome=nm;
  return q;
}
const NOISE=/^(paciente|nome|hor[aá]rio|idade|data|agenda|m[eé]dic|dr\.?|dra\.?|conv[eê]nio|tel|telefone|prontu[aá]rio|p[aá]gina|total|hospital|santa|lucia|ambulat)/i;
function parseLines(text){
  const out=[];
  text.split(/\n+/).forEach(raw=>{
    let line=raw.replace(/_/g,' ').replace(/\|/g,' - ').replace(/\s+/g,' ').trim();
    if(line.length<4)return;
    line=line.replace(/(^|\s)([0-9OoIlS]{1,2})\s*([:hH.])\s*([0-9OoIlS]{2})(?=\D|$)/,(m,a,h,sep,mi)=>{const f=t=>t.replace(/[Oo]/g,'0').replace(/[Il]/g,'1').replace(/S/g,'5');return a+f(h)+':'+f(mi)});
    const tm=line.match(/\b([01]?\d|2[0-3])\s*[:hH.]\s*([0-5]\d)\b/);
    if(!tm)return;
    const horario=normTime(tm[1]+':'+tm[2]);
    /* tudo antes do horário é sujeira da leitura; depois de "anos" também */
    let rest=line.slice(line.indexOf(tm[0])+tm[0].length);
    let forte=false;
    /* telefone: (31) 99999-9999, 31 9999-9999, 99999 9999… tirado da linha antes de ler a idade */
    let telefone='';
    const ph=rest.match(/(\(?\d{2}\)?[\s.-]*)?9?\s*\d{4}[\s.-]?\d{4}(?!\d)/);
    if(ph){const dg=ph[0].replace(/\D/g,'');if(dg.length>=8&&dg.length<=11){telefone=fmtFone(dg);rest=rest.slice(0,ph.index)+' - '+rest.slice(ph.index+ph[0].length)}}
    /* tipo de consulta: 1ª vez, 2ª vez ou seguimento (lido e tirado da linha antes da idade) */
    let tipo='';
    /* tolera erros comuns da leitura: "1º", "1°", "1a", "1*", "lª", "12 vez" (o ª lido como 2) e "consulta" no lugar de "vez" */
    const tv=rest.match(/(^|[^0-9A-Za-zÀ-ÿ])([12lI])(\2|2)?\s*[ªaº°o*?.]?\s*\.?\s*(vez|vcz|ves|consulta)(?![A-Za-zÀ-ÿ])/i)||rest.match(/(^|[^A-Za-zÀ-ÿ])(primeir[ao]|segund[ao])\s+(vez|consulta)(?![A-Za-zÀ-ÿ])/i);
    if(tv){tipo=/^(1|l|i|primeir[ao])$/i.test(tv[2])?'1ª vez':'2ª vez';rest=rest.slice(0,tv.index)+tv[1]+' '+rest.slice(tv.index+tv[0].length)}
    else{const sg=rest.match(/(^|[^A-Za-zÀ-ÿ])(segu(?!ros?(?![A-Za-zÀ-ÿ]))[a-zà-ÿ]{3,9}|acompanhamento|seg\.)(?![A-Za-zÀ-ÿ])/i);if(sg){tipo='Seguimento';rest=rest.slice(0,sg.index)+sg[1]+' '+rest.slice(sg.index+sg[0].length)}}
    const an=rest.match(/(\d{1,3})\s*[\/\\|.,]?\s*anos?(?![A-Za-zÀ-ÿ])/i);
    let idade='';
    let after='';
    if(an){const n=+an[1];if(n>0&&n<=120){idade=String(n);forte=true}after=rest.slice(an.index+an[0].length);rest=rest.slice(0,an.index)+' '+an[1]+' '}
    rest=rest.replace(/\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/g,m=>{const y=+m.split('/')[2];const yy=y<100?(y>30?1900+y:2000+y):y;return ' __AGE'+(new Date().getFullYear()-yy)+' '});
    if(!idade){const am=rest.match(/__AGE(\d{1,3})/);if(am){idade=am[1];forte=true}}
    if(!idade){const nums=rest.match(/\d{2,3}/g);if(nums){const n=+nums[nums.length-1];if(n>0&&n<=120)idade=String(n)}}
    rest=rest.replace(/__AGE\d+/g,' ').replace(/\d+\s*(anos|ano|a)?(?![A-Za-zÀ-ÿ])/gi,' ');
    /* cada trecho entre separadores (- – — : ; , |) vira um candidato; o primeiro é o nome, o convênio é reconhecido pela lista ou é o último trecho */
    const clean=t=>{let k=t.replace(/[^A-Za-zÀ-ÿ']/g,' ').split(/\s+/).filter(Boolean).filter(w=>w.length>=3||CONN.includes(w.toLowerCase()));
      while(k.length&&CONN.includes(k[0].toLowerCase()))k.shift();while(k.length&&CONN.includes(k[k.length-1].toLowerCase()))k.pop();return k.join(' ')};
    /* na agenda do hospital, depois do nome vem a palavra "Consulta" e depois o convênio: vira separador */
    rest=rest.replace(/(^|[^A-Za-zÀ-ÿ])cons[uvl][l1iíj][t+]a(?![A-Za-zÀ-ÿ])/gi,'$1 - ');
    after=after.replace(/(^|[^A-Za-zÀ-ÿ])cons[uvl][l1iíj][t+]a(?![A-Za-zÀ-ÿ])/gi,'$1 - ');
    const SEP=/[-–—:;,|]/;
    const before=rest.split(SEP).map(clean).filter(x=>x.length>=3);
    const later=after.replace(/\d+/g,' ').split(SEP).map(clean).filter(x=>x.length>=3);
    let convenio='',convOk=false;
    /* procura o convênio palavra a palavra (1 a 3 palavras seguidas) e tira do trecho onde estava */
    /* começa pelo fim da linha, onde o convênio costuma ficar, para não confundir com o nome */
    const segs=[...before,...later].map(t=>t.split(' '));
    for(let si=segs.length-1;si>=0&&!convOk;si--){const w=segs[si];
      for(let i=0;i<w.length&&!convOk;i++)for(let n=3;n>=1&&!convOk;n--){if(i+n>w.length)continue;const hit=knownConv(w.slice(i,i+n).join(' '));if(hit){convenio=hit;convOk=true;w.splice(i,n);while(w.length&&/^(sa[uú]de|plano|seguros?)$/i.test(w[i]||''))w.splice(i,1)}}}
    const all=segs.map(w=>w.join(' ').trim()).filter(x=>x.length>=3&&!/^(sa[uú]de|plano)$/i.test(x));
    const nome=all.shift()||'';
    if(!convOk&&all.length)convenio=titleCase(all[all.length-1]);
    if(!nome||nome.length<4||NOISE.test(nome))return;
    const pretty=titleCase(nome);
    out.push({horario,nome:pretty,idade,convenio,convOk,tipo,telefone,forte,duvida:!idade||nome.split(' ').length<2});
  });
  return out;
}

$('#btnRead').addEventListener('click',async()=>{
  if(!photoFile||reading)return;
  if(typeof Tesseract==='undefined'){setRead('O leitor de texto não carregou. Confira a internet e recarregue a página.',true);return}
  reading=true;stopFlag=false;$('#btnRead').disabled=true;$('#btnStop').hidden=false;
  setRead('Preparando a foto…');
  try{
    if(!worker){setRead('Carregando o leitor de texto (só demora na primeira vez)…');
      worker=await Tesseract.createWorker('por',1,{logger:m=>{if(m.status==='recognizing text'&&reading&&curTry)setRead(`Lendo a lista (tentativa ${curTry} de 3)… ${Math.round(m.progress*100)}%`)}});}
    /* três jeitos de ler; fica com o que achar mais pacientes completos */
    const tries=[['cinza','6'],['contraste','6'],['cinza','11']];
    let best=[],bestScore=-1;
    for(let i=0;i<tries.length&&!stopFlag;i++){
      curTry=i+1;setRead(`Lendo a lista (tentativa ${curTry} de 3)…`);
      const canvas=await prepImage(photoFile,tries[i][0]);
      await worker.setParameters({tessedit_pageseg_mode:tries[i][1],preserve_interword_spaces:'1'});
      const got=parseLines((await worker.recognize(canvas)).data.text||'');
      const score=got.reduce((n,r)=>n+1+(r.idade?1:0)+(r.forte?2:0)+(r.duvida?0:1),0);
      if(score>bestScore){best=got;bestScore=score}
      if(got.length&&got.every(r=>r.forte&&!r.duvida))break;
    }
    curTry=0;
    if(stopFlag){setRead('Leitura interrompida.');return}
    revRows=best;
    revRows.sort((a,b)=>(a.horario||'99').localeCompare(b.horario||'99'));
    if(!revRows.length){setRead('Não encontrei pacientes com horário nesta foto. Tente outra, mais perto, reta e bem iluminada, ou acrescente à mão.',true);revRows=[];renderReview();$('#review').hidden=false;return}
    setRead(`Encontrei ${revRows.length} pacientes. Confira abaixo.`);
    renderReview();$('#review').hidden=false;
  }catch(e){setRead('Não foi possível ler esta foto. Tente outra imagem.',true)}
  finally{reading=false;$('#btnRead').disabled=!photoFile;$('#btnStop').hidden=true}
});
$('#btnStop').addEventListener('click',()=>{stopFlag=true;setRead('Parando…')});

function renderReview(){
  const tb=$('#revBody');tb.textContent='';
  revRows.forEach((r,i)=>{
    const tr=document.createElement('tr');
    const mkTipo=()=>{const td=document.createElement('td');const sel=document.createElement('select');sel.id=`rev-tipo-${i}`;sel.setAttribute('aria-label','Tipo de consulta');
      [['','—'],...TIPOS.map(t=>[t,t])].forEach(([v,l])=>{const o=document.createElement('option');o.value=v;o.textContent=l;sel.appendChild(o)});
      sel.value=r.tipo||'';sel.addEventListener('change',()=>{r.tipo=sel.value});td.appendChild(sel);return td};
    const mk=(cls,key,ph,mode)=>{const td=document.createElement('td');const inp=document.createElement('input');inp.className=cls;inp.value=r[key];inp.placeholder=ph;inp.id=`rev-${key}-${i}`;if(mode)inp.inputMode=mode;inp.setAttribute('aria-label',ph);
      if(key==='telefone'?false:key==='convenio'?(r.convenio&&r.convOk===false):(!r[key]||(r.duvida&&key==='nome')))inp.classList.add('flag');
      inp.addEventListener('input',()=>{r[key]=inp.value;inp.classList.toggle('flag',key!=='convenio'&&key!=='telefone'&&!inp.value.trim())});td.appendChild(inp);return td};
    const tdx=document.createElement('td');const rm=document.createElement('button');rm.type='button';rm.className='rm';rm.textContent='Remover';rm.addEventListener('click',()=>{revRows.splice(i,1);renderReview()});tdx.appendChild(rm);
    tr.append(mk('t','horario','08:00','numeric'),mk('','nome','Nome do paciente'),mk('a','idade','idade','numeric'),mk('f','telefone','Telefone','tel'),mk('c','convenio','Convênio'),mkTipo(),tdx);
    tb.appendChild(tr);
  });
  $('#replaceWarn').hidden=!rows.length;
}
$('#btnAddRow').addEventListener('click',()=>{revRows.push({horario:'',nome:'',idade:'',convenio:'',convOk:true,tipo:'',telefone:'',duvida:false});renderReview();$('#review').hidden=false;const n=$('#revBody').lastElementChild?.querySelector('input');n&&n.focus()});

$('#btnPublish').addEventListener('click',async()=>{
  const clean=revRows.map(r=>({horario:normTime(r.horario),nome:String(r.nome||'').trim(),idade:normAge(r.idade),convenio:String(r.convenio||'').trim(),tipo:TIPOS.includes(r.tipo)?r.tipo:'',telefone:String(r.telefone||'').replace(/\D/g,'').length>=8?fmtFone(r.telefone):String(r.telefone||'').trim()})).filter(r=>r.nome);
  const ps=$('#pubStatus');
  if(!clean.length){ps.textContent='Não há pacientes para publicar.';ps.className='status err';return}
  const bad=clean.filter(r=>!r.horario).length;
  if(bad){ps.textContent=`${bad} paciente(s) sem horário válido. Use o formato 08:00.`;ps.className='status err';return}
  const btn=$('#btnPublish');btn.disabled=true;ps.className='status';ps.textContent='Publicando…';
  try{
    const old=await db.collection('pacientes').get();
    const batch=db.batch();
    old.forEach(d=>batch.delete(d.ref));
    const stamp=Date.now().toString(36);
    clean.forEach((r,i)=>batch.set(db.collection('pacientes').doc(`${stamp}-${String(i).padStart(3,'0')}`),{horario:r.horario,nome:r.nome,idade:r.idade===''?null:Number(r.idade),convenio:r.convenio||null,tipo:r.tipo||null,telefone:r.telefone||null,chegou:null,liberado:null,chamado:null,faltou:null}));
    batch.set(db.collection('agenda').doc('dia'),{data:$('#dayDate').value||todayISO(),exemplo:false,publicadaEm:new Date().toISOString()});
    await batch.commit();
    ps.textContent='';$('#newPanel').hidden=true;$('#review').hidden=true;revRows=[];photoFile=null;$('#photo').value='';$('#thumb').hidden=true;$('#btnRead').disabled=true;
    setRead('Tire a foto com a folha inteira no quadro, reta e bem iluminada.');filter=null;
    window.scrollTo({top:0,behavior:'smooth'});
  }catch(e){ps.className='status err';const c=(e&&e.code)||'';ps.textContent=c==='permission-denied'?'O banco recusou a gravação. No Firebase, confira se as regras do Firestore foram publicadas. (erro: permission-denied)':(c==='not-found'||c==='failed-precondition')?'O banco de dados ainda não foi criado no Firebase. Crie o Firestore e tente de novo. (erro: '+c+')':'Não foi possível publicar. Confira a internet e tente de novo.'+(c?' (erro: '+c+')':'')}
  finally{btn.disabled=false}
});

/* ---------- acrescentar paciente avulso ---------- */
$('#btnAdd').addEventListener('click',()=>{const p=$('#addPanel');p.hidden=false;$('#newPanel').hidden=true;p.scrollIntoView({block:'start',behavior:'smooth'});setTimeout(()=>$('#adHora').focus(),300)});
$('#btnAddClose').addEventListener('click',()=>{$('#addPanel').hidden=true});
$('#addForm').addEventListener('submit',async e=>{
  e.preventDefault();
  const st=$('#addStatus'),hora=normTime($('#adHora').value),nome=$('#adNome').value.trim().replace(/\s+/g,' ');
  $('#adHora').classList.toggle('flag',!hora);$('#adNome').classList.toggle('flag',!nome);
  if(!hora||!nome){st.className='status err';st.textContent=!hora?'Informe o horário (ex.: 09:30).':'Informe o nome do paciente.';return}
  const idade=normAge($('#adIdade').value),fone=$('#adFone').value.trim(),conv=$('#adConv').value.trim(),tipo=$('#adTipo').value;
  const btn=$('#btnAddSave');btn.disabled=true;st.className='status';st.textContent='Salvando…';
  try{
    await db.collection('pacientes').doc(`${Date.now().toString(36)}-m`).set({horario:hora,nome,idade:idade===''?null:Number(idade),convenio:conv||null,tipo:TIPOS.includes(tipo)?tipo:null,telefone:fone?(fone.replace(/\D/g,'').length>=8?fmtFone(fone):fone):null,chegou:null,liberado:null,chamado:null,faltou:null,manual:true});
    if(!meta.data)await db.collection('agenda').doc('dia').set({data:todayISO(),exemplo:false,publicadaEm:new Date().toISOString()},{merge:true});
    $('#addForm').reset();st.textContent=`Pronto: ${nome} entrou na agenda às ${hora}.`;filter=null;render();
  }catch(err){st.className='status err';st.textContent='Não foi possível salvar. Confira a internet e tente de novo.'+((err&&err.code)?' (erro: '+err.code+')':'')}
  finally{btn.disabled=false}
});

setInterval(()=>{if(rows.length&&!armed)render()},30000);
boot();
})();
