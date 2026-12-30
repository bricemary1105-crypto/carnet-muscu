'use strict';

/* ---------- Données ----------
   data = {
     app, version,
     exercises: { id: { name, note, type? } },          type "check" = simple case à cocher
     workouts:  [ { id, name, items: [ { ex, sets, reps, info } ] } ],
     sessions:  [ { id, w, date, c, entries: { idExercice: séries | true } } ]
   }
   Une série est une liste de charges : [ {r:"8",k:"45"}, {r:"7",k:"36"} ] = 8x45 & 7x36
*/
const KEY = 'carnet-muscu';
const KEY_UI = 'carnet-muscu-ecran';
const MAX_PER_TYPE = 10; // séances gardées pour chaque type
const RESUME_MS =4 * 60 * 60 * 1000; // on rouvre la séance en cours pendant 4 h

function firstData() {
  const exercises = {};
  const ex = (id, name, type) => { exercises[id] = type ? { name, note: '', type } : { name, note: '' }; };
  ex('developpe-couche', 'Développé couché');
  ex('developpe-incline', 'Développé incliné');
  ex('ecarte-poulie', 'Écarté poulie basse');
  ex('triceps-corde', 'Triceps corde vers le bas');
  ex('triceps-tete', 'Triceps au-dessus de la tête');
  ex('curl-incline', 'Curl incliné');
  ex('curl-marteau', 'Curl marteau');
  ex('tirage-vertical', 'Tirage vertical');
  ex('tirage-horizontal', 'Tirage horizontal machine');
  ex('rowing-barre', 'Rowing barre');
  ex('face-pull', 'Face pull');
  ex('extensions-lombaires', 'Extensions lombaires au banc');
  ex('developpe-militaire', 'Développé militaire assis');
  ex('elevations-laterales', 'Élévations latérales');
  ex('leg-curl', 'Leg curl');
  ex('leg-extension', 'Leg extension');
  ex('fentes-bulgares', 'Fentes bulgares');
  ex('presse', 'Presse à cuisses');
  ex('mollets', 'Mollets');
  ex('circuit-abdos', 'Circuit abdos', 'check');

  const it = (id, sets, reps, info = '') => ({ ex: id, sets, reps, info });
  const workouts = [
    { id: 'pecs', name: 'Pecs, bras', items: [
      it('developpe-couche', 3, '6-10'), it('developpe-incline', 3, '8-12'),
      it('ecarte-poulie', 3, '12-15'), it('triceps-corde', 3, '10-12'),
      it('triceps-tete', 3, '10-15'), it('curl-incline', 4, '8-12'),
      it('curl-marteau', 3, '10-12'),
    ] },
    { id: 'dos', name: 'Dos, épaules', items: [
      it('tirage-vertical', 3, '8-12'), it('tirage-horizontal', 3, '8-12'),
      it('rowing-barre', 2, '8-12'), it('face-pull', 2, '12-15'),
      it('extensions-lombaires', 2, '12-15', 'poids du corps'),
      it('developpe-militaire', 3, '6-10'),
      it('elevations-laterales', 3, '12-15', 'la dernière en dégressive'),
      it('leg-curl', 3, '12-15', 'le vendredi'), it('leg-extension', 3, '12-15', 'le vendredi'),
    ] },
    { id: 'jambes', name: 'Jambes, abdos', items: [
      it('fentes-bulgares', 3, '8-12', 'par jambe'), it('presse', 3, '10-15'),
      it('leg-curl', 3, '12-15'), it('leg-extension', 3, '12-15'),
      it('mollets', 3, '15-20'), it('circuit-abdos', 1, ''),
    ] },
  ];

  const sets = (text) => text.split(', ').map((s) => s.split(' & ').map((l) => {
    const [r, k] = l.split('x');
    return { r, k };
  }));
  const old = (date, tirage, rowing) => ({
    id: 's-' + date, w: 'dos', date, c: 0,
    entries: { 'tirage-horizontal': sets(tirage), 'rowing-barre': sets(rowing) },
  });
  const sessions = [
    old('2026-09-22', '10x45, 9x45, 9x45, 8x43 & 4x34', '11x50, 9x55, 9x50, 9x50'),
    old('2026-10-01', '12x43, 8x45, 10x45, 7x45 & 4x36', '10x50, 8x55, 11x50, 11x50'),
    old('2026-10-06', '10x45, 10x45, 9x45, 8x45 & 7x36', '10x50, 10x50, 10x50, 10x50'),
  ];
  return { app: 'carnet-muscu', version: 1, exercises, workouts, sessions };
}

