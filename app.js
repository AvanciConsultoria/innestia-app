const productionOrigin = 'https://innestia-database.onrender.com';
const stagingOrigin = 'https://innestia-os-staging.onrender.com';
const demoOrigin = 'https://avanciconsultoria.github.io';

function resolveEnvironment(page) {
  if (page.origin === productionOrigin) return { api: page.origin, demo: false, label: 'Área de trabalho' };
  if (page.origin === stagingOrigin) return { api: page.origin, demo: true, label: 'Homologação' };
  if (page.origin === demoOrigin && /^\/innestia-app(?:\/|$)/.test(page.pathname)) {
    return { api: stagingOrigin, demo: true, label: 'Demonstração' };
  }
  if (page.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(page.hostname)) {
    return { api: page.origin, demo: true, label: 'Teste local' };
  }
  return { api: null, demo: false, label: 'Ambiente não configurado' };
}

const environment = resolveEnvironment(location);
const API = environment.api;
const requestSecurity = API === location.origin
  ? { mode: 'same-origin', credentials: 'same-origin', redirect: 'error' }
  : { mode: 'cors', credentials: 'omit', redirect: 'error' };
const hashParams = new URLSearchParams(location.hash.slice(1));
const inviteParams = hashParams.has('invite') ? hashParams : new URLSearchParams(location.search);
const allowedEmail = email => !environment.demo || /^[^@\s]+@example\.(invalid|test|com)$/i.test(String(email ?? '').trim());
const demoEmailError = 'Use somente e-mail e senha fictícios neste ambiente de teste.';
const state = { token: sessionStorage.getItem('innestia_token') || '', user: null, workspaces: [], workspace: null, projects: [], tasks: [], view: hashParams.has('invite') ? 'dashboard' : location.hash.slice(1) || 'dashboard', inviteToken: inviteParams.get('invite') || '', inviteEmail: inviteParams.get('email') || '' };
if (inviteParams.has('invite')) history.replaceState({}, document.title, location.pathname + (hashParams.has('invite') ? '' : location.hash));
const $ = (s) => document.querySelector(s);
const esc = (v='') => String(v).replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
function message(text='', kind=''){ const el=$('#global-message'); el.className=kind; el.textContent=text; }
async function api(path, options={}) { if(!API) throw new Error('Acesse a aplicação por um endereço autorizado.'); const headers={'Content-Type':'application/json',...(options.headers||{})}; if(state.token) headers.Authorization=`Bearer ${state.token}`; const response=await fetch(API+path,{...options,...requestSecurity,headers,...((options.method||"GET").toUpperCase()==="GET"?{cache:"no-store"}:{})}); if(response.status===401){ state.token=''; sessionStorage.removeItem('innestia_token'); showLogin(); throw new Error('Sessão expirada. Entre novamente.'); } const body=response.status===204?null:await response.json().catch(()=>null); if(!response.ok){ const error=new Error(body?.detail || `Erro ${response.status}`); error.status=response.status; throw error; } return body; }
function showLogin(){ clearInviteLink(); state.inviteToken=''; state.inviteEmail=''; $('#login-panel').hidden=false; $('#request-panel').hidden=true; $('#accept-panel').hidden=true; $('#workspace-panel').hidden=true; $('#logout').hidden=true; $('#invite-user').hidden=true; $('#workspace-select').disabled=true; $('#context').textContent='Acompanhe projetos, prioridades e próximos passos.'; }
function showWorkspace(){ $('#login-panel').hidden=true; $('#request-panel').hidden=true; $('#accept-panel').hidden=true; $('#workspace-panel').hidden=false; $('#logout').hidden=false; $('#invite-user').hidden=false; $('#workspace-select').disabled=false; }
function showRequest(){ if(!state.token){ showLogin(); message('Entre com uma sessão autorizada para solicitar um convite.','error'); return; } $('#login-panel').hidden=true; $('#request-panel').hidden=false; $('#accept-panel').hidden=true; $('#workspace-panel').hidden=true; $('#request-form').reset(); clearInviteLink(); const select=$('#invite-workspace'); select.innerHTML=state.workspaces.map(w=>`<option value="${esc(w.id)}" ${state.workspace?.id===w.id?'selected':''}>${esc(w.name)}</option>`).join(''); select.disabled=state.workspaces.length===0; if(!state.workspaces.length) message('Nenhum workspace disponível para emitir convite.','error'); }
function showAccept(){ $('#login-panel').hidden=true; $('#request-panel').hidden=true; $('#accept-panel').hidden=false; $('#workspace-panel').hidden=true; $('#accept-email').value=state.inviteEmail; }
function inviteError(error, operation='accept'){ if(operation==='accept' && error.status===400) return 'Este convite é inválido, expirou ou já foi utilizado. Solicite um novo convite.'; if(operation==='accept' && error.status===409) return 'Já existe uma conta com este email. Use outro convite.'; if(operation==='request' && error.status===401) return 'Entre com uma sessão autorizada para solicitar um convite.'; if(operation==='request' && error.status===409) return 'Já existe uma conta com este email.'; if(error.status===429) return 'Muitas solicitações. Aguarde 60 segundos e tente novamente.'; if(error.status===422) return 'Confira os dados informados e tente novamente.'; return error.message || 'Não foi possível concluir a solicitação.'; }
function clearInviteLink() {
  $('#invite-result').hidden = true;
  $('#invite-link').value = '';
  $('#invite-expiry').textContent = '';
}

