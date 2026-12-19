const cfg = window.TEAM_HUB_CONFIG || {};
const supabaseClient = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
let state = { user:null, profile:null, players:[], matches:[], entries:[], table:[], openMatchId:null };
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmtDate = d => d ? new Date(d+'T12:00:00').toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short',year:'numeric'}) : '';
const canEdit = () => ['admin','editor'].includes(state.profile?.role);
$('#teamName').textContent = cfg.teamName || 'Cliftonville U13 NL';

async function loadAll(){
  const [players,matches,entries,table] = await Promise.all([
    supabaseClient.from('players').select('*').order('shirt_number',{nullsFirst:false}),
    supabaseClient.from('matches').select('*').order('match_date',{ascending:true}),
    supabaseClient.from('match_entries').select('*'),
    supabaseClient.from('league_table').select('*').order('position')
  ]);
  for (const r of [players,matches,entries,table]) if (r.error) throw r.error;
  state.players=players.data; state.matches=matches.data; state.entries=entries.data; state.table=table.data;
  render();
}
async function refreshAuth(){
  const {data:{session}} = await supabaseClient.auth.getSession();
  state.user = session?.user || null;
  $('#authCard').classList.toggle('hidden', !!state.user);
  $('#app').classList.toggle('hidden', !state.user);
  $('#signOutBtn').classList.toggle('hidden', !state.user);
  if(!state.user){ $('#userLine').textContent='Sign in to view fixtures, team sheets and stats.'; return; }
  const {data} = await supabaseClient.from('profiles').select('*').eq('id',state.user.id).single();
  state.profile=data;
  $('#userLine').textContent = `${state.user.email} · ${data?.role || 'viewer'}${canEdit()?' · can edit':' · view only'}`;
  $('#profileLine').textContent=`Signed in as ${state.user.email} · role: ${data?.role || 'viewer'}`;
  $('#inviteForm').classList.toggle('hidden',data?.role!=='admin');
  if(data?.role==='admin') loadInvites();
  await loadAll();
}
function playerName(id){ return state.players.find(p=>p.id===id)?.name || 'Unknown'; }
function stats(){
  const map = new Map(state.players.map(p=>[p.id,{...p,apps:0,starts:0,minutes:0,goals:0,assists:0,saves:0,clean:0,potm:0}]));
  for(const e of state.entries){ const s=map.get(e.player_id); if(!s) continue;
    if(e.role!=='unused_sub') s.apps++; if(e.role==='starter') s.starts++;
    s.minutes+=e.minutes||0; s.goals+=e.goals||0; s.assists+=e.assists||0; s.saves+=e.saves||0;
    if(e.clean_sheet)s.clean++; if(e.player_of_match)s.potm++; }
  return [...map.values()].sort((a,b)=>b.goals-a.goals||b.assists-a.assists||b.apps-a.apps);
}
function showTab(name){
  document.querySelectorAll('.tabs button').forEach(x=>x.classList.toggle('active',x.dataset.tab===name));
  document.querySelectorAll('.tab').forEach(x=>x.classList.add('hidden'));
  $('#tab-'+name).classList.remove('hidden');
  window.scrollTo({top:0});
}
function playerFormHtml(p){
  const id=p?p.id:'new';
  return `<form class="playerEdit" data-id="${id}">
    <div class="row"><label>Name <input name="name" required value="${esc(p?.name||'')}"></label>
    <label>Shirt # <input name="shirt_number" type="number" min="1" max="99" value="${p?.shirt_number??''}"></label></div>
    <div class="row"><label>Position <input name="position" placeholder="GK, CB, CM, FWD" value="${esc(p?.position||'')}"></label>
    <label>Status <select name="active"><option value="true"${p?.active!==false?' selected':''}>Active</option><option value="false"${p?.active===false?' selected':''}>Inactive</option></select></label></div>
    <label>Notes <textarea name="notes" rows="2">${esc(p?.notes||'')}</textarea></label>
    <button>${p?'Save changes':'Add player'}</button>
    <p class="muted formMsg"></p></form>`;
}
function matchFormHtml(m){
  const sel=(v,o)=>v===o?' selected':'';
  return `<form class="matchEdit" data-id="${m?m.id:'new'}">
    <div class="row"><label>Date <input name="match_date" type="date" required value="${m?.match_date||''}"></label>
    <label>Kick-off <input name="kickoff_time" type="time" value="${m?.kickoff_time?m.kickoff_time.slice(0,5):''}"></label></div>
    <div class="row"><label>Type <select name="competition_type">
      <option value="league"${sel(m?.competition_type,'league')}>League</option><option value="cup"${sel(m?.competition_type,'cup')}>Cup</option>
      <option value="trophy"${sel(m?.competition_type,'trophy')}>Trophy</option><option value="friendly"${sel(m?.competition_type,'friendly')}>Friendly</option></select></label>
    <label>Status <select name="status">
      <option value="scheduled"${sel(m?.status,'scheduled')}>Scheduled</option><option value="played"${sel(m?.status,'played')}>Played</option>
      <option value="postponed"${sel(m?.status,'postponed')}>Postponed</option><option value="cancelled"${sel(m?.status,'cancelled')}>Cancelled</option></select></label></div>
    <label>Competition <input name="competition_name" value="${esc(m?.competition_name||'')}"></label>
    <label>Round <input name="round" value="${esc(m?.round||'')}"></label>
    <label>Home team <input name="home_team" required value="${esc(m?.home_team||'Cliftonville U13 NL')}"></label>
    <label>Away team <input name="away_team" required value="${esc(m?.away_team||'')}"></label>
    <div class="row"><label>Home score <input name="home_score" type="number" min="0" value="${m?.home_score??''}"></label>
    <label>Away score <input name="away_score" type="number" min="0" value="${m?.away_score??''}"></label></div>
    <label>Venue <input name="venue" value="${esc(m?.venue||'')}"></label>
    <label>Notes <textarea name="notes" rows="2">${esc(m?.notes||'')}</textarea></label>
    <button>${m?'Save fixture':'Add fixture'}</button>
    <p class="muted formMsg"></p></form>`;
}
function playerOptions(selected){
  return '<option value="">Choose player</option>'+state.players.filter(p=>p.active).map(p=>`<option value="${p.id}"${p.id===selected?' selected':''}>${p.shirt_number?('#'+p.shirt_number+' '):''}${esc(p.name)}</option>`).join('');
}
function sheetSlot(role,e){
  const p=state.players.find(x=>x.id===e?.player_id);
  return `<div class="slot" data-role="${role}">
    <div class="slotTop">
      <select name="player_id" aria-label="Player">${playerOptions(e?.player_id||'')}</select>
      <input name="position_played" placeholder="Pos" value="${esc(e?.position_played||p?.position||'')}" aria-label="Position">
      ${role==='sub'?'<button type="button" class="removeSub" aria-label="Remove sub">Remove</button>':''}
    </div>
    <div class="slotStats">
      <label>Mins<input name="minutes" type="number" min="0" value="${e?.minutes??''}"></label>
      <label>G<input name="goals" type="number" min="0" value="${e?.goals??0}"></label>
      <label>A<input name="assists" type="number" min="0" value="${e?.assists??0}"></label>
      <label>Saves<input name="saves" type="number" min="0" value="${e?.saves??''}"></label>
      <label class="check"><input name="clean_sheet" type="checkbox"${e?.clean_sheet?' checked':''}> CS</label>
      <label class="check"><input name="player_of_match" type="checkbox"${e?.player_of_match?' checked':''}> POTM</label>
      ${role==='sub'?`<label class="check"><input name="unused" type="checkbox"${e?.role==='unused_sub'?' checked':''}> Unused</label>`:''}
    </div></div>`;
}
function teamSheetHtml(matchId){
  const entries=state.entries.filter(x=>x.match_id===matchId);
  const starters=entries.filter(e=>e.role==='starter');
  const subs=entries.filter(e=>e.role!=='starter');
  let html='<h3>Team sheet</h3><h4>Starting 9</h4>';
  for(let i=0;i<9;i++) html+=sheetSlot('starter',starters[i]);
  html+='<h4>Subs</h4><div id="subSlots">'+subs.map(e=>sheetSlot('sub',e)).join('')+'</div>';
  html+='<button type="button" id="addSubBtn" class="secondary">Add a sub</button> <button id="saveSheetBtn">Save team sheet</button><p id="sheetMsg" class="muted"></p>';
  return html;
}
function matchHtml(m,clickable){
  const entries=state.entries.filter(e=>e.match_id===m.id);
  const score=(m.home_score!=null&&m.away_score!=null)?`${m.home_score}–${m.away_score}`:'v';
  const inner=`<span class="pill">${esc(m.competition_type)}</span> <span class="muted">${fmtDate(m.match_date)}${m.kickoff_time?' · '+m.kickoff_time.slice(0,5):''}${m.venue?' · '+esc(m.venue):''}</span>
  <div class="score">${esc(m.home_team)} ${score} ${esc(m.away_team)}</div>
  <div class="muted">${esc(m.competition_name||'')}${m.round?' · '+esc(m.round):''}</div>
  ${entries.length?`<p><strong>Team sheet:</strong> ${entries.map(e=>`${esc(playerName(e.player_id))}${e.position_played?' ('+esc(e.position_played)+')':''}${e.goals?' ⚽×'+e.goals:''}`).join(', ')}</p>`:''}
  ${m.notes?`<p>${esc(m.notes)}</p>`:''}`;
  return clickable?`<article class="match clickable" data-match="${m.id}" role="button" tabindex="0">${inner}<p class="muted">Tap for match page, team sheet and stats ›</p></article>`
    :`<article class="match">${inner}</article>`;
}
function render(){
  const played=state.matches.filter(m=>m.status==='played');
  const clif=played.map(m=>{const home=/Cliftonville/i.test(m.home_team);const gf=home?m.home_score:m.away_score;const ga=home?m.away_score:m.home_score;return{gf,ga};}).filter(x=>x.gf!=null);
  const w=clif.filter(x=>x.gf>x.ga).length,d=clif.filter(x=>x.gf===x.ga).length,l=clif.filter(x=>x.gf<x.ga).length;
  const next=state.matches.find(m=>m.status==='scheduled' && new Date(m.match_date)>=new Date(new Date().toDateString()));
  const top=stats().find(s=>s.goals>0);
  $('#tab-overview').innerHTML=`<h2>Overview</h2><div class="kpis">
    <div class="kpi"><b>${clif.length}</b><span>Played</span></div><div class="kpi"><b>${w}-${d}-${l}</b><span>W-D-L</span></div>
    <div class="kpi"><b>${clif.reduce((a,x)=>a+x.gf,0)}</b><span>Goals for</span></div><div class="kpi"><b>${clif.reduce((a,x)=>a+x.ga,0)}</b><span>Goals against</span></div>
    <div class="kpi"><b>${state.players.filter(p=>p.active).length}</b><span>Active squad</span></div></div>
    <h3>Next fixture</h3>${next?matchHtml(next,true):'<p class="muted">No upcoming fixture entered.</p>'}
    <h3>Top scorer</h3><p>${top?`${esc(top.name)} · ${top.goals} goals · ${top.assists} assists`:'No stats entered yet.'}</p>`;
  $('#tab-fixtures').innerHTML=`<h2>Fixtures and results</h2><p class="muted">Tap a fixture for its match page, team sheet and stats.</p>`
    +state.matches.map(m=>matchHtml(m,true)).join('')
    +(canEdit()?`<details class="adder"><summary>Add fixture</summary>${matchFormHtml(null)}</details>`:'');
  $('#tab-squad').innerHTML=`<h2>Squad</h2>`+state.players.map(p=>`
    <div class="squadRow">
      <div class="squadMain"><strong>${p.shirt_number?('#'+p.shirt_number+' '):''}${esc(p.name)}</strong>
      <span class="muted">${esc(p.position||'')}${p.active?'':' · inactive'}</span></div>
      ${canEdit()?`<details class="inlineEdit"><summary>Edit</summary>${playerFormHtml(p)}</details>`:''}
    </div>`).join('')
    +(canEdit()?`<details class="adder"><summary>Add player</summary>${playerFormHtml(null)}</details>`:'');
  $('#tab-stats').innerHTML=`<h2>Player stats</h2><div class="tableWrap"><table><tr><th>Player</th><th>Apps</th><th>Starts</th><th>Mins</th><th>G</th><th>A</th><th>Saves</th><th>CS</th><th>POTM</th></tr>${stats().map(s=>`<tr><td>${esc(s.name)}</td><td>${s.apps}</td><td>${s.starts}</td><td>${s.minutes}</td><td>${s.goals}</td><td>${s.assists}</td><td>${s.saves}</td><td>${s.clean}</td><td>${s.potm}</td></tr>`).join('')}</table></div>`;
  $('#tab-table').innerHTML=`<h2>League table</h2><div class="tableWrap"><table><tr><th>#</th><th>Team</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GF</th><th>GA</th><th>GD</th><th>Pts</th><th>Form</th></tr>${state.table.map(r=>`<tr class="${r.is_cliftonville?'cliftonville':''}"><td>${r.position}</td><td>${esc(r.team_name)}</td><td>${r.played}</td><td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td><td>${r.goals_for}</td><td>${r.goals_against}</td><td>${r.goals_for-r.goals_against}</td><td>${r.points}</td><td>${esc(r.form||'')}</td></tr>`).join('')}</table></div>`;
  bindForms();
  if(state.openMatchId && state.matches.some(m=>m.id===state.openMatchId)) renderMatchPage(state.openMatchId,false);
}
function renderMatchPage(matchId,show=true){
  state.openMatchId=matchId;
  const m=state.matches.find(x=>x.id===matchId); if(!m) return;
  $('#tab-match').innerHTML=`<button type="button" id="backBtn" class="secondary">‹ Fixtures</button>
    ${matchHtml(m,false)}
    ${canEdit()?`<details class="adder"><summary>Edit fixture</summary>${matchFormHtml(m)}</details>
    <form id="sheetForm">${teamSheetHtml(matchId)}</form>`
    :'<p class="muted">View-only account. Team sheets can be added by an editor.</p>'}`;
  $('#backBtn').onclick=()=>{state.openMatchId=null;showTab('fixtures');};
  bindForms();
  const addSub=$('#addSubBtn');
  if(addSub) addSub.onclick=()=>{const d=document.createElement('div');d.innerHTML=sheetSlot('sub',null);
    const slot=d.firstElementChild;$('#subSlots').appendChild(slot);
    slot.querySelector('.removeSub').onclick=()=>slot.remove();};
  document.querySelectorAll('#tab-match .removeSub').forEach(b=>b.onclick=()=>b.closest('.slot').remove());
  const sheetForm=$('#sheetForm');
  if(sheetForm) sheetForm.onsubmit=async e=>{e.preventDefault();await saveTeamSheet(matchId);};
  if(show) showTab('match');
}
async function saveTeamSheet(matchId){
  if(!canEdit()) return alert('View-only account');
  const slots=[...document.querySelectorAll('#tab-match .slot')];
  const keep=[]; const seen=new Set();
  for(const s of slots){const pid=s.querySelector('[name=player_id]').value; if(!pid) continue;
    if(seen.has(pid)){$('#sheetMsg').textContent='A player is picked twice. Remove the duplicate, then save again.';return;}
    seen.add(pid);
    const num=n=>{const v=s.querySelector(`[name=${n}]`).value;return v===''?null:Number(v);};
    const role=s.dataset.role==='starter'?'starter':(s.querySelector('[name=unused]').checked?'unused_sub':'sub');
    keep.push({match_id:matchId,player_id:pid,role,
      position_played:s.querySelector('[name=position_played]').value||null,
      minutes:num('minutes'),goals:num('goals')??0,assists:num('assists')??0,saves:num('saves'),
      clean_sheet:s.querySelector('[name=clean_sheet]').checked,
      player_of_match:s.querySelector('[name=player_of_match]').checked});}
  let error=null;
  ({error}=await supabaseClient.from('match_entries').delete().eq('match_id',matchId));
  if(!error&&keep.length){({error}=await supabaseClient.from('match_entries').insert(keep));}
  if(error){$('#sheetMsg').textContent=error.message;return;}
  await loadAll(); renderMatchPage(matchId,false); showTab('match');
  $('#sheetMsg').textContent=`Team sheet saved. ${keep.filter(k=>k.role==='starter').length} starters, ${keep.filter(k=>k.role!=='starter').length} subs.`;
}
function formData(form){const o=Object.fromEntries(new FormData(form).entries());
  for(const k in o){if(o[k]==='')o[k]=null;
    if(['shirt_number','home_score','away_score'].includes(k)&&o[k]!=null)o[k]=Number(o[k]);
    if(k==='active')o[k]=(o[k]==='true');}
  return o;}