// Vérifie des données venues d'un fichier et en rend une copie propre. Lance une erreur si invalide.
function checkData(d) {
  const need = (ok) => { if (!ok) throw new Error('fichier invalide'); };
  const obj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
  const str = (x) => typeof x === 'string';
  const id = (x) => str(x) && /^[a-z0-9][a-z0-9-]*$/i.test(x);
  const unique = (list) => new Set(list).size === list.length;

  need(obj(d) && d.app === 'carnet-muscu' && d.version === 1);
  need(obj(d.exercises) && Array.isArray(d.workouts) && d.workouts.length && Array.isArray(d.sessions));

  const exercises = {};
  for (const [key, e] of Object.entries(d.exercises)) {
    need(id(key) && obj(e) && str(e.name) && e.name.trim() && str(e.note));
    need(e.type === undefined || e.type === 'check');
    exercises[key] = e.type ? { name: e.name, note: e.note, type: e.type } : { name: e.name, note: e.note };
  }
  const known = (key) => Object.hasOwn(exercises, key);

  const workouts = d.workouts.map((w) => {
    need(obj(w) && id(w.id) && str(w.name) && w.name.trim() && Array.isArray(w.items));
    const items = w.items.map((i) => {
      need(obj(i) && known(i.ex) && Number.isInteger(i.sets) && i.sets >= 1 && i.sets <= 20);
      need(str(i.reps) && str(i.info));
      return { ex: i.ex, sets: i.sets, reps: i.reps, info: i.info };
    });
    need(unique(items.map((i) => i.ex)));
    return { id: w.id, name: w.name, items };
  });
  need(unique(workouts.map((w) => w.id)));

  const sessions = d.sessions.map((s) => {
    need(obj(s) && id(s.id) && workouts.some((w) => w.id === s.w) && realDate(s.date));
    need(Number.isFinite(s.c) && obj(s.entries));
    const entries = {};
    for (const [key, value] of Object.entries(s.entries)) {
      need(known(key));
      if (exercises[key].type === 'check') {
        need(value === true);
        entries[key] = true;
      } else {
        need(Array.isArray(value));
        entries[key] = value.map((set) => {
          need(Array.isArray(set) && set.length);
          return set.map((l) => {
            need(obj(l) && str(l.r) && str(l.k) && cleanReps(l.r) === l.r && cleanKg(l.k) === l.k);
            return { r: l.r, k: l.k };
          });
        });
      }
    }
    return { id: s.id, w: s.w, date: s.date, c: s.c, entries };
  });
  need(unique(sessions.map((s) => s.id)));
  return { app: d.app, version: 1, exercises, workouts, sessions };
}

function realDate(x) {
  if (typeof x !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(x)) return false;
  const [y, m, d] = x.split('-').map(Number);
  const t = new Date(y, m - 1, d);
  return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d;
}

let data;

function load() {
  const text = localStorage.getItem(KEY);
  if (text === null) { // tout premier lancement
    data = firstData();
    save();
    return;
  }
  try {
    data = checkData(JSON.parse(text));
  } catch {
    // Données illisibles : on les met de côté au lieu de les écraser.
    localStorage.setItem(KEY + '-illisible-' + Date.now(), text);
    data = firstData();
    save();
    toast('Les données étaient illisibles. Importe ta dernière sauvegarde.');
  }
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
    return true;
  } catch {
    toast('Attention : enregistrement impossible, le stockage du téléphone est plein ou bloqué.');
    return false;
  }
}

/* ---------- Petites fonctions ---------- */
function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

const $app = document.getElementById('app');
const $toast = document.getElementById('toast');
let toastTimer;
function toast(text) {
  $toast.textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $toast.textContent = ''; }, 5000);
}

