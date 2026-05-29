const STORAGE_KEY='leorneautomacao_v094';
const DEFAULT_DEBOUNCE=1500;
const RETRY_INTERVAL_MS=30000;
const FETCH_TIMEOUT_MS=12000;
const CONFIG_PASSWORD='975321';
const SESSION_START_KEY='leorneautomacao_v097_session_started';

const els={
  tabs:document.querySelectorAll('.tab'),
  panels:{
    contador:document.getElementById('tab-contador'),
    historico:document.getElementById('tab-historico'),
    configuracoes:document.getElementById('tab-configuracoes')
  },
  produtoInput:document.getElementById('produtoInput'),
  contadorValor:document.getElementById('contadorValor'),
  ultimoClique:document.getElementById('ultimoClique'),
  resumoCargas:document.getElementById('resumoCargas'),
  resumoGarrafoes:document.getElementById('resumoGarrafoes'),
  historicoLista:document.getElementById('historicoLista'),
  botToken:document.getElementById('botToken'),
  chatId:document.getElementById('chatId'),
  companyNameInput:document.getElementById('companyNameInput'),
  productNameInput:document.getElementById('productNameInput'),
  debounceInput:document.getElementById('debounceInput'),
  debounceInfo:document.getElementById('debounceInfo'),
  btnSalvarConfig:document.getElementById('btnSalvarConfig'),
  btnExportarConfig:document.getElementById('btnExportarConfig'),
  btnImportarConfig:document.getElementById('btnImportarConfig'),
  importConfigInput:document.getElementById('importConfigInput'),
  btnFinalizar:document.getElementById('btnFinalizar'),
  btnFecharDia:document.getElementById('btnFecharDia'),
  btnFecharDiaRapido:document.getElementById('btnFecharDiaRapido'),
  counterCard:document.getElementById('counterCard'),
  queueNotice:document.getElementById('queueNotice'),
  queueCount:document.getElementById('queueCount'),
  statusBadge:document.getElementById('statusBadge'),
  btnInstalarApp:document.getElementById('btnInstalarApp'),
  installMessage:document.getElementById('installMessage')
};

let syncInProgress=false;
let retryTimer=null;
let configUnlocked=false;
let sessionStartLogged=false;
let deferredPrompt=null;

let state={
  contador:0,
  lastHitTs:0,
  lastHitLabel:'--:--:--',
  totalCargas:0,
  totalGarrafoes:0,
  historico:[],
  telegramToken:'',
  telegramChatId:'',
  companyName:'',
  productName:'Garrafão 20L',
  debounceMs:DEFAULT_DEBOUNCE,
  messageQueue:[]
};

function loadState(){
  try{
    const raw=localStorage.getItem(STORAGE_KEY);
    if(!raw)return;
    const parsed=JSON.parse(raw);
    state={...state,...parsed};
  }catch(_){}
  state.debounceMs=sanitizeDebounce(state.debounceMs);
  if(!Array.isArray(state.messageQueue))state.messageQueue=[];
  if(!state.productName)state.productName='Garrafão 20L';
  if(!state.companyName)state.companyName='';
}

function saveState(){
  localStorage.setItem(STORAGE_KEY,JSON.stringify(state));
}

function sanitizeDebounce(value){
  const n=Number(value);
  if(!Number.isFinite(n))return DEFAULT_DEBOUNCE;
  return Math.max(100,Math.round(n));
}

function render(){
  els.contadorValor.textContent=String(state.contador);
  els.ultimoClique.textContent=state.lastHitLabel||'--:--:--';
  els.resumoCargas.textContent=String(state.totalCargas);
  els.resumoGarrafoes.textContent=String(state.totalGarrafoes);
  els.botToken.value=state.telegramToken||'';
  els.chatId.value=state.telegramChatId||'';
  els.companyNameInput.value=state.companyName||'';
  els.productNameInput.value=state.productName||'Garrafão 20L';
  els.produtoInput.value=state.productName||'Garrafão 20L';
  els.debounceInput.value=String(state.debounceMs);
  els.debounceInfo.textContent=`${state.debounceMs} ms`;
  els.queueCount.textContent=String(state.messageQueue.length);
  renderHistorico();
  renderConnectionStatus();
  renderInstallButton();
}

