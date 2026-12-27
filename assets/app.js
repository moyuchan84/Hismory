'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const STORE = 'family-tree-pw';

let D, gen = {}, fam = {}, spouseOf = {}, parentOf = {}, open = new Set(), current, zoom = 1, view = 'focus';

/* ---------- 잠금 해제 ---------- */
async function decrypt(pw) {
  const res = await fetch('assets/data.enc.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error('load');
  const j = await res.json();
  const un = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: un(j.salt), iterations: j.iter, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const out = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: un(j.iv) }, key, un(j.data));
  return JSON.parse(new TextDecoder().decode(out));
}

async function unlock(pw, keep) {
  $('#err').textContent = '여는 중…';
  try {
    D = await decrypt(pw);
  } catch (e) {
    $('#err').textContent = e.name === 'OperationError' ? '비밀번호가 맞지 않습니다.' : '자료를 불러오지 못했습니다.';
    return;
  }
  try { if (keep) localStorage.setItem(STORE, pw); } catch { /* 저장 불가 환경 */ }
  start();
}

/* ---------- 데이터 ---------- */
function index() {
  D.families.forEach(f => {
    fam[f.id] = f;
    if (f.spouse) spouseOf[f.spouse] = f.id;
    f.children.forEach(c => parentOf[c] = f.id);
  });
  (function walk(id, g) {
    gen[id] = g;
    const f = fam[id];
    if (!f) return;
    if (f.spouse) gen[f.spouse] = g;
    f.children.forEach(c => walk(c, g + 1));
  })(D.root, D.rootGen);
}

const P = id => D.people[id];
const bloodOf = id => spouseOf[id] || id;       // 배우자라면 짝(혈족)
const fmt = s => s.replaceAll('-', '.');
const shortDate = p => p.solar ? fmt(p.solar) : p.lunar ? '음 ' + fmt(p.lunar) : '';

/* ---------- 한 사람씩 보기 ---------- */
function card(id, me) {
  const p = P(id);
  let dates = '';
  if (me) {
    if (p.solar) dates += `<small>양력 ${fmt(p.solar)}</small>`;
    if (p.lunar) dates += `<small>음력 ${fmt(p.lunar)}</small>`;
    if (p.note) dates += `<div class="note">📝 ${esc(p.note)}</div>`;
  } else dates = `<small>${shortDate(p)}</small>`;
  return `<button class="card${me ? ' me' : ''}" data-g="${gen[id]}" data-id="${esc(id)}">
    <span class="badge">${gen[id]}세</span><b><i class="sex ${p.sex}"></i>${esc(p.name)}</b>${dates}</button>`;
}

const tier = (label, html) => `<div class="tier"><h2>${label}</h2><div class="row">${html}</div></div>`;
const arrow = '<div class="down" aria-hidden="true"></div>';

function renderFocus() {
  const id = current, blood = bloodOf(id), f = fam[blood];
  const partner = blood === id ? f?.spouse : blood;
  const up = parentOf[id];

  const path = [];
  for (let x = blood; x; x = parentOf[x]) path.unshift(x);
  let html = `<nav class="path" aria-label="윗대부터의 계보">${path.map(x =>
    `<button data-g="${gen[x]}" data-id="${esc(x)}">${esc(P(x).name)}</button>`).join('<span>›</span>')}</nav>`;

  if (up) {
    const pf = fam[up];
    html += tier('▲ 부모', card(up) + (pf.spouse ? card(pf.spouse) : '')) + arrow;
  }
  html += tier('● 선택한 사람', card(id, true) + (partner ? '<span class="amp" title="배우자">♥</span>' + card(partner) : ''));
  if (f?.children.length) html += arrow + tier(`▼ 자녀 ${f.children.length}명`, f.children.map(c => card(c)).join(''));
  if (up) {
    const sib = fam[up].children.filter(c => c !== id);
    if (sib.length) html += `<div class="siblings">${tier('형제자매', sib.map(c => card(c)).join(''))}</div>`;
  }
  $('#focus').innerHTML = html;
}

/* ---------- 전체 트리 ---------- */
function person(id, cls) {
  const p = P(id), y = (p.solar || p.lunar).slice(0, 4);
  return `<button class="p ${cls}${id === current ? ' on' : ''}" data-id="${esc(id)}">
    <i class="sex ${p.sex}"></i>${esc(p.name)}<small>${y}</small></button>`;
}
function branch(id) {
  const f = fam[id], kids = f?.children || [], isOpen = open.has(id);
  return `<li><div class="node" data-g="${gen[id]}">${person(id, '')}${f?.spouse ? person(f.spouse, 'sp') : ''}</div>
    ${kids.length ? `<button class="toggle" data-toggle="${esc(id)}" aria-expanded="${isOpen}">${isOpen ? '▴ 접기' : `▾ 자녀 ${kids.length}`}</button>` : ''}
    ${kids.length && isOpen ? `<ul>${kids.map(branch).join('')}</ul>` : ''}</li>`;
}
function renderTree(anchor) {
  const c = $('#canvas');
  const find = () => anchor && c.querySelector(`[data-toggle="${CSS.escape(anchor)}"]`);
  const before = find()?.getBoundingClientRect();
  $('#stage').innerHTML = `<ul>${branch(D.root)}</ul>`;
  $('#stage').style.zoom = zoom;
  const after = find()?.getBoundingClientRect();
  if (before && after) { c.scrollLeft += after.left - before.left; c.scrollTop += after.top - before.top; }
}
function centerOn(id) {
  const c = $('#canvas'), el = c.querySelector(`button.p[data-id="${CSS.escape(id)}"]`);
  if (!el) return;
  const a = el.getBoundingClientRect(), b = c.getBoundingClientRect();
  c.scrollLeft += a.left - b.left - (b.width - a.width) / 2;
  c.scrollTop += a.top - b.top - b.height / 3;
}
function reveal(id) {
  for (let x = parentOf[bloodOf(id)]; x; x = parentOf[x]) open.add(x);
}
function defaultOpen() {
  open = new Set(D.families.filter(f => gen[f.id] < 30).map(f => f.id));
}

