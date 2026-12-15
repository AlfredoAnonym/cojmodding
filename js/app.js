const cfg = window.COJMODDING_CONFIG || {};
const SUPABASE_READY = Boolean(cfg.supabaseUrl && cfg.supabaseAnonKey);
let db = null;
if (SUPABASE_READY) {
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
  db = createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
}
const $ = (s, root=document) => root.querySelector(s);
const $$ = (s, root=document) => [...root.querySelectorAll(s)];
const app = $('#app');
let session = null;
let me = null;
let flashTimer = null;
let pageCache = {};
let unreadMessageCount = 0;
let openReportCount = 0;
let shoutboxTimer = null;
let shoutboxRefreshInFlight = false;
let guestShoutboxVisible = false;

const ISO_CODES = ('AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW').split(' ');
const countryNames = new Intl.DisplayNames(['en'], {type:'region'});
const COUNTRIES = ISO_CODES.map(code => [code, countryNames.of(code) || code]).filter(row => row[1] !== 'Unknown Region').sort((a,b)=>a[1].localeCompare(b[1]));
const MODE_FILTERS = [
  ['all','All Maps'],['mp','Multiplayer'],['sp','Singleplayer'],['DevChoice',"Developer's Choice"]
];
const GAME_MODE_LABELS = { WildWestLegends: 'Wild West Legends', CoJ1: 'CoJ 1' };
const DEFAULT_MODE_CATEGORY_ROWS = [
  {mode_key:'coj1_skirmish',group_key:'coj1_mp',label:'Skirmish',sort_order:10,is_active:true},
  {mode_key:'coj1_deathmatch',group_key:'coj1_mp',label:'Deathmatch',sort_order:20,is_active:true},
  {mode_key:'coj1_gold_rush',group_key:'coj1_mp',label:'Gold Rush',sort_order:30,is_active:true},
  {mode_key:'coj1_robbery',group_key:'coj1_mp',label:'Robbery',sort_order:40,is_active:true},
  {mode_key:'custom_robbery',group_key:'custom',label:'Robbery',sort_order:10,is_active:true},
  {mode_key:'custom_skirmish',group_key:'custom',label:'Skirmish',sort_order:20,is_active:true},
  {mode_key:'custom_gold_rush',group_key:'custom',label:'Gold Rush',sort_order:30,is_active:true},
  {mode_key:'custom_capture_the_flag',group_key:'custom',label:'Capture The Flag',sort_order:40,is_active:true}
];
let modeCategoryRows = DEFAULT_MODE_CATEGORY_ROWS.map(row=>({...row}));
let dynamicCategoryRows = [];
let modeCategoriesError = '';
let moderationNotice = '';

async function loadDynamicCategories() {
  if(!db) return;
  const {data,error}=await db.from('map_categories').select('category_key,parent_key,label,sort_order,is_active').order('sort_order').order('label');
  if(error) { console.warn('Custom map categories unavailable; run the final taxonomy migration.',error); dynamicCategoryRows=[]; }
  else dynamicCategoryRows=data||[];
}
function categoryTreeHtml(parentKey=null, selected=[]) {
  const rows=dynamicCategoryRows.filter(r=>(r.parent_key||null)===parentKey && r.is_active!==false).sort((a,b)=>a.sort_order-b.sort_order||a.label.localeCompare(b.label));
  if(!rows.length) return '';
  return rows.map(row=>{
    const child=categoryTreeHtml(row.category_key,selected);
    return `<div class="dynamic-category-option"><label class="mode-check"><input type="checkbox" name="category_keys" value="${esc(row.category_key)}" ${selected.includes(row.category_key)?'checked':''}> ${esc(row.label)}</label>${child?`<div class="dynamic-category-children">${child}</div>`:''}</div>`;
  }).join('');
}
function categoryCountBadge(value) {
  const numeric = (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) ? Number(value) : NaN;
  if (!Number.isSafeInteger(numeric) || numeric < 0) return '';
  return `<span class="count-badge">${numeric}</span>`;
}
function dynamicCategorySidebar(stats={}) {
  const roots=dynamicCategoryRows.filter(r=>!r.parent_key && r.is_active && !['coj1_category','custom_gamemodes'].includes(r.category_key));
  const customRoot=dynamicCategoryRows.find(r=>r.category_key==='custom_gamemodes' && r.is_active);
  const customChildren=customRoot?dynamicCategoryRows.filter(r=>r.parent_key===customRoot.category_key && r.is_active).sort((a,b)=>a.sort_order-b.sort_order||a.label.localeCompare(b.label)):[];
  const official=roots.filter(r=>/official.*dlc|dlc.*maps/i.test(r.label));
  const other=roots.filter(r=>!official.includes(r));
  const row=(label,href,value,extra='')=>`<div class="category-row"><a href="${href}">${esc(label)}</a>${extra}${categoryCountBadge(value)}</div>`;
  const coreModes=['WildWestLegends','Manhunt','Wanted','Shootout','Posse'];
  const coreHtml=coreModes.map(key=>`<li class="category-submenu-row">${row(modeLabel(key),`/maps/?category=mp&mode=${encodeURIComponent(key)}`,stats[key])}</li>`).join('');
  const customHtml=customRoot?`<li class="category-parent category-tree-parent custom-gamemode-parent">${row(customRoot.label,`/maps/?categoryKey=${encodeURIComponent(customRoot.category_key)}`,stats[customRoot.category_key],customChildren.length?'<span class="submenu-arrow" aria-hidden="true">›</span>':'')}${customChildren.length?
`<ul class="category-submenu category-submenu-nested">${customChildren.map(child=>`<li class="category-submenu-row">${row(child.label,`/maps/?categoryKey=${encodeURIComponent(child.category_key)}`,stats[child.category_key])}</li>`).join('')}</ul>`:''}</li>`:'';
  const officialHtml=official.map(r=>`<li class="category-submenu-row">${row(r.label,`/maps/?categoryKey=${encodeURIComponent(r.category_key)}`,stats[r.category_key])}</li>`).join('');
  const mpHtml=coreHtml+customHtml+officialHtml;
  const otherHtml=other.map(r=>`<li class="category-root-row">${row(r.label,`/maps/?categoryKey=${encodeURIComponent(r.category_key)}`,stats[r.category_key])}</li>`).join('');
  return `<li class="category-parent multiplayer-category"><div class="category-row"><a href="/maps/?category=mp">Multiplayer</a><span class="submenu-arrow" aria-hidden="true">⌄</span>${categoryCountBadge(stats.mp)}</div><ul class="category-submenu category-submenu-flyout">${mpHtml}</ul></li><li class="category-root-row">${row('Singleplayer','/maps/?category=sp',stats.sp)}</li>${otherHtml?`<li class="category-section-label">Other categories</li>${otherHtml}`:''}`;
}
function coj1CategorySidebar(stats={}) {
  const root=dynamicCategoryRows.find(r=>r.category_key==='coj1_category'&&!r.parent_key&&r.is_active);
  if(!root) return '';
  const children=dynamicCategoryRows.filter(r=>r.parent_key===root.category_key&&r.is_active).sort((a,b)=>a.sort_order-b.sort_order||a.label.localeCompare(b.label));
  const nestedModes=modeRowsFor('coj1_mp').map(mode=>`<li class="category-submenu-row"><div class="category-row"><a href="/maps/?categoryKey=coj1_multiplayer&mode=${encodeURIComponent(mode.mode_key)}">${esc(mode.label)}</a>${categoryCountBadge(stats[mode.mode_key])}</div></li>`).join('');
  return `<h1 class="category-heading">COJ 1 Categories</h1><ul class="category-group coj1-category-group">${children.map(child=>{
    const hasNested=child.category_key==='coj1_multiplayer' && nestedModes.length>0;
    const nested=hasNested?`<ul class="category-submenu category-submenu-nested">${nestedModes}</ul>`:'';
    const arrow=hasNested?'<span class="submenu-arrow" aria-hidden="true">›</span>':'';
    return `<li class="coj1-category-row ${hasNested?'category-parent has-children':''}"><div class="category-row"><a href="/maps/?categoryKey=${encodeURIComponent(child.category_key)}">${esc(child.label)}</a>${arrow}${categoryCountBadge(stats[child.category_key])}</div>${nested}</li>`;
  }).join('')}</ul>`;
}
function dynamicCategoryParentSelect(row) {
  // The two navigation roots are structural anchors; keep them at the top level.
  const fixedRoot = ['coj1_category','custom_gamemodes'].includes(row.category_key);
  if (fixedRoot) return '<select disabled aria-label="Parent category"><option>Section root (top level)</option></select>';
  const roots = dynamicCategoryRows.filter(r=>!r.parent_key && r.category_key!==row.category_key);
  // Preserve a legacy/deeper parent as an option so opening and saving a row
  // does not silently move it if its current parent is not a top-level root.
  const currentParent = row.parent_key ? dynamicCategoryRows.find(r=>r.category_key===row.parent_key) : null;
  const choices = [...roots];
  if (currentParent && !choices.some(r=>r.category_key===currentParent.category_key)) choices.unshift(currentParent);
  return `<select id="dc-parent-${esc(row.category_key)}" aria-label="Parent category"><option value="" ${!row.parent_key?'selected':''}>General / Other categories</option>${choices.map(parent=>`<option value="${esc(parent.category_key)}" ${row.parent_key===parent.category_key?'selected':''}>${esc(parent.label)}${parent.is_active===false?' (hidden)':''}</option>`).join('')}</select>`;
}
function dynamicCategoryAdminRows() {
  if(!dynamicCategoryRows.length) return '<div class="empty">No custom categories yet. Add a top-level category or a subcategory below.</div>';
  return `<table class="data-table"><thead><tr><th>Category / subcategory</th><th>Parent / section</th><th>Order</th><th>Visible</th><th>Actions</th></tr></thead><tbody>${dynamicCategoryRows.map(r=>`<tr><td><input id="dc-label-${esc(r.category_key)}" value="${esc(r.label)}" maxlength="60"></td><td>${dynamicCategoryParentSelect(r)}</td><td><input id="dc-order-${esc(r.category_key)}" type="number" value="${Number(r.sort_order)||0}" style="width:65px"></td><td><input id="dc-active-${esc(r.category_key)}" type="checkbox" ${r.is_active?'checked':''}></td><td><button class="oldbtn" data-action="save-dynamic-category" data-key="${esc(r.category_key)}">Save</button> <button class="oldbtn danger" data-action="delete-dynamic-category" data-key="${esc(r.category_key)}">Delete</button></td></tr>`).join('')}</tbody></table>`;
}
let modeLabelLookup = {};
const modeLabel = mode => modeLabelLookup[mode] || GAME_MODE_LABELS[mode] || mode;
const modeRowsFor = groupKey => modeCategoryRows.filter(row=>row.group_key===groupKey && row.is_active!==false).sort((a,b)=>a.sort_order-b.sort_order || a.label.localeCompare(b.label));
const mapHasAnyMode = (map, keys) => (map?.modes||[]).some(mode=>keys.includes(mode));
const coJ1ModeKeys = () => modeRowsFor('coj1_mp').map(row=>row.mode_key);
const customModeKeys = () => modeRowsFor('custom').map(row=>row.mode_key);
async function loadMapModeCategories() {
  if(!db) return;
  const {data,error}=await db.from('map_mode_categories').select('mode_key,group_key,label,sort_order,is_active').order('group_key').order('sort_order').order('label');
  if(error) {
    modeCategoriesError=error.message;
    console.warn('Map mode categories could not be loaded. Run the map-mode-categories SQL migration.',error);
  } else {
    modeCategoriesError='';
    modeCategoryRows=data||[];
  }
  modeLabelLookup=Object.fromEntries(modeCategoryRows.map(row=>[row.mode_key,row.label]));
}
const developerChoiceBadge = map => map?.developer_choice ? '<span class="developer-choice-badge"><span class="developer-choice-star">★</span> <span class="developer-choice-label">DEVELOPER&#39;S CHOICE</span></span>' : '';