function showInviteLink(invite) {
  if (typeof invite?.token !== 'string' || !invite.token) throw new Error('O servidor não devolveu um link de convite.');
  const url = new URL(location.pathname, location.origin);
  url.hash = new URLSearchParams({ invite: invite.token }).toString();
  $('#invite-link').value = url.href;
  const deadline = Date.parse(invite.expires_at);
  $('#invite-expiry').textContent = Number.isFinite(deadline)
    ? 'Expira em ' + new Intl.DateTimeFormat('pt-BR', {
        dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo'
      }).format(deadline) + ' (Brasília).'
    : 'Prazo não informado pelo servidor.';
  $('#invite-result').hidden = false;
}

async function requestInvite(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type=submit]');
  const formData = new FormData(form);
  const email = String(formData.get('email') ?? '').trim();
  const workspace_id = formData.get('workspace_id');
  if (!API) { message('Acesse a aplicação por um endereço autorizado.', 'error'); return; }
  if (!allowedEmail(email)) { message(demoEmailError, 'error'); return; }
  if (!workspace_id) { message('Selecione um espaço de trabalho para emitir o convite.', 'error'); return; }
  clearInviteLink();
  button.disabled = true;
  form.setAttribute('aria-busy', 'true');
  message('Gerando convite…');
  try {
    const invitation = await api('/auth/invites', { method: 'POST', body: JSON.stringify({ email, workspace_id }) });
    showInviteLink(invitation);
    form.reset();
    message('Convite gerado. Nenhum e-mail foi enviado.', 'success');
  } catch (e) { message(inviteError(e, 'request'), 'error'); }
  finally { button.disabled = false; form.removeAttribute('aria-busy'); }
}
async function acceptInvite(event){ event.preventDefault(); const form=event.currentTarget; const button=form.querySelector('button[type=submit]'); const data=Object.fromEntries(new FormData(form)); if(!API){message('Acesse a aplicação por um endereço autorizado.','error');return;} if(!allowedEmail(data.email)){message(demoEmailError,'error');return;} if(data.password!==data.confirmPassword){ message('As senhas não coincidem.','error'); return; } if(!state.inviteToken){ message('Link de convite ausente ou inválido. Solicite um novo link.','error'); return; } button.disabled=true; form.setAttribute('aria-busy','true'); message('Definindo senha…'); try{ const auth=await api('/auth/invites/accept',{method:'POST',body:JSON.stringify({token:state.inviteToken,email:data.email,password:data.password})}); state.inviteToken=''; state.inviteEmail=''; state.token=auth.access_token; sessionStorage.setItem('innestia_token',state.token); state.user=await api('/auth/me'); state.workspaces=await api('/workspaces'); if(!state.workspaces.length) throw new Error('Usuário autenticado sem workspace.'); state.workspace=state.workspaces[0]; $('#workspace-select').innerHTML=state.workspaces.map(w=>`<option value="${w.id}">${esc(w.name)}</option>`).join(''); showWorkspace(); await loadWorkspace(); message('Senha definida e acesso liberado.','success'); }catch(e){ message(inviteError(e,'accept'),'error'); }finally{ button.disabled=false; form.removeAttribute('aria-busy'); } }