/* ---------- 화면 전환 ---------- */
function show(v) {
  view = v;
  $('#focus').hidden = v !== 'focus';
  $('#tree').hidden = v !== 'tree';
  $('#tabFocus').setAttribute('aria-selected', v === 'focus');
  $('#tabTree').setAttribute('aria-selected', v === 'tree');
  if (v === 'focus') renderFocus();
  else { reveal(current); renderTree(); centerOn(current); }
}
function select(id, v = 'focus') {
  current = id;
  $('#results').hidden = true;
  $('#q').value = '';
  show(v);
  if (v === 'focus') scrollTo({ top: 0 });
}

function search() {
  const q = $('#q').value.replace(/\s/g, ''), box = $('#results');
  if (!q) { box.hidden = true; return; }
  const hits = Object.keys(D.people).filter(id => P(id).name.replace(/\s/g, '').includes(q)).slice(0, 30);
  box.innerHTML = hits.map(id => {
    const up = parentOf[id], rel = up ? P(up).name + '의 자녀' : spouseOf[id] ? P(spouseOf[id]).name + '의 배우자' : '';
    return `<li><button data-id="${esc(id)}"><span>${esc(P(id).name)}</span><small>${gen[id]}세 · ${esc(rel)}</small></button></li>`;
  }).join('') || '<li class="none">찾는 이름이 없습니다</li>';
  box.hidden = false;
}

function start() {
  index();
  $('#lock').hidden = true;
  $('#app').hidden = false;
  $('#title').textContent = document.title = D.title;
  const gens = [...new Set(Object.values(gen))].sort((a, b) => a - b);
  $('#legend').innerHTML = gens.map(g => `<span data-g="${g}">${g}세</span>`).join('');
  defaultOpen();
  // 처음 화면: 자녀가 가장 많은 30세 가정
  current = D.families.filter(f => gen[f.id] === 30).sort((a, b) => b.children.length - a.children.length)[0]?.id || D.root;

  $('#q').addEventListener('input', search);
  $('#q').addEventListener('keydown', e => {
    if (e.key === 'Enter') $('#results button')?.click();
    if (e.key === 'Escape') $('#results').hidden = true;
  });
  $('#tabFocus').onclick = () => show('focus');
  $('#tabTree').onclick = () => show('tree');
  $('#logout').onclick = () => { try { localStorage.removeItem(STORE); } catch {} location.replace(location.pathname); };

  document.addEventListener('click', e => {
    if (!e.target.closest('.search')) $('#results').hidden = true;
    const t = e.target.closest('[data-toggle]');
    if (t) { const id = t.dataset.toggle; open.has(id) ? open.delete(id) : open.add(id); renderTree(id); return; }
    const p = e.target.closest('[data-id]');
    if (p) select(p.dataset.id, p.closest('#results') ? view : 'focus');
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (!act) return;
    if (act === 'all') open = new Set(D.families.map(f => f.id));
    if (act === 'min') defaultOpen();
    if (act === 'in') zoom = Math.min(1.6, zoom + 0.15);
    if (act === 'out') zoom = Math.max(0.4, zoom - 0.15);
    renderTree();
    if (act === 'all' || act === 'min') centerOn(D.root);
  });

  // 마우스로 끌어서 이동 (터치는 기본 스크롤)
  const c = $('#canvas');
  let from, moved;
  c.addEventListener('pointerdown', e => {
    moved = false;
    if (e.pointerType === 'mouse' && e.button === 0) from = [e.clientX + c.scrollLeft, e.clientY + c.scrollTop, e.clientX, e.clientY];
  });
  addEventListener('pointermove', e => {
    if (!from) return;
    if (Math.abs(e.clientX - from[2]) + Math.abs(e.clientY - from[3]) > 5) { moved = true; c.classList.add('drag'); }
    if (moved) { c.scrollLeft = from[0] - e.clientX; c.scrollTop = from[1] - e.clientY; }
  });
  addEventListener('pointerup', () => { from = null; c.classList.remove('drag'); });
  c.addEventListener('click', e => { if (moved) { e.stopPropagation(); moved = false; } }, true);

  show('focus');
}

$('#lockForm').addEventListener('submit', e => { e.preventDefault(); unlock($('#pw').value.trim(), $('#keep').checked); });

// 공유 링크(#k=비밀번호) 또는 저장해 둔 비밀번호로 자동 열기
(() => {
  const shared = new URLSearchParams(location.hash.slice(1)).get('k');
  if (shared) history.replaceState(null, '', location.pathname);
  let saved;
  try { saved = localStorage.getItem(STORE); } catch {}
  if (shared || saved) unlock(shared || saved, true);
})();