const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const dateFmt = value => value ? new Date(value).toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'}) : '—';
const timeFmt = value => value ? new Date(value).toLocaleString() : '';
const shortText = (value,n=140) => {const s=String(value||'');return s.length>n?s.slice(0,n-1)+'…':s;};
const safeUrl = (value) => {try{const u=new URL(String(value));return ['http:','https:'].includes(u.protocol)?u.href:'';}catch{return '';}};
const safeHttpsUrl = value => { const url=safeUrl(value); return url.startsWith('https://') ? url : ''; };
function sanitizeProfileHtml(source) {
  const input=String(source||'').slice(0,10000);
  if(!input.trim()) return '';
  const doc=new DOMParser().parseFromString(`<body>${input}</body>`,'text/html');
  const allowed=new Set(['B','STRONG','I','EM','U','S','P','BR','DIV','SPAN','H2','H3','H4','UL','OL','LI','A','IMG','MARQUEE','HR','BLOCKQUOTE','PRE','CODE','IFRAME']);
  const drop=new Set(['SCRIPT','STYLE','OBJECT','EMBED','SVG','MATH','FORM','INPUT','BUTTON','VIDEO','AUDIO']);
  const clean=node=>{
    if(node.nodeType===Node.TEXT_NODE) return esc(node.nodeValue);
    if(node.nodeType!==Node.ELEMENT_NODE) return '';
    const tag=node.tagName;
    if(drop.has(tag)) return '';
    const children=[...node.childNodes].map(clean).join('');
    if(!allowed.has(tag)) return children;
    let attrs='';
    if(tag==='A') { const href=safeHttpsUrl(node.getAttribute('href')||''); if(href) attrs+=` href="${esc(href)}" target="_blank" rel="noopener noreferrer"`; const title=node.getAttribute('title'); if(title) attrs+=` title="${esc(title.slice(0,120))}"`; }
    if(tag==='IMG') { const src=safeHttpsUrl(node.getAttribute('src')||''); if(!src) return ''; attrs+=` src="${esc(src)}" alt="${esc((node.getAttribute('alt')||'Profile image').slice(0,120))}" loading="lazy"`; for(const dim of ['width','height']) { const v=Number(node.getAttribute(dim)); if(v>=16&&v<=900) attrs+=` ${dim}="${Math.round(v)}"`; } }
    if(tag==='MARQUEE') { const direction=['left','right','up','down'].includes(node.getAttribute('direction'))?node.getAttribute('direction'):'left'; const behavior=['scroll','slide','alternate'].includes(node.getAttribute('behavior'))?node.getAttribute('behavior'):'scroll'; const speed=Math.max(1,Math.min(20,Number(node.getAttribute('scrollamount'))||4)); attrs+=` direction="${direction}" behavior="${behavior}" scrollamount="${speed}"`; }
    if(tag==='IFRAME') { const src=youtubeEmbedUrl(node.getAttribute('src')||''); if(!src) return ''; attrs+=` src="${esc(src)}" title="Profile video" loading="lazy" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"`; }
    const style=node.getAttribute('style')||'';
    const safeStyles=[];
    for(const rule of style.split(';')) { const i=rule.indexOf(':'); if(i<0) continue; const prop=rule.slice(0,i).trim().toLowerCase(), value=rule.slice(i+1).trim();
      if(prop==='color'||prop==='background-color') { if(/^(#[0-9a-f]{3,8}|[a-z]{3,20}|rgb\(\s*[0-9, %]+\))$/i.test(value)) safeStyles.push(`${prop}:${value}`); }
      if(prop==='font-size' && /^(8|9|1[0-9]|2[0-8])(px|pt|em|%)$/i.test(value)) safeStyles.push(`${prop}:${value}`);
      if(prop==='text-align' && /^(left|right|center|justify)$/i.test(value)) safeStyles.push(`${prop}:${value}`);
    }
    if(safeStyles.length) attrs+=` style="${esc(safeStyles.join(';'))}"`;
    return `<${tag.toLowerCase()}${attrs}>${['IMG','BR','HR'].includes(tag)?'':children}</${tag.toLowerCase()}>`;
  };
  return [...doc.body.childNodes].map(clean).join('');
}
function formatPostBody(source) {
  let value=String(source||'').slice(0,12000);
  const emotes={smile:'🙂', grin:'😁', wink:'😉', sad:'😢', laugh:'😂', heart:'❤️', cowboy:'🤠', thumbs:'👍', cool:'😎', horse:'🐎', sun:'☀️', fire:'🔥', clap:'👏', wave:'👋', cry:'😭', angry:'😠', star:'⭐', coffee:'☕', map:'🗺️', skull:'💀', eyes:'👀', saloon:'🥃', kiss:'😘', party:'🎉', pray:'🙏', muscle:'💪', check:'✅', question:'❓', warning:'⚠️'};
  value=esc(value);
  value=value.replace(/\[b\]([\s\S]*?)\[\/b\]/gi,'<strong>$1</strong>').replace(/\[i\]([\s\S]*?)\[\/i\]/gi,'<em>$1</em>').replace(/\[u\]([\s\S]*?)\[\/u\]/gi,'<u>$1</u>').replace(/\[s\]([\s\S]*?)\[\/s\]/gi,'<s>$1</s>');
  value=value.replace(/\[url=(https?:\/\/[^\]\s]+)\]([\s\S]*?)\[\/url\]/gi,(_,url,label)=>{ const clean=safeHttpsUrl(url.replace(/&amp;/g,'&')); return clean?`<a href="${esc(clean)}" target="_blank" rel="noopener noreferrer">${label}</a>`:label; });
  value=value.replace(/\[youtube\]([\s\S]*?)\[\/youtube\]/gi,(_,url)=>{ const embed=youtubeEmbedUrl(url.replace(/&amp;/g,'&')); return embed?`<div class="post-video"><iframe src="${esc(embed)}" title="Embedded YouTube video" loading="lazy" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`:'[invalid video link]'; });
  value=value.replace(/\[img\]([\s\S]*?)\[\/img\]/gi,(_,url)=>{ const clean=safeHttpsUrl(url.replace(/&amp;/g,'&')); return clean?`<img class="post-image" src="${esc(clean)}" alt="Post image" loading="lazy">`:''; });
  value=value.replace(/\[emote=([a-z]+)\]/gi,(_,name)=>esc(emotes[name.toLowerCase()]||'🙂'));
  return value.replace(/\r?\n/g,'<br>');
}
// Render a short homepage announcement excerpt using the same BBCode formatter
// as the full announcements page. Truncate the generated DOM rather than the
// raw BBCode, so [url=...] tags and their closing markers are never cut in half.
function formatPostPreview(source,maxLength=550) {
  const doc=new DOMParser().parseFromString(`<body>${formatPostBody(source)}</body>`,'text/html');
  // Keep the homepage card compact: link and text formatting remain, while
  // large media embeds/images stay on the full announcement page.
  doc.body.querySelectorAll('.post-video,iframe,img').forEach(node=>node.remove());
  let remaining=Math.max(1,Number(maxLength)||550), truncated=false;
  const trimChildren=parent=>{
    for(const child of [...parent.childNodes]) {
      if(remaining<=0) { parent.removeChild(child); truncated=true; continue; }
      if(child.nodeType===Node.TEXT_NODE) {
        const value=child.nodeValue||'';
        if(value.length>remaining) { child.nodeValue=value.slice(0,remaining).trimEnd(); remaining=0; truncated=true; }
        else remaining-=value.length;
      } else if(child.nodeType===Node.ELEMENT_NODE) trimChildren(child);
    }
  };
  trimChildren(doc.body);
  if(truncated) doc.body.append(doc.createTextNode('…'));
  return doc.body.innerHTML;
}
function formattingToolbar(targetId) {
  const buttons=[['b','Bold'],['i','Italic'],['u','Underline'],['url','Link'],['youtube','YouTube'],['img','Image'],['emote=smile','🙂'],['emote=grin','😁'],['emote=wink','😉'],['emote=laugh','😂'],['emote=heart','❤️'],['emote=cowboy','🤠'],['emote=horse','🐎'],['emote=fire','🔥'],['emote=clap','👏'],['emote=wave','👋'],['emote=star','⭐'],['emote=skull','💀'],['emote=party','🎉']];
  return `<div class="format-toolbar" aria-label="Formatting tools">${buttons.map(([tag,label])=>`<button type="button" class="oldbtn" data-action="format-insert" data-target="${targetId}" data-tag="${tag}" title="${label}">${label}</button>`).join('')}<span class="tiny muted">BBCode formatting</span></div>`;
}
function insertFormatTag(targetId,tag) {
  const area=document.getElementById(targetId); if(!area) return;
  const start=area.selectionStart??area.value.length, end=area.selectionEnd??area.value.length;
  const selected=area.value.slice(start,end); let insertion='';
  if(tag==='url') { const url=prompt('Paste the https:// link:','https://'); if(!url) return; const clean=safeHttpsUrl(url); if(!clean) throw new Error('Only HTTPS links are allowed.'); insertion=`[url=${clean}]${selected||clean}[/url]`; }
  else if(tag==='youtube') { const url=prompt('Paste a YouTube video or playlist URL:','https://www.youtube.com/watch?v='); if(!url) return; if(!youtubeEmbedUrl(url)) throw new Error('That YouTube URL is not valid.'); insertion=`[youtube]${url}[/youtube]`; }
  else if(tag==='img') { const url=prompt('Paste a direct HTTPS image URL:','https://'); if(!url) return; const clean=safeHttpsUrl(url); if(!clean) throw new Error('Only HTTPS image URLs are allowed.'); insertion=`[img]${clean}[/img]`; }
  else if(tag.startsWith('emote=')) insertion=`[${tag}]`;
  else insertion=`[${tag}]${selected||'text'}[/${tag}]`;
  area.setRangeText(insertion,start,end,'end'); area.focus();
}
function isMuted() { return Boolean(me?.muted_until && new Date(me.muted_until).getTime()>Date.now()); }
function assertNotMuted() { if(isMuted()&&!isStaff()) throw new Error(`Your posting privileges are muted until ${timeFmt(me.muted_until)}.`); }
function reportButton(type,id,label='Report') { return signedIn() && id && !(type==='profile'&&id===me.id) ? `<button type="button" class="comment-star report-link" data-action="report-target" data-type="${esc(type)}" data-id="${esc(id)}">⚑ ${label}</button>` : ''; }

const asset = name => `/assets/${name}`;
const routePath = () => {
  const path = location.pathname.replace(/\/{2,}/g,'/');
  if (path.startsWith('/tools/add-ons/')) return 'add-ons';
  const m = path.match(/^\/(maps|tools|add-ons|tutorials|forum|announcements|profile|register|login|settings|contact|messages|shoutbox)(?:\/|$)/);
  return m ? m[1] : 'home';
};
const params = () => new URLSearchParams(location.search);
const signedIn = () => Boolean(session?.user && me);
const isAdmin = () => me?.role === 'admin';
const isModerator = () => me?.role === 'moderator';
const isStaff = () => isAdmin() || isModerator();
const canModerateForum = () => isAdmin() || isModerator() || Boolean(me?.forum_moderator);
const mayPublishResources = (type=null) => isAdmin() || (Boolean(me?.can_upload_resources) && (!type || ['tool','addon'].includes(type)));
const canEditResource = resource => Boolean(resource && (isAdmin() || (resource.created_by === me?.id && mayPublishResources(resource.resource_type))));
const featuredModder = profile => Boolean(profile && profile.role === 'member' && profile.featured_auto);

function notify(message, type='notice') {
  const target = $('#flash');
  if (!target) return;
  target.className = type;
  target.textContent = message;
  target.classList.remove('hidden');
  clearTimeout(flashTimer);
  flashTimer = setTimeout(()=>target.classList.add('hidden'), 10000);
}

// Supabase wraps Edge Function HTTP responses in FunctionsHttpError. Read the
// response body so administrators see the actual server-side reason instead
// of only the generic "Failed to send a request" message.
async function invokeEdgeFunction(name, body) {
  if (!db) throw new Error('The Supabase database is not connected.');
  const {data,error}=await db.functions.invoke(name,{body});
  if (!error) return data;
  let detail='';
  const context=error.context;
  if (context && typeof context.json==='function') {
    try {
      const payload=await context.json();
      detail=payload?.error||payload?.message||payload?.details||'';
    } catch (_) {
      try { detail=await context.text(); } catch (_) {}
    }
  } else if (context instanceof Error) {
    detail=context.message;
  }
  if (!detail && /Failed to send a request|Failed to fetch|NetworkError/i.test(error.message||'')) {
    detail='The admin-user-management Edge Function could not be reached. Confirm that it is deployed to this Supabase project and that its CORS settings allow this website.';
  }
  throw new Error(detail || error.message || `The ${name} Edge Function failed.`);
}
function dbMissingMessage() {
  return `<div class="notice"><strong>Online database not connected yet.</strong> Add your Supabase Project URL and publishable/anon key to <code>js/config.js</code>, then run <code>sql/schema.sql</code> in your Supabase SQL Editor. This build does not save changes only in the browser.</div>`;
}
function profileFlag(p) {
  if (!p) return '';
  const src = safeUrl(p.flag_url) || (p.country_code ? `https://flagcdn.com/w40/${String(p.country_code).toLowerCase()}.png` : '');
  return src ? `<img class="user-flag" src="${esc(src)}" alt="${esc(p.country_name || p.country_code || 'Country')}" title="${esc(p.country_name || p.country_code || '')}" loading="lazy" onerror="this.style.display='none'">` : '';
}
function renderProfileBadges(badges=[]) {
  if (!badges.length) return '';
  return `<div class="profile-badges" style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:12px 0 4px;clear:both"><strong style="font-size:12px">Badges:</strong>${badges.map(b=>{
    const title = `${b.name || 'Badge'}\n${b.description || ''}`.trim();
    const image = safeHttpsUrl(b.image_url || '');
    const featuredStyle = b.slug==='featured-modder' ? 'border:2px solid #d4ad4b;background:linear-gradient(135deg,#3b2b0d,#171006);color:#ffe8a6;box-shadow:0 0 7px rgba(212,173,75,.38);padding:5px 9px' : 'border:1px solid #82713b;background:rgba(0,0,0,.42);color:#e6d9a8;padding:4px 7px';
    return `<span class="profile-badge${b.slug==='featured-modder'?' profile-badge-featured':''}" title="${esc(title)}" aria-label="${esc(title)}" style="display:inline-flex;align-items:center;gap:5px;${featuredStyle};font-size:11px;font-weight:bold"><span style="display:inline-flex;align-items:center;justify-content:center;min-width:22px;height:22px">${image?`<img src="${esc(image)}" alt="${esc(b.name)}" loading="lazy" style="width:22px;height:22px;object-fit:contain">`:'★'}</span><span>${esc(b.name || 'Badge')}</span></span>`;
  }).join('')}</div>`;
}

function profileName(p, includeFlag=true) {
  if (!p) return '<span class="muted">Unknown user</span>';
  let cls = '';
  let star = '';
  if (p.role === 'admin') { cls='staff-admin'; star='<span class="role-stars">★★</span>'; }
  else if (p.role === 'moderator') { cls='staff-moderator'; star='<span class="role-stars mod">★</span>'; }
  else if (featuredModder(p)) cls='featured-modder';
  return `<span class="${cls}">${esc(p.username || 'Unnamed')}</span>${star}${includeFlag?profileFlag(p):''}`;
}
function avatar(p, size='normal') {
  const src = safeUrl(p?.avatar_url);
  const cls = size === 'large' ? 'avatar large' : size === 'small' ? 'avatar small' : size === 'tiny' ? 'avatar tiny' : 'avatar';
  return `<img class="${cls}" src="${esc(src || asset('user_panel.png'))}" alt="${esc(p?.username || 'User avatar')}" loading="lazy" onerror="this.onerror=null;this.src='${asset('user_panel.png')}'">`;
}
function roleDescription(p) {
  if (!p) return 'Member';
  if (p.role==='admin') return 'Administrator';
  if (p.role==='moderator') return 'Moderator';
  if (p.forum_moderator) return 'Forum Moderator';
  if (p.can_upload_resources) return 'Approved Contributor';
  return featuredModder(p) ? 'Featured Modder' : 'Member';
}
function navLink(path, image, label, children=[]) {
  if (!children.length) return `<a href="${path}" title="${label}"><img src="${asset(image)}" alt="${label}"></a>`;
  return `<div class="nav-dropdown"><a class="nav-parent" href="${path}" title="${label}"><img src="${asset(image)}" alt="${label}"><span class="nav-caret">▼</span></a><div class="nav-submenu">${children.map(item=>`<a href="${item.path}">${esc(item.label)}</a>`).join('')}</div></div>`;
}
function mapNavigationItems() {
  const items = [
    {path:'/maps/',label:'All Maps'},
    {path:'/maps/?category=mp',label:'Multiplayer'},
    ...['WildWestLegends','Manhunt','Wanted','Shootout','Posse'].map(key=>({path:`/maps/?category=mp&mode=${encodeURIComponent(key)}`,label:modeLabel(key)})),
    ...modeRowsFor('custom').map(row=>({path:`/maps/?category=mp&categoryMode=${encodeURIComponent(row.mode_key)}`,label:`Custom · ${row.label}`})),
    {path:'/maps/?category=sp',label:'Singleplayer'},
    {path:'/maps/?categoryKey=coj1_category',label:'COJ 1 Categories'},
    {path:'/maps/?categoryKey=coj1_multiplayer',label:'COJ 1 · Multiplayer'},
    ...modeRowsFor('coj1_mp').map(row=>({path:`/maps/?categoryKey=coj1_multiplayer&mode=${encodeURIComponent(row.mode_key)}`,label:`COJ 1 · ${row.label}`})),
    {path:'/maps/?categoryKey=coj1_singleplayer',label:'COJ 1 · Singleplayer'},
    ...dynamicCategoryRows.filter(r=>!r.parent_key && !['coj1_category','custom_gamemodes'].includes(r.category_key)).map(r=>({path:`/maps/?categoryKey=${encodeURIComponent(r.category_key)}`,label:r.label}))
  ];
  return items;
}
function topBar() {
  let account = '';
  if (!db) {
    account = `<div class="tiny muted">Online database setup required · <a href="/login/">Login</a> · <a href="/register/">Register</a></div>`;
  } else if (signedIn()) {
    account = `<div class="userline top-userline">${avatar(me,'small')}<span class="top-account-copy">Logged in as <a href="/profile/?id=${encodeURIComponent(me.id)}">${profileName(me)}</a><br><a class="private-message-link" href="/messages/"><span class="message-icon" aria-hidden="true">✉</span> Private messages${unreadMessageCount?` <b class=\"unread-count\">${unreadMessageCount>99?'99+':unreadMessageCount}</b>`:''}</a>${isStaff()?`<br><a class="private-message-link reports-shortcut" href="/settings/?tab=reports&status=open"><span aria-hidden="true">⚑</span> Reports${openReportCount?` <b class="unread-count">${openReportCount>99?'99+':openReportCount}</b>`:''}</a>`:''}<br><span class="tiny muted">${roleDescription(me)}</span></span><button class="oldbtn" data-action="logout">Logout</button></div>`;
  } else {
    account = `<form id="quick-login" class="loginbox" style="position:static;min-width:0"><div class="inputline">Name: <input name="username" type="text" placeholder="Username" required> &nbsp; Password: <input name="password" type="password" placeholder="Password" required> <button class="oldbtn" type="submit">Login</button></div><div class="tiny"><a href="/register/">registration</a> &nbsp; <a href="/login/">forgot password?</a></div></form>`;
  }
  return `<div class="top">
    <div class="loginbox">${account}</div>
  </div>
  <div class="topmenu">
    ${navLink('/','menu_home.png','Main Site')}
    ${navLink('/maps/','menu_maps.png','Maps',mapNavigationItems())}
    ${navLink('/tutorials/','menu_tutorials.png','Tutorials',[
      {path:'/tutorials/',label:'All tutorials'},{path:'/tutorials/manuals/',label:'Manuals'},{path:'/tutorials/videos/',label:'Videos'}
    ])}
    ${navLink('/tools/','menu_tools.png','Tools',[
      {path:'/tools/tools/',label:'Tools'},{path:'/tools/add-ons/',label:'Add-ons'}
    ])}
    ${navLink('/forum/','menu_forum.png','Forum')}
    ${navLink('/contact/','menu_contact.png','Contact')}
    ${navLink('/announcements/','menu_announcements.png','Announcements')}
  </div>`;
}
function leftSidebar(stats={}) {
  const categories = `<li class="category-root-row"><div class="category-row"><a href="/maps/">All Maps</a>${categoryCountBadge(stats.all)}</div></li>`;
  const accountPanel = signedIn()
    ? `<div class="user-panel"><div class="welcome">Howdy, ${profileName(me)}</div><div><a href="/profile/?id=${encodeURIComponent(me.id)}">My profile</a></div><div><a href="/messages/">✉ Private messages${unreadMessageCount?` (${unreadMessageCount})`:''}</a></div><div><a href="/shoutbox/">▣ Community shoutbox</a></div>${isStaff()?`<div><a href="/settings/?tab=reports&status=open">⚑ Reports${openReportCount?` (${openReportCount})`:''}</a></div>`:''}<div><a href="/maps/?mine=1">My map submissions</a></div>${isStaff()?'<div><a href="/settings/">Settings</a></div>':''}</div>`
    : `<div class="user-panel">Sign in to upload maps, rate work and join the forum.<br><a href="/login/">Login</a> · <a href="/register/">Create account</a></div>`;
  return `<aside class="left">
    <h1><img src="${asset('user_panel.png')}" alt="">User Panel</h1>${accountPanel}
    <h1><img src="${asset('search_map.png')}" alt="">Search Map</h1>
    <form class="searchbox" id="sidebar-search"><input type="text" name="q" placeholder="Map name / author"><button class="oldbtn">Go</button></form>
    <h1>Categories</h1><ul class="category-group">${categories}${dynamicCategorySidebar(stats)}</ul>${coj1CategorySidebar(stats)}
    <h1><img src="${asset('ministats.png')}" alt="">miniSTATS</h1>
    <div class="mini">No. of maps: <strong>${stats.total ?? '—'}</strong><br>Pending maps: <strong>${stats.pending ?? '—'}</strong><br>No. of downloads: <strong>${stats.downloads ?? '—'}</strong></div>
    <h1><img src="${asset('top_rated_users.png')}" alt="">Top Rated Users</h1>
    <div class="mini" id="sidebar-top-users">${db ? 'Loading community rankings…' : 'Community rankings are temporarily unavailable.'}</div>
    <h1><img src="${asset('last_updated.png')}" alt="">Recent Updates</h1>
    <div class="mini" id="sidebar-recent">No maps have been published yet.</div>
    <h1><img src="${asset('top_download.png')}" alt="">Top Downloads</h1>
    <div class="mini" id="sidebar-downloads">No downloads yet.</div>
    <h1><img src="${asset('more_top_rated_maps.png')}" alt="">Top Rated Maps</h1>
    <div class="mini sidebar-top-rated-maps" id="sidebar-top-rated-maps">${db ? 'Loading map ratings…' : 'Map ratings are unavailable.'}</div>
  </aside>`;
}
function layout(content, stats={}, pageTitle='CoJ Modding') {
  document.title = `${pageTitle} - CoJ Modding`;
  const sidebarStats = {...siteStatsCache, ...(stats||{})};
  return `<div class="site-shell">${topBar()}<div class="content">${leftSidebar(sidebarStats)}<main class="right"><div id="flash" class="hidden"></div>${!SUPABASE_READY?dbMissingMessage():''}${content}</main></div>
  <footer class="footer"><a href="/">Main Site</a><a href="/maps/">Maps</a><a href="/tutorials/">Tutorials</a><a href="/tools/">Tools</a><a href="/forum/">Forum</a><a href="/announcements/">Announcements</a><div class="footer-social"><a href="https://discord.com/invite/Pm9QC3QSZM" target="_blank" rel="noopener noreferrer" aria-label="Call of Juarez Bound in Blood Discord community"><img src="/dc-community.png" alt="Call of Juarez BiB Discord community" loading="lazy"></a><a href="https://www.youtube.com/@Alfredo-CallOfJuarez" target="_blank" rel="noopener noreferrer" aria-label="Alfredo on YouTube"><img src="/yt.png" alt="Alfredo YouTube channel" loading="lazy"></a></div><div class="copyright">Community-run fan site. Not affiliated with or endorsed by Techland or Ubisoft. Game names belong to their respective owners.</div></footer></div>`;
}
async function getMyProfile() {
  if (!db || !session?.user) { me=null; return null; }
  const {data,error} = await db.from('profiles').select('*').eq('id',session.user.id).maybeSingle();
  if (error) console.warn('profile lookup',error);
  me = data || null;
  if(me?.account_status==='banned' || me?.account_status==='kicked') { moderationNotice = me.account_status==='banned' ? 'Your account has been banned. Contact the site administrator if you believe this is a mistake.' : 'Your account was kicked by site staff. It is restricted until an administrator or moderator restores it.'; await db.auth.signOut(); session=null; me=null; }
  return me;
}
async function fetchProfiles(ids) {
  const unique = [...new Set((ids||[]).filter(Boolean))];
  if (!db || !unique.length) return {};
  const {data,error} = await db.from('profiles').select('*').in('id',unique);
  if (error) { console.warn(error); return {}; }
  return Object.fromEntries((data||[]).map(p=>[p.id,p]));
}
let siteStatsCache = {};
let siteStatsFetchedAt = 0;
let siteStatsInFlight = null;
function siteStatsPlaceholders() {
  const values = {all:'',total:'',pending:'',downloads:'',sp:'',mp:'',CoJ1:'',CustomGamemodes:'',DevChoice:''};
  for (const [key] of MODE_FILTERS) values[key] = '';
  for (const row of modeCategoryRows) values[row.mode_key] = '';
  for (const row of dynamicCategoryRows) values[row.category_key] = '';
  return values;
}
async function getSiteStats(force = false) {
  if (!db) return {};
  const now = Date.now();
  if (!force && Object.keys(siteStatsCache).length && now - siteStatsFetchedAt < 15000) return {...siteStatsCache};
  if (siteStatsInFlight) return siteStatsInFlight;
  siteStatsInFlight = (async () => {
    const [mapsRes, pendingRes] = await Promise.all([
      db.from('maps').select('category,modes,developer_choice,category_keys,download_count').eq('status','published'),
      db.from('maps').select('id',{count:'exact',head:true}).eq('status','pending')
    ]);
    if (mapsRes.error) throw mapsRes.error;
    if (pendingRes.error) throw pendingRes.error;
    const maps = mapsRes.data || [];
    const counts = {all:maps.length,total:maps.length,pending:Number(pendingRes.count||0),downloads:maps.reduce((sum,m)=>sum+Number(m.download_count||0),0)};
    counts.sp = maps.filter(m=>m.category==='sp').length;
    counts.mp = maps.filter(m=>m.category==='mp').length;
    for (const key of ['WildWestLegends','Manhunt','Wanted','Shootout','Posse']) counts[key]=maps.filter(m=>(m.modes||[]).includes(key)).length;
    const coj1 = coJ1ModeKeys();
    counts.CoJ1 = maps.filter(m=>(m.modes||[]).includes('CoJ1') || mapHasAnyMode(m,coj1)).length;
    const custom = customModeKeys();
    counts.CustomGamemodes = maps.filter(m=>mapHasAnyMode(m,custom)).length;
    for (const row of modeCategoryRows) counts[row.mode_key]=maps.filter(m=>(m.modes||[]).includes(row.mode_key)).length;
    const categoryChildren=new Map();
    for (const row of dynamicCategoryRows) {
      if(!categoryChildren.has(row.parent_key||'')) categoryChildren.set(row.parent_key||'',[]);
      categoryChildren.get(row.parent_key||'').push(row.category_key);
    }
    const descendantKeys=(key,seen=new Set())=>{
      if(seen.has(key)) return seen;
      seen.add(key);
      for(const child of categoryChildren.get(key)||[]) descendantKeys(child,seen);
      return seen;
    };
    // Every category counts distinct map records, including nested descendants exactly once.
    for (const row of dynamicCategoryRows) {
      const keys=descendantKeys(row.category_key);
      counts[row.category_key]=maps.reduce((total,m)=>total+(((m.category_keys||[]).some(key=>keys.has(key)) || (m.modes||[]).some(mode=>keys.has(mode)))?1:0),0);
    }
    // Legacy CoJ 1 tags are included alongside the newer category_keys assignments.
    if(dynamicCategoryRows.some(r=>r.category_key==='coj1_category')) {
      counts.coj1_category=maps.filter(m=>(m.category_keys||[]).includes('coj1_category') || (m.modes||[]).includes('CoJ1') || mapHasAnyMode(m,coJ1ModeKeys())).length;
      counts.coj1_multiplayer=maps.filter(m=>(m.category_keys||[]).includes('coj1_multiplayer') || mapHasAnyMode(m,coJ1ModeKeys())).length;
      counts.coj1_singleplayer=maps.filter(m=>(m.category_keys||[]).includes('coj1_singleplayer') || (m.category==='sp' && (m.modes||[]).includes('CoJ1'))).length;
    }
    counts.DevChoice = maps.filter(m=>Boolean(m.developer_choice)).length;
    siteStatsCache = counts;
    siteStatsFetchedAt = Date.now();
    return {...counts};
  })();
  try {
    return await siteStatsInFlight;
  } catch (error) {
    console.warn('Sidebar map counts could not be refreshed; keeping last known values.', error);
    if (Object.keys(siteStatsCache).length) return {...siteStatsCache};
    siteStatsCache = siteStatsPlaceholders();
    return {...siteStatsCache};
  } finally {
    siteStatsInFlight = null;
  }
}
function invalidateSiteStats() { siteStatsFetchedAt = 0; }
async function renderSidebarRankings() {
  const el = $('#sidebar-top-users');
  if (!el) return;
  if (!db) {
    el.textContent = 'Community rankings are unavailable. Please check the Supabase connection.';
    return;
  }
  el.textContent = 'Loading community rankings…';
  let lastError = null;
  // Retry once: transient network failures should not leave the initial placeholder on screen.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const { data: profiles, error: profilesError } = await db
        .from('profiles')
        .select('id,username,role,featured_manual,featured_auto,country_code,country_name,flag_url')
        .order('username', { ascending: true })
        .limit(150);
      if (profilesError) throw profilesError;
      const ids = (profiles || []).map(p => p.id);
      if (!ids.length) {
        el.textContent = 'No rated modders yet.';
        return;
      }
      const { data: ratings, error: ratingsError } = await db
        .from('ratings')
        .select('target_id,value')
        .eq('target_type', 'profile')
        .in('target_id', ids);
      if (ratingsError) throw ratingsError;
      const sums = {};
      (ratings || []).forEach(r => {
        const value = sums[r.target_id] || { sum: 0, count: 0 };
        value.sum += Number(r.value) || 0;
        value.count++;
        sums[r.target_id] = value;
      });
      const ranking = (profiles || [])
        .map(p => ({ ...p, avg: sums[p.id] ? sums[p.id].sum / sums[p.id].count : 0, count: sums[p.id]?.count || 0 }))
        .filter(p => p.count > 0)
        .sort((a, b) => b.avg - a.avg || b.count - a.count || String(a.username).localeCompare(String(b.username)))
        .slice(0, 5);
      el.innerHTML = ranking.length
        ? ranking.map(p => `<div><a href="/profile/?id=${encodeURIComponent(p.id)}">${profileName(p)}</a> <span class="muted">(${p.avg.toFixed(2)} · ${p.count} rating${p.count === 1 ? '' : 's'})</span></div>`).join('')
        : 'No rated modders yet.';
      return;
    } catch (error) {
      lastError = error;
      console.warn(`Top Rated Users query failed (attempt ${attempt + 1}/2):`, error);
      if (attempt === 0) await new Promise(resolve => setTimeout(resolve, 650));
    }
  }
  el.innerHTML = `Community rankings couldn't be loaded right now. <button type="button" class="oldbtn" data-action="retry-sidebar-rankings">Try again</button>`;
  if (lastError) el.title = String(lastError.message || lastError).slice(0, 240);
}
async function renderSidebarMapLists() {
  if (!db) return;
  const [recentRes,downloadRes,topMapRes] = await Promise.all([
    db.from('maps').select('id,title').eq('status','published').order('created_at',{ascending:false}).limit(5),
    db.from('maps').select('id,title,download_count').eq('status','published').order('download_count',{ascending:false}).limit(5),
    db.from('maps').select('id,title').eq('status','published').order('created_at',{ascending:false}).limit(500)
  ]);
  const topRatingData=await fetchMapRatingData((topMapRes.data||[]).map(map=>map.id));
  const recentEl=$('#sidebar-recent'),dlEl=$('#sidebar-downloads'),ratedEl=$('#sidebar-top-rated-maps');
  if(recentEl) recentEl.innerHTML=recentRes.error?'Recent maps are temporarily unavailable.':(recentRes.data||[]).length?recentRes.data.map(m=>`<div><a href="/maps/?id=${m.id}">${esc(m.title)}</a></div>`).join(''):'No maps have been published yet.';
  if(dlEl) dlEl.innerHTML=downloadRes.error?'Download rankings are temporarily unavailable.':(downloadRes.data||[]).length?downloadRes.data.map(m=>`<div><a href="/maps/?id=${m.id}">${esc(m.title)}</a> <span class="muted">Downloads: ${Number(m.download_count)||0}</span></div>`).join(''):'No downloads yet.';
  if(ratedEl) {
    if(topMapRes.error || topRatingData.error) {
      ratedEl.textContent='Top rated maps are temporarily unavailable.';
    } else {
      const ratingMap=topRatingData.ratingMap;
      const topRated=(topMapRes.data||[])
        .filter(map=>ratingMap[map.id]?.count>0)
        .sort((a,b)=>ratingMap[b.id].avg-ratingMap[a.id].avg || ratingMap[b.id].count-ratingMap[a.id].count || String(a.title).localeCompare(String(b.title)))
        .slice(0,5);
      ratedEl.innerHTML=topRated.length?topRated.map(map=>{
        const rating=ratingMap[map.id];
        return `<div class="sidebar-top-rated-row"><a class="sidebar-top-rated-title" href="/maps/?id=${map.id}">${esc(map.title)}</a><div class="sidebar-top-rated-score">${starsDisplay(rating.avg,rating.count)} <strong>${rating.avg.toFixed(1)}/5</strong></div></div>`;
      }).join(''):'No rated maps yet.';
    }
  }
}

function youtubeEmbedUrl(value) {
  const clean = safeUrl(value);
  if (!clean) return '';
  try {
    const u = new URL(clean);
    const host = u.hostname.toLowerCase().replace(/^www\./,'');
    if (u.protocol !== 'https:' || !['youtube.com','m.youtube.com','youtu.be'].includes(host)) return '';
    const list = u.searchParams.get('list');
    if (list && /^[A-Za-z0-9_-]{5,100}$/.test(list)) return `https://www.youtube.com/embed/videoseries?list=${encodeURIComponent(list)}`;
    let id = '';
    if (host === 'youtu.be') id = u.pathname.split('/').filter(Boolean)[0] || '';
    else if (u.pathname === '/watch') id = u.searchParams.get('v') || '';
    else {
      const match = u.pathname.match(/^\/(?:embed|shorts|live)\/([A-Za-z0-9_-]{6,20})/);
      if (match) id = match[1];
    }
    return /^[A-Za-z0-9_-]{6,20}$/.test(id) ? `https://www.youtube.com/embed/${encodeURIComponent(id)}` : '';
  } catch { return ''; }
}
function renderFeaturedVideo(video) {
  const embed = youtubeEmbedUrl(video.youtube_url);
  if (!embed) return '';
  return `<article class="featured-video"><h3>${esc(video.title)}</h3><div class="video-frame"><iframe src="${esc(embed)}" title="${esc(video.title)}" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div>${video.description?`<p>${esc(video.description)}</p>`:''}</article>`;
}
async function renderHome() {
  const stats=await getSiteStats();
  const [newRes,topMapRes,newsRes,videoRes,forumRes] = await Promise.all([
    db?db.from('maps').select('*').eq('status','published').order('created_at',{ascending:false}).limit(4):Promise.resolve({data:[]}),
    db?db.from('maps').select('*').eq('status','published').order('created_at',{ascending:false}).limit(500):Promise.resolve({data:[]}),
    db?db.from('announcements').select('*').order('created_at',{ascending:false}).limit(2):Promise.resolve({data:[]}),
    db?db.from('featured_videos').select('*').eq('is_active',true).order('sort_order').order('created_at',{ascending:false}).limit(6):Promise.resolve({data:[]}),
    db?db.from('forum_topics').select('id,title,body,author_id,pinned,locked,created_at,updated_at').order('pinned',{ascending:false}).order('updated_at',{ascending:false}).limit(3):Promise.resolve({data:[]})
  ]);
  const maps=newRes.data||[];
  // Fetch ratings by the exact published map IDs used in each card list.
  const communityUploadRatingData=await fetchMapRatingData(maps.map(m=>m.id));
  const communityUploadRatingMap=communityUploadRatingData.ratingMap;
  const authors=await fetchProfiles(maps.flatMap(m=>[m.author_id,...(m.coauthor_ids||[])]));
  const homeCommentCounts=await getMapCommentCounts(maps.map(m=>m.id));
  const allRatedMaps=topMapRes?.data||[];
  const homeRatingData=await fetchMapRatingData(allRatedMaps.map(m=>m.id));
  const homeRatingMap=homeRatingData.ratingMap;
  const topRatedMaps=allRatedMaps.filter(m=>homeRatingMap[m.id]?.count>0).sort((a,b)=>homeRatingMap[b.id].avg-homeRatingMap[a.id].avg || homeRatingMap[b.id].count-homeRatingMap[a.id].count || String(a.title).localeCompare(String(b.title))).slice(0,3);
  const topRatedAuthors=await fetchProfiles(topRatedMaps.flatMap(m=>[m.author_id,...(m.coauthor_ids||[])]));
  const topRatedHtml=topMapRes?.error||homeRatingData.error?'<div class="notice">Top rated maps are temporarily unavailable. Please try again later.</div>':renderTopRatedMaps(topRatedMaps,topRatedAuthors,homeRatingMap);
  const news=newsRes.data||[];
  const featuredVideos=(videoRes?.data||[]).filter(v=>youtubeEmbedUrl(v.youtube_url));
  const latestForumTopics=forumRes?.data||[];
  const forumTopicIds=latestForumTopics.map(x=>x.id);
  const {data:forumReplyRows}=forumTopicIds.length?await db.from('forum_posts').select('topic_id').in('topic_id',forumTopicIds):{data:[]};
  const forumReplyCounts={}; (forumReplyRows||[]).forEach(row=>forumReplyCounts[row.topic_id]=(forumReplyCounts[row.topic_id]||0)+1);
  const forumAuthors=await fetchProfiles(latestForumTopics.map(x=>x.author_id));
  const latestForumHtml=forumRes?.error?'<div class="notice">Forum preview is temporarily unavailable. Please try again later.</div>':latestForumTopics.length?latestForumTopics.map(topic=>`<div class="forum-latest-row"><a href="/forum/?topic=${topic.id}"><strong>${topic.pinned?'★ PINNED · ':''}${esc(topic.title)}${topic.locked?' 🔒':''}</strong></a><div class="tiny muted">started by <a href="/profile/?id=${topic.author_id}">${profileName(forumAuthors[topic.author_id])}</a> · ${dateFmt(topic.updated_at||topic.created_at)} · ${forumReplyCounts[topic.id]||0} replies</div><div class="forum-latest-excerpt">${esc(shortText(topic.body,120))}</div></div>`).join(''):'<div class="empty">No forum topics yet. Start the first discussion!</div>' ;
  const showHomeShoutbox = signedIn() ? me?.show_shoutbox_home === true : guestShoutboxVisible;
  const shoutboxHtml=showHomeShoutbox ? await shoutboxWidget(3,false) : '<section class="shoutbox-collapsed"><span>Community Shoutbox is hidden.</span><button type="button" class="oldbtn" data-action="toggle-home-shoutbox" data-value="true">Open shoutbox</button></section>';
  const content=`${shoutboxHtml}
    <h1><span class="heading-label">Community uploads</span>New Maps</h1>
    <p class="section-subtitle">Recently submitted Call of Juarez: Bound in Blood maps.</p>
    ${newRes?.error?`<div class="notice">The map directory could not be loaded just now. Please refresh or open Maps to try again.</div>`:renderMapList(maps,authors,communityUploadRatingMap, {commentCounts:homeCommentCounts,ratingError:communityUploadRatingData.error,ratingMismatchIds:communityUploadRatingData.unexpectedIds})}
    <h1><span class="heading-label">Community favourites</span>Top Rated Maps</h1>
    ${topRatedHtml}
    <h1><span class="heading-label">From the community desk</span>Announcements</h1>
    ${newsRes?.error?'<div class="notice">Announcements are temporarily unavailable.</div>':news.length?news.map(n=>`<div class="announcement"><h2>${esc(n.title)}</h2><div class="data">${dateFmt(n.created_at)}</div>${n.image_url?`<img class="news-image" src="${esc(safeUrl(n.image_url))}" alt="">`:''}<div class="body formatted-body">${formatPostPreview(n.body,550)}</div><div class="right-aligned"><a href="/announcements/">more »</a></div></div>`).join(''):'<div class="empty">No announcements have been posted yet.</div>'}
    <h1><span class="heading-label">From the community</span>Featured Videos</h1>${videoRes?.error?'<div class="notice">Featured videos are temporarily unavailable.</div>':featuredVideos.length?`<div class="featured-video-grid">${featuredVideos.map(renderFeaturedVideo).join('')}</div>`:'<div class="empty">No featured videos have been selected yet.</div>'}
    <div class="grid-two"><div><h1><span class="heading-label">Browse the collection</span>Maps</h1><div class="panel">Browse Single Player and Multiplayer maps, filter by mode, see ratings and choose a download mirror.<p style="margin-top:8px"><a class="btn dark" href="/maps/">Open maps »</a></p></div></div><div><h1><span class="heading-label">Community corner</span>Forum</h1><div class="panel forum-latest">${latestForumHtml}<p style="margin-top:8px"><a class="btn dark" href="/forum/">Visit the forum »</a></p></div></div></div>
    `;
  app.innerHTML=layout(content,stats,'Main Site');
  if(showHomeShoutbox) startShoutboxPolling('#shoutbox-stream',3);
  await renderSidebarRankings(); await renderSidebarMapLists();
}

