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
  // 형제자매는 출생일 순(왼쪽·위가 손위), 생일을 모르면 뒤로
  D.families.forEach(f => f.children.sort((a, b) => (born(a) || '9999').localeCompare(born(b) || '9999')));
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

const born = id => P(id).solar || P(id).lunar;
const yearText = id => born(id) ? born(id).slice(0, 4) + '년생' : '생년 미상';

/* ---------- 출생 순서와 호칭 ---------- */
const ORDINAL = ['첫째', '둘째', '셋째', '넷째', '다섯째', '여섯째', '일곱째', '여덟째', '아홉째', '열째', '열한째', '열두째'];
// 형제 중 생일을 모르는 사람이 있으면 순서를 매기지 않는다
function order(id) {
  const sibs = fam[parentOf[id]]?.children;
  if (!sibs || !sibs.every(born)) return 0;
  return sibs.indexOf(id) + 1;
}
function orderText(id) {
  const n = order(id);
  if (!n) return '';
  const kid = P(id).sex === '남' ? '아들' : '딸';
  return fam[parentOf[id]].children.length === 1 ? '외동' + kid : `${ORDINAL[n - 1]} (${kid})`;
}
const age = (me, other) => !born(me) || !born(other) ? 'unknown'
  : born(other) < born(me) ? 'older' : born(other) > born(me) ? 'younger' : 'twin';
function callName(me, other) {   // me가 other를 부르는 말
  const boy = P(other).sex === '남', a = age(me, other);
  if (a === 'unknown') return boy ? '남자 형제' : '여자 형제';
  if (a === 'twin') return '쌍둥이';
  if (a === 'younger') return boy ? '남동생' : '여동생';
  if (P(me).sex === '남') return boy ? '형' : '누나';
  return boy ? '오빠' : '언니';
}

/* ---------- 한 사람씩 보기 ---------- */
function card(id, me, tag = '') {
  const p = P(id);
  let dates = `<span class="year">${yearText(id)}</span>`;
  if (me) {
    if (p.solar) dates += `<small>양력 ${fmt(p.solar)}</small>`;
    if (p.lunar) dates += `<small>음력 ${fmt(p.lunar)}</small>`;
    if (p.note) dates += `<div class="note">📝 ${esc(p.note)}</div>`;
  } else dates += `<small>${shortDate(p)}</small>`;
  return `<button class="card${me ? ' me' : ''}" data-g="${gen[id]}" data-id="${esc(id)}">
    <span class="badge">${gen[id]}세</span>${tag ? `<span class="rel">${tag}</span>` : ''}<b><i class="sex ${p.sex}"></i>${esc(p.name)}</b>${dates}</button>`;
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
  html += tier('● 선택한 사람', card(id, true, orderText(id)) + (partner ? '<span class="amp" title="배우자">♥</span>' + card(partner) : ''));
  if (f?.children.length) html += arrow + tier(`▼ 자녀 ${f.children.length}명 · 먼저 태어난 순`, f.children.map(c => card(c, false, orderText(c))).join(''));
  if (up) {
    const sib = fam[up].children.filter(c => c !== id);
    const group = (label, kinds) => {
      const list = sib.filter(c => kinds.includes(age(id, c)));
      return list.length ? tier(label, list.map(c => card(c, false, callName(id, c))).join('')) : '';
    };
    if (sib.length) html += `<div class="siblings">${group('손위 형제자매', ['older'])}${group('쌍둥이', ['twin'])}${group('손아래 동생', ['younger'])}${group('형제자매 (순서 미상)', ['unknown'])}</div>`;
  }
  $('#focus').innerHTML = html;
}

/* ---------- 전체 트리 ---------- */
function person(id, cls) {
  const p = P(id), y = (p.solar || p.lunar).slice(0, 4);
  return `<button class="p ${cls}${id === current ? ' on' : ''}" data-id="${esc(id)}">
    ${cls !== 'sp' && order(id) ? `<em title="형제 중 ${order(id)}번째">${order(id)}</em>` : ''}<i class="sex ${p.sex}"></i>${esc(p.name)}<small>${y}</small></button>`;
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

/* ---------- 표 ---------- */
const COLS = [
  ['name', '이름', id => P(id).name],
  ['born', '출생(양력)', id => born(id), id => P(id).solar ? fmt(P(id).solar) : P(id).lunar ? '음 ' + fmt(P(id).lunar) : '미상'],
  ['gen', '세대', id => String(gen[id]), id => gen[id] + '세'],
  ['order', '형제 순서', id => order(id) ? String(order(id)).padStart(2, '0') : '', orderText],
  ['sex', '성별', id => P(id).sex],
  ['lunar', '음력', id => P(id).lunar, id => P(id).lunar ? fmt(P(id).lunar) : ''],
  ['parent', '부모', id => parentOf[id] ? P(parentOf[id]).name : ''],
  ['spouse', '배우자', id => { const s = spouseOf[id] || fam[id]?.spouse; return s ? P(s).name : ''; }],
];
let sortBy = 'born', sortDir = 1;
function renderTable() {
  const g = $('#fGen').value, q = $('#fName').value.replace(/\s/g, '');
  const col = COLS.find(c => c[0] === sortBy);
  const rows = Object.keys(D.people).filter(id => (!g || gen[id] == g) &&
    (!q || [P(id).name, parentOf[id] ? P(parentOf[id]).name : ''].some(n => n.replace(/\s/g, '').includes(q))));
  rows.sort((a, b) => {
    const x = col[2](a), y = col[2](b);
    if (!x || !y) return !x - !y;   // 빈 값은 항상 아래
    return sortDir * x.localeCompare(y, 'ko') || born(a).localeCompare(born(b));
  });
  $('#table thead').innerHTML = `<tr>${COLS.map(([k, label]) =>
    `<th aria-sort="${k !== sortBy ? 'none' : sortDir > 0 ? 'ascending' : 'descending'}"><button data-sort="${k}">${label}${k !== sortBy ? '' : sortDir > 0 ? ' ▲' : ' ▼'}</button></th>`).join('')}</tr>`;
  $('#table tbody').innerHTML = rows.map(id => `<tr data-g="${gen[id]}">${COLS.map(([k, , val, show]) => {
    const text = esc((show || val)(id));
    return k === 'name' ? `<td><button data-id="${esc(id)}"><i class="sex ${P(id).sex}"></i>${text}</button></td>` : `<td>${text}</td>`;
  }).join('')}</tr>`).join('');
  $('#count').textContent = rows.length + '명';
}

/* ---------- 화면 전환 ---------- */
function show(v) {
  view = v;
  $('#focus').hidden = v !== 'focus';
  $('#tree').hidden = v !== 'tree';
  $('#tabFocus').setAttribute('aria-selected', v === 'focus');
  $('#tabTree').setAttribute('aria-selected', v === 'tree');
  $('#table').hidden = v !== 'table';
  $('#tabTable').setAttribute('aria-selected', v === 'table');
  if (v === 'focus') renderFocus();
  else if (v === 'table') renderTable();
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
  $('#fGen').innerHTML = '<option value="">모든 세대</option>' + gens.map(g => `<option value="${g}">${g}세</option>`).join('');
  $('#fGen').onchange = renderTable;
  $('#fName').oninput = renderTable;
  $('#tabTable').onclick = () => show('table');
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
    const th = e.target.closest('[data-sort]');
    if (th) { sortDir = sortBy === th.dataset.sort ? -sortDir : 1; sortBy = th.dataset.sort; renderTable(); return; }
    const p = e.target.closest('[data-id]');
    if (p) select(p.dataset.id, p.closest('#results') && view !== 'table' ? view : 'focus');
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