function today() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// 06/10, et l'année seulement si la séance a plus de 10 mois
function shortDate(date) {
  const [y, m, d] = date.split('-');
  const old = Date.now() - new Date(y, m - 1, d).getTime() > 300 * 86400000;
  return `${d}/${m}` + (old ? `/${y.slice(2)}` : '');
}

function cleanReps(v) { return v.replace(/\D/g, '').slice(0, 3); }

function cleanKg(v) {
  const t = v.replace(/\./g, ',').replace(/[^\d,]/g, '');
  const i = t.indexOf(',');
  if (i < 0) return t.slice(0, 4);
  return t.slice(0, Math.min(i, 4)) + ',' + t.slice(i + 1).replace(/,/g, '').slice(0, 2);
}

// « 22, » devient « 22 » et « ,5 » devient « 0,5 »
function finishKg(v) { return v.replace(/,$/, '').replace(/^,/, '0,'); }

const sameName = (a, b) => {
  const n = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  return n(a) === n(b);
};

const newId = (prefix) => prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const workout = (id) => data.workouts.find((w) => w.id === id);

/* ---------- Séries et historique ---------- */
const blank = () => ({ r: '', k: '' });
const loadFilled = (l) => Boolean(l.r || l.k);
const setFilled = (set) => set.some(loadFilled);
const entryFilled = (e) => e === true || (Array.isArray(e) && e.some(setFilled));
const sessionFilled = (s) => Object.values(s.entries).some(entryFilled);
const byTime = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.c - b.c);

// Une séance compte dès qu'elle a une série avec des reps, ou « fait » coché.
const sessionCounts = (s) => Object.values(s.entries)
  .some((e) => e === true || e.some((set) => set.some((l) => l.r)));

// Garde les MAX_PER_TYPE séances les plus récentes de chaque type.
// Avec « keep » : ne touche qu'au type de cette séance, et ne la supprime jamais.
function keepLatest(sessions, keep) {
  const gone = new Set();
  for (const type of keep ? [keep.w] : new Set(sessions.map((s) => s.w))) {
    const list = sessions.filter((s) => s.w === type).sort(byTime);
    const extra = list.length - MAX_PER_TYPE;
    if (extra > 0) list.filter((s) => s !== keep).slice(0, extra).forEach((s) => gone.add(s));
  }
  return sessions.filter((s) => !gone.has(s));
}

// Les n séances précédant s où l'exercice a été fait, la plus récente d'abord.
// On cherche dans toutes les séances : l'historique d'un exercice est donc commun.
function previous(exId, s, n) {
  return data.sessions
    .filter((o) => o.id !== s.id && byTime(o, s) < 0 && entryFilled(o.entries[exId]))
    .sort((a, b) => byTime(b, a))
    .slice(0, n);
}

function lastSession(wId) {
  return data.sessions.filter((s) => s.w === wId).sort(byTime).pop();
}

const loadText = (l) => (l.k ? `${l.r || '?'}x${l.k}` : l.r);

/* ---------- Navigation (le bouton retour d'Android marche) ---------- */
let current = null; // séance ouverte
let currentCounted = false; // déjà comptée dans les 10 de son type
let updateReady = false;

function go(view) {
  history.replaceState({ ...history.state, y: scrollY }, '');
  history.pushState({ ...view, depth: (history.state.depth || 0) + 1 }, '');
  render();
}

function back() {
  if (history.state && history.state.depth) history.back();
  else goHome();
}

function goHome() {
  history.replaceState({ v: 'accueil', depth: 0 }, '');
  render();
}

function render() {
  document.querySelectorAll('dialog').forEach((d) => d.close());
  const view = history.state || { v: 'accueil' };
  current = null;
  if (view.v === 'seance' && workout(view.w)) {
    showSession(view);
  } else {
    localStorage.removeItem(KEY_UI);
    if (view.v === 'sauvegarde') showBackup();
    else if (updateReady) { location.reload(); return; }
    else showHome();
  }
  scrollTo(0, view.y || 0);
}

function rememberScreen() {
  if (!current) return;
  try {
    localStorage.setItem(KEY_UI, JSON.stringify({ w: current.w, id: current.id, t: Date.now() }));
  } catch { /* sans gravité */ }
}