function starsDisplay(value, count=0) {
  const val=Math.max(0,Math.min(5,Number(value)||0));
  const filled=Math.round(val);
  return `<span class="star-row" aria-label="${val.toFixed(1)} out of 5">${[1,2,3,4,5].map(i=>`<span class="${i<=filled?'':'star-off'}">${i<=filled?'★':'☆'}</span>`).join('')}</span> <span class="tiny muted">${count?`(${count})`:'(no votes)'}</span>`;
}
function ratingButtons(type,id,currentValue=0,disabled=false) {
  if(disabled) return `<span class="tiny muted">You cannot rate your own upload.</span>`;
  if(!signedIn()) return `<span class="tiny muted">Login to rate</span>`;
  return `<span class="star-row" data-rating-widget="1">${[1,2,3,4,5].map(v=>`<button type="button" title="Rate ${v} out of 5" data-action="rate" data-target-type="${type}" data-target-id="${id}" data-value="${v}" class="${currentValue>=v?'':'star-off'}">★</button>`).join('')}</span>`;
}
function mapAvgRatings(ratings) {
  const result={};
  (ratings||[]).forEach(r=>{
    const value=Number(r.value);
    if(!r.target_id || !Number.isFinite(value)) return;
    const s=result[r.target_id]||{sum:0,count:0};
    s.sum+=value; s.count++; result[r.target_id]=s;
  });
  Object.keys(result).forEach(k=>result[k].avg=result[k].sum/result[k].count);
  return result;
}
// All map views use one rating lookup keyed by the actual map UUID. Filtering
// target_type client-side also lets us detect legacy/mis-typed rows instead
// of silently turning a failed or mismatched lookup into “(no votes)”.
async function fetchMapRatingData(mapIds) {
  const ids=[...new Set((mapIds||[]).filter(Boolean).map(String))];
  if(!db || !ids.length) return {rows:[],ratingMap:{},error:null,unexpectedRows:[],unexpectedIds:[]};
  const {data,error}=await db.from('ratings')
    .select('target_id,value,user_id,target_type')
    .in('target_id',ids)
    .limit(5000);
  if(error) {
    console.warn('Map ratings could not be loaded for map IDs:',ids,error);
    return {rows:[],ratingMap:{},error,unexpectedRows:[],unexpectedIds:[]};
  }
  const allRows=data||[];
  const isMapRating=row=>['map','maps'].includes(String(row.target_type||'').toLowerCase());
  const rows=allRows.filter(isMapRating);
  const unexpectedRows=allRows.filter(row=>!isMapRating(row));
  if(unexpectedRows.length) console.warn('Rating rows share a map ID but have a non-map target_type:',unexpectedRows.map(row=>({target_id:row.target_id,target_type:row.target_type})));
  return {rows,ratingMap:mapAvgRatings(rows),error:null,unexpectedRows,unexpectedIds:[...new Set(unexpectedRows.map(row=>row.target_id))]};
}
function renderTopRatedMaps(maps,authors={},ratingMap={}) {
  if(!maps?.length) return '<div class="empty">No rated maps yet. Be the first to rate a community map!</div>';
  return `<div class="top-rated-map-list">${maps.map((m,index)=>{
    const rating=ratingMap[m.id]||{avg:0,count:0};
    const thumbnail=(m.screenshot_urls||[])[0];
    return `<article class="top-rated-map-row"><span class="top-rated-rank">${index+1}</span><a class="top-rated-thumb" href="/maps/?id=${m.id}">${thumbnail?`<img src="${esc(safeUrl(thumbnail))}" alt="${esc(m.title)}" loading="lazy">`:'<span>No image</span>'}</a><div class="top-rated-info"><div class="top-rated-title"><a href="/maps/?id=${m.id}">${esc(m.title)}</a> ${developerChoiceBadge(m)}</div><div class="top-rated-rating">${starsDisplay(rating.avg,rating.count)}</div><div class="tiny muted">by ${profileName(authors[m.author_id])}${mapCoauthorLinks(m,authors)}</div></div></article>`;
  }).join('')}</div>`;
}
function renderMapList(maps,authors={},ratingMap={},opts={}) {
  if(!maps?.length) return `<div class="empty"><strong>No maps have been published yet.</strong><br>Once your first submission is approved, it will appear here.<br>${signedIn()?'<a href="/maps/?submit=1">Submit a map »</a>':'<a href="/register/">Create an account to submit a map »</a>'}</div>`;
  return `<div class="card-list">${maps.map(m=>{
    const author=authors[m.author_id]; const avg=ratingMap[m.id]; const shot=(m.screenshot_urls||[])[0];
    const modesInfo=m.category==='sp'?'':`<li>modes : ${esc((m.modes||[]).map(modeLabel).join(', ')||'—')}</li>`;
    return `<article class="mapa lista"><div class="img"><div class="name"><a href="/maps/?id=${m.id}">${esc(m.title)}</a> ${developerChoiceBadge(m)}</div><a href="/maps/?id=${m.id}">${shot?`<img class="preview" src="${esc(safeUrl(shot))}" alt="${esc(m.title)}" loading="lazy">`:`<div class="preview empty" style="height:124px;margin:0">No screenshot</div>`}</a></div>
      <div class="info"><div class="tiny muted">${m.status==='pending'?'Pending approval · ':''}${esc(m.category==='sp'?'Single Player':'Multiplayer')}</div><ul><li>author : <a href="/profile/?id=${m.author_id}">${profileName(author)}</a>${mapCoauthorLinks(m,authors)}</li><li>version : ${esc(m.version||'1.0')}</li><li>uploaded : ${dateFmt(m.created_at)}</li>${modesInfo}${m.category==='sp'?'':`<li>min/max players : ${m.min_players}/${m.max_players}</li>`}<li>downloads : ${Number(m.download_count||0)}</li><li><a href="/maps/?id=${m.id}#comments">comments : ${Number((opts.commentCounts||{})[m.id]||0)}</a></li></ul>
      <div class="rating">${opts.ratingError?'<span class="tiny muted">Ratings temporarily unavailable (database read failed).</span>':(opts.ratingMismatchIds||[]).includes(m.id)?'<span class="tiny muted">Rating record found with an unexpected target type.</span>':starsDisplay(avg?.avg||0,avg?.count||0)}</div><a class="download" href="/maps/?id=${m.id}">Details &amp; download mirrors »</a></div></article>`;
  }).join('')}</div>`;
}
async function renderMaps() {
  const p=params(); const id=p.get('id'); const submit=p.get('submit')==='1';
  const stats=await getSiteStats();
  if(!db) {app.innerHTML=layout(`<h1>Maps</h1><div class="empty">The map directory will be loaded from Supabase after setup.</div>`,stats,'Maps');return;}
  if(id) return renderMapDetail(id,stats);
  if(submit) return renderMapSubmit(stats);
  let query=db.from('maps').select('*').eq('status','published').order('created_at',{ascending:false});
  if(p.get('mine')==='1' && signedIn()) query=db.from('maps').select('*').eq('author_id',me.id).order('created_at',{ascending:false});
  const {data:maps,error}=await query.limit(250);
  const items=maps||[]; const authors=await fetchProfiles(items.flatMap(m=>[m.author_id,...(m.coauthor_ids||[])]));
  const ids=items.map(m=>m.id); const commentCounts=await getMapCommentCounts(ids);
  const mapRatingData=await fetchMapRatingData(ids);
  const ratingMap=mapRatingData.ratingMap;
  let filtered=items;
  const category=p.get('category')||'all';
  const selectedMode=p.get('mode');
  const selectedCategoryMode=p.get('categoryMode');
  if(category==='sp'||category==='mp') filtered=filtered.filter(m=>m.category===category);
  else if(category==='DevChoice') filtered=filtered.filter(m=>Boolean(m.developer_choice));
  if(selectedMode) filtered=filtered.filter(m=>(m.modes||[]).includes(selectedMode));
  const categoryMode=selectedCategoryMode;
  if(categoryMode) filtered=filtered.filter(m=>(m.modes||[]).includes(categoryMode));
  const categoryKey=p.get('categoryKey');
  if(categoryKey) {
    const keys=new Set([categoryKey]);
    const addDescendants=key=>dynamicCategoryRows.filter(r=>r.parent_key===key).forEach(r=>{if(!keys.has(r.category_key)){keys.add(r.category_key);addDescendants(r.category_key);}});
    addDescendants(categoryKey);
    filtered=filtered.filter(m=>{
      const tagged=(m.category_keys||[]).some(key=>keys.has(key)) || (m.modes||[]).some(mode=>keys.has(mode));
      if(tagged) return true;
      if(categoryKey==='coj1_category') return (m.modes||[]).includes('CoJ1') || mapHasAnyMode(m,coJ1ModeKeys());
      if(categoryKey==='coj1_multiplayer') return mapHasAnyMode(m,coJ1ModeKeys());
      if(categoryKey==='coj1_singleplayer') return m.category==='sp' && (m.modes||[]).includes('CoJ1');
      if(categoryKey==='custom_gamemodes') return mapHasAnyMode(m,customModeKeys());
      return false;
    });
  }
  const search=(p.get('q')||'').trim().toLowerCase();
  if(search) filtered=filtered.filter(m=>(m.title+' '+(m.description||'')+' '+(authors[m.author_id]?.username||'')+' '+(m.coauthor_names||[]).join(' ')).toLowerCase().includes(search));
  const sort=p.get('sort')||'new';
  if(sort==='rating') filtered.sort((a,b)=>(ratingMap[b.id]?.avg||0)-(ratingMap[a.id]?.avg||0));
  if(sort==='downloads') filtered.sort((a,b)=>(b.download_count||0)-(a.download_count||0));
  if(sort==='updated') filtered.sort((a,b)=>new Date(b.updated_at)-new Date(a.updated_at));
  // Show active top-level custom categories beside the standard directory filters.
  // Structural roots are shown in their dedicated navigation sections instead.
  const directoryCategoryLinks=dynamicCategoryRows
    .filter(row=>!row.parent_key && row.is_active!==false && !['coj1_category','custom_gamemodes'].includes(row.category_key) && !/official.*dlc|dlc.*maps/i.test(row.label))
    .sort((a,b)=>Number(a.sort_order||0)-Number(b.sort_order||0)||String(a.label).localeCompare(String(b.label)))
    .map(row=>`<a class="${categoryKey===row.category_key?'active':''}" href="/maps/?categoryKey=${encodeURIComponent(row.category_key)}">${esc(row.label)}</a>`)
    .join('');
  const filterLinks=`<a class="${category==='all'&&!categoryKey?'active':''}" href="/maps/">All Maps</a><a class="${category==='mp'?'active':''}" href="/maps/?category=mp">Multiplayer</a><a class="${category==='sp'?'active':''}" href="/maps/?category=sp">Singleplayer</a><a class="${category==='DevChoice'?'active':''}" href="/maps/?category=DevChoice">Developer's Choice</a>${directoryCategoryLinks}`;
  // Show Custom Gamemodes once, as a hover submenu. Hide legacy mode rows
  // whose labels are already represented by the new category children.
  const customRootForMp=dynamicCategoryRows.find(row=>row.category_key==='custom_gamemodes'&&!row.parent_key&&row.is_active!==false);
  const customChildrenForMp=customRootForMp?dynamicCategoryRows.filter(row=>row.parent_key===customRootForMp.category_key&&row.is_active!==false).sort((a,b)=>a.sort_order-b.sort_order||a.label.localeCompare(b.label)):[];
  const normalizeMpLabel=value=>String(value||'').trim().toLowerCase().replace(/[^a-z0-9]+/g,'');
  const standardMpLabels=new Set(['WildWestLegends','Manhunt','Wanted','Shootout','Posse'].map(key=>normalizeMpLabel(modeLabel(key))));
  const seenCustomChildLabelsForMp=new Set(standardMpLabels);
  const uniqueCustomChildrenForMp=customChildrenForMp.filter(row=>{
    const label=normalizeMpLabel(row.label);
    if(!label||seenCustomChildLabelsForMp.has(label)) return false;
    seenCustomChildLabelsForMp.add(label);
    return true;
  });
  const customChildLabelsForMp=new Set(uniqueCustomChildrenForMp.map(row=>normalizeMpLabel(row.label)));
  const legacyCustomModeLinksForMp=modeRowsFor('custom').filter(row=>{
    const label=normalizeMpLabel(row.label);
    return label&&!customChildLabelsForMp.has(label)&&!standardMpLabels.has(label);
  }).map(row=>`<a class="${categoryMode===row.mode_key?'active':''}" href="/maps/?category=mp&categoryMode=${encodeURIComponent(row.mode_key)}">${esc(row.label)}</a>`).join('');
  const customMpCategoryKeysForMp=new Set();
  const addCustomMpDescendants=key=>{
    if(customMpCategoryKeysForMp.has(key)) return;
    customMpCategoryKeysForMp.add(key);
    dynamicCategoryRows.filter(row=>row.parent_key===key&&row.is_active!==false).forEach(row=>addCustomMpDescendants(row.category_key));
  };
  if(customRootForMp) addCustomMpDescendants(customRootForMp.category_key);
  const customMpMenu=customRootForMp?`<div class="mp-custom-filter-group"><a class="mp-custom-filter-trigger ${categoryKey&&customMpCategoryKeysForMp.has(categoryKey)?'active':''}" href="/maps/?category=mp&categoryKey=${encodeURIComponent(customRootForMp.category_key)}">${esc(customRootForMp.label)} <span class="mp-custom-filter-arrow" aria-hidden="true">›</span></a>${uniqueCustomChildrenForMp.length?`<div class="mp-custom-filter-menu">${uniqueCustomChildrenForMp.map(row=>`<a class="${categoryKey===row.category_key?'active':''}" href="/maps/?category=mp&categoryKey=${encodeURIComponent(row.category_key)}">${esc(row.label)}</a>`).join('')}</div>`:''}</div>`:'';
  const mpSubnav=category==='mp'?`<div class="filterbar sub-filterbar mode-filterbar"><a class="${!selectedMode&&!categoryMode&&!categoryKey?'active':''}" href="/maps/?category=mp">All multiplayer modes</a>${['WildWestLegends','Manhunt','Wanted','Shootout','Posse'].map(key=>`<a class="${selectedMode===key?'active':''}" href="/maps/?category=mp&mode=${encodeURIComponent(key)}">${esc(modeLabel(key))}</a>`).join('')}${customMpMenu}${legacyCustomModeLinksForMp}${dynamicCategoryRows.filter(r=>!r.parent_key&&/official.*dlc|dlc.*maps/i.test(r.label)).map(row=>`<a class="${categoryKey===row.category_key?'active':''}" href="/maps/?category=mp&categoryKey=${encodeURIComponent(row.category_key)}">${esc(row.label)}</a>`).join('')}</div>`:'';
  const coj1Subnav=categoryKey==='coj1_category'||categoryKey==='coj1_multiplayer'||categoryKey==='coj1_singleplayer'?`<div class="filterbar sub-filterbar"><a class="${categoryKey==='coj1_category'?'active':''}" href="/maps/?categoryKey=coj1_category">All COJ 1</a><a class="${categoryKey==='coj1_multiplayer'?'active':''}" href="/maps/?categoryKey=coj1_multiplayer">Multiplayer</a><a class="${categoryKey==='coj1_singleplayer'?'active':''}" href="/maps/?categoryKey=coj1_singleplayer">Singleplayer</a></div>${categoryKey==='coj1_multiplayer'?`<div class="filterbar sub-filterbar mode-filterbar">${modeRowsFor('coj1_mp').map(row=>`<a class="${selectedMode===row.mode_key?'active':''}" href="/maps/?categoryKey=coj1_multiplayer&mode=${encodeURIComponent(row.mode_key)}">${esc(row.label)}</a>`).join('')}</div>`:''}`:'';
  const content=`<h1><span class="heading-label">Browse and filter community uploads</span>Maps <small>${filtered.length} result(s)</small></h1>
    <div class="toolbar"><form id="map-search" class="inline-form"><input type="text" name="q" placeholder="Search title, description or author" value="${esc(p.get('q')||'')}"><button class="oldbtn">Search</button></form>${signedIn()?'<a class="btn dark" href="/maps/?submit=1">Submit a map</a>':''}<label class="tiny muted">Sort: <select id="map-sort"><option value="new" ${sort==='new'?'selected':''}>Newest</option><option value="updated" ${sort==='updated'?'selected':''}>Recently updated</option><option value="rating" ${sort==='rating'?'selected':''}>Top rated</option><option value="downloads" ${sort==='downloads'?'selected':''}>Most downloaded</option></select></label></div>
    <div class="filterbar">${filterLinks}</div>${mpSubnav}${coj1Subnav}${error?`<div class="error">${esc(error.message)}</div>`:''}${renderMapList(filtered,authors,ratingMap,{commentCounts,ratingError:mapRatingData.error,ratingMismatchIds:mapRatingData.unexpectedIds})}`;
  app.innerHTML=layout(content,stats,'Maps');
  await renderSidebarRankings(); await renderSidebarMapLists();
}