function bindForms(){
  document.querySelectorAll('.match.clickable').forEach(el=>{
    el.onclick=()=>renderMatchPage(el.dataset.match);
    el.onkeydown=e=>{if(e.key==='Enter')renderMatchPage(el.dataset.match);};});
  document.querySelectorAll('.playerEdit').forEach(f=>{f.onsubmit=async e=>{e.preventDefault();
    if(!canEdit())return alert('View-only account');
    const data=formData(f); const id=f.dataset.id;
    const q=id==='new'?supabaseClient.from('players').insert(data):supabaseClient.from('players').update(data).eq('id',id);
    const {error}=await q;
    f.querySelector('.formMsg').textContent=error?error.message:'Saved.';
    if(!error) await loadAll();};});
  document.querySelectorAll('.matchEdit').forEach(f=>{f.onsubmit=async e=>{e.preventDefault();
    if(!canEdit())return alert('View-only account');
    const data=formData(f); const id=f.dataset.id;
    const q=id==='new'?supabaseClient.from('matches').insert(data).select().single()
      :supabaseClient.from('matches').update(data).eq('id',id).select().single();
    const {data:row,error}=await q;
    f.querySelector('.formMsg').textContent=error?error.message:'Saved.';
    if(!error){await loadAll(); if(row) renderMatchPage(row.id);}};});
}
document.querySelectorAll('.tabs button').forEach(b=>b.onclick=()=>{state.openMatchId=null;showTab(b.dataset.tab);});
$('#authForm').onsubmit=async e=>{e.preventDefault();const {error}=await supabaseClient.auth.signInWithPassword({email:$('#email').value,password:$('#password').value});$('#authMsg').textContent=error?error.message:'Signed in.';await refreshAuth();};
$('#resetBtn').onclick=async()=>{const email=$('#email').value.trim();
  if(!email){$('#authMsg').textContent='Type your email address first, then tap Forgot password.';return;}
  const {error}=await supabaseClient.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname});
  $('#authMsg').textContent=error?error.message:'Password reset email sent. Open the link in that email to set a new password.';};