/* ---------- Écran 1 : accueil ---------- */
function showHome() {
  $app.replaceChildren(h('div', { className: 'accueil' },
    h('h1', {}, 'Carnet de muscu'),
    data.workouts.map((w) => {
      const last = lastSession(w.id);
      return h('div', { className: 'bloc' },
        h('button', { className: 'seance', onclick: () => openToday(w.id) }, w.name),
        last
          ? h('button', {
            className: 'lien derniere',
            onclick: () => go({ v: 'seance', w: w.id, id: last.id }),
          }, 'Dernière fois : ' + (last.date === today() ? 'aujourd’hui' : shortDate(last.date)))
          : h('p', { className: 'derniere' }, 'Pas encore faite'));
    }),
    h('button', { className: 'lien bas', onclick: () => go({ v: 'sauvegarde' }) }, 'Sauvegarde')));
}

const sessionOn = (wId, date) => data.sessions.find((s) => s.w === wId && s.date === date);

function openToday(wId) {
  const s = sessionOn(wId, today());
  go({ v: 'seance', w: wId, id: s ? s.id : newId('s') });
}

/* ---------- Écran 2 : la séance ---------- */
function showSession(view) {
  const s = data.sessions.find((o) => o.id === view.id)
    || sessionOn(view.w, today())
    || { id: view.id, w: view.w, date: today(), c: Date.now(), entries: {} };
  current = s;
  currentCounted = sessionCounts(s);
  rememberScreen();
  drawSession();
}

// Enregistre la séance ouverte ; si elle est vide, elle n'est pas gardée.
function commit() {
  const i = data.sessions.indexOf(current);
  const filled = sessionFilled(current);
  if (filled && i < 0) data.sessions.push(current);
  if (!filled && i >= 0) data.sessions.splice(i, 1);
  // Seule une nouvelle séance fait de la place, et une seule fois : jamais une correction.
  if (!currentCounted && sessionCounts(current)) {
    currentCounted = true;
    data.sessions = keepLatest(data.sessions, current);
  }
  save();
  rememberScreen();
  const del = document.getElementById('supprimer');
  if (del) del.hidden = !filled;
}

function drawSession() {
  const s = current;
  const w = workout(s.w);
  // Un exercice retiré de la liste reste visible dans les séances où il a été fait.
  const extra = Object.keys(s.entries)
    .filter((id) => entryFilled(s.entries[id]) && !w.items.some((i) => i.ex === id))
    .map((id) => ({ ex: id, sets: 1, reps: '', info: 'retiré de la liste', removed: true }));

  $app.replaceChildren(
    h('header', { className: 'haut' },
      h('button', { className: 'retour', 'aria-label': 'Retour', onclick: back }, '‹'),
      h('h1', {}, w.name),
      h('input', { type: 'date', value: s.date, max: today(), 'aria-label': 'Date de la séance', onchange: changeDate })),
    s.date !== today() && h('p', { className: 'ancienne' }, 'Tu modifies la séance du ' + shortDate(s.date) + '.') || '',
    ...[...w.items, ...extra].map(exerciseCard),
    h('div', { className: 'fin' },
      h('button', { onclick: addExercise }, '+ Ajouter un exercice'),
      h('button', { id: 'supprimer', className: 'danger', hidden: !sessionFilled(s), onclick: deleteSession }, 'Supprimer cette séance')));
}

function redrawInPlace() {
  const y = scrollY;
  drawSession();
  scrollTo(0, y);
}

async function changeDate(e) {
  const input = e.target;
  const s = current;
  const date = input.value;
  if (date === s.date) return;
  if (!realDate(date) || date > today()) {
    input.value = s.date;
    if (date) toast('Choisis une date qui n’est pas dans le futur.');
    return;
  }
  const other = sessionOn(s.w, date);
  if (other && other !== s) {
    if (sessionFilled(s)) {
      input.value = s.date;
      toast('Il y a déjà une séance « ' + workout(s.w).name + ' » le ' + shortDate(date) + '.');
      return;
    }
    history.replaceState({ ...history.state, id: other.id, y: 0 }, '');
    render();
    return;
  }
  s.date = date;
  commit();
  redrawInPlace();
}