async function getMapCommentCounts(ids) {
  const unique=[...new Set((ids||[]).filter(Boolean))];
  if(!db||!unique.length) return {};
  const {data,error}=await db.from('comments').select('target_id').eq('target_type','map').in('target_id',unique).limit(5000);
  if(error) { console.warn('Map comment counts unavailable',error); return {}; }
  const counts={}; (data||[]).forEach(row=>counts[row.target_id]=(counts[row.target_id]||0)+1);
  return counts;
}
async function fetchMapAuthorChoices() {
  if(!db) return [];
  const {data,error}=await db.from('profiles').select('id,username,role,country_code').order('username').limit(500);
  if(error) { console.warn('Could not load optional map co-author account list',error); return []; }
  return data||[];
}
function mapCoauthorLinks(map,profiles={}) {
  const accountIds=[...new Set(map?.coauthor_ids||[])].filter(id=>id&&id!==map?.author_id);
  const accountLinks=accountIds.map(id=>profiles[id]?`<a href="/profile/?id=${encodeURIComponent(id)}">${profileName(profiles[id])}</a>`:null).filter(Boolean);
  const names=(map?.coauthor_names||[]).map(name=>esc(name));
  const all=[...accountLinks,...names];
  return all.length?` · with ${all.join(', ')}`:'';
}
async function getCommentData(targetType,targetId) {
  const {data:comments,error}=await db.from('comments').select('*').eq('target_type',targetType).eq('target_id',targetId).order('created_at',{ascending:true}).limit(150);
  if(error) return {comments:[],profiles:{},stars:{},mine:{}};
  const profiles=await fetchProfiles((comments||[]).map(c=>c.user_id));
  const ids=(comments||[]).map(c=>c.id);
  const {data:starRows}=ids.length?await db.from('comment_stars').select('comment_id,user_id').in('comment_id',ids):{data:[]};
  const stars={},mine={};
  (starRows||[]).forEach(s=>{stars[s.comment_id]=(stars[s.comment_id]||0)+1;if(s.user_id===me?.id)mine[s.comment_id]=true;});
  return {comments:comments||[],profiles,stars,mine};
}
function renderComments(targetType,targetId,data) {
  const comments=data?.comments||[];
  return `<section class="comments" id="comments"><h2>Comments <small>${comments.length}</small></h2>
    ${comments.length?comments.map(c=>{const p=data.profiles[c.user_id];const starControl=signedIn()&&me.id===c.user_id?'':`<button class="comment-star" data-action="star-comment" data-id="${c.id}">★ ${data.stars[c.id]||0}${data.mine[c.id]?' · starred':''}</button>`;return `<div class="comment" id="comment-${c.id}">${avatar(p,'small')}<h3><a href="/profile/?id=${c.user_id}">${profileName(p)}</a> ${starControl}</h3><div class="body formatted-body">${formatPostBody(c.body)}</div><div class="meta">${dateFmt(c.created_at)} ${reportButton('profile',c.user_id,'Report user')}${(me?.id===c.user_id||isStaff())?` · <button class="comment-star" data-action="delete-comment" data-id="${c.id}">delete</button>`:''}</div></div>`;}).join(''):'<div class="empty">No comments yet.</div>'}
    ${signedIn()?`<form id="comment-form" class="panel"><input type="hidden" name="target_type" value="${targetType}"><input type="hidden" name="target_id" value="${targetId}"><label>Write a comment</label>${formattingToolbar('comment-body')}<textarea id="comment-body" name="body" maxlength="2000" required placeholder="Share your thoughts..."></textarea><div class="right-aligned"><button class="oldbtn">Post comment</button></div></form>`:'<div class="panel">Please <a href="/login/">sign in</a> to comment.</div>'}
  </section>`;
}
async function renderMapDetail(id,stats) {
  const {data:map,error}=await db.from('maps').select('*').eq('id',id).maybeSingle();
  if(error||!map) {app.innerHTML=layout(`<h1>Map not found</h1><div class="empty">This map is unavailable or has not been approved yet.</div><a href="/maps/">Return to maps »</a>`,stats,'Map');return;}
  const authorProfiles=await fetchProfiles([map.author_id,...(map.coauthor_ids||[])]); const author=authorProfiles[map.author_id];
  const [mirrorsResult,mapRatingData,commentsData]=await Promise.all([
    db.from('map_mirrors').select('*').eq('map_id',id).order('sort_order'),
    fetchMapRatingData([id]),
    getCommentData('map',id)
  ]);
  const mirrors=mirrorsResult.data||[];
  const mapRating=mapRatingData.ratingMap[id]||{avg:0,count:0};
  const myRating=mapRatingData.rows.find(row=>row.user_id===me?.id)||null;
  const p=params(); const edit=p.get('edit')==='1'; const canEdit=signedIn()&&(me.id===map.author_id||isStaff());
  const images=(map.screenshot_urls||[]).filter(s=>safeUrl(s));
  const gallery=images.length?`<div class="thumb-strip">${images.map(src=>`<img src="${esc(safeUrl(src))}" alt="${esc(map.title)} screenshot" data-action="lightbox" data-src="${esc(safeUrl(src))}">`).join('')}</div>`:'<div class="empty">No screenshots uploaded.</div>';
  const mirrorList=(mirrors||[]).length?`<ul class="nonr">${mirrors.map(m=>`<li><a href="${esc(safeUrl(m.url))}" target="_blank" rel="noopener" data-action="download-mirror" data-map-id="${map.id}"><img src="${asset('download.png')}" width="16" height="16" alt=""> ${esc(m.name)}</a></li>`).join('')}</ul>`:'<div class="empty">No download mirrors yet. The author can add one by editing this map.</div>';
  const modesInfo=map.category==='sp'?'':`<li>Modes: ${esc((map.modes||[]).map(modeLabel).join(', ')||'—')}</li>`;
  let content=`<h1><span class="heading-label">${esc(map.category==='sp'?'Single Player':'Multiplayer')} map</span>${esc(map.title)} ${developerChoiceBadge(map)}</h1>${reportButton('map',map.id,'Report map')}
    <div class="map-attributes"><span>Author: <a href="/profile/?id=${map.author_id}">${profileName(author)}</a>${mapCoauthorLinks(map,authorProfiles)}</span><span>Version: ${esc(map.version)}</span><span>Uploaded: ${dateFmt(map.created_at)}</span><span>Updated: ${dateFmt(map.updated_at)}</span><span>Downloads: ${Number(map.download_count||0)}</span><span>Status: ${esc(map.status)}</span></div>
    ${map.status!=='published'?'<div class="notice">This submission is not public yet. Only you and the staff can see it.</div>':''}
    <div class="panel"><div class="grid-two"><div><h2 style="margin-top:0">Screenshots</h2>${gallery}</div><div><h2 style="margin-top:0">Map information</h2><p>${esc(map.description).replace(/\n/g,'<br>')}</p><ul class="nonr" style="margin-top:10px"><li>Version: ${esc(map.version)}</li><li>Category: ${map.category==='sp'?'Single Player':'Multiplayer'}</li>${modesInfo}${map.category==='sp'?'':`<li>Players: ${map.min_players}–${map.max_players}</li>`}<li>Location: ${esc(map.location||'—')}</li></ul></div></div></div>
    <div class="grid-two"><div><h2>Download mirrors</h2>${mirrorList}</div><div><h2>Map rating</h2><div>${mapRatingData.error?'<span class="tiny muted">Ratings temporarily unavailable (database read failed). Please refresh.</span>':mapRatingData.unexpectedIds.includes(id)&&!mapRating.count?'<span class="tiny muted">A rating row exists for this ID but is not tagged as a map rating.</span>':starsDisplay(mapRating.avg,mapRating.count)}</div><div class="panel">Your rating: ${map.status==='published'?ratingButtons('map',id,myRating?.value||0,me?.id===map.author_id):'<span class="tiny muted">Ratings open after approval.</span>'}</div></div></div>
    ${canEdit?`<div class="right-aligned"><a class="btn dark" href="/maps/?id=${id}&edit=${edit?'0':'1'}">${edit?'Close editor':'Edit this map'}</a> ${isStaff()?`<button class="oldbtn danger" data-action="delete-map" data-id="${id}">Delete map</button>`:''}</div>`:''}`;
  if(edit && canEdit) content+=renderMapForm(map,mirrors||[],'edit',await fetchMapAuthorChoices());
  content+=map.status==='published'?renderComments('map',id,commentsData):'<div class="notice">Comments will be available after this map is published.</div>';
  app.innerHTML=layout(content,stats,'Map: '+map.title);
  await renderSidebarRankings(); await renderSidebarMapLists();
}
function syncMapModeFields(form,clearForSinglePlayer=true) {
  if(!form) return;
  const singlePlayer=form.querySelector('#map-category')?.value==='sp';
  form.querySelectorAll('[data-map-mp-mode-field], [data-map-mp-player-field], [data-map-mp-additional-category-field]').forEach(field=>{field.style.display=singlePlayer?'none':'';});
  if(singlePlayer && clearForSinglePlayer) {
    form.querySelectorAll('input[name="modes"], input[name="category_keys"]').forEach(input=>{input.checked=false;});
    saveFormDraft(form);
  }
}
function renderMapForm(map=null,mirrors=[],mode='create',authorChoices=[]) {
  const isEdit=mode==='edit';
  const values=Array.from({length:5},(_,i)=>(map?.screenshot_urls||[])[i]||'');
  const coreModes=['WildWestLegends','Manhunt','Wanted','Shootout','Posse'];
  const checkedModes=map?.category==='sp'?[]:(map?.modes||[]);
  const singlePlayerSelected=map?.category==='sp';
  const renderModeChecks=rows=>rows.map(row=>`<label class="mode-check"><input type="checkbox" name="modes" value="${esc(row.mode_key||row.key)}" ${checkedModes.includes(row.mode_key||row.key)?'checked':''}> ${esc(row.label)}</label>`).join('');
  const coreModeRows=coreModes.map(key=>({mode_key:key,label:key==='CoJ1'?'COJ 1 Category':modeLabel(key)}));
  const mirrorText=(mirrors||[]).map(m=>`${m.name}|${m.url}`).join('\n');
  const dynamicChecks=dynamicCategoryRows.length?categoryTreeHtml(null,map?.category_keys||[]):'<span class="tiny muted">No custom categories configured.</span>';
  return `<div class="panel soft"><h2>${isEdit?'Edit map information':'Submit a new map'}</h2><form id="map-form" data-mode="${mode}" ${isEdit?`data-id="${map.id}"`:''}>
    <div class="form-grid"><label for="map-title">Map title</label><input id="map-title" name="title" type="text" maxlength="100" required value="${esc(map?.title||'')}">
      <label for="map-version">Version</label><input id="map-version" name="version" type="text" maxlength="30" value="${esc(map?.version||'1.0')}">
      <label for="map-category">Category</label><select id="map-category" name="category"><option value="sp" ${map?.category==='sp'?'selected':''}>Single Player (SP)</option><option value="mp" ${!map||map.category==='mp'?'selected':''}>Multiplayer (MP)</option></select>
      <label data-map-mp-mode-field style="${singlePlayerSelected?'display:none':''}">Game categories</label><div class="mode-check-grid" data-map-mp-mode-field style="${singlePlayerSelected?'display:none':''}">${renderModeChecks(coreModeRows)}</div>
      <label data-map-mp-mode-field style="${singlePlayerSelected?'display:none':''}">COJ 1 multiplayer modes</label><div class="mode-check-grid" data-map-mp-mode-field style="${singlePlayerSelected?'display:none':''}">${modeRowsFor('coj1_mp').length?renderModeChecks(modeRowsFor('coj1_mp')):'<span class="tiny muted">No COJ 1 multiplayer modes configured.</span>'}<p class="form-note">Select COJ 1 Category above and Multiplayer as the map type to list the map under COJ 1.</p></div>
      <label data-map-mp-mode-field style="${singlePlayerSelected?'display:none':''}">Custom Gamemodes</label><div class="mode-check-grid" data-map-mp-mode-field style="${singlePlayerSelected?'display:none':''}">${modeRowsFor('custom').length?renderModeChecks(modeRowsFor('custom')):'<span class="tiny muted">No custom game modes configured.</span>'}<p class="form-note">You can select more than one game mode.</p></div>
      <label data-map-mp-additional-category-field style="${singlePlayerSelected?'display:none':''}">Additional categories</label><div class="mode-check-grid dynamic-category-checks" data-map-mp-additional-category-field style="${singlePlayerSelected?'display:none':''}">${dynamicChecks}<p class="form-note">Choose any additional categories or subcategories maintained by the site staff.</p></div>
      <label data-map-mp-player-field style="${singlePlayerSelected?'display:none':''}">Players (min / max)</label><div class="inline-form" data-map-mp-player-field style="${singlePlayerSelected?'display:none':''}"><input name="min_players" type="number" min="1" max="64" value="${map?.min_players||1}" style="width:75px"><input name="max_players" type="number" min="1" max="64" value="${map?.max_players||1}" style="width:75px"></div>
      <label for="map-location">Location</label><input id="map-location" name="location" type="text" maxlength="100" value="${esc(map?.location||'')}">
      <label for="map-account-coauthors">Co-authors with CoJ Modding accounts</label><select id="map-account-coauthors" name="coauthor_ids" multiple size="6" style="width:100%">${authorChoices.filter(p=>p.id!==me?.id&&p.id!==map?.author_id).map(p=>`<option value="${p.id}" ${(map?.coauthor_ids||[]).includes(p.id)?'selected':''}>${esc(p.username)}${p.role==='admin'?' · Admin':p.role==='moderator'?' · Moderator':''}</option>`).join('')}</select><p class="form-note">Hold Ctrl (Windows) or Command (Mac) to select multiple existing members. The uploader remains the primary owner.</p>
      <label for="map-coauthors">Additional authors without accounts (optional)</label><textarea id="map-coauthors" name="coauthor_names" maxlength="1000" placeholder="Enter one author per line. They do not need a CoJ Modding account.">${esc((map?.coauthor_names||[]).join('\n'))}</textarea><p class="form-note">You can combine existing member accounts and external collaborator names. You can edit both lists later.</p>
      <label for="map-description">Description</label><textarea id="map-description" name="description" maxlength="12000" required>${esc(map?.description||'')}</textarea>
    </div>
    <h2>Screenshots (up to 5)</h2><p class="form-note">Paste direct image links (ending in .jpg, .png, .webp, etc.) or upload image files. Files are stored in the Supabase public-media bucket, not on Neocities.</p>
    <div class="form-grid">${values.map((v,i)=>`<label>Screenshot ${i+1}</label><div><input type="url" name="screenshot_url_${i+1}" placeholder="https://…/screenshot.jpg" value="${esc(v)}"><input type="file" name="screenshot_file_${i+1}" accept="image/png,image/jpeg,image/webp,image/gif" style="margin-top:4px"></div>`).join('')}</div>
    <h2>Download mirrors</h2><p class="form-note">One mirror per line: <code>Mirror name|https://direct-download-url</code>. Use the final direct-download URL from MediaFire, Google Drive, Dropbox, etc.; see the setup guide for how to obtain it.</p>
    <textarea name="mirrors" style="width:100%;height:90px" placeholder="MediaFire | https://www.mediafire.com/file/...\nGoogle Drive | https://drive.google.com/uc?export=download&id=...">${esc(mirrorText)}</textarea>
    <div class="form-actions"><button class="oldbtn" type="submit">${isEdit?'Save changes':'Submit map'}</button><a class="btn dark" href="${isEdit?`/maps/?id=${map.id}`:'/maps/'}">Cancel</a></div>
    ${!isEdit?'<p class="form-note">New member maps enter the moderation queue. Admins and moderators can approve them before they appear publicly.</p>':''}
  </form></div>`;
}
async function renderMapSubmit(stats) {
  if(!signedIn()) {app.innerHTML=layout(`<h1>Submit a Map</h1><div class="empty">You need to <a href="/login/">sign in</a> before submitting a map.</div>`,stats,'Submit a Map');return;}
  const authorChoices=await fetchMapAuthorChoices(); app.innerHTML=layout(`<h1><span class="heading-label">Community uploads</span>Submit a Map</h1>${renderMapForm(null,[],'create',authorChoices)}`,stats,'Submit a Map');
}

async function uploadImage(file,folder='images') {
  if(!file || !db || !signedIn()) return null;
  if(!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) throw new Error('Please use a JPG, PNG, GIF or WebP image.');
  if(file.size>10*1024*1024) throw new Error('Image files must be 10 MB or smaller.');
  const ext=(file.name.split('.').pop()||'jpg').toLowerCase().replace(/[^a-z0-9]/g,'');
  const path=`${me.id}/${folder}/${crypto.randomUUID()}.${ext}`;
  const {error}=await db.storage.from('public-media').upload(path,file,{upsert:false,contentType:file.type});
  if(error) {
    const reason=error.message||'Storage rejected the upload.';
    if(/bucket.*not found|not found.*bucket/i.test(reason)) {
      throw new Error('Screenshot upload is not configured: the Supabase public-media bucket is missing. Run the supplied storage setup SQL in Supabase, then try again.');
    }
    if(/row-level security|permission|not authorized|unauthorized/i.test(reason)) {
      throw new Error(`Screenshot upload was blocked by Storage permissions (${reason}). Run the supplied public-media Storage policies SQL in Supabase.`);
    }
    throw new Error(`Could not upload ${file.name}: ${reason}`);
  }
  return db.storage.from('public-media').getPublicUrl(path).data.publicUrl;
}
function parseMirrors(text) {
  return String(text||'').split('\n').map(line=>line.trim()).filter(Boolean).map(line=>{
    const idx=line.indexOf('|');
    if(idx<0) return {name:'Download mirror',url:safeUrl(line)};
    return {name:line.slice(0,idx).trim()||'Download mirror',url:safeUrl(line.slice(idx+1).trim())};
  }).filter(m=>m.url);
}

function countryOptions(selected='PL') {
  return COUNTRIES.map(([code,name])=>`<option value="${code}" ${code===selected?'selected':''}>${esc(name)} (${code})</option>`).join('');
}
async function renderProfile() {
  if(!db) {app.innerHTML=layout(`<h1>Modder Profile</h1><div class="empty">User profiles are loaded from Supabase after setup.</div>`,{},'Profile');return;}
  const id=params().get('id') || me?.id;
  if(!id) {app.innerHTML=layout(`<h1>Modder Profile</h1><div class="empty">Please <a href="/login/">sign in</a> to see your profile, or open a profile from a user name.</div>`,{},'Profile');return;}
  const {data:p,error}=await db.from('profiles').select('*').eq('id',id).maybeSingle();
  if(error||!p) {app.innerHTML=layout(`<h1>Profile not found</h1><div class="empty">This modder profile does not exist.</div>`,{},'Profile');return;}
  const [{data:maps},{data:ratings},{data:myRating},commentsData,{data:badgeDefinitions},{data:badgeAwards}]=await Promise.all([
    db.from('maps').select('*').eq('author_id',id).eq('status','published').order('created_at',{ascending:false}),
    db.from('ratings').select('value,user_id').eq('target_type','profile').eq('target_id',id),
    signedIn()&&me.id!==id?db.from('ratings').select('value').eq('target_type','profile').eq('target_id',id).eq('user_id',me.id).maybeSingle():Promise.resolve({data:null}),
    getCommentData('profile',id),
    db.from('profile_badges').select('id,slug,name,description,image_url,is_automatic,is_active').eq('is_active',true),
    db.from('profile_badge_awards').select('badge_id').eq('user_id',id)
  ]);
  const own=signedIn()&&me.id===id;
  const privateMessageAction = !own && signedIn() && p.receive_private_messages !== false ? `<p style="margin-top:9px"><a class="btn dark" href="/messages/?to=${encodeURIComponent(p.id)}">✉ Send private message</a></p>` : (!own && signedIn() && p.receive_private_messages === false ? '<p class="form-note">This member is not accepting private messages.</p>' : '');
  const avg=(ratings||[]).length?(ratings||[]).reduce((a,r)=>a+r.value,0)/ratings.length:0;
  const profileMapRatingData=await fetchMapRatingData((maps||[]).map(m=>m.id));
  const byMap=profileMapRatingData.ratingMap;
  const awardedBadgeIds=new Set((badgeAwards||[]).map(row=>row.badge_id));
  const profileBadges=(badgeDefinitions||[]).filter(b=>b.is_automatic ? (b.slug==='featured-modder' && Boolean(p.featured_auto)) : awardedBadgeIds.has(b.id));
  const profileBadgesHtml=renderProfileBadges(profileBadges);
  const profileBg=safeHttpsUrl(p.profile_background_url||'');
  const profileCustom=sanitizeProfileHtml(p.profile_html||'');
  const content=`<h1><span class="heading-label">Community member</span>${profileName(p)}</h1>
    <div class="profile-card profile-card-custom" ${profileBg?`style="background-image:linear-gradient(90deg,rgba(0,0,0,.84),rgba(0,0,0,.72)),url('${esc(profileBg)}');background-size:cover;background-position:center"`:''}><div style="float:left;margin-right:12px">${avatar(p,'large')}</div><ul><li><strong>Username:</strong> ${profileName(p)}</li><li><strong>Country:</strong> ${esc(p.country_name||p.country_code)}</li><li><strong>Rank:</strong> ${roleDescription(p)}</li><li><strong>Joined:</strong> ${dateFmt(p.created_at)}</li><li><strong>Maps published:</strong> ${(maps||[]).length}</li><li><strong>User rating:</strong> ${starsDisplay(avg,(ratings||[]).length)}</li>${p.bio?`<li style="margin-top:7px;white-space:pre-wrap">${esc(p.bio)}</li>`:''}</ul>${profileBadgesHtml}${privateMessageAction}${reportButton('profile',p.id,'Report user')}<div style="clear:both"></div></div>${profileCustom?`<section class="profile-html-box">${profileCustom}</section>`:''}
    <div class="grid-two"><div><h2>Rate this modder</h2>${own?'<span class="tiny muted">You cannot rate your own profile.</span>':ratingButtons('profile',id,myRating?.value||0)}</div><div><h2>Featured Modder</h2><p>${featuredModder(p)?'<span class="featured-modder">Featured Modder</span> rank achieved.':'This member has not reached Featured Modder rank yet.'}</p><p class="tiny muted">Awarded automatically after publishing at least six maps, with at least six published maps each averaging 4.5/5 or higher.</p></div></div>
    ${own?`<div class="right-aligned"><a href="/profile/?id=${id}&edit=1" class="btn dark">Edit my profile</a> <button type="button" class="oldbtn danger" data-action="delete-own-account">Delete my account</button></div>`:''}
    ${own&&params().get('edit')==='1'?renderProfileEdit(p):''}
    <h1><span class="heading-label">Community uploads</span>Maps by ${esc(p.username)}</h1>${renderMapList(maps||[],{[p.id]:p,...await fetchProfiles((maps||[]).flatMap(m=>m.coauthor_ids||[]))},byMap,{commentCounts:await getMapCommentCounts((maps||[]).map(m=>m.id)),ratingError:profileMapRatingData.error,ratingMismatchIds:profileMapRatingData.unexpectedIds})}
    ${renderComments('profile',id,commentsData)}`;
  app.innerHTML=layout(content,{},`${p.username}'s Profile`);
  await renderSidebarRankings();
}
function renderProfileEdit(p) {
  return `<div class="panel soft"><h2>Customize your profile</h2><form id="profile-form">
    <div class="form-grid"><label>Username</label><input name="username" type="text" minlength="2" maxlength="24" required value="${esc(p.username)}">
      <label>Country</label><select name="country_code">${countryOptions(p.country_code)}</select>
      <label>Avatar image URL</label><input name="avatar_url" type="url" placeholder="https://…/avatar.png" value="${esc(p.avatar_url||'')}">
      <label>Upload avatar</label><input name="avatar_file" type="file" accept="image/png,image/jpeg,image/webp,image/gif">
      <label>Flag image URL override</label><input name="flag_url" type="url" placeholder="Leave blank to use country flag" value="${esc(p.flag_url||'')}">
      <label>Private messages</label><label class="checkbox-setting"><input type="checkbox" name="receive_private_messages" ${p.receive_private_messages===false?'':'checked'}> Allow other members to send me private messages</label>
      <label>Homepage shoutbox</label><label class="checkbox-setting"><input type="checkbox" name="show_shoutbox_home" ${p.show_shoutbox_home===true?'checked':''}> Show the shoutbox on my homepage by default</label>
      <label>About me</label><textarea name="bio" maxlength="1200">${esc(p.bio||'')}</textarea>
      <label>Profile background image URL</label><input name="profile_background_url" type="url" placeholder="https://…/background.jpg" value="${esc(p.profile_background_url||'')}">
      <label>Custom profile HTML</label><div><textarea name="profile_html" maxlength="10000" rows="12" placeholder="<marquee>Howdy, partner!</marquee>">${esc(p.profile_html||'')}</textarea><p class="form-note">Classic profile HTML is supported with a safety filter: text, headings, links, images, tables are not supported, and scrolling &lt;marquee&gt; text. Scripts, forms, CSS imports and unsafe embeds are stripped. You can paste HTML snippets up to 10,000 characters.</p></div>
    </div><div class="form-actions"><button class="oldbtn">Save profile</button><a class="btn dark" href="/profile/?id=${p.id}">Cancel</a></div>
    <p class="form-note">Country flags use the ISO country code (for example PL) and a public flag image source by default. You can override it with a direct image URL here.</p>
  </form></div>`;
}

function renderAuthPage(kind) {
  const isRegister=kind==='register';
  if(!db) {
    const title=isRegister?'Registration':'Login';
    app.innerHTML=layout(`<h1>${title}</h1><div class="empty">Account services are not connected yet. Add the Supabase Project URL and public key to <code>js/config.js</code>, then run <code>sql/schema.sql</code> as described in the README. No account data is stored locally.</div>`,{},title);
    return;
  }
  const content=isRegister?`<h1><span class="heading-label">Join the community</span>Registration</h1><div class="panel soft"><form id="register-form"><div class="form-grid"><label>Username</label><input name="username" type="text" minlength="2" maxlength="24" required placeholder="Your modder name"><label>E-mail</label><input name="email" type="email" required><label>Password</label><input name="password" type="password" minlength="8" required><label>Confirm password</label><input name="confirm" type="password" minlength="8" required><label>Country</label><select name="country_code">${countryOptions('PL')}</select><label>Homepage shoutbox</label><label class="checkbox-setting"><input type="checkbox" name="show_shoutbox_home"> Show the shoutbox on my homepage by default</label></div><div class="form-actions"><button class="oldbtn">Create account</button></div><p class="form-note">Please use an e-mail address you can access. Supabase may send a confirmation message depending on your Auth settings.</p></form></div>`
  :`<h1><span class="heading-label">Welcome back, gunslinger</span>Login</h1><div class="panel soft"><form id="login-form"><div class="form-grid"><label>Username</label><input name="username" type="text" autocomplete="username" required><label>Password</label><input name="password" type="password" autocomplete="current-password" required></div><div class="form-actions"><button class="oldbtn">Login</button></div></form><p class="form-note">Forgot password? Enter your e-mail and use the reset link below.</p><form id="reset-form" class="inline-form"><input name="email" type="email" placeholder="Your e-mail" required><button class="oldbtn">Send reset link</button></form></div>`;
  app.innerHTML=layout(content,{},isRegister?'Registration':'Login');
}