function renderHistorico(){
  if(!state.historico.length){
    els.historicoLista.className='history-list empty';
    els.historicoLista.textContent='Nenhuma carga finalizada ainda.';
    return;
  }
  els.historicoLista.className='history-list';
  els.historicoLista.innerHTML=state.historico.slice().reverse().map(item=>`
    <div class="history-item">
      <div class="history-main">
        <div class="history-product">${escapeHtml(item.produto)}</div>
        <div class="history-time">${escapeHtml(item.hora)} • ${escapeHtml(item.data)}</div>
      </div>
      <div class="history-qty">${item.qtd}</div>
    </div>
  `).join('');
}

function renderConnectionStatus(){
  const hasPending=state.messageQueue.length>0;
  const online=navigator.onLine!==false;
  els.queueNotice.classList.toggle('hidden',!(hasPending||!online));
  if(hasPending){
    els.queueNotice.textContent='Aguardando conexão para enviar mensagens pendentes...';
  }else if(!online){
    els.queueNotice.textContent='Sem conexão no momento.';
  }
  if(online){
    els.statusBadge.textContent='Online';
    els.statusBadge.classList.add('online');
    els.statusBadge.classList.remove('offline');
  }else{
    els.statusBadge.textContent='Offline';
    els.statusBadge.classList.add('offline');
    els.statusBadge.classList.remove('online');
  }
}

function renderInstallButton(){
  if(deferredPrompt){
    els.btnInstalarApp.classList.remove('hidden');
    els.installMessage.classList.add('hidden');
  }else if(navigator.standalone===true){
    els.btnInstalarApp.classList.add('hidden');
    els.installMessage.classList.add('hidden');
  }else{
    els.btnInstalarApp.classList.add('hidden');
    els.installMessage.classList.add('hidden');
  }
}

function blinkQueueSuccess(){
  els.queueCount.classList.add('ok');
  setTimeout(()=>els.queueCount.classList.remove('ok'),2000);
}

function escapeHtml(v){
  return String(v)
    .replaceAll('&','&amp;')
    .replaceAll('<','&lt;')
    .replaceAll('>','&gt;')
    .replaceAll('"','&quot;')
    .replaceAll("'",'&#39;');
}

function requestConfigAccess(){
  if(configUnlocked)return true;
  const code=prompt('');
  if(code!==CONFIG_PASSWORD){
    setActiveTab('contador');
    return false;
  }
  configUnlocked=true;
  return true;
}

function setActiveTab(name){
  if(name==='configuracoes'&&!requestConfigAccess())return;
  els.tabs.forEach(tab=>{
    const active=tab.dataset.tab===name;
    tab.classList.toggle('active',active);
  });
  Object.entries(els.panels).forEach(([key,panel])=>{
    panel.classList.toggle('active',key===name);
  });
}

function formatTime(d=new Date()){
  return d.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit',second:'2-digit'});
}

function formatTimeShort(d=new Date()){
  return d.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
}

function formatDate(d=new Date()){
  return d.toLocaleDateString('pt-BR');
}

function playBeep(){
  try{
    const AudioCtx=window.AudioContext||window.webkitAudioContext;
    if(!AudioCtx)return;
    const ctx=new AudioCtx();
    const osc=ctx.createOscillator();
    const gain=ctx.createGain();
    osc.type='sine';
    osc.frequency.value=800;
    gain.gain.value=0.07;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    setTimeout(()=>{
      osc.stop();
      if(typeof ctx.close==='function')ctx.close();
    },90);
  }catch(_){}
}