async function deleteSession() {
  const s = current;
  if (!await ask(`Supprimer la séance « ${workout(s.w).name} » du ${shortDate(s.date)} ?\nC’est définitif.`, 'Supprimer', true)) return;
  data.sessions = data.sessions.filter((o) => o !== s);
  save();
  back();
}

function exerciseCard(item) {
  const s = current;
  const ex = data.exercises[item.ex];
  const card = h('section', { className: 'exo' });
  const target = [ex.type === 'check' || !item.reps && item.removed ? '' : `${item.sets} x ${item.reps || '…'}`, item.info]
    .filter(Boolean).join(' · ');

  card.append(
    h('div', { className: 'titre' },
      h('div', {}, h('h2', {}, ex.name), target && h('p', { className: 'objectif' }, target)),
      !item.removed && h('button', {
        className: 'menu', 'aria-label': 'Modifier ' + ex.name, onclick: () => editExercise(item),
      }, '⋮')),
    ex.type === 'check' ? checkBox(item, s) : setsEditor(item, s, ex),
    h('textarea', {
      className: 'note', rows: 1, placeholder: 'note', value: ex.note, 'aria-label': 'Note pour ' + ex.name,
      oninput: (e) => { ex.note = e.target.value; save(); },
    }),
    historyTable(item.ex, s));
  return card;
}

function checkBox(item, s) {
  return h('label', { className: 'fait' },
    h('input', {
      type: 'checkbox', checked: s.entries[item.ex] === true,
      onchange: (e) => {
        if (e.target.checked) s.entries[item.ex] = true;
        else delete s.entries[item.ex];
        commit();
      },
    }), 'fait');
}

function setsEditor(item, s, ex) {
  const last = previous(item.ex, s, 1)[0];
  const lastSets = last ? last.entries[item.ex] : [];
  // Case de la dernière fois, pour le repère gris
  const ghost = (i, j) => (lastSets[i] && lastSets[i][j]) || blank();
  // Autant de charges que la dernière fois, pour voir le repère d'une dégressive
  const emptySet = (i) => {
    const n = lastSets[i] ? lastSets[i].findLastIndex(loadFilled) + 1 : 0;
    return Array.from({ length: Math.max(1, n) }, blank);
  };
  const rows = s.entries[item.ex] || Array.from({ length: item.sets }, (_, i) => emptySet(i));
  const store = () => { s.entries[item.ex] = rows; commit(); };
  const box = h('div', {});

  const field = (l, key, i, j) => h('input', {
    type: 'text',
    inputMode: key === 'k' ? 'decimal' : 'numeric',
    enterKeyHint: 'next',
    autocomplete: 'off',
    value: l[key],
    placeholder: ghost(i, j)[key],
    'aria-label': `${ex.name}, série ${i + 1}${j ? ', dégressive ' + j : ''}, ${key === 'k' ? 'kg' : 'reps'}`,
    oninput: (e) => {
      const v = key === 'k' ? cleanKg(e.target.value) : cleanReps(e.target.value);
      if (v !== e.target.value) e.target.value = v;
      l[key] = v;
      store();
    },
    onblur: (e) => {
      if (key !== 'k' || finishKg(l.k) === l.k) return;
      l.k = finishKg(l.k);
      e.target.value = l.k;
      store();
    },
    onkeydown: (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const all = [...document.querySelectorAll('.serie input')];
      const next = all[all.indexOf(e.target) + 1];
      if (next) next.focus(); else e.target.blur();
    },
  });

  function remove(i, j) {
    const gone = j ? [rows[i][j]] : rows[i];
    const really = () => {
      if (j) rows[i].splice(j, 1); else rows.splice(i, 1);
      store();
      draw();
    };
    if (!setFilled(gone)) { really(); return; }
    const text = gone.filter(loadFilled).map(loadText).join(' & ');
    ask(`Supprimer ${text} ?`, 'Supprimer', true).then((ok) => { if (ok) really(); });
  }

  function draw(focusSet, focusLoad) {
    box.replaceChildren(
      rows.length ? h('div', { className: 'serie entetes', 'aria-hidden': 'true' },
        h('span', { className: 'num' }), h('span', {}, 'reps'), h('span', { className: 'fois' }, 'x'),
        h('span', {}, 'kg'), h('i'), h('i')) : '',
      ...rows.flatMap((set, i) => set.map((l, j) => h('div', { className: 'serie' },
        h('span', { className: 'num' }, j ? '&' : String(i + 1)),
        field(l, 'r', i, j),
        h('span', { className: 'fois' }, 'x'),
        field(l, 'k', i, j),
        j === set.length - 1
          ? h('button', {
            className: 'degr',
            onclick: () => { set.push(blank()); store(); draw(i, set.length - 1); },
          }, '+ dégressive')
          : h('i', { className: 'degr' }),
        h('button', {
          className: 'suppr',
          'aria-label': j ? `Supprimer la dégressive de la série ${i + 1}` : `Supprimer la série ${i + 1}`,
          onclick: () => remove(i, j),
        }, '✕')))),
      h('button', {
        className: 'plus',
        onclick: () => { rows.push(emptySet(rows.length)); store(); draw(rows.length - 1, 0); },
      }, '+ série'));
    if (focusSet !== undefined) {
      const before = rows.slice(0, focusSet).reduce((n, set) => n + set.length, 0) + focusLoad;
      box.querySelectorAll('input')[before * 2].focus();
    }
  }
  draw();
  return box;
}