function resourceBasePath(route) {
  if(route==='add-ons' && location.pathname.startsWith('/tools/add-ons/')) return '/tools/add-ons/';
  return `/${route}/`;
}
function resourcePageType(route) {
  if(route==='tutorials') return 'tutorial';
  if(route==='add-ons') return 'addon';
  return 'tool';
}
async function fetchResourceSocialData(resourceIds) {
  const ids=[...new Set((resourceIds||[]).filter(Boolean))];
  if(!db||!ids.length) return {};
  const [ratingsResult,commentsResult]=await Promise.all([
    db.from('resource_ratings').select('resource_id,user_id,value').in('resource_id',ids),
    db.from('resource_comments').select('resource_id').in('resource_id',ids)
  ]);
  if(ratingsResult.error) console.warn('Resource ratings unavailable',ratingsResult.error);
  if(commentsResult.error) console.warn('Resource comment counts unavailable',commentsResult.error);
  const result={};
  ids.forEach(id=>result[id]={sum:0,ratingCount:0,average:0,commentCount:0,myRating:0});
  (ratingsResult.data||[]).forEach(row=>{
    const item=result[row.resource_id]; if(!item) return;
    item.sum+=Number(row.value)||0; item.ratingCount++;
    if(row.user_id===me?.id) item.myRating=Number(row.value)||0;
  });
  (commentsResult.data||[]).forEach(row=>{ if(result[row.resource_id]) result[row.resource_id].commentCount++; });
  Object.values(result).forEach(item=>item.average=item.ratingCount?item.sum/item.ratingCount:0);
  return result;
}
function resourceRatingButtons(resourceId,currentValue=0,disabled=false) {
  if(disabled) return '<span class="tiny muted">You cannot rate your own upload.</span>';
  if(!signedIn()) return '<span class="tiny muted">Login to rate</span>';
  return `<span class="star-row" data-rating-widget="1">${[1,2,3,4,5].map(v=>`<button type="button" title="Rate ${v} out of 5" data-action="rate-resource" data-id="${resourceId}" data-value="${v}" class="${currentValue>=v?'':'star-off'}">★</button>`).join('')}</span>`;
}
async function getResourceComments(resourceId) {
  const {data:comments,error}=await db.from('resource_comments').select('*').eq('resource_id',resourceId).order('created_at',{ascending:true}).limit(150);
  if(error) { console.warn('Resource comments unavailable',error); return {comments:[],profiles:{}}; }
  return {comments:comments||[],profiles:await fetchProfiles((comments||[]).map(c=>c.user_id))};
}
function renderResourceComments(resourceId,data) {
  const comments=data?.comments||[];
  return `<section class="comments" id="comments"><h2>Comments <small>${comments.length}</small></h2>
    ${comments.length?comments.map(c=>{const author=data.profiles[c.user_id];return `<div class="comment" id="resource-comment-${c.id}">${avatar(author,'small')}<h3><a href="/profile/?id=${c.user_id}">${profileName(author)}</a></h3><div class="body formatted-body">${formatPostBody(c.body)}</div><div class="meta">${dateFmt(c.created_at)} ${(me?.id===c.user_id||isStaff())?` · <button class="comment-star" data-action="delete-resource-comment" data-id="${c.id}">delete</button>`:''}</div></div>`;}).join(''):'<div class="empty">No comments yet.</div>'}
    ${signedIn()?`<form id="resource-comment-form" class="panel" data-resource-id="${resourceId}"><label>Write a comment</label>${formattingToolbar('resource-comment-body')}<textarea id="resource-comment-body" name="body" maxlength="2000" required placeholder="Share your thoughts..."></textarea><div class="right-aligned"><button class="oldbtn">Post comment</button></div></form>`:'<div class="panel">Please <a href="/login/">sign in</a> to comment.</div>'}
  </section>`;
}
function resourceAccessRequestPanel(type) {
  if(!['tool','addon'].includes(type)||isAdmin()||me?.can_upload_resources) return '';
  if(!signedIn()) return '<div class="panel form-note">Want to contribute tools or add-ons? <a href="/login/">Sign in</a> and request contributor access.</div>';
  if(me?.resource_upload_requested_at) return '<div class="notice">Your request for tool and add-on upload access has been sent to the administrator and is awaiting review.</div>';
  return '<div class="panel"><strong>Become a contributor</strong><p class="form-note">Members can request permission to upload tools and add-ons. The administrator reviews requests before upload access is enabled.</p><button class="oldbtn" type="button" data-action="request-resource-access">Request upload access</button></div>';
}
async function renderResources(route) {
  if(!db) {app.innerHTML=layout(`<h1>${route==='tutorials'?'Tutorials':route==='add-ons'?'Add-ons':'Tools'}</h1><div class="empty">This section will display admin-published entries after Supabase is connected.</div>`,{},route);return;}
  const type=resourcePageType(route); const basePath=resourceBasePath(route); const p=params(); const id=p.get('id'); const edit=p.get('edit')==='1'; const create=p.get('create')==='1';
  const routeParts=location.pathname.split('/').filter(Boolean);
  const subCategory=route==='tutorials' ? ({videos:'Videos',manuals:'Manuals'}[routeParts[1]]||'') : '';
  if(create&&mayPublishResources(type)) {app.innerHTML=layout(`<h1>${type==='tutorial'?'New Tutorial':type==='addon'?'New Add-on':'New Tool'}</h1>${renderResourceForm(type,null,basePath)}`,{},route);return;}
  const {data:resources,error}=await db.from('resources').select('*').eq('resource_type',type).order('created_at',{ascending:false}).limit(150);
  if(id) {
    const r=(resources||[]).find(x=>x.id===id);
    if(!r) {app.innerHTML=layout(`<h1>Entry not found</h1><a href="${basePath}">Back »</a>`,{},route);return;}
    const canEdit=canEditResource(r);
    const socialEnabled=['tool','addon'].includes(type);
    const [socialRows,commentsData]=socialEnabled?await Promise.all([fetchResourceSocialData([id]),getResourceComments(id)]):[{},null];
    const social=socialRows[id]||{average:0,ratingCount:0,commentCount:0,myRating:0};
    const videoUrl=type==='tutorial'&&String(r.category||'').toLowerCase()==='videos'?(safeUrl(r.video_url)||safeUrl(r.download_url)):'';
    const videoEmbed=videoUrl?youtubeEmbedUrl(videoUrl):'';
    const videoMarkup=videoUrl?`<section class="panel"><h2>Video tutorial</h2>${videoEmbed?`<div class="video-frame"><iframe src="${esc(videoEmbed)}" title="${esc(r.title)}" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div>`:`<p><a class="btn dark" href="${esc(videoUrl)}" target="_blank" rel="noopener noreferrer">Watch video tutorial »</a></p><p class="tiny muted">This video is hosted on an external website.</p>`}</section>`:'';
    const downloadUrl=safeUrl(r.download_url);
    const resourceStats=socialEnabled?`<div class="grid-two"><div class="panel"><h2>Rating</h2>${starsDisplay(social.average,social.ratingCount)} <strong>${social.ratingCount?social.average.toFixed(1)+'/5':'Not rated yet'}</strong><p class="tiny muted">Your rating: ${resourceRatingButtons(id,social.myRating,r.created_by===me?.id)}</p></div><div class="panel"><h2>Downloads & comments</h2><p><strong>${Number(r.download_count)||0}</strong> downloads</p><p><strong>${social.commentCount}</strong> comments</p></div></div>`:'';
    const downloadMarkup=downloadUrl?`<div class="center"><a class="btn dark" target="_blank" rel="noopener noreferrer" href="${esc(downloadUrl)}" ${socialEnabled?`data-action="resource-download" data-id="${id}"`:''}>Download / Visit »</a></div>`:'';
    let content=`<h1>${esc(r.title)}</h1><div class="data">${dateFmt(r.created_at)}${r.category?' · '+esc(r.category):''}</div>${r.image_url?`<img class="news-image" style="max-width:100%;max-height:350px" src="${esc(safeUrl(r.image_url))}" alt="">`:''}${videoMarkup}<div class="panel" style="white-space:pre-wrap;line-height:17px">${esc(r.body||r.excerpt)}</div>${downloadMarkup}${resourceStats}${canEdit?`<div class="right-aligned"><a class="btn dark" href="${basePath}?id=${id}&edit=1">Edit entry</a> <button class="oldbtn danger" data-action="delete-resource" data-id="${id}">Delete</button></div>`:''}${edit&&canEdit?renderResourceForm(type,r,basePath):''}`;
    if(socialEnabled) content+=renderResourceComments(id,commentsData);
    app.innerHTML=layout(content,{},r.title);return;
  }
  const category=p.get('category')||subCategory;
  const filtered=(resources||[]).filter(r=>!category||String(r.category||'').toLowerCase()===category.toLowerCase());
  const categories=[...new Set((resources||[]).map(r=>r.category).filter(Boolean))];
  const title=type==='tutorial'?'Tutorials':type==='addon'?'Add-ons':'Tools';
  const subNav=route==='tutorials'?`<div class="filterbar"><a class="${!category?'active':''}" href="/tutorials/">All tutorials</a><a class="${category==='Videos'?'active':''}" href="/tutorials/videos/">Videos</a><a class="${category==='Manuals'?'active':''}" href="/tutorials/manuals/">Manuals</a></div>`:route==='tools'?`<div class="filterbar"><a class="active" href="/tools/tools/">Tools</a><a href="/tools/add-ons/">Add-ons</a></div>`:'';
  const socialEnabled=['tool','addon'].includes(type);
  const socialMap=socialEnabled?await fetchResourceSocialData(filtered.map(r=>r.id)):{};
  const requestPanel=resourceAccessRequestPanel(type);
  const addButton=mayPublishResources(type)?`<div class="right-aligned"><a class="btn dark" href="${basePath}?create=1">Add ${type}</a></div>`:'';
  const content=`<h1><span class="heading-label">Community reference library</span>${title} <small>${filtered.length}</small></h1>${subNav}
    <div class="filterbar">${`<a class="${!category?'active':''}" href="${basePath}">All</a>`}${categories.map(c=>`<a class="${category===c?'active':''}" href="${basePath}?category=${encodeURIComponent(c)}">${esc(c)}</a>`).join('')}</div>
    ${requestPanel}${addButton}
    ${error?`<div class="error">${esc(error.message)}</div>`:''}
    ${(filtered.length?filtered.map(r=>{const social=socialMap[r.id]||{average:0,ratingCount:0,commentCount:0};return `<article class="resource">${r.image_url?`<img class="resource-image" src="${esc(safeUrl(r.image_url))}" alt="">`:`<div class="resource-image center" style="padding-top:29px">${type==='tutorial'?'TUTORIAL':type==='addon'?'ADD-ON':'TOOL'}</div>`}<div><h3><a href="${basePath}?id=${r.id}">${esc(r.title)}</a></h3><p>${esc(r.excerpt||shortText(r.body,250))}</p><div class="tiny muted">${dateFmt(r.created_at)}${r.category?' · '+esc(r.category):''}</div>${socialEnabled?`<div class="tiny muted resource-social-summary">${starsDisplay(social.average,social.ratingCount)} <strong>${social.ratingCount?social.average.toFixed(1)+'/5':'Not rated'}</strong> · ${Number(r.download_count)||0} downloads · <a href="${basePath}?id=${r.id}#comments">${social.commentCount} comments</a></div>`:''}<a href="${basePath}?id=${r.id}">more »</a></div></article>`;}).join(''):'<div class="empty">No entries yet. The archive files supplied for this rebuild did not contain the original Tools/Add-ons subpage text, so no legacy descriptions have been invented. An administrator can add entries here, and approved contributors can add tools and add-ons.</div>')}`;
  app.innerHTML=layout(content,{},title);
}
function renderResourceForm(type,r=null,basePath=resourceBasePath(routePath())) {
  const tutorialVideoField=type==='tutorial'?`<label for="tutorial-video-url">Video tutorial URL</label><div><input id="tutorial-video-url" name="video_url" type="url" placeholder="Paste YouTube link (e.g. https://www.youtube.com/watch?v=...) or another video URL" value="${esc(r?.video_url||'')}"><p class="form-note"><strong>For video tutorials:</strong> set Category / subpage to <b>Videos</b> and paste the YouTube URL here. YouTube videos are embedded in the tutorial page; other video links appear as an external watch link.</p></div>`:'';
  return `<div class="panel soft"><form id="resource-form" data-type="${type}" ${r?`data-id="${r.id}"`:''}><div class="form-grid"><label>Title</label><input name="title" type="text" maxlength="120" required value="${esc(r?.title||'')}"><label>Category / subpage</label><input name="category" type="text" maxlength="80" placeholder="For example: Mapping tools${type==='tutorial'?' or Videos':''}" value="${esc(r?.category||'')}">${tutorialVideoField}<label>Short description</label><textarea name="excerpt" maxlength="500">${esc(r?.excerpt||'')}</textarea><label>Full text</label><textarea name="body" maxlength="20000" required>${esc(r?.body||'')}</textarea><label>Image URL</label><input name="image_url" type="url" value="${esc(r?.image_url||'')}"><label>Upload image</label><input name="image_file" type="file" accept="image/png,image/jpeg,image/webp,image/gif"><label>Download / external URL</label><input name="download_url" type="url" value="${esc(r?.download_url||'')}"></div><div class="form-actions"><button class="oldbtn">${r?'Save changes':'Publish entry'}</button><a class="btn dark" href="${basePath}">Cancel</a></div></form></div>`;
}

async function renderAnnouncements() {
  if(!db) {app.innerHTML=layout(`<h1>Announcements</h1><div class="empty">News posts will be loaded from Supabase after setup.</div>`,{},'Announcements');return;}
  const p=params(), id=p.get('edit'), create=p.get('create')==='1';
  if(create&&isAdmin()) {app.innerHTML=layout(`<h1>New Announcement</h1>${renderAnnouncementForm()}`,{},'Announcements');return;}
  const {data:posts,error}=await db.from('announcements').select('*').order('created_at',{ascending:false}).limit(100);
  const rows=posts||[];
  let content=`<h1><span class="heading-label">News from the community</span>Announcements</h1>${isAdmin()?'<div class="right-aligned"><a href="/announcements/?create=1" class="btn dark">Post announcement</a></div>':''}${error?`<div class="error">${esc(error.message)}</div>`:''}`;
  if(id&&isAdmin()) {const selected=rows.find(x=>x.id===id);if(selected) content+=renderAnnouncementForm(selected);}
  if(!rows.length) content+='<div class="empty">No announcements have been posted yet.</div>';
  else content+=rows.map(n=>`<article class="announcement"><h2>${esc(n.title)}</h2><div class="data">${dateFmt(n.created_at)}</div>${n.image_url?`<img class="news-image" src="${esc(safeUrl(n.image_url))}" alt="${esc(n.title)}" loading="lazy">`:''}<div class="body formatted-body">${formatPostBody(n.body)}</div>${isAdmin()?`<div class="right-aligned"><a class="btn dark" href="/announcements/?edit=${n.id}">Edit</a> <button class="oldbtn" data-action="delete-announcement" data-id="${n.id}">Delete</button></div>`:''}</article>`).join('');
  app.innerHTML=layout(content,{},'Announcements');
}
function renderAnnouncementForm(n=null) {
  return `<div class="panel soft"><h2>${n?'Edit announcement':'Publish an announcement'}</h2><form id="announcement-form" ${n?`data-id="${n.id}"`:''}><div class="form-grid"><label>Headline</label><input name="title" type="text" maxlength="140" required value="${esc(n?.title||'')}"><label>Article text</label>${formattingToolbar('announcement-body')}<textarea id="announcement-body" name="body" maxlength="20000" required>${esc(n?.body||'')}</textarea><p class="form-note">Use the formatting toolbar for links, YouTube embeds, images and emotes. You can also add a featured image below.</p><label>Picture URL</label><input name="image_url" type="url" placeholder="https://…/image.jpg" value="${esc(n?.image_url||'')}"><label>Or upload a picture</label><input name="image_file" type="file" accept="image/png,image/jpeg,image/webp,image/gif"></div><div class="form-actions"><button class="oldbtn">${n?'Save changes':'Publish news'}</button><a class="btn dark" href="/announcements/">Cancel</a></div></form></div>`;
}

async function renderForum() {
  if(!db) {app.innerHTML=layout(`<h1>Forum</h1><div class="empty">The community forum will be available after Supabase is configured.</div>`,{},'Forum');return;}
  const p=params(); const topicId=p.get('topic'), categoryId=p.get('category'), newTopic=p.get('new')==='1', editTopic=p.get('editTopic');
  const {data:categories}=await db.from('forum_categories').select('*').order('sort_order').order('title');
  const cats=categories||[];
  if(topicId) return renderForumTopic(topicId,cats);
  if(editTopic) {
    const {data:t}=await db.from('forum_topics').select('*').eq('id',editTopic).maybeSingle();
    if(!t || !(canModerateForum() || (signedIn() && t.author_id===me.id))) {app.innerHTML=layout(`<h1>Edit topic</h1><div class="empty">You cannot edit this topic.</div>`,{},'Forum');return;}
    app.innerHTML=layout(`<h1>Edit topic</h1>${renderForumTopicForm(cats,t.category_id,t)}`,{},'Forum');return;
  }
  if(newTopic) {
    if(!signedIn()) {app.innerHTML=layout(`<h1>New forum topic</h1><div class="empty">Please <a href="/login/">sign in</a> to start a discussion.</div>`,{},'Forum');return;}
    app.innerHTML=layout(`<h1><span class="heading-label">Community discussions</span>New Topic</h1>${renderForumTopicForm(cats,categoryId)}`,{},'Forum');return;
  }
  let topicsQuery=db.from('forum_topics').select('*').order('pinned',{ascending:false}).order('updated_at',{ascending:false}).limit(150);
  if(categoryId) topicsQuery=topicsQuery.eq('category_id',categoryId);
  const {data:topics,error}=await topicsQuery;
  const rows=topics||[]; const authors=await fetchProfiles(rows.map(t=>t.author_id));
  const {data:posts}=rows.length?await db.from('forum_posts').select('topic_id').in('topic_id',rows.map(t=>t.id)):{data:[]};
  const postCounts={};(posts||[]).forEach(x=>postCounts[x.topic_id]=(postCounts[x.topic_id]||0)+1);
  let content=`<h1><span class="heading-label">A place for map makers</span>Community Forum</h1>
    <p class="section-subtitle">Talk about the game, mapping, tools and the community.</p>${signedIn()?`<div class="right-aligned"><a href="/forum/?new=1${categoryId?'&category='+categoryId:''}" class="btn dark">Start a new topic</a></div>`:'<div class="panel">Sign in to create a topic or reply.</div>'}
    ${error?`<div class="error">${esc(error.message)}</div>`:''}`;
  if(categoryId) {
    const cat=cats.find(c=>c.id===categoryId);
    content+=`<h2>${esc(cat?.title||'Forum category')} <small><a href="/forum/">All sections</a></small></h2>`;
    content+=renderForumTopicRows(rows,authors,postCounts);
  } else {
    content+=cats.map(c=>{
      const catTopics=rows.filter(t=>t.category_id===c.id);
      return `<section class="forum-category"><h2><a href="/forum/?category=${c.id}">${esc(c.title)}</a> <small>${esc(c.description)}</small></h2>${renderForumTopicRows(catTopics,authors,postCounts)}</section>`;
    }).join('');
    const uncategorized=rows.filter(t=>!cats.some(c=>c.id===t.category_id));
    if(uncategorized.length) content+=renderForumTopicRows(uncategorized,authors,postCounts);
    if(!cats.length) content+='<div class="empty">No forum sections have been configured yet.</div>';
  }
  app.innerHTML=layout(content,{},'Forum');
}
function renderForumTopicRows(rows,authors,counts) {
  if(!rows.length) return '<div class="empty">No discussions in this section yet.</div>';
  return rows.map(t=>`<div class="forum-row"><div><a class="forum-title" href="/forum/?topic=${t.id}">${t.pinned?'<span class="forum-pinned">★ PINNED</span> ':''}${esc(t.title)} ${t.locked?'🔒':''}</a><div class="forum-description">by <a href="/profile/?id=${t.author_id}">${profileName(authors[t.author_id])}</a> · ${dateFmt(t.created_at)}</div></div><div class="forum-stat">${counts[t.id]||0}<br>replies</div><div class="forum-stat">${dateFmt(t.updated_at)}<br>updated</div></div>`).join('');
}
function renderForumTopicForm(categories,selected='',topic=null) {
  const staffOptions = canModerateForum() ? `<label>Topic settings</label><div class="forum-topic-staff-options"><label><input type="checkbox" name="pinned" ${topic?.pinned?'checked':''}> Pin topic (keep it at the top)</label><label><input type="checkbox" name="locked" ${topic?.locked?'checked':''}> Lock topic (only staff can reply)</label></div>` : '';
  return `<div class="panel soft"><form id="forum-topic-form" ${topic?`data-id="${topic.id}"`:''}><div class="form-grid"><label>Section</label><select name="category_id" required>${(categories||[]).map(c=>`<option value="${c.id}" ${c.id===selected?'selected':''}>${esc(c.title)}</option>`).join('')}</select><label>Topic title</label><input name="title" type="text" maxlength="140" required value="${esc(topic?.title||'')}"><label>Message</label>${formattingToolbar('forum-topic-body')}<textarea id="forum-topic-body" name="body" maxlength="6000" required>${esc(topic?.body||'')}</textarea>${staffOptions}</div><div class="form-actions"><button class="oldbtn">${topic?'Save topic':'Post topic'}</button><a class="btn dark" href="${topic?`/forum/?topic=${topic.id}`:'/forum/'}">Cancel</a></div></form></div>`;
}
async function renderForumTopic(id,categories) {
  const {data:topic,error}=await db.from('forum_topics').select('*').eq('id',id).maybeSingle();
  if(error||!topic) {app.innerHTML=layout(`<h1>Topic not found</h1><a href="/forum/">Back to forum »</a>`,{},'Forum');return;}
  const [{data:posts},{data:replyAuthors},{data:author}]=await Promise.all([
    db.from('forum_posts').select('*').eq('topic_id',id).order('created_at'),
    Promise.resolve({data:null}),
    db.from('profiles').select('*').eq('id',topic.author_id).maybeSingle()
  ]);
  const ps=posts||[]; const authorMap=await fetchProfiles([topic.author_id,...ps.map(x=>x.author_id)]);
  const cat=(categories||[]).find(c=>c.id===topic.category_id);
  const isOwner=signedIn()&&me.id===topic.author_id;
  const canModerate=canModerateForum();
  let content=`<h1><span class="heading-label">${esc(cat?.title||'Forum')}</span>${topic.pinned?'<span class="forum-pinned">★ PINNED TOPIC</span> ':''}${esc(topic.title)}</h1>
    <div class="forum-post"><div class="author">${avatar(authorMap[topic.author_id])}<a href="/profile/?id=${topic.author_id}">${profileName(authorMap[topic.author_id])}</a><div class="tiny muted">${roleDescription(authorMap[topic.author_id])}</div></div><div class="post-body formatted-body">${formatPostBody(topic.body)}</div><div class="data">${dateFmt(topic.created_at)} ${reportButton('forum_topic',topic.id,'Report topic')}</div></div>
    ${ps.map(post=>`<div class="forum-post"><div class="author">${avatar(authorMap[post.author_id])}<a href="/profile/?id=${post.author_id}">${profileName(authorMap[post.author_id])}</a><div class="tiny muted">${roleDescription(authorMap[post.author_id])}</div></div><div class="post-body formatted-body">${formatPostBody(post.body)}</div><div class="data">${dateFmt(post.created_at)} ${reportButton('forum_post',post.id,'Report post')} ${(me?.id===post.author_id||canModerate)?`· <button class="comment-star" data-action="delete-forum-post" data-id="${post.id}">delete</button>`:''}</div></div>`).join('')}
    ${topic.locked&&!canModerate?'<div class="notice">This topic is locked. New replies are disabled.</div>':''}
    ${signedIn()&&(!topic.locked||canModerate)?`<div class="panel soft"><h2>Post a reply</h2><form id="forum-reply-form" data-topic-id="${id}">${formattingToolbar('forum-reply-body')}<textarea id="forum-reply-body" name="body" maxlength="6000" required placeholder="Write your reply…"></textarea><div class="right-aligned"><button class="oldbtn">Post reply</button></div></form></div>`:'<div class="panel">Sign in to reply.</div>'}
    ${canModerate?`<div class="right-aligned"><button class="oldbtn" data-action="toggle-topic" data-id="${id}" data-field="locked" data-value="${!topic.locked}">${topic.locked?'Unlock':'Lock'} topic</button> <button class="oldbtn" data-action="toggle-topic" data-id="${id}" data-field="pinned" data-value="${!topic.pinned}">${topic.pinned?'Unpin':'Pin'} topic</button> <button class="oldbtn" data-action="delete-topic" data-id="${id}">Delete topic</button></div>`:''}
    ${isOwner?`<div class="right-aligned"><a class="btn dark" href="/forum/?editTopic=${id}">Edit initial post</a></div>`:''}
    <p style="margin-top:14px"><a href="/forum/${cat?'?category='+cat.id:''}">« Back to forum</a></p>`;
  app.innerHTML=layout(content,{},topic.title);
}

function renderMapModeCategoryTable(groupKey) {
  const rows=modeCategoryRows.filter(row=>row.group_key===groupKey).sort((a,b)=>a.sort_order-b.sort_order||a.label.localeCompare(b.label));
  if(!rows.length) return '<div class="empty">No game modes configured yet.</div>';
  return `<table class="data-table"><thead><tr><th>Mode name</th><th>Order</th><th>Visible</th><th>Action</th></tr></thead><tbody>${rows.map(row=>`<tr><td><input id="modecat-label-${esc(row.mode_key)}" type="text" maxlength="45" value="${esc(row.label)}" style="width:100%"></td><td><input id="modecat-order-${esc(row.mode_key)}" type="number" value="${Number(row.sort_order)||0}" style="width:65px"></td><td><input id="modecat-active-${esc(row.mode_key)}" type="checkbox" ${row.is_active?'checked':''}></td><td><button class="oldbtn" data-action="save-map-mode-category" data-key="${esc(row.mode_key)}">Save</button></td></tr>`).join('')}</tbody></table>`;
}