function pulseCounter(){
  els.counterCard.classList.remove('pulse-hit');
  void els.counterCard.offsetWidth;
  els.counterCard.classList.add('pulse-hit');
}

function scheduleRetryLoop(){
  if(retryTimer)return;
  retryTimer=setInterval(()=>{
    if(state.messageQueue.length)processQueue();
  },RETRY_INTERVAL_MS);
}

function enqueueTelegramMessage(message){
  state.messageQueue.push({
    id:`msg_${Date.now()}_${Math.random().toString(36).slice(2,8)}`,
    text:message,
    createdAt:new Date().toISOString(),
    status:'pending'
  });
  saveState();
  render();
  scheduleRetryLoop();
}

async function validatedTelegramSend(message){
  const token=(state.telegramToken||'').trim();
  const chatId=(state.telegramChatId||'').trim();
  if(!token||!chatId)return false;
  if(navigator.onLine===false)return false;

  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),FETCH_TIMEOUT_MS);

  try{
    const res=await fetch(`https://api.telegram.org/bot${token}/sendMessage`,{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({chat_id:chatId,text:message}),
      signal:controller.signal
    });
    clearTimeout(timeout);
    if(!res||res.status!==200)return false;
    let data=null;
    try{
      data=await res.json();
    }catch(_){
      return false;
    }
    return !!(data&&data.ok===true);
  }catch(_){
    clearTimeout(timeout);
    return false;
  }
}

async function processQueue(){
  if(syncInProgress)return;
  if(!state.messageQueue.length)return;
  if(navigator.onLine===false){
    renderConnectionStatus();
    return;
  }
  const token=(state.telegramToken||'').trim();
  const chatId=(state.telegramChatId||'').trim();
  if(!token||!chatId){
    renderConnectionStatus();
    return;
  }

  syncInProgress=true;
  let sentAny=false;
  try{
    while(state.messageQueue.length&&navigator.onLine!==false){
      const item=state.messageQueue[0];
      const ok=await validatedTelegramSend(item.text);
      if(!ok)break;
      state.messageQueue.shift();
      sentAny=true;
      saveState();
      render();
    }
  }finally{
    syncInProgress=false;
    if(sentAny)blinkQueueSuccess();
    renderConnectionStatus();
  }
}

async function sendOrQueueTelegramMessage(message){
  const token=(state.telegramToken||'').trim();
  const chatId=(state.telegramChatId||'').trim();
  if(!token||!chatId){
    return {mode:'error'};
  }
  const ok=await validatedTelegramSend(message);
  if(ok)return {mode:'sent'};
  enqueueTelegramMessage(message);
  return {mode:'queued'};
}

function triggerSessionStartAudit(){
  if(sessionStartLogged)return;
  sessionStartLogged=true;

  if(sessionStorage.getItem(SESSION_START_KEY)==='1')return;

  const empresa=(state.companyName||'').trim();
  const hora=formatTimeShort(new Date());
  const mensagem=empresa
    ?`🏁 ${empresa}: Sistema INICIADO na linha de produção às ${hora}`
    :`🏁 Sistema INICIADO na linha de produção às ${hora}`;

  sendOrQueueTelegramMessage(mensagem).then(()=>processQueue());
  sessionStorage.setItem(SESSION_START_KEY,'1');
}

function registrarCliqueSensor(){
  triggerSessionStartAudit();

  const now=Date.now();
  if(now-state.lastHitTs<state.debounceMs)return;

  state.lastHitTs=now;
  state.contador+=1;
  state.lastHitLabel=formatTime(new Date(now));

  playBeep();
  pulseCounter();
  saveState();
  render();
}