function historyTable(exId, s) {
  const list = previous(exId, s, 3);
  if (!list.length) return h('p', { className: 'vide' }, 'Pas encore d’historique.');
  const columns = list.map((o) => {
    const e = o.entries[exId];
    if (e === true) return [['fait']];
    return e.slice(0, e.findLastIndex(setFilled) + 1)
      .map((set) => (setFilled(set) ? set.filter(loadFilled).map(loadText) : ['–']));
  });
  const three = [0, 1, 2];
  const lines = Math.max(...columns.map((c) => c.length));
  return h('table', { className: 'histo' },
    h('thead', {}, h('tr', {}, three.map((c) => h('th', { scope: 'col' }, list[c] && h('button', {
      'aria-label': 'Ouvrir la séance du ' + shortDate(list[c].date),
      onclick: () => go({ v: 'seance', w: list[c].w, id: list[c].id }),
    }, shortDate(list[c].date)))))),
    h('tbody', {}, Array.from({ length: lines }, (_, i) => h('tr', {}, three.map((c) => {
      const loads = (columns[c] && columns[c][i]) || [];
      return h('td', {}, loads.flatMap((t, j) => [
        j ? ' ' : null,
        h('span', {}, t + (j < loads.length - 1 ? ' &' : '')),
      ]));
    })))));
}

/* ---------- Fenêtres ---------- */
function openDialog(...content) {
  const d = h('dialog', {}, content);
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
  return d;
}

function ask(message, okText, danger) {
  return new Promise((resolve) => {
    const d = openDialog(
      h('p', { className: 'message' }, message),
      h('div', { className: 'actions' },
        h('button', { onclick: () => d.close() }, 'Annuler'),
        h('button', { className: danger ? 'danger' : 'principal', onclick: () => { resolve(true); d.close(); } }, okText)));
    d.addEventListener('close', () => resolve(false)); // sans effet si on a déjà répondu oui
  });
}

function exerciseFields(name, item) {
  const f = {
    name: h('input', { type: 'text', value: name, autocomplete: 'off', maxLength: 60 }),
    sets: h('input', { type: 'text', inputMode: 'numeric', value: String(item.sets), autocomplete: 'off' }),
    reps: h('input', { type: 'text', value: item.reps, placeholder: '8-12', autocomplete: 'off', maxLength: 12 }),
    error: h('p', { className: 'erreur', role: 'alert' }),
  };
  f.nameLabel = h('label', {}, 'Nom', f.name);
  f.target = h('div', { className: 'deux' }, h('label', {}, 'Séries', f.sets), h('label', {}, 'Reps', f.reps));
  f.read = () => {
    const n = f.name.value.replace(/\s+/g, ' ').trim();
    const sets = Number(f.sets.value);
    if (!n) { f.error.textContent = 'Donne un nom à l’exercice.'; return null; }
    if (!Number.isInteger(sets) || sets < 1 || sets > 20) {
      f.error.textContent = 'Le nombre de séries doit être entre 1 et 20.';
      return null;
    }
    return { name: n, sets, reps: f.reps.value.trim() };
  };
  return f;
}