function setLoading(v){ $('#loading').hidden=!v; }
function statusBadge(task){ const status=task.status||'todo'; const label={todo:'A fazer',in_progress:'Em andamento',done:'Concluída',blocked:'Bloqueada',canceled:'Cancelada',cancelled:'Cancelada'}[status]||status; return `<span class="badge ${status==='done'?'done':''}">${esc(label)}</span>`; }
function priorityBadge(p){ return `<span class="badge ${p==='urgent'||p==='high'?'high':p==='medium'?'medium':''}">${esc({urgent:'Urgente',high:'Alta',medium:'Média',low:'Baixa'}[p]||p||'Média')}</span>`; }
function empty(text){ return `<div class="empty">${esc(text)}</div>`; }
const isCanceledTask = task => task.status === 'canceled' || task.status === 'cancelled';
const isActiveTask = task => task.status !== 'done' && !isCanceledTask(task);
const priorityRank = priority => priority === 'urgent' ? 0 : priority === 'high' ? 1 : priority === 'low' ? 3 : 2;
const dueTime = task => {
  const time = task.due_at ? Date.parse(task.due_at) : NaN;
  return Number.isFinite(time) ? time : Infinity;
};
function compareNextSteps(a, b) {
  const left = dueTime(a), right = dueTime(b);
  if (left !== right) return left < right ? -1 : 1;
  return priorityRank(a.priority) - priorityRank(b.priority);
}
function renderDashboard(){ const done=state.tasks.filter(t=>t.status==='done').length, currentTasks=state.tasks.filter(isActiveTask), active=currentTasks.length, elevated=currentTasks.filter(t=>t.priority==='urgent'||t.priority==='high').length; $('#dashboard-view').innerHTML=`<div class="panel" style="padding:16px"><strong>Resumo do espaço de trabalho</strong><p class="muted"> ${esc(state.workspace?.name||'—')} · ${state.projects.length} projetos · ${state.tasks.length} tarefas</p></div><div class="grid"><div class="card kpi"><small>Projetos</small><strong>${state.projects.length}</strong><span class="muted">no workspace atual</span></div><div class="card kpi"><small>Tarefas ativas</small><strong>${active}</strong><span class="muted">a fazer, em andamento ou bloqueadas</span></div><div class="card kpi"><small>Concluídas</small><strong>${done}</strong><span class="muted">no espaço atual</span></div><div class="card kpi"><small>Prioridade alta ou urgente</small><strong>${elevated}</strong><span class="muted">próxima atenção</span></div></div><div class="split"><section class="card"><div class="section-head"><h2>Prioridades</h2><button class="button ghost" data-go="priorities">Ver todas</button></div>${renderPriorityList(3)}</section><section class="card"><div class="section-head"><h2>Próximos passos</h2><button class="button ghost" data-go="next-steps">Abrir lista</button></div>${renderNextSteps(4)}</section></div>`; }
function sortedActivePriorities() {
  return state.tasks.filter(isActiveTask).sort((a, b) => priorityRank(a.priority) - priorityRank(b.priority));
}
function renderPriorityList(limit=99){ const items=sortedActivePriorities().slice(0,limit); return items.length?`<div class="list">${items.map(t=>`<div class="list-item"><div><h3>${esc(t.title)}</h3><p>${esc(t.description||'Sem descrição')}</p></div>${priorityBadge(t.priority)}</div>`).join('')}</div>`:empty('Nenhuma prioridade pendente.'); }
function renderNextSteps(limit=99){ const items=state.tasks.filter(isActiveTask).sort(compareNextSteps).slice(0,limit); return items.length?`<div class="list">${items.map(t=>`<div class="list-item"><div><h3>${esc(t.title)}</h3><p>${esc(Number.isFinite(dueTime(t))?`Prazo: ${new Date(t.due_at).toLocaleDateString('pt-BR')}`:'Sem prazo')}</p></div>${statusBadge(t)}</div>`).join('')}</div>`:empty('Tudo em dia por enquanto.'); }
function renderProjects(){ $('#projects-view').innerHTML=`<div class="toolbar"><div><p class="eyebrow">Workspace atual</p><h2>Projetos</h2></div><button class="button primary" id="new-project">Novo projeto</button></div>${state.projects.length?`<div class="grid">${state.projects.map(p=>`<article class="card"><h3>${esc(p.name)}</h3><p class="muted">${esc(p.description||'Sem descrição')}</p><button class="button ghost project-tasks" data-project="${p.id}">Ver tarefas</button></article>`).join('')}</div>`:empty('Nenhum projeto criado neste workspace.')}`; $('#new-project').onclick=()=>$('#project-dialog').showModal(); document.querySelectorAll('.project-tasks').forEach(b=>b.onclick=()=>{state.view='tasks';location.hash='tasks';render();}); }
function renderTasks(){ $('#tasks-view').innerHTML=`<div class="toolbar"><div><p class="eyebrow">Execução semanal</p><h2>Tarefas</h2></div><span class="muted">Alterações são salvas no espaço de trabalho</span></div>${state.tasks.length?`<div class="card"><div class="list">${state.tasks.map(t=>`<div class="list-item"><div><h3>${esc(t.title)}</h3><p>${esc(t.description||'Sem descrição')} · ${priorityBadge(t.priority)}</p></div>${isCanceledTask(t)?statusBadge(t):`<select class="task-status" data-task="${t.id}" aria-label="Status de ${esc(t.title)}"><option value="todo" ${t.status==='todo'?'selected':''}>A fazer</option><option value="in_progress" ${t.status==='in_progress'?'selected':''}>Em andamento</option><option value="blocked" ${t.status==='blocked'?'selected':''}>Bloqueada</option><option value="done" ${t.status==='done'?'selected':''}>Concluída</option></select>`}</div>`).join('')}</div></div>`:empty('Nenhuma tarefa encontrada.')}`; document.querySelectorAll('.task-status').forEach(s=>s.onchange=()=>updateTask(s.dataset.task,{status:s.value})); }
function render(){ ['dashboard','projects','tasks','priorities','next-steps'].forEach(v=>{ $(`#${v}-view`).hidden=state.view!==v; }); $('#page-title').textContent={dashboard:'Visão geral',projects:'Projetos',tasks:'Tarefas',priorities:'Prioridades','next-steps':'Próximos passos'}[state.view]||'Visão geral'; document.querySelectorAll('#nav button').forEach(b=>b.setAttribute('aria-current',b.dataset.view===state.view?'page':'false')); if(state.view==='dashboard')renderDashboard(); if(state.view==='projects')renderProjects(); if(state.view==='tasks')renderTasks(); if(state.view==='priorities')$('#priorities-view').innerHTML=`<div class="section-head"><div><p class="eyebrow">Atenção executiva</p><h2>Prioridades</h2></div></div><div class="grid">${sortedActivePriorities().map(t=>`<article class="card priority-card"><div>${priorityBadge(t.priority)} ${statusBadge(t)}</div><h3>${esc(t.title)}</h3><p class="muted">${esc(t.description||'Sem descrição')}</p></article>`).join('')||empty('Nenhuma prioridade pendente.')}</div>`; if(state.view==='next-steps')$('#next-steps-view').innerHTML=`<div class="section-head"><div><p class="eyebrow">Ação recomendada</p><h2>Próximos passos</h2></div></div><div class="card">${renderNextSteps()}</div>`; }
async function loadWorkspace(){ if(!state.workspace)return; setLoading(true); message(''); try{ const projects=await api('/workspaces/'+state.workspace.id+'/projects'); const tasks=[]; for(const project of projects){ const projectTasks=await api('/projects/'+project.id+'/tasks'); tasks.push(...projectTasks); } state.projects=projects; state.tasks=tasks; $('#context').textContent=state.workspace.name+' · projetos, tarefas e prioridades'; render(); }catch(e){ message(e.message,'error'); throw e; }finally{setLoading(false);} }
async function updateTask(id,payload){ try{ const updated=await api("/tasks/"+id,{method:"PUT",body:JSON.stringify(payload)}); state.tasks=state.tasks.map(task=>String(task.id)===String(id)?{...task,...payload,...(updated&&typeof updated==="object"?updated:{})}:task); render(); message("Tarefa atualizada.","success"); }catch(e){message(e.message,"error");} }
async function login(event){ event.preventDefault(); const data=Object.fromEntries(new FormData(event.currentTarget)); if(!API){message('Acesse a aplicação por um endereço autorizado.','error');return;} if(!allowedEmail(data.email)){message(demoEmailError,'error');return;} message('Conectando…'); try{ const auth=await api('/auth/login',{method:'POST',body:JSON.stringify(data)}); state.token=auth.access_token; sessionStorage.setItem('innestia_token',state.token); state.user=await api('/auth/me'); state.workspaces=await api('/workspaces'); if(!state.workspaces.length)throw new Error('Usuário autenticado sem workspace.'); state.workspace=state.workspaces[0]; $('#workspace-select').innerHTML=state.workspaces.map(w=>`<option value="${w.id}">${esc(w.name)}</option>`).join(''); showWorkspace(); await loadWorkspace(); }catch(e){message(e.message,'error');} }
$('#login-form').addEventListener('submit',login); $('#request-form').addEventListener('submit',requestInvite); $('#accept-form').addEventListener('submit',acceptInvite); $('#back-to-login').onclick=showLogin; $('#accept-back').onclick=showLogin; $('#logout').onclick=()=>{state.token='';sessionStorage.removeItem('innestia_token');showLogin();message('Sessão encerrada.','success');}; $('#workspace-select').onchange=async e=>{state.workspace=state.workspaces.find(w=>w.id===e.target.value);await loadWorkspace();}; $('#nav').onclick=e=>{const b=e.target instanceof Element?e.target.closest('button'):null;if(!b)return;state.view=b.dataset.view;location.hash=state.view;render();}; document.body.onclick=e=>{const b=e.target instanceof Element?e.target.closest('[data-go]'):null;if(b){state.view=b.dataset.go;location.hash=state.view;render();}}; $('#project-form').onsubmit=async e=>{e.preventDefault();const form=e.target instanceof HTMLFormElement?e.target:null;if(!form||!state.workspace)return;const dialog=document.getElementById('project-dialog');const submit=form.querySelector('button[type=submit]');const data=Object.fromEntries(new FormData(form));if(submit)submit.disabled=true;try{await api(`/workspaces/${state.workspace.id}/projects`,{method:'POST',body:JSON.stringify(data)});form.reset();if(dialog?.open)dialog.close();try{await loadWorkspace();message('Projeto criado e lista sincronizada.','success');}catch(refreshError){message(`Projeto criado, mas a lista não atualizou: ${refreshError.message} Atualize novamente antes de tentar criar outro.`, 'error');}}catch(err){message(err.message,'error');}finally{if(submit)submit.disabled=false;}}; window.addEventListener('hashchange',()=>{state.view=location.hash.slice(1)||'dashboard';render();});
async function checkApiStatus() {
  const label = $('#api-status'), retry = $('#retry-api-status'), dot = $('.dot');
  if (!API) {
    label.textContent = 'Conexão não disponível neste endereço.';
    retry.hidden = true;
    return;
  }
  retry.disabled = true;
  label.textContent = 'Verificando conexão…';
  dot.classList.remove('ok');
  try {
    const response = await fetch(API + '/health', {
      ...requestSecurity, cache: 'no-store', signal: AbortSignal.timeout(20000)
    });
    if (!response.ok || (await response.json())?.status !== 'ok') {
      throw new Error('Conexão não confirmada');
    }
    label.textContent = 'Conexão disponível';
    dot.classList.add('ok');
    retry.hidden = true;
  } catch {
    label.textContent = 'Não foi possível confirmar a conexão.';
    retry.hidden = false;
  } finally {
    retry.disabled = false;
  }
}
$('#retry-api-status').addEventListener('click', checkApiStatus);
$('#environment-label').textContent = 'INNESTIA OS · ' + environment.label;
$('#demo-notice').hidden = !environment.demo;
for (const id of ['login-submit', 'request-submit', 'accept-submit']) {
  $('#' + id).disabled = !API;
}
if (API && !environment.demo) {
  $('#login-email').autocomplete = 'username';
  $('#login-password').autocomplete = 'current-password';
}
checkApiStatus();
if(!API){ showLogin(); } else if(state.inviteToken && !state.token){ showAccept(); } else if(state.token){ (async()=>{try{state.user=await api('/auth/me');state.workspaces=await api('/workspaces');state.workspace=state.workspaces[0];if(state.workspace){$('#workspace-select').innerHTML=state.workspaces.map(w=>`<option value="${w.id}">${esc(w.name)}</option>`).join('');showWorkspace();await loadWorkspace();}else showLogin();}catch(e){showLogin();message(e.message,'error');}})(); } else showLogin();
