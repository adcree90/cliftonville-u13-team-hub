const cfg = window.TEAM_HUB_CONFIG || {};
const supabaseClient = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
let state = { user:null, profile:null, players:[], matches:[], entries:[], table:[] };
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
function matchLabel(m){ return `${fmtDate(m.match_date)} — ${m.home_team} v ${m.away_team}`; }
function stats(){
  const map = new Map(state.players.map(p=>[p.id,{...p,apps:0,starts:0,minutes:0,goals:0,assists:0,saves:0,clean:0,potm:0}]));
  for(const e of state.entries){ const s=map.get(e.player_id); if(!s) continue;
    if(e.role!=='unused_sub') s.apps++; if(e.role==='starter') s.starts++;
    s.minutes+=e.minutes||0; s.goals+=e.goals||0; s.assists+=e.assists||0; s.saves+=e.saves||0;
    if(e.clean_sheet)s.clean++; if(e.player_of_match)s.potm++; }
  return [...map.values()].sort((a,b)=>b.goals-a.goals||b.assists-a.assists||b.apps-a.apps);
}
function render(){
  const played=state.matches.filter(m=>m.status==='played');
  const clif=played.map(m=>{const home=/Cliftonville/i.test(m.home_team);const gf=home?m.home_score:m.away_score;const ga=home?m.away_score:m.home_score;return{gf,ga};}).filter(x=>x.gf!=null);
  const w=clif.filter(x=>x.gf>x.ga).length,d=clif.filter(x=>x.gf===x.ga).length,l=clif.filter(x=>x.gf<x.ga).length;
  const next=state.matches.find(m=>m.status==='scheduled' && new Date(m.match_date)>=new Date(new Date().toDateString()));
  const top=stats()[0];
  $('#tab-overview').innerHTML=`<h2>Overview</h2><div class="kpis">
    <div class="kpi"><b>${clif.length}</b><span>Played</span></div><div class="kpi"><b>${w}-${d}-${l}</b><span>W-D-L</span></div>
    <div class="kpi"><b>${clif.reduce((a,x)=>a+x.gf,0)}</b><span>Goals for</span></div><div class="kpi"><b>${clif.reduce((a,x)=>a+x.ga,0)}</b><span>Goals against</span></div>
    <div class="kpi"><b>${state.players.filter(p=>p.active).length}</b><span>Active squad</span></div></div>
    <h3>Next fixture</h3>${next?matchHtml(next):'<p class="muted">No upcoming fixture entered.</p>'}
    <h3>Top scorer</h3><p>${top?`${esc(top.name)} · ${top.goals} goals · ${top.assists} assists`:'No stats entered yet.'}</p>`;
  $('#tab-fixtures').innerHTML=`<h2>Fixtures and results</h2>`+state.matches.map(matchHtml).join('');
  $('#tab-squad').innerHTML=`<h2>Squad</h2><div class="tableWrap"><table><tr><th>#</th><th>Player</th><th>Position</th><th>Status</th></tr>${state.players.map(p=>`<tr><td>${p.shirt_number??''}</td><td>${esc(p.name)}</td><td>${esc(p.position||'')}</td><td>${p.active?'Active':'Inactive'}</td></tr>`).join('')}</table></div>`;
  $('#tab-stats').innerHTML=`<h2>Player stats</h2><div class="tableWrap"><table><tr><th>Player</th><th>Apps</th><th>Starts</th><th>Mins</th><th>G</th><th>A</th><th>Saves</th><th>CS</th><th>POTM</th></tr>${stats().map(s=>`<tr><td>${esc(s.name)}</td><td>${s.apps}</td><td>${s.starts}</td><td>${s.minutes}</td><td>${s.goals}</td><td>${s.assists}</td><td>${s.saves}</td><td>${s.clean}</td><td>${s.potm}</td></tr>`).join('')}</table></div>`;
  $('#tab-table').innerHTML=`<h2>League table</h2><div class="tableWrap"><table><tr><th>#</th><th>Team</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GF</th><th>GA</th><th>GD</th><th>Pts</th><th>Form</th></tr>${state.table.map(r=>`<tr class="${r.is_cliftonville?'cliftonville':''}"><td>${r.position}</td><td>${esc(r.team_name)}</td><td>${r.played}</td><td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td><td>${r.goals_for}</td><td>${r.goals_against}</td><td>${r.goals_for-r.goals_against}</td><td>${r.points}</td><td>${esc(r.form||'')}</td></tr>`).join('')}</table></div>`;
  const em=$('#entryMatch'); const curMatch=em.value;
  em.innerHTML=state.matches.map(m=>`<option value="${m.id}">${esc(matchLabel(m))}</option>`).join('');
  if([...em.options].some(o=>o.value===curMatch)) em.value=curMatch;
  renderTeamSheet();
  const pick=$('#playerPick'); const current=pick.value;
  pick.innerHTML='<option value="">New player</option>'+state.players.map(p=>`<option value="${p.id}">${p.shirt_number?('#'+p.shirt_number+' '):''}${esc(p.name)}</option>`).join('');
  pick.value=[...pick.options].some(o=>o.value===current)?current:'';
  document.querySelectorAll('#tab-admin form button').forEach(b=>b.disabled=!canEdit());
  $('#adminMsg').textContent=canEdit()?'Pick an existing player to edit them, or leave it on New player to add one. Team-sheet entries update automatically when you save the same match and player again.':'View-only account. Ask an admin to make you an editor to add records.';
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
    </div>
  </div>`;
}
function renderTeamSheet(){
  const matchId=$('#entryMatch').value; const box=$('#teamSheetRows'); if(!box) return;
  const entries=state.entries.filter(x=>x.match_id===matchId);
  const starters=entries.filter(e=>e.role==='starter');
  const subs=entries.filter(e=>e.role!=='starter');
  let html='<h3>Starting 9</h3>';
  for(let i=0;i<9;i++) html+=sheetSlot('starter',starters[i]);
  html+='<h3>Subs</h3><div id="subSlots">'+subs.map(e=>sheetSlot('sub',e)).join('')+'</div>';
  box.innerHTML=html;
  box.querySelectorAll('.removeSub').forEach(b=>b.onclick=()=>b.closest('.slot').remove());
}
function matchHtml(m){
  const entries=state.entries.filter(e=>e.match_id===m.id);
  const score=(m.home_score!=null&&m.away_score!=null)?`${m.home_score}–${m.away_score}`:'v';
  return `<article class="match"><span class="pill">${esc(m.competition_type)}</span> <span class="muted">${fmtDate(m.match_date)}${m.kickoff_time?' · '+m.kickoff_time.slice(0,5):''}${m.venue?' · '+esc(m.venue):''}</span>
  <div class="score">${esc(m.home_team)} ${score} ${esc(m.away_team)}</div>
  <div class="muted">${esc(m.competition_name||'')}${m.round?' · '+esc(m.round):''}</div>
  ${entries.length?`<p><strong>Team sheet:</strong> ${entries.map(e=>`${esc(playerName(e.player_id))}${e.position_played?' ('+esc(e.position_played)+')':''}${e.goals?' ⚽×'+e.goals:''}`).join(', ')}</p>`:''}
  ${m.notes?`<p>${esc(m.notes)}</p>`:''}</article>`;
}
document.querySelectorAll('.tabs button').forEach(b=>b.onclick=()=>{
  document.querySelectorAll('.tabs button').forEach(x=>x.classList.remove('active')); b.classList.add('active');
  document.querySelectorAll('.tab').forEach(x=>x.classList.add('hidden')); $('#tab-'+b.dataset.tab).classList.remove('hidden');
});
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
function showProfile(){document.querySelectorAll('.tabs button').forEach(x=>x.classList.toggle('active',x.dataset.tab==='profile'));document.querySelectorAll('.tab').forEach(x=>x.classList.add('hidden'));$('#tab-profile').classList.remove('hidden');$('#passwordMsg').textContent='Set your new password here.';}
if(new URLSearchParams(location.hash.slice(1)).get('type')==='recovery'){setTimeout(showProfile,800);}
$('#signOutBtn').onclick=async()=>{await supabaseClient.auth.signOut();await refreshAuth();};
function formData(form){const o=Object.fromEntries(new FormData(form).entries());for(const k in o){if(o[k]==='')o[k]=null;if(['shirt_number','home_score','away_score','minutes','goals','assists','saves','position','played','wins','draws','losses','goals_for','goals_against','points'].includes(k)&&o[k]!=null)o[k]=Number(o[k]);}return o;}
async function insert(table,form){if(!canEdit())return alert('View-only account');const data=formData(form);
  if(table==='match_entries'){data.clean_sheet=form.clean_sheet.checked;data.player_of_match=form.player_of_match.checked;}
  const {error}=await supabaseClient.from(table).upsert(data, table==='match_entries'?{onConflict:'match_id,player_id'}:undefined);
  $('#adminMsg').textContent=error?error.message:'Saved.';if(!error){form.reset();await loadAll();}}
$('#playerPick').onchange=e=>{const p=state.players.find(x=>x.id===e.target.value);const f=$('#playerForm');
  f.name.value=p?p.name:'';f.shirt_number.value=p?(p.shirt_number??''):'';f.position.value=p?(p.position||''):'';f.notes.value=p?(p.notes||''):'';};
$('#playerForm').onsubmit=async e=>{e.preventDefault();if(!canEdit())return alert('View-only account');
  const data=formData(e.target);const id=$('#playerPick').value;
  const q=id?supabaseClient.from('players').update(data).eq('id',id):supabaseClient.from('players').insert(data);
  const {error}=await q;$('#adminMsg').textContent=error?error.message:(id?'Player updated.':'Player added.');
  if(!error){await loadAll();$('#playerPick').value=id;}};
$('#matchForm').onsubmit=e=>{e.preventDefault();insert('matches',e.target);};
$('#entryMatch').onchange=renderTeamSheet;
$('#addSubBtn').onclick=()=>{const d=document.createElement('div');d.innerHTML=sheetSlot('sub',null);
  const slot=d.firstElementChild;$('#subSlots').appendChild(slot);
  slot.querySelector('.removeSub').onclick=()=>slot.remove();};
$('#entryForm').onsubmit=async e=>{e.preventDefault();if(!canEdit())return alert('View-only account');
  const matchId=$('#entryMatch').value; const slots=[...document.querySelectorAll('.slot')];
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
  $('#sheetMsg').textContent=error?error.message:`Team sheet saved. ${keep.filter(k=>k.role==='starter').length} starters, ${keep.filter(k=>k.role!=='starter').length} subs.`;
  if(!error){await loadAll();$('#entryMatch').value=matchId;renderTeamSheet();}};
supabaseClient.auth.onAuthStateChange((event)=>{if(event==='PASSWORD_RECOVERY'){showProfile();}refreshAuth();});
refreshAuth().catch(e=>{$('#authMsg').textContent='Check config.js and Supabase setup: '+e.message;});