function editExercise(item) {
  const ex = data.exercises[item.ex];
  const { items } = workout(current.w);
  const f = exerciseFields(ex.name, item);
  const position = h('p');
  const up = h('button', { onclick: () => move(-1) }, '↑ Monter');
  const down = h('button', { onclick: () => move(1) }, '↓ Descendre');

  function showPosition() {
    const i = items.indexOf(item);
    position.textContent = `Position ${i + 1} sur ${items.length}`;
    up.disabled = i === 0;
    down.disabled = i === items.length - 1;
  }
  function move(step) {
    const i = items.indexOf(item);
    items.splice(i, 1);
    items.splice(i + step, 0, item);
    save();
    showPosition();
    redrawInPlace();
  }

  const d = openDialog(
    h('h2', { tabIndex: -1, autofocus: true }, 'Modifier l’exercice'), // évite d'ouvrir le clavier d'office
    h('form', {
      onsubmit: (e) => {
        e.preventDefault();
        const v = f.read();
        if (!v) return;
        if (Object.entries(data.exercises).some(([id, o]) => id !== item.ex && sameName(o.name, v.name))) {
          f.error.textContent = 'Un autre exercice porte déjà ce nom.';
          return;
        }
        ex.name = v.name;
        item.sets = v.sets;
        item.reps = v.reps;
        save();
        d.close();
        redrawInPlace();
      },
    },
    f.nameLabel, ex.type !== 'check' && f.target, f.error,
    h('div', { className: 'actions' },
      h('button', { type: 'button', onclick: () => d.close() }, 'Fermer'),
      h('button', { type: 'submit', className: 'principal' }, 'Enregistrer'))),
    h('div', { className: 'deplacer' }, position,
      h('div', { className: 'deux' }, up, down),
      h('button', {
        className: 'danger',
        onclick: async () => {
          if (!await ask(`Retirer « ${ex.name} » de cette séance ?\nSon historique est gardé.`, 'Retirer', true)) return;
          items.splice(items.indexOf(item), 1);
          save();
          d.close();
          redrawInPlace();
        },
      }, 'Retirer de la séance')));
  showPosition();
}

function addExercise() {
  const w = workout(current.w);
  const f = exerciseFields('', { sets: 3, reps: '' });
  const known = Object.entries(data.exercises)
    .filter(([id]) => !w.items.some((i) => i.ex === id))
    .sort((a, b) => a[1].name.localeCompare(b[1].name, 'fr'));

  const d = openDialog(
    h('h2', { tabIndex: -1, autofocus: true }, 'Ajouter un exercice'),
    h('form', {
      onsubmit: (e) => {
        e.preventDefault();
        const v = f.read();
        if (!v) return;
        // Même nom qu'un exercice connu : on le reprend, avec son historique.
        const found = Object.keys(data.exercises).find((id) => sameName(data.exercises[id].name, v.name));
        if (found && w.items.some((i) => i.ex === found)) {
          f.error.textContent = 'Cet exercice est déjà dans la séance.';
          return;
        }
        const id = found || newId('e');
        if (!found) data.exercises[id] = { name: v.name, note: '' };
        w.items.push({ ex: id, sets: v.sets, reps: v.reps, info: '' });
        save();
        d.close();
        redrawInPlace();
        const cards = document.querySelectorAll('.exo');
        cards[w.items.length - 1].scrollIntoView({ block: 'center' });
      },
    },
    f.nameLabel, f.target, f.error,
    h('div', { className: 'actions' },
      h('button', { type: 'button', onclick: () => d.close() }, 'Annuler'),
      h('button', { type: 'submit', className: 'principal' }, 'Ajouter'))),
    known.length > 0 && h('div', { className: 'deplacer' },
      h('p', {}, 'Ou reprendre un exercice existant :'),
      h('div', { className: 'connus' }, known.map(([, o]) => h('button', {
        onclick: () => { f.name.value = o.name; d.scrollTo(0, 0); },
      }, o.name)))));
}