async function finalizarCarga(){
  triggerSessionStartAudit();

  if(state.contador<=0){
    alert('Não há contagem para finalizar.');
    return;
  }

  const empresa=(state.companyName||'').trim();
  const produto=(state.productName||'Garrafão 20L').trim()||'Garrafão 20L';
  const agora=new Date();
  const qtd=state.contador;
  const hora=formatTimeShort(agora);
  
  const mensagem=empresa
    ?`🚀 ${empresa} - CARGA FINALIZADA | ${qtd} unidades de ${produto} | Hora: ${hora}`
    :`🚀 CARGA FINALIZADA | ${qtd} unidades de ${produto} | Hora: ${hora}`;

  const result=await sendOrQueueTelegramMessage(mensagem);
  if(result.mode==='error'){
    alert('Configure o Bot Token e o Chat ID na aba Configurações.');
    return;
  }

  state.totalCargas+=1;
  state.totalGarrafoes+=qtd;
  state.historico.push({produto,qtd,hora,data:formatDate(agora)});
  state.contador=0;
  state.lastHitLabel=formatTime(agora);

  saveState();
  render();
  setActiveTab('contador');

  if(result.mode==='queued'){
    alert('Sem confirmação do Telegram. A carga ficou pendente na fila.');
  }
  processQueue();
}

async function fecharDiaGeral(){
  triggerSessionStartAudit();

  const empresa=(state.companyName||'').trim();
  const produto=(state.productName||'Garrafão 20L').trim()||'Garrafão 20L';
  const totalCargas=state.totalCargas;
  const totalGarrafoes=state.totalGarrafoes;
  const data=formatDate();
  
  const mensagem=empresa
    ?`📊 ${empresa} - FECHAMENTO GERAL DO DIA | Data: ${data} | Produto: ${produto} | Total de Cargas: ${totalCargas} | Produção Total: ${totalGarrafoes} 🚀`
    :`📊 FECHAMENTO GERAL DO DIA | Data: ${data} | Produto: ${produto} | Total de Cargas: ${totalCargas} | Produção Total: ${totalGarrafoes} 🚀`;

  const result=await sendOrQueueTelegramMessage(mensagem);
  if(result.mode==='error'){
    alert('Configure o Bot Token e o Chat ID na aba Configurações.');
    return;
  }

  state.contador=0;
  state.lastHitLabel='--:--:--';
  state.totalCargas=0;
  state.totalGarrafoes=0;
  state.historico=[];

  saveState();
  render();
  setActiveTab('contador');

  if(result.mode==='queued'){
    alert('Sem confirmação do Telegram. O fechamento ficou pendente na fila.');
  }else{
    alert('Fechamento geral enviado e resumo do dia reiniciado.');
  }
  processQueue();
}

function salvarConfiguracoes(){
  state.telegramToken=els.botToken.value.trim();
  state.telegramChatId=els.chatId.value.trim();
  state.companyName=(els.companyNameInput.value||'').trim();
  state.productName=(els.productNameInput.value||'Garrafão 20L').trim()||'Garrafão 20L';
  state.debounceMs=sanitizeDebounce(els.debounceInput.value);

  saveState();
  render();
  processQueue();
  alert('Configurações salvas.');
}

function exportarConfiguracoes(){
  const payload={
    telegramToken:state.telegramToken||'',
    telegramChatId:state.telegramChatId||'',
    companyName:state.companyName||'',
    productName:state.productName||'Garrafão 20L',
    debounceMs:state.debounceMs||DEFAULT_DEBOUNCE
  };
  const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url;
  a.download='leorneautomacao-config.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),500);
}

function importarConfiguracoesArquivo(file){
  const reader=new FileReader();
  reader.onload=()=>{
    try{
      const parsed=JSON.parse(String(reader.result||'{}'));
      state.telegramToken=String(parsed.telegramToken||'');
      state.telegramChatId=String(parsed.telegramChatId||'');
      state.companyName=String(parsed.companyName||'');
      state.productName=String(parsed.productName||'Garrafão 20L')||'Garrafão 20L';
      state.debounceMs=sanitizeDebounce(parsed.debounceMs);
      saveState();
      render();
      processQueue();
      alert('Configurações importadas.');
    }catch(_){
      alert('Arquivo JSON inválido.');
    }
  };
  reader.readAsText(file);
}