async function renderSettings() {
  if(!signedIn()||!isStaff()) {app.innerHTML=layout(`<h1>Settings</h1><div class="empty">This page is available only to administrators and moderators.</div>`,{},'Settings');return;}
  const tab=params().get('tab')||'maps';
  const tabs=[['maps','Map moderation'],['forum','Forum sections']];
  if(isAdmin()) tabs.push(['map-categories','Map categories'],['users','Users'],['badges','Profile badges'],['content','Site content'],['contact-inbox','Contact inbox'],['videos','Featured videos']);
  tabs.push(['reports','Reports'],['moderation','Moderation']);
  let content=`<h1><span class="heading-label">Staff control panel</span>Settings</h1><div class="filterbar">${tabs.map(([key,label])=>`<a class="${tab===key?'active':''}" href="/settings/?tab=${key}">${label}</a>`).join('')}</div>`;
  if(tab==='maps') {
    const {data:pending,error}=await db.from('maps').select('*').eq('status','pending').order('created_at');
    const rows=pending||[]; const authors=await fetchProfiles(rows.map(m=>m.author_id));
    content+=`<h2>Pending map submissions <small>${rows.length}</small></h2>${error?`<div class="error">${esc(error.message)}</div>`:''}`;
    if(rows.length) content+=`<table class="data-table"><thead><tr><th>Map</th><th>Author</th><th>Date</th><th>Action</th></tr></thead><tbody>${rows.map(m=>`<tr><td><a href="/maps/?id=${m.id}">${esc(m.title)}</a><div class="tiny muted">${esc(m.category==='sp'?'Single Player':'Multiplayer')}${m.category==='sp'?'':` · ${(m.modes||[]).map(modeLabel).map(esc).join(', ')}`}</div></td><td><a href="/profile/?id=${m.author_id}">${profileName(authors[m.author_id])}</a></td><td>${dateFmt(m.created_at)}</td><td><button class="oldbtn" data-action="approve-map" data-id="${m.id}">Approve</button> <button class="oldbtn" data-action="reject-map" data-id="${m.id}">Reject</button> <a class="btn dark" href="/maps/?id=${m.id}&edit=1">Edit</a> <button class="oldbtn danger" data-action="delete-map" data-id="${m.id}">Delete</button></td></tr>`).join('')}</tbody></table>`;
    else content+='<div class="empty">No map submissions are waiting for approval.</div>';
    if(isAdmin()) {
      const {data:allMaps,error:allMapsError}=await db.from('maps').select('id,title,status,developer_choice,category,modes,created_at').order('created_at',{ascending:false}).limit(1000);
      content+=`<h2>Developer's Choice <small>Administrator controls</small></h2><p class="form-note">Mark any submitted, pending or published map as Developer's Choice. Only administrators can change this badge.</p>`;
      if(allMapsError) content+=`<div class="error">${esc(allMapsError.message)}</div>`;
      else if((allMaps||[]).length) content+=`<table class="data-table"><thead><tr><th>Map</th><th>Status</th><th>Badge</th><th>Action</th></tr></thead><tbody>${allMaps.map(m=>`<tr><td><a href="/maps/?id=${m.id}">${esc(m.title)}</a> ${developerChoiceBadge(m)}<div class="tiny muted">${esc(m.category==='sp'?'Single Player':'Multiplayer')}${m.category==='sp'?'':` · ${esc((m.modes||[]).map(modeLabel).join(', '))}`}</div></td><td>${esc(m.status)}</td><td>${m.developer_choice?'<span class="developer-choice-label">DEVELOPER&#39;S CHOICE</span>':'—'}</td><td><button class="oldbtn" data-action="toggle-developer-choice" data-id="${m.id}" data-value="${!m.developer_choice}">${m.developer_choice?'Remove badge':'Mark as Developer’s Choice'}</button></td></tr>`).join('')}</tbody></table>`;
      else content+='<div class="empty">No uploaded maps yet.</div>';
    }
  } else if(tab==='map-categories'&&isAdmin()) {
    content+=`<h2>Categories and subcategories <small>Flexible map classification</small></h2>
      <p class="form-note">Create categories here, then choose their section using the editable Parent / section dropdown in the table. Use “General / Other categories” for a top-level category or “COJ 1 Categories” to place it inside the COJ 1 section. Existing categories can be moved at any time.</p>
      <div class="panel soft"><h3>Add category or subcategory</h3><form id="dynamic-category-form" class="inline-form"><input name="label" maxlength="60" required placeholder="Category / subcategory name"><select name="parent_key"><option value="">General / Other categories (top level)</option>${dynamicCategoryRows.filter(r=>!r.parent_key).map(r=>`<option value="${esc(r.category_key)}">Subcategory of: ${esc(r.label)}</option>`).join('')}</select><input name="sort_order" type="number" value="50" style="width:75px"><button class="oldbtn">Add category</button></form></div>
      ${dynamicCategoryAdminRows()}
      <h2>Legacy game-mode lists</h2><p class="form-note">These preserve existing COJ 1 multiplayer and Custom Gamemodes map tags.</p>
      ${modeCategoriesError?`<div class="error">The legacy mode table is unavailable: ${esc(modeCategoriesError)}.</div>`:''}
      <div class="panel soft"><h3>Add a legacy mode</h3><form id="map-mode-category-form" class="inline-form"><select name="group_key"><option value="coj1_mp">COJ 1 → Multiplayer</option><option value="custom">Custom Gamemodes</option></select><input name="label" type="text" maxlength="45" required placeholder="New game mode"><input name="sort_order" type="number" value="50" style="width:75px" title="Display order"><button class="oldbtn">Add mode</button></form></div>
      <h2>COJ 1 → Multiplayer</h2>${renderMapModeCategoryTable('coj1_mp')}<h2>Custom Gamemodes</h2>${renderMapModeCategoryTable('custom')}`;
  } else if(tab==='reports') {
    const reportStatuses=[['open','Open'],['reviewing','Under review'],['resolved','Handled'],['dismissed','Dismissed']];
    const activeStatus=reportStatuses.some(([key])=>key===params().get('status'))?params().get('status'):'open';
    const counts={};
    await Promise.all(reportStatuses.map(async ([key])=>{
      const result=await db.from('reports').select('id',{count:'exact',head:true}).eq('status',key);
      counts[key]=Number(result.count||0);
    }));
    const {data:reports,error}=await db.from('reports').select('*').eq('status',activeStatus).order('created_at',{ascending:false}).limit(200);
    const reporters=await fetchProfiles((reports||[]).map(r=>r.reporter_id));
    content+=`<h2>Community reports <small>${counts.open||0} open · ${counts.reviewing||0} under review</small></h2>
      <div class="filterbar report-status-tabs">${reportStatuses.map(([key,label])=>`<a class="${activeStatus===key?'active':''}" href="/settings/?tab=reports&status=${key}">${label} <b>${counts[key]||0}</b></a>`).join('')}</div>
      ${error?`<div class="error">${esc(error.message)}. Confirm that the reports migration has been run.</div>`:''}`;
    if((reports||[]).length) content+=(reports||[]).map(r=>{
      const targetHref=r.target_type==='map'?`/maps/?id=${r.target_id}`:r.target_type==='profile'?`/profile/?id=${r.target_id}`:r.target_type.startsWith('forum_')?`/forum/?topic=${r.target_id}`:'';
      const actions=activeStatus==='open'?`<button class="oldbtn" data-action="report-status" data-id="${r.id}" data-status="reviewing">Start review</button> <button class="oldbtn" data-action="report-status" data-id="${r.id}" data-status="resolved">Mark handled</button> <button class="oldbtn danger" data-action="report-status" data-id="${r.id}" data-status="dismissed">Dismiss</button>`:
        activeStatus==='reviewing'?`<button class="oldbtn" data-action="report-status" data-id="${r.id}" data-status="open">Return to open</button> <button class="oldbtn" data-action="report-status" data-id="${r.id}" data-status="resolved">Mark handled</button> <button class="oldbtn danger" data-action="report-status" data-id="${r.id}" data-status="dismissed">Dismiss</button>`:
        `<button class="oldbtn" data-action="report-status" data-id="${r.id}" data-status="open">Reopen report</button>`;
      return `<article class="report-card"><div><strong>${esc(r.target_type.replace('_',' '))}</strong> · ${esc(r.reason)} ${targetHref?`<a href="${targetHref}">Open target »</a>`:`<span class="tiny muted">${esc(r.target_id)}</span>`}</div><div class="tiny muted">Reported by ${profileName(reporters[r.reporter_id])} · ${dateFmt(r.created_at)} · ${esc(r.status)}</div>${r.details?`<p>${esc(r.details)}</p>`:''}<div class="form-actions">${actions}</div></article>`;
    }).join('');
    else content+='<div class="empty">There are no reports in this folder.</div>';
  } else if(tab==='moderation') {
    const {data:users,error}=await db.from('profiles').select('id,username,role,account_status,muted_until,created_at').order('created_at',{ascending:false}).limit(250);
    const manageable=(users||[]).filter(u=>u.id!==me.id&&(isAdmin()||u.role==='member'));
    content+=`<h2>User moderation <small>Warn · mute · kick · ban</small></h2><p class="form-note">A kick signs a member out on their next page load and blocks use until staff restores the account. Ban is a persistent account restriction. Moderators can act on ordinary members; administrators can manage all other accounts.</p>${error?`<div class="error">${esc(error.message)}</div>`:''}`;
    content+=manageable.length?`<table class="data-table"><thead><tr><th>User / status</th><th>Action</th><th>Reason</th><th>Apply</th></tr></thead><tbody>${manageable.map(u=>`<tr><td><a href="/profile/?id=${u.id}">${esc(u.username)}</a><div class="tiny muted">${esc(u.role)} · ${esc(u.account_status||'active')}${u.muted_until&&new Date(u.muted_until)>new Date()?' · muted':''}</div></td><td><select id="mod-action-${u.id}"><option value="warn">Warn</option><option value="mute">Mute 24h</option><option value="kick">Kick</option><option value="ban">Ban</option><option value="unmute">Unmute</option><option value="unban">Restore account</option></select><input id="mod-hours-${u.id}" type="number" min="1" max="720" value="24" style="width:65px" title="Mute duration in hours"></td><td><input id="mod-reason-${u.id}" maxlength="500" placeholder="Reason / note"></td><td><button class="oldbtn danger" data-action="moderate-user" data-id="${u.id}">Apply</button></td></tr>`).join('')}</tbody></table>`:'<div class="empty">No manageable user accounts found.</div>';
    const {data:actions}=await db.from('moderation_actions').select('*').order('created_at',{ascending:false}).limit(50);
    content+=`<h2>Recent moderation actions</h2>${(actions||[]).map(a=>`<div class="mini">${esc(a.action)} · ${esc(a.reason||'No note')} · ${dateFmt(a.created_at)}</div>`).join('')||'<div class="empty">No moderation actions yet.</div>'}`;
  } else if(tab==='users'&&isAdmin()) {
    const {data:users,error}=await db.from('profiles').select('*').order('created_at',{ascending:false}).limit(200);
    content+=`<h2>User management <small>${users?.length||0} accounts</small></h2>
      <div class="panel"><h3>Create account for a member (no e-mail confirmation)</h3><form id="create-user-form" class="inline-form"><input name="username" type="text" maxlength="24" minlength="2" required placeholder="Login / username"><input name="email" type="email" required placeholder="E-mail address"><input name="password" type="password" minlength="8" required autocomplete="new-password" placeholder="Temporary password"><select name="country_code">${countryOptions('PL')}</select><button class="oldbtn">Create confirmed account</button></form><p class="form-note">Use this when you create the account on someone's behalf. The e-mail is marked confirmed by Supabase, so the member can sign in immediately. Share the password with them securely and ask them to change it after signing in.</p></div>
      <div class="panel"><h3>Invite a new user</h3><form id="invite-user-form" class="inline-form"><input name="email" type="email" required placeholder="E-mail"><input name="username" type="text" maxlength="24" required placeholder="Username"><select name="country_code">${countryOptions('PL')}</select><button class="oldbtn">Send invitation</button></form><p class="form-note">Invitations are sent via a secure Supabase Edge Function. Normal self-registration and invitation confirmation remain unchanged.</p></div>
      ${error?`<div class="error">${esc(error.message)}</div>`:''}
      ${(users||[]).length?`<p class="form-note">Approve members to publish their own tools and add-ons. Forum moderator access is separate from site-wide moderator permissions. Featured Modder is calculated automatically from published map ratings.</p><table class="data-table"><thead><tr><th>User / actions</th><th>Role</th><th>Contributor access</th><th>Forum moderator</th><th>Country</th><th>Featured rank</th></tr></thead><tbody>${users.map(u=>`<tr><td><div class="userline">${avatar(u,'tiny')}<span>${profileName(u)}<br><span class="tiny muted">${esc(u.id.slice(0,8))}</span></span></div><div style="display:flex;flex-direction:column;align-items:flex-start;gap:4px;margin-top:6px"><button class="oldbtn" data-action="save-user" data-id="${u.id}">Save changes</button> ${u.id!==me.id?`<button class="oldbtn danger" type="button" data-action="delete-user" data-id="${u.id}">Delete account</button>`:''}</div></td><td><select id="role-${u.id}" ${u.id===me.id?'disabled':''}><option value="member" ${u.role==='member'?'selected':''}>Member</option><option value="moderator" ${u.role==='moderator'?'selected':''}>Moderator</option><option value="admin" ${u.role==='admin'?'selected':''}>Admin</option></select></td><td><label><input id="upload-${u.id}" type="checkbox" ${u.can_upload_resources?'checked':''}> Approved</label><div class="tiny muted">${u.resource_upload_requested_at?`Requested ${dateFmt(u.resource_upload_requested_at)}`:'No pending request'}</div></td><td><label><input id="forum-mod-${u.id}" type="checkbox" ${u.forum_moderator?'checked':''}> Forum mod</label></td><td><select id="country-${u.id}">${countryOptions(u.country_code)}</select><input id="avatar-${u.id}" type="url" placeholder="Avatar URL" value="${esc(u.avatar_url||'')}" style="width:115px;margin-top:3px"><input id="flag-${u.id}" type="url" placeholder="Flag URL override" value="${esc(u.flag_url||'')}" style="width:115px;margin-top:3px"></td><td>${u.featured_auto?'<span class="featured-modder">Featured Modder</span>':'<span class="tiny muted">Not yet qualified</span>'}</td></tr>`).join('')}</tbody></table>`:'<div class="empty">No users yet.</div>'}`;
  } else if(tab==='badges'&&isAdmin()) {
    const [{data:badges,error:badgeError},{data:badgeUsers,error:userError},{data:awards,error:awardError}]=await Promise.all([
      db.from('profile_badges').select('*').order('created_at',{ascending:false}),
      db.from('profiles').select('id,username').order('username'),
      db.from('profile_badge_awards').select('*').order('awarded_at',{ascending:false}).limit(150)
    ]);
    const badgeRows=badges||[]; const userRows=badgeUsers||[]; const awardRows=awards||[];
    const userMap=Object.fromEntries(userRows.map(u=>[u.id,u])); const badgeMap=Object.fromEntries(badgeRows.map(b=>[b.id,b]));
    content+=`<h2>Profile badges <small>Images, names, descriptions and awards</small></h2>
      <p class="form-note">Create badges here, set the image URL and hover description, then award them to members. The Featured Modder badge is automatic and cannot be manually assigned.</p>
      ${badgeError?`<div class="error">${esc(badgeError.message)}</div>`:''}${userError?`<div class="error">${esc(userError.message)}</div>`:''}
      <div class="panel soft"><h3>Create a badge</h3><form id="profile-badge-form"><div class="form-grid"><label>Badge name</label><input name="name" maxlength="60" required placeholder="e.g. Community Veteran"><label>Description (shown on hover)</label><textarea name="description" maxlength="300" required placeholder="What this badge represents"></textarea><label>Badge image URL (HTTPS)</label><input name="image_url" type="url" required placeholder="https://example.com/badge.png"></div><div class="form-actions"><button class="oldbtn">Create badge</button></div></form></div>
      <h3>Existing badges</h3>${badgeRows.length?`<table class="data-table"><thead><tr><th>Badge</th><th>Name / description</th><th>Image URL</th><th>Visible</th><th>Action</th></tr></thead><tbody>${badgeRows.map(b=>`<tr><td>${b.image_url?`<img src="${esc(safeHttpsUrl(b.image_url))}" alt="" style="width:36px;height:36px;object-fit:contain" loading="lazy">`:'★'}<div class="tiny muted">${b.is_automatic?'Automatic':'Manual'}</div></td><td><input id="badge-name-${b.id}" maxlength="60" value="${esc(b.name)}" style="width:100%;margin-bottom:4px" ${b.is_automatic?'readonly':''}><textarea id="badge-desc-${b.id}" maxlength="300" rows="2" style="width:100%">${esc(b.description||'')}</textarea></td><td><input id="badge-url-${b.id}" type="url" value="${esc(b.image_url||'')}" style="width:100%"></td><td><input id="badge-active-${b.id}" type="checkbox" ${b.is_active?'checked':''} ${b.is_automatic?'disabled':''}></td><td><button class="oldbtn" data-action="save-profile-badge" data-id="${b.id}">Save</button> ${b.is_automatic?'':'<button class="oldbtn danger" data-action="delete-profile-badge" data-id="'+b.id+'">Delete</button>'}</td></tr>`).join('')}</tbody></table>`:'<div class="empty">No badges have been created yet. Run the badge SQL migration to add the automatic Featured Modder badge.</div>'}
      <h3>Award a badge to a member</h3><div class="panel"><form id="award-profile-badge-form" class="inline-form"><select name="user_id" required><option value="">Choose member</option>${userRows.map(u=>`<option value="${u.id}">${esc(u.username||'Unnamed member')}</option>`).join('')}</select><select name="badge_id" required><option value="">Choose badge</option>${badgeRows.filter(b=>!b.is_automatic&&b.is_active).map(b=>`<option value="${b.id}">${esc(b.name)}</option>`).join('')}</select><button class="oldbtn" ${badgeRows.some(b=>!b.is_automatic&&b.is_active)&&userRows.length?'':'disabled'}>Award badge</button></form></div>
      <h3>Current badge awards</h3>${awardError?`<div class="error">${esc(awardError.message)}</div>`:''}${awardRows.length?`<table class="data-table"><thead><tr><th>Member</th><th>Badge</th><th>Awarded</th><th>Action</th></tr></thead><tbody>${awardRows.map(a=>`<tr><td><a href="/profile/?id=${a.user_id}">${esc(userMap[a.user_id]?.username||a.user_id)}</a></td><td>${esc(badgeMap[a.badge_id]?.name||'Deleted badge')}</td><td>${dateFmt(a.awarded_at)}</td><td><button class="oldbtn danger" data-action="remove-profile-badge-award" data-id="${a.id}">Remove</button></td></tr>`).join('')}</tbody></table>`:'<div class="empty">No manually awarded badges yet.</div>'}`;
  } else if(tab==='forum') {
    const {data:cats,error}=await db.from('forum_categories').select('*').order('sort_order');
    content+=`<h2>Forum sections</h2>${isAdmin()?`<div class="panel"><form id="category-form" class="inline-form"><input name="title" required maxlength="80" placeholder="Section title"><input name="description" maxlength="300" placeholder="Short description" style="min-width:210px"><input name="sort_order" type="number" value="10" style="width:60px"><button class="oldbtn">Add section</button></form></div>`:''}${error?`<div class="error">${esc(error.message)}</div>`:''}`;
    content+=`<table class="data-table"><thead><tr><th>Section</th><th>Description</th><th>Order</th>${isAdmin()?'<th>Action</th>':''}</tr></thead><tbody>${(cats||[]).map(c=>`<tr><td>${esc(c.title)}</td><td>${esc(c.description)}</td><td>${c.sort_order}</td>${isAdmin()?`<td><button class="oldbtn" data-action="delete-category" data-id="${c.id}">Delete</button></td>`:''}</tr>`).join('')}</tbody></table>`;
  } else if(tab==='content'&&isAdmin()) {
    const [{data:res},{data:news}] = await Promise.all([db.from('resources').select('*').order('created_at',{ascending:false}).limit(60),db.from('announcements').select('*').order('created_at',{ascending:false}).limit(60)]);
    content+=`<h2>Content overview</h2><div class="grid-two"><div class="panel"><h3>Tutorials, tools and add-ons</h3><p>${res?.length||0} published entries.</p><p style="margin-top:7px"><a href="/tutorials/">Tutorials</a> · <a href="/tools/">Tools</a> · <a href="/tools/add-ons/">Add-ons</a></p></div><div class="panel"><h3>Announcements</h3><p>${news?.length||0} news posts.</p><p style="margin-top:7px"><a href="/announcements/">Open announcements »</a></p></div></div><p class="form-note">Administrators can manage all entries; approved contributors can publish and manage their own tools and add-ons. Forum moderators can manage discussions without receiving site-wide administrator permissions.</p>`;
  } else if(tab==='contact-inbox'&&isAdmin()) {
    const {data:messages,error}=await db.from('contact_messages').select('*').order('created_at',{ascending:false}).limit(150);
    content+=`<h2>Messages sent through the Contact page <small>${messages?.filter(m=>m.status==='new').length||0} new</small></h2>${error?`<div class="error">${esc(error.message)}. Run the private-messaging/contact/videos SQL migration first.</div>`:''}`;
    content+=(messages||[]).length?(messages||[]).map(message=>`<article class="contact-inbox-item"><div class="contact-inbox-meta"><strong>${esc(message.name)}</strong> · <a href="mailto:${esc(message.email)}">${esc(message.email)}</a> · ${dateFmt(message.created_at)} <span class="tag">${esc(message.status||'new')}</span></div><div class="contact-message-body">${esc(message.message)}</div>${message.status!=='handled'?`<button class="oldbtn" data-action="mark-contact-handled" data-id="${message.id}">Mark handled</button>`:''} <button class="oldbtn danger" data-action="delete-contact-message" data-id="${message.id}">Delete</button></article>`).join(''):'<div class="empty">No contact messages have been received.</div>';
  } else if(tab==='videos'&&isAdmin()) {
    const {data:videos,error}=await db.from('featured_videos').select('*').order('sort_order').order('created_at',{ascending:false}).limit(100);
    content+=`<h2>Featured videos and playlists</h2><p class="form-note">Paste a YouTube video, Shorts, or playlist URL. Valid videos are embedded and playable on the homepage. Only administrators can manage this list.</p>
      ${error?`<div class="error">${esc(error.message)}. Run the private-messaging/contact/videos SQL migration first.</div>`:''}
      <div class="panel soft"><h3>Add featured video / playlist</h3><form id="featured-video-form"><div class="form-grid"><label>Title</label><input name="title" maxlength="140" required placeholder="Featured video title"><label>YouTube URL</label><input name="youtube_url" type="url" required placeholder="https://www.youtube.com/watch?v=…"><label>Description</label><textarea name="description" maxlength="500" placeholder="Optional short description"></textarea><label>Display order</label><input name="sort_order" type="number" value="10"></div><div class="form-actions"><button class="oldbtn">Add to homepage</button></div></form></div>
      ${(videos||[]).length?`<table class="data-table"><thead><tr><th>Title / URL</th><th>Order</th><th>Visible</th><th>Actions</th></tr></thead><tbody>${videos.map(v=>`<tr><td><input id="fv-title-${v.id}" type="text" maxlength="140" value="${esc(v.title)}" style="width:100%;margin-bottom:4px"><input id="fv-url-${v.id}" type="url" value="${esc(v.youtube_url)}" style="width:100%"><textarea id="fv-description-${v.id}" maxlength="500" rows="2" style="width:100%;margin-top:4px">${esc(v.description||'')}</textarea></td><td><input id="fv-order-${v.id}" type="number" value="${Number(v.sort_order)||0}" style="width:55px"></td><td><input id="fv-active-${v.id}" type="checkbox" ${v.is_active?'checked':''}></td><td><button class="oldbtn" data-action="save-featured-video" data-id="${v.id}">Save</button> <button class="oldbtn danger" data-action="delete-featured-video" data-id="${v.id}">Delete</button></td></tr>`).join('')}</tbody></table>`:'<div class="empty">No featured videos yet.</div>'}`;
  } else {
    content+='<div class="empty">This settings section is not available for your role.</div>';
  }
  app.innerHTML=layout(content,{},'Settings');
}

function renderContact() {
  const contactHtml = `<h1><span class="heading-label">Get in touch</span>Contact</h1>
    <div class="panel"><p>You can contact the site administrator directly: <strong>Alfredo</strong>. Visit <a href="https://cojmodding.neocities.org/profile/?id=2fcbb309-2612-431f-b38e-0f830983d294">Alfredo's profile</a> or use the contact form below.</p>
    <p style="margin-top:9px">Your message will appear in the administrator's on-site Contact inbox. Please include a working e-mail address so Alfredo can reply.</p></div>
    <div class="panel soft"><h2>Send a message to Alfredo</h2>${db?`<form id="contact-form"><div class="form-grid"><label>Your name</label><input name="name" type="text" minlength="2" maxlength="80" required><label>E-mail address</label><input name="email" type="email" maxlength="254" required><label>Message</label><textarea name="message" minlength="5" maxlength="5000" required></textarea></div><div class="form-actions"><button class="oldbtn">Send contact message</button></div></form>`:'<div class="notice">The online database is not connected, so the contact form cannot submit yet.</div>'}</div>
    <div class="panel modsite-links"><h2>Other Call of Juarez modding communities</h2><p>If CoJ Modding is ever unavailable, you can still find Call of Juarez mods and community content at these sites:</p><ul>
      <li><a href="https://www.moddb.com/games/call-of-juarez-bound-in-blood/" target="_blank" rel="noopener noreferrer">ModDB – Call of Juarez: Bound in Blood</a></li>
      <li><a href="https://www.moddb.com/games/call-of-juarez" target="_blank" rel="noopener noreferrer">ModDB – Call of Juarez</a></li>
      <li><a href="https://cowboyua.blogspot.com/" target="_blank" rel="noopener noreferrer">Cowboy UA – Call of Juarez community blog</a></li>
    </ul></div>`;
  app.innerHTML=layout(contactHtml,{},'Contact');
}

async function refreshUnreadMessageCount() {
  unreadMessageCount = 0;
  if (!db || !session?.user) return;
  try {
    const {count,error}=await db.from('private_messages').select('id',{count:'exact',head:true}).eq('recipient_id',session.user.id).is('read_at',null);
    if (!error) unreadMessageCount = Number(count||0);
  } catch (error) { console.warn('Unread private message count unavailable',error); }
}

async function refreshOpenReportCount() {
  openReportCount=0;
  if(!db||!signedIn()||!isStaff()) return;
  try {
    const {count,error}=await db.from('reports').select('id',{count:'exact',head:true}).in('status',['open','reviewing']);
    if(!error) openReportCount=Number(count||0);
  } catch(error) { console.warn('Open report count unavailable',error); }
}