/* ---------- Écran 3 : sauvegarde ---------- */
function showBackup() {
  const file = h('input', { type: 'file', hidden: true, onchange: importFile });
  $app.replaceChildren(
    h('header', { className: 'haut' },
      h('button', { className: 'retour', 'aria-label': 'Retour', onclick: back }, '‹'),
      h('h1', {}, 'Sauvegarde')),
    h('div', { className: 'sauvegarde' },
      h('p', {}, 'Tes séances sont uniquement sur ce téléphone. Exporte-les de temps en temps et garde le fichier ailleurs.'),
      h('p', {}, 'L’appli garde les 10 dernières séances de chaque type. Exporte pour garder les plus anciennes.'),
      h('button', { className: 'principal', onclick: exportFile }, 'Exporter'),
      h('p', {}, 'Importer remplace tout ce qui est dans l’appli par le contenu du fichier.'),
      h('button', { onclick: () => file.click() }, 'Importer'),
      file));
}

function exportFile() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = h('a', { href: url, download: `carnet-muscu-${today()}.json` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

async function importFile(e) {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  let fresh;
  try {
    fresh = checkData(JSON.parse(await file.text()));
  } catch {
    toast('Ce fichier n’est pas une sauvegarde valide. Rien n’a été changé.');
    return;
  }
  const count = (n) => `${n} séance${n > 1 ? 's' : ''}`;
  const tooMany = fresh.workouts
    .map((w) => ({ name: w.name, n: fresh.sessions.filter((s) => s.w === w.id).length }))
    .filter((w) => w.n > MAX_PER_TYPE);
  const warning = tooMany.length
    ? `\n\nAttention, le fichier contient plus de ${MAX_PER_TYPE} séances pour :\n`
      + tooMany.map((w) => `- ${w.name} (${w.n})`).join('\n')
      + `\nSeules les ${MAX_PER_TYPE} plus récentes seront gardées.`
    : '';
  const ok = await ask(
    `Remplacer toutes tes données ?\n\nDans l’appli : ${count(data.sessions.length)}\nDans le fichier : ${count(fresh.sessions.length)}${warning}`,
    'Remplacer', true);
  if (!ok) return;
  fresh.sessions = keepLatest(fresh.sessions);
  const before = data;
  data = fresh;
  if (save()) toast('Sauvegarde importée.');
  else data = before;
}

/* ---------- Démarrage ---------- */
history.scrollRestoration = 'manual';
load();

if (!history.state) {
  history.replaceState({ v: 'accueil', depth: 0 }, '');
  // Appli fermée en pleine séance : on y retourne.
  try {
    const ui = JSON.parse(localStorage.getItem(KEY_UI));
    if (ui && Date.now() - ui.t < RESUME_MS && workout(ui.w)) {
      history.pushState({ v: 'seance', w: ui.w, id: ui.id, depth: 1 }, '');
    }
  } catch { /* on reste sur l'accueil */ }
}
render();

addEventListener('popstate', render);

// Appli modifiée dans un autre onglet : on relit les données pour ne pas les écraser.
addEventListener('storage', (e) => {
  if (e.key === KEY && e.newValue !== null) { load(); render(); }
});

let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    hiddenAt = Date.now();
    rememberScreen();
    return;
  }
  checkForUpdate();
  if (!current) {
    if (history.state.v === 'accueil') render();
  } else if (Date.now() - hiddenAt > RESUME_MS) {
    goHome();
  }
});

if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

function checkForUpdate() {
  if (navigator.serviceWorker && navigator.serviceWorker.controller) {
    navigator.serviceWorker.controller.postMessage('verifier');
  }
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data !== 'nouvelle-version') return;
    updateReady = true; // appliquée au prochain passage par l'accueil, jamais en pleine séance
    if (history.state.v === 'accueil') location.reload();
  });
  navigator.serviceWorker.register('sw.js').then(checkForUpdate).catch(() => {});
}