function sendInterruptionAlert(){
  const empresa=(state.companyName||'').trim();
  const hora=formatTimeShort(new Date());
  
  const mensagem=empresa
    ?`⚠️ ALERTA: O sistema ${empresa} foi FECHADO ou INTERROMPIDO às ${hora}! Verifique a linha de produção.`
    :`⚠️ ALERTA: O sistema foi FECHADO ou INTERROMPIDO às ${hora}! Verifique a linha de produção.`;

  enqueueTelegramMessage(mensagem);

  const token=(state.telegramToken||'').trim();
  const chatId=(state.telegramChatId||'').trim();
  if(!token||!chatId)return;

  try{
    if(navigator.sendBeacon){
      const blob=new Blob([JSON.stringify({chat_id:chatId,text:mensagem})],{type:'application/json'});
      navigator.sendBeacon(`https://api.telegram.org/bot${token}/sendMessage`,blob);
    }else{
      fetch(`https://api.telegram.org/bot${token}/sendMessage`,{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({chat_id:chatId,text:mensagem}),
        keepalive:true
      }).catch(()=>{});
    }
  }catch(_){}
}

function handleInstallClick(){
  if(!deferredPrompt)return;
  deferredPrompt.prompt();
  deferredPrompt.userChoice.then(choiceResult=>{
    if(choiceResult.outcome==='accepted'){
      els.installMessage.textContent='✓ Aplicativo instalado com sucesso!';
      els.installMessage.classList.remove('hidden');
      setTimeout(()=>{
        els.installMessage.classList.add('hidden');
      },3000);
    }
    deferredPrompt=null;
    render();
  });
}

function bindEvents(){
  els.tabs.forEach(tab=>{
    tab.addEventListener('click',()=>setActiveTab(tab.dataset.tab));
  });

  document.addEventListener('contextmenu',event=>{
    const clickedInteractive=event.target.closest('button, input, textarea, select, a, label');
    if(clickedInteractive)return;
    event.preventDefault();
    registrarCliqueSensor();
  },{passive:false});

  document.addEventListener('pointerdown',()=>triggerSessionStartAudit(),{once:true});

  els.btnSalvarConfig.addEventListener('click',salvarConfiguracoes);
  els.btnExportarConfig.addEventListener('click',exportarConfiguracoes);
  els.btnImportarConfig.addEventListener('click',()=>els.importConfigInput.click());
  els.importConfigInput.addEventListener('change',event=>{
    const file=event.target.files&&event.target.files[0];
    if(file)importarConfiguracoesArquivo(file);
    event.target.value='';
  });
  els.btnFinalizar.addEventListener('click',finalizarCarga);
  els.btnFecharDia.addEventListener('click',fecharDiaGeral);
  els.btnFecharDiaRapido.addEventListener('click',fecharDiaGeral);
  els.btnInstalarApp.addEventListener('click',handleInstallClick);

  window.addEventListener('beforeinstallprompt',event=>{
    event.preventDefault();
    deferredPrompt=event;
    render();
  });

  window.addEventListener('appinstalled',()=>{
    deferredPrompt=null;
    render();
  });

  window.addEventListener('beforeunload',()=>{
    saveState();
    sendInterruptionAlert();
  });

  window.addEventListener('online',()=>{
    renderConnectionStatus();
    processQueue();
  });
  window.addEventListener('offline',()=>{
    renderConnectionStatus();
  });
}

function registerSW(){
  if('serviceWorker' in navigator){
    navigator.serviceWorker.register('sw.js').catch(()=>{});
  }
}

loadState();
bindEvents();
render();
registerSW();
scheduleRetryLoop();
processQueue();