function insertPlainText(targetId,text) {
  const area=document.getElementById(targetId); if(!area) return;
  const start=area.selectionStart??area.value.length, end=area.selectionEnd??area.value.length;
  area.setRangeText(text,start,end,'end'); area.focus();
}
function shoutboxEmojiToolbar(targetId, compact=false) {
  const emojis=['🤠','🙂','😁','😉','😂','🤣','😎','😍','😘','😊','😅','😆','🙃','😜','🤪','🤔','🤨','😐','😴','😭','😢','😡','🤬','😱','😇','🥳','🤯','🤗','🫡','🫠','❤️','🧡','💛','💚','💙','💜','🖤','🤍','💔','💕','💯','👍','👎','👏','🙌','🙏','🤝','💪','👌','✌️','🤞','🤟','👋','✋','🖐️','🤙','👀','🔥','⭐','🌟','✨','🎉','🎊','🏆','✅','❌','⚠️','❓','❗','💀','☠️','🐎','🤠','🌵','🏜️','🌄','🗺️','🎮','🛠️','🔫','🚂','🏇','🤘','☀️','🌙'];
  const visibleCount=compact?8:20;
  const makeButtons=list=>list.map(emoji=>`<button type="button" class="oldbtn emoji-button" data-action="shoutbox-emote" data-target="${targetId}" data-emoji="${emoji}" title="Insert ${emoji}">${emoji}</button>`).join('');
  const visible=emojis.slice(0,visibleCount),extra=emojis.slice(visibleCount);
  return `<div class="shoutbox-emojis" aria-label="Shoutbox emoji"><div class="shoutbox-emojis-primary">${makeButtons(visible)}<button type="button" class="oldbtn emoji-more" data-action="toggle-shoutbox-emojis" aria-expanded="false">More</button></div><div class="shoutbox-emojis-extra" hidden>${makeButtons(extra)}</div></div>`;
}
async function getShoutboxMarkup(limit=30) {
  if(!db) return '<div class="empty">Connect the online database to use the community shoutbox.</div>';
  const {data:rows,error}=await db.from('shoutbox_messages').select('id,user_id,body,created_at').order('created_at',{ascending:false}).limit(limit);
  if(error) return `<div class="error">${esc(error.message)}. Run the new profile/reports/shoutbox SQL migration first.</div>`;
  if(!rows?.length) return '<div class="empty">The shoutbox is quiet. Start the conversation!</div>';
  const authors=await fetchProfiles(rows.map(row=>row.user_id));
  return rows.map(row=>`<article class="shoutbox-message"><div class="shoutbox-author">${avatar(authors[row.user_id],'tiny')} <a href="/profile/?id=${row.user_id}">${profileName(authors[row.user_id])}</a> <span class="tiny muted">${timeFmt(row.created_at)}</span>${isStaff()?`<button class="comment-star" data-action="delete-shoutbox-message" data-id="${row.id}" title="Remove message">×</button>`:''}</div><div class="shoutbox-body formatted-body">${formatPostBody(row.body)}</div></article>`).join('');
}
function shoutboxMarkupVersion(markup) {
  let hash=2166136261;
  for(let i=0;i<markup.length;i++) { hash^=markup.charCodeAt(i); hash=Math.imul(hash,16777619); }
  return `${markup.length}-${(hash>>>0).toString(36)}`;
}
async function refreshShoutboxStream(container,limit=30) {
  if(!container || !db || shoutboxRefreshInFlight) return;
  shoutboxRefreshInFlight=true;
  try {
    const markup=await getShoutboxMarkup(limit);
    const version=shoutboxMarkupVersion(markup);
    if(container.dataset.shoutboxVersion===version) return;
    const previousScrollTop=container.scrollTop;
    container.innerHTML=markup;
    container.dataset.shoutboxVersion=version;
    if(previousScrollTop>0) container.scrollTop=Math.min(previousScrollTop,Math.max(0,container.scrollHeight-container.clientHeight));
  } finally { shoutboxRefreshInFlight=false; }
}
function startShoutboxPolling(selector,limit=30) {
  if(shoutboxTimer) window.clearInterval(shoutboxTimer);
  shoutboxTimer=window.setInterval(()=>{
    if(document.hidden || shoutboxRefreshInFlight) return;
    const target=$(selector);
    if(target) refreshShoutboxStream(target,limit).catch(err=>console.warn('Shoutbox refresh failed',err));
  },30000);
}
async function shoutboxWidget(limit=5,full=false) {
  const title=full?'Community Shoutbox':'Community Shoutbox';
  const hint=full?'The latest community messages. New messages are checked periodically.':'Quick messages from the CoJ Modding community.';
  const form=signedIn()?`<form id="shoutbox-form" class="shoutbox-form"><label class="visually-hidden" for="shoutbox-body">Write a quick message (300 characters maximum)</label>${shoutboxEmojiToolbar('shoutbox-body',!full)}<div class="shoutbox-compose"><textarea id="shoutbox-body" name="body" maxlength="300" rows="${full?2:1}" required placeholder="Howdy, partner…"></textarea><div class="form-actions"><button class="oldbtn" type="submit">Shout!</button></div></div></form>`:'<div class="notice shoutbox-signin">Sign in to write in the shoutbox. You can still read the latest messages.</div>';
  const rows=await getShoutboxMarkup(limit);
  const version=shoutboxMarkupVersion(rows);
  return `<section class="shoutbox-panel ${full?'shoutbox-full':'shoutbox-compact'}"><div class="shoutbox-title-row"><h1><span class="heading-label">${full?'The community saloon':'Community chat'}</span>${title}</h1><span class="shoutbox-actions"><a class="shoutbox-open-link" href="/shoutbox/">${full?'Back to homepage »':'Open shoutbox »'}</a>${!full?'<button type="button" class="oldbtn shoutbox-hide" data-action="toggle-home-shoutbox" data-value="false">Hide</button>':''}</span></div>${full?`<p class="section-subtitle">${hint}</p>`:''}<div id="shoutbox-stream" class="shoutbox-stream" data-shoutbox-version="${version}">${rows}</div>${form}</section>`;
}
async function renderShoutbox() {
  const content=await shoutboxWidget(40,true);
  app.innerHTML=layout(content,{},'Community Shoutbox');
  startShoutboxPolling('#shoutbox-stream',40);
}
async function handleShoutboxSubmit(form) {
  if(!signedIn()) throw new Error('Sign in before posting in the shoutbox.');
  assertNotMuted();
  const body=String(new FormData(form).get('body')||'').trim();
  if(!body) throw new Error('Write a message first.');
  if(body.length>300) throw new Error('Shoutbox messages are limited to 300 characters.');
  const {error}=await db.from('shoutbox_messages').insert({user_id:me.id,body});
  if(error) throw error;
  form.reset();
  await refreshShoutboxStream($('#shoutbox-stream'),routePath()==='home'?3:40);
  notify('Your shoutbox message was posted.','ok');
}

async function renderMessages() {
  if (!signedIn()) {
    app.innerHTML=layout(`<h1>Private messages</h1><div class="empty">Please <a href="/login/">sign in</a> to read and send private messages.</div>`,{},'Private Messages');
    return;
  }
  const targetId=params().get('to')||params().get('with')||'';
  if (targetId) {
    if (!/^[0-9a-f-]{36}$/i.test(targetId) || targetId===me.id) {
      app.innerHTML=layout(`<h1>Private messages</h1><div class="error">That conversation address is invalid.</div>`,{},'Private Messages'); return;
    }
    const {data:recipient,error:recipientError}=await db.from('profiles').select('*').eq('id',targetId).maybeSingle();
    if(recipientError||!recipient) {app.innerHTML=layout(`<h1>Private messages</h1><div class="empty">That user could not be found.</div>`,{},'Private Messages');return;}
    const {data:thread,error}=await db.from('private_messages').select('*').or(`and(sender_id.eq.${me.id},recipient_id.eq.${targetId}),and(sender_id.eq.${targetId},recipient_id.eq.${me.id})`).order('created_at',{ascending:true}).limit(300);
    if(error) {app.innerHTML=layout(`<h1>Private messages</h1><div class="error">${esc(error.message)}. Run the private-messaging SQL migration first.</div>`,{},'Private Messages');return;}
    const unread=(thread||[]).filter(message=>message.recipient_id===me.id&&!message.read_at).map(message=>message.id);
    if(unread.length) {await db.from('private_messages').update({read_at:new Date().toISOString()}).in('id',unread);await refreshUnreadMessageCount();}
    const canSend=recipient.receive_private_messages!==false;
    const messagesHtml=(thread||[]).length?(thread||[]).map(message=>`<article class="private-message ${message.sender_id===me.id?'mine':'theirs'}"><div class="private-message-head">${message.sender_id===me.id?'You':esc(recipient.username)} · ${timeFmt(message.created_at)}</div><div class="private-message-body formatted-body">${formatPostBody(message.body)}</div>${reportButton('private_message',message.id,'Report message')}${message.sender_id===me.id&&message.read_at?'<div class="tiny muted">Read</div>':''}</article>`).join(''):'<div class="empty">No messages in this conversation yet. Say hello!</div>';
    const content=`<h1><span class="heading-label"><a href="/messages/">Inbox</a></span>Conversation with ${profileName(recipient)}</h1><div class="right-aligned"><a href="/messages/" class="btn dark">Back to inbox</a> <a href="/profile/?id=${recipient.id}" class="btn dark">View profile</a></div><div class="message-thread">${messagesHtml}</div>${canSend?`<div class="panel soft"><h2>Write a private message</h2><form id="private-message-form" data-recipient-id="${recipient.id}">${formattingToolbar('private-message-body-input')}<textarea id="private-message-body-input" name="body" maxlength="5000" required placeholder="Write your message…"></textarea><div class="form-actions"><button class="oldbtn">Send message</button></div></form></div>`:'<div class="notice">This member has disabled incoming private messages. You can read the existing conversation, but cannot send a new message.</div>'}`;
    app.innerHTML=layout(content,{},'Private Messages');
    return;
  }
  const box=params().get('box')==='sent'?'sent':'inbox';
  const column=box==='sent'?'sender_id':'recipient_id';
  const {data:rows,error}=await db.from('private_messages').select('*').eq(column,me.id).order('created_at',{ascending:false}).limit(150);
  if(error) {app.innerHTML=layout(`<h1>Private messages</h1><div class="error">${esc(error.message)}. Run the private-messaging SQL migration first.</div>`,{},'Private Messages');return;}
  const otherIds=[...new Set((rows||[]).map(m=>box==='sent'?m.recipient_id:m.sender_id))];
  const profiles=await fetchProfiles(otherIds);
  const list=(rows||[]).length?(rows||[]).map(message=>{const other=profiles[box==='sent'?message.recipient_id:message.sender_id];return `<a class="message-list-row ${message.recipient_id===me.id&&!message.read_at?'unread':''}" href="/messages/?with=${box==='sent'?message.recipient_id:message.sender_id}"><span class="message-list-avatar">${avatar(other,'small')}</span><span class="message-list-copy"><strong>${profileName(other)}</strong><span>${esc(shortText(message.body,110))}</span></span><span class="message-list-date">${dateFmt(message.created_at)}</span></a>`;}).join(''):'<div class="empty">Your message folder is empty.</div>';
  const content=`<h1><span class="heading-label">Your community mail</span>Private Messages</h1><div class="filterbar"><a class="${box==='inbox'?'active':''}" href="/messages/">Inbox</a><a class="${box==='sent'?'active':''}" href="/messages/?box=sent">Sent</a></div>${list}<p class="form-note">To start a conversation, visit a member's profile and choose “Send private message”.</p>`;
  app.innerHTML=layout(content,{},'Private Messages');
}

async function handlePrivateMessage(form) {
  if(!signedIn()) throw new Error('Sign in to send private messages.');
  const recipientId=String(form.dataset.recipientId||''); const body=String(new FormData(form).get('body')||'').trim();
  if(!recipientId||!body) throw new Error('Write a message before sending.');
  if(recipientId===me.id) throw new Error('You cannot send a private message to yourself.');
  const {data:recipient,error:profileError}=await db.from('profiles').select('receive_private_messages').eq('id',recipientId).maybeSingle();
  if(profileError||!recipient) throw new Error('The recipient could not be found.');
  if(recipient.receive_private_messages===false) throw new Error('This member is not accepting private messages.');
  const {error}=await db.from('private_messages').insert({sender_id:me.id,recipient_id:recipientId,body});
  if(error) throw error;
  location.href=`/messages/?with=${encodeURIComponent(recipientId)}`;
}

async function handleContactSubmit(form) {
  if(!db) throw new Error('The online database is not connected.');
  const fd=new FormData(form);
  const payload={name:String(fd.get('name')||'').trim(),email:String(fd.get('email')||'').trim(),message:String(fd.get('message')||'').trim(),sender_id:signedIn()?me.id:null};
  if(payload.name.length<2||payload.email.length<6||payload.message.length<5) throw new Error('Please complete your name, e-mail address and message.');
  const {error}=await db.from('contact_messages').insert(payload);
  if(error) throw error;
  form.reset(); notify('Your message has been delivered to the administrator’s Contact inbox. Thank you.','ok');
}

async function handleLogin(form) {
  const fd=new FormData(form); const username=String(fd.get('username')||'').trim(); const password=String(fd.get('password')||'');
  if(!username || !password) throw new Error('Enter your username and password.');
  const {data,error}=await db.functions.invoke('username-login',{body:{username,password}});
  if(error) {
    let message='Could not sign in. Make sure the username-login Supabase function has been deployed.';
    try { const body=await error.context?.json(); if(body?.error) message=body.error; } catch (_) {}
    throw new Error(message);
  }
  if(!data?.session?.access_token || !data?.session?.refresh_token) throw new Error('Login did not return a valid session.');
  const {error:sessionError}=await db.auth.setSession({access_token:data.session.access_token,refresh_token:data.session.refresh_token});
  if(sessionError) throw sessionError;
  session=data.session; await getMyProfile(); location.href='/';
}
async function handleRegister(form) {
  const fd=new FormData(form); const username=String(fd.get('username')||'').trim(); const email=String(fd.get('email')||'').trim(); const password=String(fd.get('password')||'');
  if(password!==String(fd.get('confirm')||'')) throw new Error('The passwords do not match.');
  const code=String(fd.get('country_code')||'PL'); const name=COUNTRIES.find(c=>c[0]===code)?.[1]||code;
  const {data,error}=await db.auth.signUp({email,password,options:{data:{username,country_code:code,country_name:name,show_shoutbox_home:fd.get('show_shoutbox_home')==='on'}}});
  if(error) throw error;
  if(data.session) {session=data.session;await getMyProfile();location.href='/profile/';}
  else notify('Registration received! Check your inbox (and spam folder) for the account confirmation link from Supabase. Open that link to activate your CoJ Modding account, then return here and sign in. Supabase handles account verification for this website.','ok');
}
async function handleProfileSave(form) {
  const fd=new FormData(form); const code=String(fd.get('country_code')||'PL');
  let avatarUrl=safeUrl(fd.get('avatar_url'))||null;
  const file=fd.get('avatar_file'); if(file&&file.size) avatarUrl=await uploadImage(file,'avatars');
  const payload={username:String(fd.get('username')||'').trim(),country_code:code,country_name:COUNTRIES.find(c=>c[0]===code)?.[1]||code,avatar_url:avatarUrl,flag_url:safeUrl(fd.get('flag_url'))||null,bio:String(fd.get('bio')||'').trim(),receive_private_messages:fd.get('receive_private_messages')==='on',show_shoutbox_home:fd.get('show_shoutbox_home')==='on',profile_background_url:safeHttpsUrl(fd.get('profile_background_url'))||null,profile_html:sanitizeProfileHtml(fd.get('profile_html')||'')};
  const {error}=await db.from('profiles').update(payload).eq('id',me.id);
  if(error) throw error;
  await getMyProfile(); location.href=`/profile/?id=${me.id}`;
}
async function handleMapSave(form) {
  if(!signedIn()) throw new Error('Sign in before submitting a map.');
  const fd=new FormData(form); const mode=form.dataset.mode; const edit=mode==='edit';
  const title=String(fd.get('title')||'').trim(); const description=String(fd.get('description')||'').trim();
  if(!title||!description) throw new Error('A title and description are required.');
  const selectedGameType=String(fd.get('category')||'mp');
  const selectedModes=new Set(selectedGameType==='sp'?[]:fd.getAll('modes'));
  const choseCoJ1MultiplayerMode=modeRowsFor('coj1_mp').some(row=>selectedModes.has(row.mode_key));
  if(choseCoJ1MultiplayerMode && selectedGameType!=='mp') throw new Error('COJ 1 multiplayer modes can only be selected for a Multiplayer (MP) map.');
  const screenshotUrls=[];
  for(let i=1;i<=5;i++) {
    let url=safeUrl(fd.get(`screenshot_url_${i}`));
    const file=fd.get(`screenshot_file_${i}`);
    if(file&&file.size) url=await uploadImage(file,'map-screens');
    if(url) screenshotUrls.push(url);
  }
  if(screenshotUrls.length>5) throw new Error('You can add up to five screenshots.');
  const mirrorRows=parseMirrors(fd.get('mirrors'));
  const minPlayers=selectedGameType==='sp'?1:Math.max(1,Number(fd.get('min_players')||1)); const maxPlayers=selectedGameType==='sp'?1:Math.max(minPlayers,Number(fd.get('max_players')||1));
  if(choseCoJ1MultiplayerMode) selectedModes.add('CoJ1');
  const coauthorNames=[...new Set(String(fd.get('coauthor_names')||'').split(/[\r\n,;]+/).map(x=>x.trim()).filter(Boolean))].slice(0,20);
  const coauthorIds=[...new Set(fd.getAll('coauthor_ids').map(x=>String(x)).filter(x=>/^[0-9a-f-]{36}$/i.test(x)))].filter(x=>x!==me.id).slice(0,20);
  const categoryKeys=new Set(selectedGameType==='sp'?[]:fd.getAll('category_keys').map(x=>String(x)));
  if(choseCoJ1MultiplayerMode) { categoryKeys.add('coj1_category'); categoryKeys.add('coj1_multiplayer'); }
  const payload={title,description,version:String(fd.get('version')||'1.0').trim(),category:selectedGameType,modes:[...selectedModes],category_keys:[...categoryKeys],coauthor_names:coauthorNames,coauthor_ids:coauthorIds,min_players:minPlayers,max_players:maxPlayers,location:String(fd.get('location')||'').trim(),screenshot_urls:screenshotUrls};
  let mapId=form.dataset.id;
  if(edit) {
    const {error}=await db.from('maps').update(payload).eq('id',mapId);
    if(error) throw error;
    const {error:deleteError}=await db.from('map_mirrors').delete().eq('map_id',mapId);
    if(deleteError) throw deleteError;
  } else {
    const {data,error}=await db.from('maps').insert({...payload,author_id:me.id,status:isStaff()?'published':'pending'}).select('id').single();
    if(error) throw error; mapId=data.id;
  }
  if(mirrorRows.length) {
    const rows=mirrorRows.map((m,i)=>({map_id:mapId,name:m.name,url:m.url,sort_order:i}));
    const {error}=await db.from('map_mirrors').insert(rows); if(error) throw error;
  }
  if(edit) location.href=`/maps/?id=${mapId}`;
  else {notify(isStaff()?'Map published.':'Map submitted for moderator approval.','ok');location.href=`/maps/?id=${mapId}`;}
}
async function handleComment(form) {
  assertNotMuted();
  const fd=new FormData(form);
  const {error}=await db.from('comments').insert({target_type:String(fd.get('target_type')),target_id:String(fd.get('target_id')),user_id:me.id,body:String(fd.get('body')||'').trim()});
  if(error) throw error; await renderRoute(); notify('Comment posted.','ok');
}
async function handleRating(type,id,value) {
  if(!signedIn()) throw new Error('Sign in to rate.');
  if(type==='profile'&&id===me.id) throw new Error('You cannot rate your own profile.');
  const {error}=await db.from('ratings').upsert({target_type:type,target_id:id,user_id:me.id,value:Number(value)},{onConflict:'target_type,target_id,user_id'});
  if(error) throw error; await renderRoute(); notify('Your rating has been saved.','ok');
}
async function handleResourceSave(form) {
  const fd=new FormData(form); const type=form.dataset.type;
  if(!mayPublishResources(type)) throw new Error(type==='tutorial'?'Only administrators can publish tutorials.':'Your account does not have permission to publish this resource type.');
  const file=fd.get('image_file');
  let imageUrl=safeUrl(fd.get('image_url'))||null; if(file&&file.size) imageUrl=await uploadImage(file,'resources');
  const payload={resource_type:type,title:String(fd.get('title')||'').trim(),category:String(fd.get('category')||'').trim(),excerpt:String(fd.get('excerpt')||'').trim(),body:String(fd.get('body')||'').trim(),image_url:imageUrl,download_url:safeUrl(fd.get('download_url'))||null,video_url:type==='tutorial'?safeUrl(fd.get('video_url'))||null:null};
  let error;
  if(form.dataset.id) ({error}=await db.from('resources').update(payload).eq('id',form.dataset.id));
  else ({error}=await db.from('resources').insert({...payload,created_by:me.id}));
  if(error) throw error; location.href=resourceBasePath(type==='tutorial'?'tutorials':type==='addon'?'add-ons':'tools');
}
async function handleResourceRating(resourceId,value) {
  if(!signedIn()) throw new Error('Sign in to rate this resource.');
  const {data:resource,error:lookupError}=await db.from('resources').select('created_by').eq('id',resourceId).maybeSingle();
  if(lookupError) throw lookupError;
  if(!resource) throw new Error('This resource is no longer available.');
  if(resource.created_by===me.id) throw new Error('You cannot rate your own upload.');
  const {error}=await db.from('resource_ratings').upsert({resource_id:resourceId,user_id:me.id,value:Number(value)},{onConflict:'resource_id,user_id'});
  if(error) throw error; await renderRoute(); notify('Your rating has been saved.','ok');
}
async function handleResourceComment(form) {
  assertNotMuted();
  if(!signedIn()) throw new Error('Sign in to comment.');
  const body=String(new FormData(form).get('body')||'').trim();
  if(!body) throw new Error('Write a comment before posting.');
  const {error}=await db.from('resource_comments').insert({resource_id:form.dataset.resourceId,user_id:me.id,body});
  if(error) throw error; await renderRoute(); notify('Comment posted.','ok');
}
async function handleResourceAccessRequest() {
  if(!signedIn()) throw new Error('Sign in to request contributor access.');
  const {error}=await db.rpc('request_resource_upload_access');
  if(error) throw error;
  await getMyProfile(); await renderRoute(); notify('Your contributor access request has been sent.','ok');
}
async function handleAnnouncementSave(form) {
  if(!isAdmin()) throw new Error('Only administrators can publish announcements.');
  const fd=new FormData(form); const file=fd.get('image_file'); let imageUrl=safeUrl(fd.get('image_url'))||null;
  if(file&&file.size) imageUrl=await uploadImage(file,'announcements');
  const payload={title:String(fd.get('title')||'').trim(),body:String(fd.get('body')||'').trim(),image_url:imageUrl};
  let error;
  if(form.dataset.id) ({error}=await db.from('announcements').update(payload).eq('id',form.dataset.id));
  else ({error}=await db.from('announcements').insert({...payload,author_id:me.id}));
  if(error) throw error; location.href='/announcements/';
}
async function handleForumTopicSave(form) {
  assertNotMuted();
  if(!signedIn()) throw new Error('Sign in to post in the forum.');
  const fd=new FormData(form); const payload={category_id:String(fd.get('category_id')),title:String(fd.get('title')||'').trim(),body:String(fd.get('body')||'').trim()};
  if(canModerateForum()) { payload.pinned=fd.get('pinned')==='on'; payload.locked=fd.get('locked')==='on'; }
  if(form.dataset.id) {const {error}=await db.from('forum_topics').update(payload).eq('id',form.dataset.id);if(error)throw error;clearFormDraft(form);location.href=`/forum/?topic=${form.dataset.id}`;}
  else {const {data,error}=await db.from('forum_topics').insert({...payload,author_id:me.id}).select('id').single();if(error)throw error;clearFormDraft(form);location.href=`/forum/?topic=${data.id}`;}
}
async function handleForumReply(form) {
  assertNotMuted();
  if(!signedIn()) throw new Error('Sign in to reply.');
  const fd=new FormData(form); const {error}=await db.from('forum_posts').insert({topic_id:form.dataset.topicId,body:String(fd.get('body')||'').trim(),author_id:me.id});
  if(error) throw error; await renderRoute(); notify('Reply posted.','ok');
}
async function handleCategorySave(form) {
  if(!isAdmin()) throw new Error('Only administrators can manage forum sections.');
  const fd=new FormData(form); const {error}=await db.from('forum_categories').insert({title:String(fd.get('title')||'').trim(),description:String(fd.get('description')||'').trim(),sort_order:Number(fd.get('sort_order')||0)});
  if(error) throw error; await renderRoute(); notify('Forum section added.','ok');
}
function slugifyModeKey(value) {
  return String(value||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/[^a-z0-9]+/g,'_').replace(/^_+|_+$/g,'').slice(0,40);
}
async function handleMapModeCategoryAdd(form) {
  if(!isAdmin()) throw new Error('Only administrators can manage map categories.');
  const fd=new FormData(form); const groupKey=String(fd.get('group_key')||'custom');
  const label=String(fd.get('label')||'').trim(); const slug=slugifyModeKey(label);
  if(!label||!slug) throw new Error('Enter a valid game mode name.');
  const prefix=groupKey==='coj1_mp'?'coj1':'custom';
  const modeKey=`${prefix}_${slug}`;
  const {error}=await db.from('map_mode_categories').insert({mode_key:modeKey,group_key:groupKey,label,sort_order:Number(fd.get('sort_order')||50),is_active:true});
  if(error) throw error;
  await loadMapModeCategories(); await renderRoute(); notify('Game mode added.','ok');
}
async function saveMapModeCategory(modeKey) {
  if(!isAdmin()) throw new Error('Only administrators can manage map categories.');
  const label=String($(`#modecat-label-${modeKey}`)?.value||'').trim();
  const sortOrder=Number($(`#modecat-order-${modeKey}`)?.value||0);
  const isActive=Boolean($(`#modecat-active-${modeKey}`)?.checked);
  if(!label) throw new Error('A game mode name cannot be empty.');
  const {error}=await db.from('map_mode_categories').update({label,sort_order:sortOrder,is_active:isActive}).eq('mode_key',modeKey);
  if(error) throw error;
  await loadMapModeCategories(); await renderRoute(); notify('Game mode category saved.','ok');
}