$('#passwordForm').onsubmit=async e=>{e.preventDefault();
  const {error}=await supabaseClient.auth.updateUser({password:$('#newPassword').value});
  $('#passwordMsg').textContent=error?error.message:'Password saved. Use it next time you sign in.';
  if(!error){$('#newPassword').value='';}};
async function loadInvites(){
  const {data,error}=await supabaseClient.from('invites').select('*').order('created_at',{ascending:false});
  $('#inviteList').innerHTML=error?`<p class="muted">${esc(error.message)}</p>`:
    (data.length?'<h4>Invitations</h4>'+data.map(i=>`<p>${esc(i.email)} · ${i.role==='editor'?'can edit':i.role}</p>`).join(''):'<p class="muted">No invitations yet.</p>');
}
$('#inviteForm').onsubmit=async e=>{e.preventDefault();
  const fd=new FormData(e.target);
  const {error}=await supabaseClient.from('invites').upsert({email:String(fd.get('email')).trim().toLowerCase(),role:fd.get('role'),invited_by:state.user.email});
  $('#inviteMsg').textContent=error?error.message:'Invitation saved. Tell Pax to send the invitation email, or send it from Supabase Authentication, Users, Invite user.';
  if(!error){e.target.reset();loadInvites();}};
function showProfile(){showTab('profile');$('#passwordMsg').textContent='Set your new password here.';}
if(new URLSearchParams(location.hash.slice(1)).get('type')==='recovery'){setTimeout(showProfile,800);}
$('#signOutBtn').onclick=async()=>{await supabaseClient.auth.signOut();await refreshAuth();};
supabaseClient.auth.onAuthStateChange((event)=>{if(event==='PASSWORD_RECOVERY'){showProfile();}refreshAuth();});
refreshAuth().catch(e=>{$('#authMsg').textContent='Check config.js and Supabase setup: '+e.message;});