async function handleFeaturedVideoSave(form) {
  if(!isAdmin()) throw new Error('Only administrators can manage featured videos.');
  const fd=new FormData(form); const title=String(fd.get('title')||'').trim(); const youtubeUrl=safeUrl(fd.get('youtube_url'));
  if(!title||!youtubeEmbedUrl(youtubeUrl)) throw new Error('Enter a title and a valid YouTube video or playlist URL.');
  const {error}=await db.from('featured_videos').insert({title,youtube_url:youtubeUrl,description:String(fd.get('description')||'').trim(),sort_order:Number(fd.get('sort_order')||10),is_active:true,created_by:me.id});
  if(error) throw error; await renderRoute(); notify('Featured video added to the homepage.','ok');
}
async function saveFeaturedVideoFromPanel(id) {
  if(!isAdmin()) throw new Error('Only administrators can manage featured videos.');
  const title=String($(`#fv-title-${id}`)?.value||'').trim(); const youtubeUrl=safeUrl($(`#fv-url-${id}`)?.value); const description=String($(`#fv-description-${id}`)?.value||'').trim();
  const sortOrder=Number($(`#fv-order-${id}`)?.value||0); const isActive=Boolean($(`#fv-active-${id}`)?.checked);
  if(!title||!youtubeEmbedUrl(youtubeUrl)) throw new Error('Enter a title and a valid YouTube video or playlist URL.');
  const {error}=await db.from('featured_videos').update({title,youtube_url:youtubeUrl,description,sort_order:sortOrder,is_active:isActive}).eq('id',id);
  if(error) throw error; await renderRoute(); notify('Featured video updated.','ok');
}
async function handleInvite(form) {
  if(!isAdmin()) throw new Error('Administrator permission required.');
  const fd=new FormData(form); const code=String(fd.get('country_code')||'PL');
  const data=await invokeEdgeFunction('admin-user-management',{action:'invite',email:String(fd.get('email')||'').trim(),username:String(fd.get('username')||'').trim(),country_code:code,country_name:COUNTRIES.find(c=>c[0]===code)?.[1]||code});
  notify(data?.message||'Invitation sent.','ok'); form.reset();
}
async function handleCreateAccount(form) {
  if(!isAdmin()) throw new Error('Only administrators can create accounts.');
  const fd=new FormData(form); const code=String(fd.get('country_code')||'PL');
  const data=await invokeEdgeFunction('admin-user-management',{
    action:'create_account',
    username:String(fd.get('username')||'').trim(),
    email:String(fd.get('email')||'').trim(),
    password:String(fd.get('password')||''),
    country_code:code,
    country_name:COUNTRIES.find(c=>c[0]===code)?.[1]||code
  });
  form.reset();
  await renderRoute();
  notify(data?.message||'Account created and e-mail confirmed.','ok');
}
async function handleProfileBadgeCreate(form) {
  if(!isAdmin()) throw new Error('Only administrators can create badges.');
  const fd=new FormData(form); const name=String(fd.get('name')||'').trim();
  const description=String(fd.get('description')||'').trim(); const imageUrl=safeHttpsUrl(fd.get('image_url'));
  const slug=slugifyModeKey(name).replace(/_/g,'-');
  if(!name||!description||!imageUrl||!slug) throw new Error('Enter a badge name, description and valid HTTPS image URL.');
  const {error}=await db.from('profile_badges').insert({slug,name,description,image_url:imageUrl,is_automatic:false,is_active:true});
  if(error) throw error; await renderRoute(); notify('Profile badge created.','ok');
}
async function saveProfileBadgeFromPanel(id) {
  if(!isAdmin()) throw new Error('Only administrators can manage profile badges.');
  const currentName=String($(`#badge-name-${id}`)?.value||'').trim();
  const description=String($(`#badge-desc-${id}`)?.value||'').trim(); const imageUrl=safeHttpsUrl($(`#badge-url-${id}`)?.value);
  const activeInput=$(`#badge-active-${id}`); const payload={description,image_url:imageUrl};
  if(!currentName||!description||!imageUrl) throw new Error('Enter a badge name, description and valid HTTPS image URL.');
  if(activeInput) {payload.name=currentName;payload.is_active=Boolean(activeInput.checked);}
  const {error}=await db.from('profile_badges').update(payload).eq('id',id);
  if(error) throw error; await renderRoute(); notify('Profile badge updated.','ok');
}
async function handleProfileBadgeAward(form) {
  if(!isAdmin()) throw new Error('Only administrators can award badges.');
  const fd=new FormData(form), userId=String(fd.get('user_id')||''), badgeId=String(fd.get('badge_id')||'');
  if(!userId||!badgeId) throw new Error('Choose a member and a badge.');
  const {error}=await db.from('profile_badge_awards').upsert({user_id:userId,badge_id:badgeId,awarded_by:me.id},{onConflict:'user_id,badge_id'});
  if(error) throw error; await renderRoute(); notify('Badge awarded to the member.','ok');
}

async function saveUserFromPanel(id) {
  if(!isAdmin()) throw new Error('Only administrators can manage accounts.');
  const role=$(`#role-${id}`)?.value; const code=$(`#country-${id}`)?.value;
  const countryName=COUNTRIES.find(c=>c[0]===code)?.[1]||code;
  const avatarUrl=safeUrl($(`#avatar-${id}`)?.value)||null;
  const flagUrl=safeUrl($(`#flag-${id}`)?.value)||null;
  const canUpload=Boolean($(`#upload-${id}`)?.checked);
  const forumModerator=Boolean($(`#forum-mod-${id}`)?.checked);
  const {error}=await db.from('profiles').update({role,country_code:code,country_name:countryName,avatar_url:avatarUrl,flag_url:flagUrl}).eq('id',id);
  if(error) throw error;
  const {error:permissionError}=await db.rpc('admin_set_user_capabilities',{p_user_id:id,p_can_upload_resources:canUpload,p_forum_moderator:forumModerator});
  if(permissionError) throw permissionError;
  if(id===me.id) await getMyProfile();
  await renderRoute(); notify('User profile and permissions updated.','ok');
}
async function deleteUserFromPanel(id) {
  if(!isAdmin()) throw new Error('Only administrators can manage accounts.');
  if(!confirm('Permanently delete this user account, its profile and files uploaded under that account? Related uploaded images may disappear from public entries. This cannot be undone.')) return;
  await invokeEdgeFunction('admin-user-management',{action:'delete',user_id:id});
  await renderRoute(); notify('User account deleted.','ok');
}

async function deleteOwnAccount() {
  if(!signedIn() || !me?.id) throw new Error('Sign in before deleting your account.');
  const profileId=params().get('id')||me.id;
  if(profileId!==me.id) throw new Error('You can delete only your own account.');
  if(!confirm('Permanently delete your CoJ Modding account? Your profile and files uploaded under your account will be removed; images attached to your public entries may disappear. This cannot be undone.')) return;
  if(!confirm('Final confirmation: delete your own account now?')) return;
  const result=await invokeEdgeFunction('admin-user-management',{action:'self_delete'});
  try { await db.auth.signOut({scope:'local'}); } catch (_) {}
  session=null; me=null;
  notify(result?.message||'Your account has been deleted.','ok');
  location.href='/';
}


async function handleDynamicCategoryAdd(form) {
  if(!isAdmin()) throw new Error('Administrator permission required.');
  const fd=new FormData(form), label=String(fd.get('label')||'').trim();
  const slug=slugifyModeKey(label); if(!slug || slug.length<2) throw new Error('Enter a category name with at least two letters.');
  const parent=String(fd.get('parent_key')||'').trim()||null;
  const key=parent?`${parent}_${slug}`.slice(0,60):slug.slice(0,60);
  const {error}=await db.from('map_categories').insert({category_key:key,parent_key:parent,label,sort_order:Number(fd.get('sort_order')||50),is_active:true});
  if(error) throw error; await loadDynamicCategories(); await renderRoute(); notify('Category added.','ok');
}
async function saveDynamicCategory(key) {
  if(!isAdmin()) throw new Error('Administrator permission required.');
  const label=String($(`#dc-label-${key}`)?.value||'').trim(), sortOrder=Number($(`#dc-order-${key}`)?.value||0), active=Boolean($(`#dc-active-${key}`)?.checked);
  const parentSelect=$(`#dc-parent-${key}`);
  const parentKey=parentSelect ? (String(parentSelect.value||'').trim()||null) : null;
  if(!label) throw new Error('Category label cannot be empty.');
  if(parentKey===key) throw new Error('A category cannot be its own parent.');
  if(['coj1_category','custom_gamemodes'].includes(key) && parentKey) throw new Error('The COJ 1 and Custom Gamemodes section roots must remain top-level.');
  if(parentKey && !dynamicCategoryRows.some(row=>row.category_key===parentKey && !row.parent_key)) {
    // Existing deeper parents may be retained, but new placements are limited
    // to section roots to prevent accidental circular category hierarchies.
    const existingParent=dynamicCategoryRows.some(row=>row.category_key===parentKey && row.category_key===dynamicCategoryRows.find(item=>item.category_key===key)?.parent_key);
    if(!existingParent) throw new Error('Choose a top-level section as the parent.');
  }
  const {error}=await db.from('map_categories').update({label,parent_key:parentKey,sort_order:sortOrder,is_active:active}).eq('category_key',key);
  if(error) throw error; await loadDynamicCategories(); await renderRoute(); notify('Category and section updated.','ok');
}
async function deleteDynamicCategory(key) {
  if(!isAdmin()||!confirm('Delete this category and its subcategories? Maps keep their saved tags, but the deleted tags will no longer be filterable.')) return;
  const {error}=await db.from('map_categories').delete().eq('category_key',key); if(error) throw error;
  await loadDynamicCategories(); await renderRoute(); notify('Category deleted.','ok');
}
async function submitReport(type,id) {
  if(!signedIn()) throw new Error('Sign in before reporting content.');
  const reason=prompt('Why are you reporting this item? (Spam, abuse, inappropriate content, etc.)'); if(!reason) return;
  const details=prompt('Additional details (optional):')||'';
  const {error}=await db.from('reports').insert({reporter_id:me.id,target_type:type,target_id:id,reason:reason.trim().slice(0,120),details:details.trim().slice(0,1000)});
  if(error) throw error; notify('Your report has been sent to the moderation team.','ok');
}
async function applyModeration(id) {
  if(!isStaff()) throw new Error('Staff permission required.');
  const action=$(`#mod-action-${id}`)?.value, hours=Number($(`#mod-hours-${id}`)?.value||24), reason=String($(`#mod-reason-${id}`)?.value||'').trim();
  if(!reason) throw new Error('Please enter a moderation reason.');
  const data=await invokeEdgeFunction('admin-user-management',{action:'moderate',user_id:id,moderation_action:action,reason,duration_hours:hours});
  await renderRoute(); notify(data?.message||'Moderation action applied.','ok');
}
async function handleClick(e) {
  const el=e.target.closest('[data-action]'); if(!el) return;
  const action=el.dataset.action;
  try {
    if(action==='logout') {e.preventDefault();await db.auth.signOut();session=null;me=null;location.href='/';}
    else if(action==='retry-sidebar-rankings') {e.preventDefault();await renderSidebarRankings();}
    else if(action==='rate') {e.preventDefault();await handleRating(el.dataset.targetType,el.dataset.targetId,el.dataset.value);}
    else if(action==='rate-resource') {e.preventDefault();await handleResourceRating(el.dataset.id,el.dataset.value);}
    else if(action==='request-resource-access') {e.preventDefault();await handleResourceAccessRequest();}
    else if(action==='resource-download') {if(db) db.rpc('increment_resource_download',{p_resource_id:el.dataset.id}).then(({error})=>{if(error)console.warn('Resource download counter was not updated',error);}).catch(error=>console.warn('Resource download counter was not updated',error));}
    else if(action==='star-comment') {
      e.preventDefault(); if(!signedIn()) throw new Error('Sign in to star comments.');
      const id=el.dataset.id; const {data:existing}=await db.from('comment_stars').select('id').eq('comment_id',id).eq('user_id',me.id).maybeSingle();
      const result=existing?await db.from('comment_stars').delete().eq('id',existing.id):await db.from('comment_stars').insert({comment_id:id,user_id:me.id});
      if(result.error) throw result.error; await renderRoute();
    }
    else if(action==='delete-comment') {e.preventDefault();if(!confirm('Delete this comment?'))return;const {error}=await db.from('comments').delete().eq('id',el.dataset.id);if(error)throw error;await renderRoute();}
    else if(action==='delete-resource') {e.preventDefault();const {data:resource,error:lookupError}=await db.from('resources').select('id,resource_type,created_by').eq('id',el.dataset.id).maybeSingle();if(lookupError)throw lookupError;if(!resource||!canEditResource(resource))throw new Error('You cannot delete this entry.');if(!confirm('Delete this entry?'))return;const {error}=await db.from('resources').delete().eq('id',el.dataset.id);if(error)throw error;location.href=resourceBasePath(routePath());}
    else if(action==='delete-resource-comment') {e.preventDefault();if(!confirm('Delete this comment?'))return;const {error}=await db.from('resource_comments').delete().eq('id',el.dataset.id);if(error)throw error;await renderRoute();}
    else if(action==='delete-announcement') {e.preventDefault();if(!isAdmin()||!confirm('Delete this announcement?'))return;const {error}=await db.from('announcements').delete().eq('id',el.dataset.id);if(error)throw error;await renderRoute();}
    else if(action==='download-mirror') {const id=el.dataset.mapId;db.rpc('increment_map_download',{map_uuid:id}).then(()=>{}).catch(()=>{});}
    else if(action==='lightbox') {e.preventDefault();const url=safeUrl(el.dataset.src);if(url){const box=document.createElement('div');box.className='modal-backdrop';box.innerHTML=`<img src="${esc(url)}" alt="Screenshot">`;box.addEventListener('click',()=>box.remove());document.body.appendChild(box);}}
    else if(action==='approve-map'||action==='reject-map') {e.preventDefault();if(!isStaff())throw new Error('Staff only.');const status=action==='approve-map'?'published':'rejected';const {error}=await db.from('maps').update({status}).eq('id',el.dataset.id);if(error)throw error;invalidateSiteStats();await renderRoute();notify(`Map marked ${status}.`,'ok');}
    else if(action==='toggle-developer-choice') {e.preventDefault();if(!isAdmin())throw new Error("Only administrators can assign Developer's Choice.");const value=el.dataset.value==='true';const {error}=await db.from('maps').update({developer_choice:value}).eq('id',el.dataset.id);if(error)throw error;invalidateSiteStats();await renderRoute();notify(value?"Map marked Developer's Choice.":"Developer's Choice removed from map.",'ok');}
    else if(action==='save-map-mode-category') {e.preventDefault();await saveMapModeCategory(el.dataset.key);}
    else if(action==='save-dynamic-category') {e.preventDefault();await saveDynamicCategory(el.dataset.key);}
    else if(action==='delete-dynamic-category') {e.preventDefault();await deleteDynamicCategory(el.dataset.key);}
    else if(action==='report-target') {e.preventDefault();await submitReport(el.dataset.type,el.dataset.id);}
    else if(action==='report-status') {e.preventDefault();if(!isStaff())throw new Error('Staff only.');const {error}=await db.from('reports').update({status:el.dataset.status,reviewed_by:me.id,reviewed_at:new Date().toISOString()}).eq('id',el.dataset.id);if(error)throw error;await refreshOpenReportCount();await renderRoute();notify('Report status updated.','ok');}
    else if(action==='moderate-user') {e.preventDefault();await applyModeration(el.dataset.id);}
    else if(action==='format-insert') {e.preventDefault();insertFormatTag(el.dataset.target,el.dataset.tag);}
    else if(action==='shoutbox-emote') {e.preventDefault();insertPlainText(el.dataset.target,el.dataset.emoji||'🙂');}
    else if(action==='toggle-shoutbox-emojis') {e.preventDefault();const picker=el.closest('.shoutbox-emojis');const extra=picker?.querySelector('.shoutbox-emojis-extra');if(extra){extra.hidden=!extra.hidden;el.setAttribute('aria-expanded',String(!extra.hidden));el.textContent=extra.hidden?'More':'Less';}}
    else if(action==='toggle-home-shoutbox') {e.preventDefault();const show=el.dataset.value==='true';if(signedIn()){const {error}=await db.from('profiles').update({show_shoutbox_home:show}).eq('id',me.id);if(error)throw error;await getMyProfile();}else guestShoutboxVisible=show;await renderRoute();}
    else if(action==='delete-shoutbox-message') {e.preventDefault();if(!isStaff()||!confirm('Remove this shoutbox message?'))return;const {error}=await db.from('shoutbox_messages').delete().eq('id',el.dataset.id);if(error)throw error;await refreshShoutboxStream($('#shoutbox-stream'),routePath()==='home'?3:40);notify('Shoutbox message removed.','ok');}
    else if(action==='save-user') {e.preventDefault();await saveUserFromPanel(el.dataset.id);}
    else if(action==='save-profile-badge') {e.preventDefault();await saveProfileBadgeFromPanel(el.dataset.id);}
    else if(action==='delete-profile-badge') {e.preventDefault();if(!isAdmin()||!confirm('Delete this badge and remove it from member profiles?'))return;const {error}=await db.from('profile_badges').delete().eq('id',el.dataset.id);if(error)throw error;await renderRoute();notify('Badge deleted.','ok');}
    else if(action==='remove-profile-badge-award') {e.preventDefault();if(!isAdmin()||!confirm('Remove this badge from the member profile?'))return;const {error}=await db.from('profile_badge_awards').delete().eq('id',el.dataset.id);if(error)throw error;await renderRoute();notify('Badge award removed.','ok');}
    else if(action==='delete-user') {e.preventDefault();await deleteUserFromPanel(el.dataset.id);}
    else if(action==='delete-own-account') {e.preventDefault();await deleteOwnAccount();}
    else if(action==='delete-category') {e.preventDefault();if(!isAdmin()||!confirm('Delete this forum section and all its topics?'))return;const {error}=await db.from('forum_categories').delete().eq('id',el.dataset.id);if(error)throw error;await renderRoute();}
    else if(action==='toggle-topic') {e.preventDefault();if(!canModerateForum())throw new Error('Forum moderator permission required.');const patch={[el.dataset.field]:el.dataset.value==='true'};const {error}=await db.from('forum_topics').update(patch).eq('id',el.dataset.id);if(error)throw error;await renderRoute();}
    else if(action==='delete-topic') {e.preventDefault();if(!canModerateForum()||!confirm('Delete this topic and all replies?'))return;const {error}=await db.from('forum_topics').delete().eq('id',el.dataset.id);if(error)throw error;location.href='/forum/';}
    else if(action==='delete-forum-post') {e.preventDefault();if(!confirm('Delete this reply?'))return;const {error}=await db.from('forum_posts').delete().eq('id',el.dataset.id);if(error)throw error;await renderRoute();}
    else if(action==='delete-map') {e.preventDefault();if(!isStaff()||!confirm('Permanently delete this map?'))return;const {error}=await db.from('maps').delete().eq('id',el.dataset.id);if(error)throw error;invalidateSiteStats();location.href='/settings/';}
    else if(action==='mark-contact-handled') {e.preventDefault();if(!isAdmin())throw new Error('Administrator permission required.');const {error}=await db.from('contact_messages').update({status:'handled'}).eq('id',el.dataset.id);if(error)throw error;await renderRoute();}
    else if(action==='delete-contact-message') {e.preventDefault();if(!isAdmin()||!confirm('Delete this contact message?'))return;const {error}=await db.from('contact_messages').delete().eq('id',el.dataset.id);if(error)throw error;await renderRoute();}
    else if(action==='save-featured-video') {e.preventDefault();await saveFeaturedVideoFromPanel(el.dataset.id);}
    else if(action==='delete-featured-video') {e.preventDefault();if(!isAdmin()||!confirm('Remove this featured video?'))return;const {error}=await db.from('featured_videos').delete().eq('id',el.dataset.id);if(error)throw error;await renderRoute();notify('Featured video removed.','ok');}
  } catch(err) {console.error(err);notify(err.message||'Something went wrong.','error');}
}

async function handleSubmit(e) {
  const form=e.target;
  const id=form.id;
  const handlers={
    'quick-login':()=>handleLogin(form), 'login-form':()=>handleLogin(form), 'register-form':()=>handleRegister(form),
    'reset-form':async()=>{const fd=new FormData(form);const {error}=await db.auth.resetPasswordForEmail(String(fd.get('email')||'').trim(),{redirectTo:location.origin+'/login/'});if(error)throw error;notify('Password reset e-mail sent.','ok');},
    'profile-form':()=>handleProfileSave(form), 'map-form':()=>handleMapSave(form), 'comment-form':()=>handleComment(form), 'contact-form':()=>handleContactSubmit(form), 'private-message-form':()=>handlePrivateMessage(form), 'featured-video-form':()=>handleFeaturedVideoSave(form), 'shoutbox-form':()=>handleShoutboxSubmit(form),
    'resource-form':()=>handleResourceSave(form), 'resource-comment-form':()=>handleResourceComment(form), 'announcement-form':()=>handleAnnouncementSave(form),
    'forum-topic-form':()=>handleForumTopicSave(form), 'forum-reply-form':()=>handleForumReply(form),
    'category-form':()=>handleCategorySave(form), 'map-mode-category-form':()=>handleMapModeCategoryAdd(form), 'dynamic-category-form':()=>handleDynamicCategoryAdd(form), 'invite-user-form':()=>handleInvite(form), 'create-user-form':()=>handleCreateAccount(form), 'profile-badge-form':()=>handleProfileBadgeCreate(form), 'award-profile-badge-form':()=>handleProfileBadgeAward(form)
  };
  if(!handlers[id]) return;
  e.preventDefault();
  const submit=$('button[type="submit"]',form)||$('button:not([type])',form);
  if(submit) {submit.disabled=true;submit.textContent='Saving…';}
  try {await handlers[id](); clearFormDraft(form); const replacement=document.getElementById(id); if(replacement && replacement!==form) replacement.reset(); } catch(err) {console.error(err);notify(err.message||'Could not save your changes.','error');if(submit){submit.disabled=false;submit.textContent='Try again';}}
}

async function renderRoute() {
  pageCache={};
  if(db) await getSiteStats();
  if(shoutboxTimer) { window.clearInterval(shoutboxTimer); shoutboxTimer=null; }
  const route=routePath();
  if(route==='home') await renderHome();
  else if(route==='maps') await renderMaps();
  else if(route==='profile') await renderProfile();
  else if(route==='register'||route==='login') renderAuthPage(route);
  else if(route==='tools'||route==='tutorials'||route==='add-ons') await renderResources(route);
  else if(route==='announcements') await renderAnnouncements();
  else if(route==='forum') await renderForum();
  else if(route==='settings') await renderSettings();
  else if(route==='contact') renderContact();
  else if(route==='messages') await renderMessages();
  else if(route==='shoutbox') await renderShoutbox();
  else await renderHome();
  restoreFormDrafts();
}

// Preserve non-sensitive form drafts during browser refreshes and internal rerenders.
const DRAFTABLE_FORM_IDS = new Set(['forum-topic-form','forum-reply-form','map-form','comment-form','resource-comment-form','contact-form','resource-form','announcement-form','shoutbox-form']);
function formDraftKey(form) { return `cojmodding:draft:${location.pathname}${location.search}:${form.id}:${form.dataset.id||form.dataset.topicId||''}`; }
function saveFormDraft(form) {
  if(!form || !DRAFTABLE_FORM_IDS.has(form.id)) return;
  const draft={};
  for(const field of [...form.elements]) {
    if(!field.name || ['password','file','hidden','submit','button','reset'].includes(field.type)) continue;
    if(field.type==='checkbox' || field.type==='radio') draft[`check:${field.name}:${field.value}`]=field.checked;
    else if(field.type==='select-multiple') draft[`multi:${field.name}`]=[...field.selectedOptions].map(option=>option.value);
    else draft[`value:${field.name}`]=field.value;
  }
  try { sessionStorage.setItem(formDraftKey(form),JSON.stringify(draft)); } catch(error) { console.warn('Could not save this form draft in this tab.',error); }
}
function restoreFormDrafts() {
  for(const form of $$('#app form')) {
    if(!DRAFTABLE_FORM_IDS.has(form.id)) continue;
    let draft;
    try { draft=JSON.parse(sessionStorage.getItem(formDraftKey(form))||'null'); } catch { draft=null; }
    if(!draft) continue;
    for(const field of [...form.elements]) {
      if(!field.name || ['password','file','hidden','submit','button','reset'].includes(field.type)) continue;
      if(field.type==='checkbox' || field.type==='radio') {
        const key=`check:${field.name}:${field.value}`;
        if(Object.prototype.hasOwnProperty.call(draft,key)) field.checked=Boolean(draft[key]);
      } else if(field.type==='select-multiple') {
        const values=draft[`multi:${field.name}`]||[];
        for(const option of field.options) option.selected=values.includes(option.value);
      } else {
        const key=`value:${field.name}`;
        if(Object.prototype.hasOwnProperty.call(draft,key)) field.value=draft[key];
      }
    }
    if(form.id==='map-form') syncMapModeFields(form,true);
    if(!form.dataset.draftRestored) { form.dataset.draftRestored='true'; const note=document.createElement('p'); note.className='form-note draft-restored-note'; note.textContent='Your unsent draft was restored in this browser tab.'; form.insertBefore(note,form.firstChild); }
  }
}
function clearFormDraft(form) {
  if(!form || !DRAFTABLE_FORM_IDS.has(form.id)) return;
  try { sessionStorage.removeItem(formDraftKey(form)); } catch {}
}
document.addEventListener('input',event=>{ const form=event.target?.closest?.('form'); if(form) saveFormDraft(form); });
document.addEventListener('change',event=>{ const form=event.target?.closest?.('form'); if(form) saveFormDraft(form); });

// A form in the masthead is rendered on every route; global delegated events keep navigation simple.
document.addEventListener('submit',e=>{handleSubmit(e).catch(err=>{console.error(err);notify(err.message||'Unexpected error.','error');});});
document.addEventListener('click',e=>{handleClick(e);});
document.addEventListener('submit',e=>{
  if(e.target.id==='sidebar-search'||e.target.id==='map-search') {
    e.preventDefault(); const fd=new FormData(e.target); const q=String(fd.get('q')||'').trim(); location.href='/maps/'+(q?'?q='+encodeURIComponent(q):'');
  }
});
document.addEventListener('change',e=>{
  if(e.target.id==='map-category') syncMapModeFields(e.target.closest('#map-form'),true);
  if(e.target.id==='map-sort') {const p=params();p.set('sort',e.target.value);location.href='/maps/?'+p.toString();}
});

async function boot() {
  if(SUPABASE_READY) {
    const {data,error}=await db.auth.getSession();
    if(error) console.warn(error);
    session=data?.session||null;
    await getMyProfile();
    await refreshUnreadMessageCount();
    await refreshOpenReportCount();
    db.auth.onAuthStateChange(async (event,newSession)=>{
      const previousUserId=session?.user?.id||null;
      const nextUserId=newSession?.user?.id||null;
      session=newSession;
      // Token refresh / initialization and duplicate SIGNED_IN events for the same user must not repaint the page.
      if(event==='TOKEN_REFRESHED' || event==='INITIAL_SESSION' || (event==='SIGNED_IN' && previousUserId===nextUserId)) return;
      await getMyProfile();
      await refreshUnreadMessageCount();
      await refreshOpenReportCount();
      if((event==='SIGNED_IN' || event==='SIGNED_OUT' || event==='USER_UPDATED' || event==='PASSWORD_RECOVERY') && app && document.readyState==='complete') await renderRoute();
    });
  }
  if(SUPABASE_READY) { await loadMapModeCategories(); await loadDynamicCategories(); }
  await renderRoute();
  if(moderationNotice) { notify(moderationNotice,'error'); moderationNotice=''; }
}
boot().catch(err=>{console.error(err);app.innerHTML=`<div class="error">The page could not load: ${esc(err.message||err)}</div>`;});
