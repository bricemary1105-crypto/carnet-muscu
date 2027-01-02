'use strict';

/* ---------- Données ----------
   data = {
     app, version,
     exercises: { id: { name, note, type? } },          type "check" = simple case à cocher
     workouts:  [ { id, name, color, type?, gone?, items: [ { ex, sets, reps, info } ] } ],
                                                          type "run" = course à pied, sans exercices
                                                          gone = supprimée, gardée pour l'historique
     sessions:  [ { id, w, date, c, entries: { idExercice: séries | true }, run? } ],
                                                          run = { km: "8,5", h: "", m: "45", s: "30" }
     weights:   [ { d: "2026-12-31", k: "69,5" } ],     pesées, une par jour au plus
     theme
   }
   Une série est une liste de charges : [ {r:"8",k:"45"}, {r:"7",k:"36"} ] = 8x45 & 7x36
*/
const KEY = 'carnet-muscu';
const KEY_UI = 'carnet-muscu-ecran';
const RESUME_MS =4 * 60 * 60 * 1000; // on rouvre la séance en cours pendant 4 h

// Couleurs des séances dans le calendrier : les mêmes dans tous les thèmes.
const COLORS = {
  bleu: ['Bleu', '#2f6fe0', '#ffffff'],
  rouge: ['Rouge', '#d13438', '#ffffff'],
  jaune: ['Jaune', '#f5c722', '#1b1503'],
  vert: ['Vert', '#24854a', '#ffffff'],
  violet: ['Violet', '#8a4fc7', '#ffffff'],
  orange: ['Orange', '#f08a24', '#1b1503'],
  rose: ['Rose', '#f07fb4', '#1b1503'],
  turquoise: ['Turquoise', '#2fc0bd', '#1b1503'],
};
const FIRST_COLORS = { pecs: 'bleu', dos: 'rouge', jambes: 'jaune' }; // séances d'avant les couleurs
const THEMES = { sombre: 'Sombre', clair: 'Clair', rose: 'Rose', vert: 'Vert', bleu: 'Bleu' };

const firstData = () => ({
  app: 'carnet-muscu', version: 1, exercises: {}, workouts: [], sessions: [], weights: [], theme: 'sombre',
});

const freeColor = (workouts) => {
  const names = Object.keys(COLORS);
  return names.find((c) => !workouts.some((w) => w.color === c)) || names[workouts.length % names.length];
};

// Vérifie des données venues d'un fichier et en rend une copie propre. Lance une erreur si invalide.
function checkData(d) {
  const need = (ok) => { if (!ok) throw new Error('fichier invalide'); };
  const obj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
  const str = (x) => typeof x === 'string';
  const id = (x) => str(x) && /^[a-z0-9][a-z0-9-]*$/i.test(x);
  const unique = (list) => new Set(list).size === list.length;

  need(obj(d) && d.app === 'carnet-muscu' && d.version === 1);
  need(obj(d.exercises) && Array.isArray(d.workouts) && Array.isArray(d.sessions));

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
    need(w.color === undefined || Object.hasOwn(COLORS, w.color));
    const clean = { id: w.id, name: w.name, color: w.color || FIRST_COLORS[w.id], items };
    need(w.type === undefined || w.type === 'run');
    if (w.type) clean.type = w.type;
    if (w.gone === true) clean.gone = true;
    return clean;
  });
  for (const w of workouts) w.color = w.color || freeColor(workouts);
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
    const clean = { id: s.id, w: s.w, date: s.date, c: s.c, entries };
    if (workouts.find((w) => w.id === s.w).type === 'run') {
      const r = s.run;
      need(obj(r) && str(r.km) && cleanKg(r.km) === r.km);
      need([r.h, r.m, r.s].every((x) => str(x) && cleanReps(x) === x));
      clean.run = { km: r.km, h: r.h, m: r.m, s: r.s };
    }
    return clean;
  });
  need(unique(sessions.map((s) => s.id)));

  // Absents des anciennes sauvegardes
  need(d.weights === undefined || Array.isArray(d.weights));
  const weights = (d.weights || []).map((p) => {
    need(obj(p) && realDate(p.d) && str(p.k) && finishKg(cleanKg(p.k)) === p.k && num(p.k) > 0);
    return { d: p.d, k: p.k };
  });
  need(unique(weights.map((p) => p.d)));
  const theme = str(d.theme) && Object.hasOwn(THEMES, d.theme) ? d.theme : 'sombre';
  return { app: d.app, version: 1, exercises, workouts, sessions, weights, theme };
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

const num = (k) => Number(k.replace(',', '.')) || 0;
const kgText = (n) => n.toLocaleString('fr-FR', { maximumFractionDigits: 1 });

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
const sessionFilled = (s) => Object.values(s.entries).some(entryFilled) || runFilled(s.run);
const byTime = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.c - b.c);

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

/* ---------- Course à pied ---------- */
const emptyRun = () => ({ km: '', h: '', m: '', s: '' });
const runFilled = (r) => Boolean(r && (num(r.km) || runSeconds(r)));
const runSeconds = (r) => Number(r.h) * 3600 + Number(r.m) * 60 + Number(r.s);
// Secondes par kilomètre, ou 0 s'il manque la distance ou le temps
const runPace = (r) => (num(r.km) ? Math.round(runSeconds(r) / num(r.km)) : 0);
const two = (n) => String(n).padStart(2, '0');
// 45:30 ou 1:05:30
function clock(sec) {
  const hours = Math.floor(sec / 3600), min = Math.floor(sec / 60) % 60;
  return (hours ? `${hours}:${two(min)}` : String(min)) + ':' + two(sec % 60);
}

/* ---------- Navigation (le bouton retour d'Android marche) ---------- */
let current = null; // séance ouverte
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
    else if (view.v === 'graphe' && data.exercises[view.ex]) showGraph(view.ex);
    else if (view.v === 'poids') showWeight();
    else if (view.v === 'calendrier') showCalendar(view);
    else if (view.v === 'reglages') showSettings();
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
  const workouts = data.workouts.filter((w) => !w.gone);
  $app.replaceChildren(h('div', { className: 'accueil' },
    h('h1', {}, 'Carnet de muscu'),
    workouts.map((w) => {
      const last = lastSession(w.id);
      return h('div', { className: 'bloc' },
        h('div', { className: 'ligne' },
          h('button', {
            className: 'seance', style: `border-left-color:${COLORS[w.color][1]}`, onclick: () => openToday(w.id),
          }, w.name),
          h('button', { className: 'menu', 'aria-label': 'Modifier ' + w.name, onclick: () => editWorkout(w) }, '⋮')),
        last
          ? h('button', {
            className: 'lien derniere',
            onclick: () => go({ v: 'seance', w: w.id, id: last.id }),
          }, 'Dernière fois : ' + (last.date === today() ? 'aujourd’hui' : shortDate(last.date)))
          : h('p', { className: 'derniere' }, 'Pas encore faite'));
    }),
    workouts.length
      ? h('button', { className: 'nouvelle', onclick: addWorkout }, '+ Créer une séance')
      : h('div', { className: 'bienvenue' },
        h('p', {}, 'Crée une séance, par exemple « Push » ou « Jambes », puis ajoute tes exercices dedans. Tu peux aussi créer une course à pied.'),
        h('button', { className: 'principal', onclick: addWorkout }, 'Créer ma première séance')),
    h('nav', { className: 'bas' },
      h('button', { onclick: () => go({ v: 'calendrier' }) }, 'Calendrier'),
      h('button', { onclick: () => go({ v: 'poids' }) }, 'Mon poids'),
      h('button', { onclick: () => go({ v: 'reglages' }) }, 'Réglages'),
      h('button', { onclick: () => go({ v: 'sauvegarde' }) }, 'Sauvegarde'))));
}

// Choix d'une couleur ou d'un thème : [ [valeur, nom, couleur du rond], … ]
function choices(name, list, value, onpick) {
  return h('div', { className: 'choix', role: 'radiogroup' }, list.map(([v, label, color]) => h('label', {},
    h('input', { type: 'radio', name, value: v, checked: v === value, onchange: () => onpick(v) }),
    color && h('span', { className: 'rond', style: `background:${color}` }), label)));
}

function workoutFields(name, color) {
  const f = {
    color,
    name: h('input', { type: 'text', value: name, autocomplete: 'off', maxLength: 40, placeholder: 'Push, Jambes…' }),
    error: h('p', { className: 'erreur', role: 'alert' }),
  };
  f.nameLabel = h('label', {}, 'Nom', f.name);
  f.colors = h('div', {}, h('p', { className: 'legende' }, 'Couleur dans le calendrier'),
    choices('couleur', Object.entries(COLORS).map(([v, c]) => [v, c[0], c[1]]), color, (v) => { f.color = v; }));
  f.read = (self) => {
    const n = f.name.value.replace(/\s+/g, ' ').trim();
    if (!n) { f.error.textContent = 'Donne un nom à la séance.'; return null; }
    if (data.workouts.some((w) => w !== self && !w.gone && sameName(w.name, n))) {
      f.error.textContent = 'Une autre séance porte déjà ce nom.';
      return null;
    }
    return { name: n, color: f.color };
  };
  return f;
}

function addWorkout() {
  const f = workoutFields('', freeColor(data.workouts.filter((w) => !w.gone)));
  const RUN_NAME = 'Course à pied';
  let type = '';
  const types = choices('type', [['', 'Musculation'], ['run', RUN_NAME]], type, (v) => {
    type = v;
    if (v && !f.name.value.trim()) f.name.value = RUN_NAME;
    if (!v && f.name.value === RUN_NAME) f.name.value = '';
  });
  const d = openDialog(
    h('h2', { tabIndex: -1, autofocus: true }, 'Nouvelle séance'),
    h('form', {
      onsubmit: (e) => {
        e.preventDefault();
        const v = f.read();
        if (!v) return;
        // Même nom qu'une séance supprimée : on la reprend, avec ses exercices et son historique.
        let w = data.workouts.find((o) => o.gone && (o.type || '') === type && sameName(o.name, v.name));
        if (w) {
          delete w.gone;
          Object.assign(w, v);
          data.workouts.push(...data.workouts.splice(data.workouts.indexOf(w), 1));
        } else {
          w = { id: newId('w'), ...v, items: [] };
          if (type) w.type = type;
          data.workouts.push(w);
        }
        save();
        d.close();
        openToday(w.id);
      },
    },
    types, f.nameLabel, f.colors, f.error,
    h('div', { className: 'actions' },
      h('button', { type: 'button', onclick: () => d.close() }, 'Annuler'),
      h('button', { type: 'submit', className: 'principal' }, 'Créer'))));
}

function editWorkout(w) {
  const f = workoutFields(w.name, w.color);
  const position = h('p');
  const up = h('button', { onclick: () => move(-1) }, '↑ Monter');
  const down = h('button', { onclick: () => move(1) }, '↓ Descendre');
  const shown = () => data.workouts.filter((o) => !o.gone);

  function showPosition() {
    const i = shown().indexOf(w);
    position.textContent = `Position ${i + 1} sur ${shown().length}`;
    up.disabled = i === 0;
    down.disabled = i === shown().length - 1;
  }
  function move(step) {
    const list = shown();
    const i = list.indexOf(w);
    list.splice(i, 1);
    list.splice(i + step, 0, w);
    data.workouts = [...list, ...data.workouts.filter((o) => o.gone)];
    save();
    showPosition();
    showHome();
  }

  const d = openDialog(
    h('h2', { tabIndex: -1, autofocus: true }, 'Modifier la séance'),
    h('form', {
      onsubmit: (e) => {
        e.preventDefault();
        const v = f.read(w);
        if (!v) return;
        Object.assign(w, v);
        save();
        d.close();
        showHome();
      },
    },
    f.nameLabel, f.colors, f.error,
    h('div', { className: 'actions' },
      h('button', { type: 'button', onclick: () => d.close() }, 'Fermer'),
      h('button', { type: 'submit', className: 'principal' }, 'Enregistrer'))),
    h('div', { className: 'deplacer' }, position,
      h('div', { className: 'deux' }, up, down),
      h('button', {
        className: 'danger',
        onclick: async () => {
          const used = data.sessions.some((s) => s.w === w.id);
          if (!await ask(`Supprimer « ${w.name} » de l’accueil ?`
            + (used ? '\nLes entraînements déjà faits restent dans le calendrier et les graphiques.' : ''), 'Supprimer', true)) return;
          if (used) w.gone = true;
          else data.workouts = data.workouts.filter((o) => o !== w);
          save();
          d.close();
          showHome();
        },
      }, 'Supprimer la séance')));
  showPosition();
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
  if (workout(s.w).type === 'run' && !s.run) s.run = emptyRun();
  current = s;
  rememberScreen();
  drawSession();
}

// Enregistre la séance ouverte ; si elle est vide, elle n'est pas gardée.
function commit() {
  const i = data.sessions.indexOf(current);
  const filled = sessionFilled(current);
  if (filled && i < 0) data.sessions.push(current);
  if (!filled && i >= 0) data.sessions.splice(i, 1);
  save();
  rememberScreen();
  const del = document.getElementById('supprimer');
  if (del) del.hidden = !filled;
}

function drawSession() {
  const s = current;
  const w = workout(s.w);
  const run = w.type === 'run';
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
    ...(run ? [runCard(s)] : [...w.items, ...extra].map(exerciseCard)),
    !run && !w.items.length && !extra.length ? h('p', { className: 'vide centre' }, 'Ajoute ton premier exercice.') : '',
    h('div', { className: 'fin' },
      !run && h('button', { onclick: addExercise }, '+ Ajouter un exercice'),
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
      ex.type !== 'check' && h('button', {
        className: 'menu', 'aria-label': 'Graphique de ' + ex.name, onclick: () => go({ v: 'graphe', ex: item.ex }),
      }, chartIcon()),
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

function runCard(s) {
  const r = s.run;
  const list = data.sessions
    .filter((o) => o.w === s.w && o.id !== s.id && byTime(o, s) < 0 && runFilled(o.run))
    .sort((a, b) => byTime(b, a))
    .slice(0, 3);
  const last = list.length ? list[0].run.km : ''; // repère gris
  const pace = h('p', { className: 'allure', role: 'status' });
  const showPace = () => {
    const p = runPace(r);
    pace.replaceChildren(...(p
      ? [h('strong', {}, `${Math.floor(p / 60)} min ${two(p % 60)}`), ' au kilomètre']
      : ['Note la distance et le temps pour voir tes minutes au kilomètre.']));
  };
  const field = (key, label, clean, finish) => h('label', {}, label, h('input', {
    type: 'text', inputMode: key === 'km' ? 'decimal' : 'numeric', enterKeyHint: 'next', autocomplete: 'off',
    value: r[key], placeholder: key === 'km' ? last : '0',
    oninput: (e) => {
      const v = clean(e.target.value);
      if (v !== e.target.value) e.target.value = v;
      r[key] = v;
      commit();
      showPace();
    },
    onblur: (e) => {
      if (!finish || finish(r[key]) === r[key]) return;
      r[key] = finish(r[key]);
      e.target.value = r[key];
      commit();
    },
    onkeydown: (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const all = [...document.querySelectorAll('.course input')];
      const next = all[all.indexOf(e.target) + 1];
      if (next) next.focus(); else e.target.blur();
    },
  }));
  showPace();
  return h('section', { className: 'exo course' },
    field('km', 'Distance (km)', cleanKg, finishKg),
    h('div', { className: 'temps' },
      field('h', 'Heures', cleanReps), field('m', 'Minutes', cleanReps), field('s', 'Secondes', cleanReps)),
    pace,
    list.length
      ? historyColumns(list, list.map(({ run }) => [
        [run.km ? run.km + ' km' : '–'],
        [runSeconds(run) ? clock(runSeconds(run)) : '–'],
        [runPace(run) ? clock(runPace(run)) + ' /km' : '–'],
      ]))
      : h('p', { className: 'vide' }, 'Pas encore d’historique.'));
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
  return historyColumns(list, columns);
}

// Jusqu'à 3 séances côte à côte, la plus récente à gauche ; toucher la date ouvre la séance
function historyColumns(list, columns) {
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

/* ---------- Graphiques ---------- */
function sv(tag, attrs, ...children) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...children.flat());
  return el;
}

const chartIcon = () => sv('svg', { viewBox: '0 0 24 24', width: 24, height: 24, 'aria-hidden': 'true' },
  sv('path', {
    d: 'M4 4v16h16M7 15l4-5 3 3 5-7', fill: 'none', stroke: 'currentColor',
    'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
  }));

const dayNumber = (date) => {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 86400000;
};

// Une valeur par date pour un exercice. Seule la charge principale compte, jamais les dégressives.
const METRICS = {
  charge: ['Charge max', 'kg', ({ k }) => k],
  force: ['Force estimée', 'kg', ({ r, k }) => (r === 1 ? k : k * (1 + r / 30))],
  reps: ['Reps max', 'reps', ({ r }) => r],
};
function points(exId, metric) {
  const best = new Map();
  for (const s of data.sessions) {
    const e = s.entries[exId];
    if (!Array.isArray(e)) continue;
    for (const [l] of e) {
      const load = { r: Number(l.r), k: num(l.k) };
      if (!load.r || (metric !== 'reps' && !load.k)) continue;
      best.set(s.date, Math.max(best.get(s.date) || 0, METRICS[metric][2](load)));
    }
  }
  return [...best].map(([d, v]) => ({ d, v })).sort((a, b) => (a.d < b.d ? -1 : 1));
}

let period = 'tout';
function chartBlock(all, unit, few) {
  const box = h('div', {});
  const list = [['30', '1 mois'], ['91', '3 mois'], ['tout', 'Tout']];
  function draw() {
    const from = period === 'tout' ? -Infinity : dayNumber(today()) - Number(period);
    const shown = all.filter((p) => dayNumber(p.d) >= from);
    box.replaceChildren(
      tabs(list, period, (v) => { period = v; draw(); }),
      shown.length < 2
        ? h('p', { className: 'vide centre' }, all.length < 2 ? few : 'Pas assez de données sur cette période.')
        : lineChart(shown, unit));
  }
  draw();
  return box;
}

const tabs = (list, value, onpick) => h('div', { className: 'onglets' }, list.map(([v, label]) => h('button', {
  'aria-pressed': String(v === value), onclick: () => onpick(v),
}, label)));

function lineChart(pts, unit) {
  const W = 340, H = 220, L = 40, R = 14, T = 14, B = 28;
  const values = pts.map((p) => p.v);
  const lo = Math.min(...values), hi = Math.max(...values);
  // Graduations rondes : 4 lignes environ
  const raw = Math.max(hi - lo, 1) / 3;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((n) => n * mag).find((n) => n >= raw);
  const min = Math.max(0, Math.floor(lo / step) * step);
  const max = Math.max(min + step, Math.ceil(hi / step) * step);
  const first = dayNumber(pts[0].d), last = dayNumber(pts.at(-1).d);
  const X = (p) => L + (dayNumber(p.d) - first) / (last - first) * (W - L - R);
  const Y = (v) => H - B - (v - min) / (max - min) * (H - T - B);

  const grid = [];
  for (let v = min; v <= max + step / 2; v += step) {
    grid.push(sv('line', { x1: L, x2: W - R, y1: Y(v), y2: Y(v), class: 'grille' }),
      sv('text', { x: L - 7, y: Y(v) + 4, 'text-anchor': 'end' }, kgText(v)));
  }
  const small = pts.length > 30;
  const dots = pts.map((p) => sv('circle', { cx: X(p), cy: Y(p.v), r: small ? 2.5 : 4.5 }));
  const text = (p) => `${shortDate(p.d)} : ${kgText(p.v)} ${unit}`;
  const value = h('p', { className: 'valeur', role: 'status' });
  let chosen = -1;
  const pick = (i) => {
    if (dots[chosen]) { dots[chosen].classList.remove('choisi'); dots[chosen].setAttribute('r', small ? 2.5 : 4.5); }
    chosen = i;
    dots[i].classList.add('choisi');
    dots[i].setAttribute('r', 7);
    value.textContent = text(pts[i]);
  };
  const svg = sv('svg', {
    viewBox: `0 0 ${W} ${H}`, class: 'courbe', role: 'img',
    'aria-label': 'Courbe. ' + pts.map(text).join(', '),
  },
  grid,
  sv('text', { x: L, y: H - 7 }, shortDate(pts[0].d)),
  sv('text', { x: W - R, y: H - 7, 'text-anchor': 'end' }, shortDate(pts.at(-1).d)),
  sv('polyline', { points: pts.map((p) => `${X(p)},${Y(p.v)}`).join(' ') }),
  dots);
  svg.addEventListener('click', (e) => {
    const r = svg.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width * W;
    let best = 0;
    pts.forEach((p, i) => { if (Math.abs(X(p) - x) < Math.abs(X(pts[best]) - x)) best = i; });
    pick(best);
  });
  pick(pts.length - 1);
  const diff = Math.round((values.at(-1) - values[0]) * 10) / 10;
  return h('div', {}, value, svg,
    h('p', { className: 'ecart' }, diff
      ? `${diff > 0 ? '+' : '−'}${kgText(Math.abs(diff))} ${unit} depuis le ${shortDate(pts[0].d)}`
      : `Pareil que le ${shortDate(pts[0].d)}`));
}

const pageHead = (title) => h('header', { className: 'haut' },
  h('button', { className: 'retour', 'aria-label': 'Retour', onclick: back }, '‹'),
  h('h1', {}, title));

let metric = 'charge';
function showGraph(exId) {
  // « Reps max » pour les exercices faits au moins une fois sans charge
  const withKg = points(exId, 'charge').length;
  const names = withKg ? ['charge', 'force'] : [];
  if (!withKg || points(exId, 'reps').length > withKg) names.push('reps');
  const m = names.includes(metric) ? metric : names[0];
  $app.replaceChildren(
    pageHead(data.exercises[exId].name),
    h('div', { className: 'page' },
      names.length > 1 && tabs(names.map((n) => [n, METRICS[n][0]]), m, (v) => { metric = v; showGraph(exId); }),
      chartBlock(points(exId, m), METRICS[m][1], 'Pas encore assez de séances : il en faut au moins 2.'),
      h('p', { className: 'vide' }, {
        charge: 'La charge la plus lourde de chaque séance.',
        force: 'Estimation de ce que tu pourrais soulever une seule fois, calculée avec tes kilos et tes reps. Elle monte aussi quand tu fais plus de reps avec la même charge.',
        reps: 'Le plus grand nombre de reps de chaque séance.',
      }[m])));
}

/* ---------- Mon poids ---------- */
function showWeight() {
  const list = data.weights.sort((a, b) => (a.d < b.d ? -1 : 1));
  const date = h('input', { type: 'date', value: today(), max: today() });
  const kg = h('input', {
    type: 'text', inputMode: 'decimal', autocomplete: 'off', placeholder: list.length ? list.at(-1).k : '70',
    oninput: (e) => { const v = cleanKg(e.target.value); if (v !== e.target.value) e.target.value = v; },
  });
  const error = h('p', { className: 'erreur', role: 'alert' });
  $app.replaceChildren(
    pageHead('Mon poids'),
    h('div', { className: 'page' },
      h('form', {
        className: 'pesee',
        onsubmit: (e) => {
          e.preventDefault();
          const k = finishKg(kg.value);
          if (!realDate(date.value) || date.value > today()) { error.textContent = 'Choisis une date qui n’est pas dans le futur.'; return; }
          if (num(k) < 20 || num(k) > 400) { error.textContent = 'Écris ton poids en kg, par exemple 69,5.'; return; }
          data.weights = data.weights.filter((p) => p.d !== date.value);
          data.weights.push({ d: date.value, k });
          save();
          showWeight();
        },
      },
      h('div', { className: 'deux' }, h('label', {}, 'Date', date), h('label', {}, 'Poids (kg)', kg)),
      error,
      h('button', { type: 'submit', className: 'principal' }, 'Enregistrer')),
      chartBlock(list.map((p) => ({ d: p.d, v: num(p.k) })), 'kg', 'La courbe s’affiche à partir de 2 pesées.'),
      list.length > 0 && h('ul', { className: 'pesees' }, [...list].reverse().map((p) => h('li', {},
        h('span', {}, shortDate(p.d)), h('strong', {}, p.k + ' kg'),
        h('button', {
          'aria-label': 'Corriger la pesée du ' + shortDate(p.d),
          onclick: () => { date.value = p.d; kg.value = p.k; scrollTo(0, 0); kg.focus(); },
        }, 'Corriger'),
        h('button', {
          className: 'suppr', 'aria-label': 'Supprimer la pesée du ' + shortDate(p.d),
          onclick: async () => {
            if (!await ask(`Supprimer la pesée du ${shortDate(p.d)} (${p.k} kg) ?`, 'Supprimer', true)) return;
            data.weights = data.weights.filter((o) => o !== p);
            save();
            showWeight();
          },
        }, '✕'))))));
}

/* ---------- Calendrier ---------- */
const MONTHS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];

function showCalendar(view) {
  const month = view.m || today().slice(0, 7);
  const [y, m] = month.split('-').map(Number);
  const move = (step) => {
    const t = new Date(y, m - 1 + step, 1);
    const next = { ...history.state, m: `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}` };
    history.replaceState(next, '');
    showCalendar(next);
  };
  const sessions = data.sessions.filter((s) => s.date.startsWith(month)).sort(byTime);
  const name = (s) => workout(s.w).name;
  const open = (s) => go({ v: 'seance', w: s.w, id: s.id });
  const blanks = (new Date(y, m - 1, 1).getDay() + 6) % 7; // lundi en premier

  const cells = Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => {
    const date = `${month}-${String(i + 1).padStart(2, '0')}`;
    const done = sessions.filter((s) => s.date === date);
    const now = date === today() ? ' ce-jour' : '';
    if (!done.length) return h('span', { className: 'jour' + now }, String(i + 1));
    const colors = done.map((s) => COLORS[workout(s.w).color]);
    const part = 100 / colors.length;
    const style = colors.length === 1
      ? `background:${colors[0][1]};color:${colors[0][2]}`
      : `background:linear-gradient(135deg,${colors.map((c, j) => `${c[1]} ${j * part}% ${(j + 1) * part}%`).join(',')})`;
    return h('button', {
      className: 'jour' + now, style, 'aria-label': `${i + 1} ${MONTHS[m - 1]} : ${done.map(name).join(', ')}`,
      onclick: () => {
        if (done.length === 1) { open(done[0]); return; }
        const d = openDialog(h('h2', { tabIndex: -1, autofocus: true }, 'Séances du ' + shortDate(date)),
          h('div', { className: 'connus' }, done.map((s) => h('button', { onclick: () => { d.close(); open(s); } }, name(s)))),
          h('div', { className: 'actions' }, h('button', { onclick: () => d.close() }, 'Fermer')));
      },
    }, colors.length === 1 ? String(i + 1) : h('span', { className: 'pastille' }, String(i + 1)));
  });

  const legend = data.workouts.filter((w) => !w.gone || sessions.some((s) => s.w === w.id));
  $app.replaceChildren(
    pageHead('Calendrier'),
    h('div', { className: 'page' },
      h('div', { className: 'mois' },
        h('button', { 'aria-label': 'Mois précédent', onclick: () => move(-1) }, '‹'),
        h('h2', {}, `${MONTHS[m - 1]} ${y}`),
        h('button', { 'aria-label': 'Mois suivant', disabled: month >= today().slice(0, 7), onclick: () => move(1) }, '›')),
      h('div', { className: 'jours' },
        ['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d) => h('span', { className: 'semaine', 'aria-hidden': 'true' }, d)),
        Array.from({ length: blanks }, () => h('span')),
        cells),
      h('p', { className: 'ecart' }, sessions.length
        ? `${sessions.length} séance${sessions.length > 1 ? 's' : ''} ce mois-ci` : 'Pas de séance ce mois-ci'),
      h('ul', { className: 'legendes' }, legend.map((w) => h('li', {},
        h('span', { className: 'rond', style: `background:${COLORS[w.color][1]}` }), w.name)))));
}

/* ---------- Réglages ---------- */
function applyTheme() {
  document.documentElement.dataset.theme = data.theme;
  const color = getComputedStyle(document.documentElement).getPropertyValue('--fond').trim();
  document.querySelector('meta[name="theme-color"]').content = color;
}

function showSettings() {
  const colors = { sombre: '#14171b', clair: '#ffffff', rose: '#f58fbd', vert: '#5fbf80', bleu: '#6aa5ee' };
  $app.replaceChildren(
    pageHead('Réglages'),
    h('div', { className: 'page' },
      h('h2', {}, 'Couleur de l’appli'),
      choices('theme', Object.entries(THEMES).map(([v, label]) => [v, label, colors[v]]), data.theme, (v) => {
        data.theme = v;
        save();
        applyTheme();
      })));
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
  const ok = await ask(
    `Remplacer toutes tes données ?\n\nDans l’appli : ${count(data.sessions.length)}\nDans le fichier : ${count(fresh.sessions.length)}`,
    'Remplacer', true);
  if (!ok) return;
  const before = data;
  data = fresh;
  if (save()) { applyTheme(); toast('Sauvegarde importée.'); }
  else data = before;
}

/* ---------- Démarrage ---------- */
history.scrollRestoration = 'manual';
load();
applyTheme();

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
  if (e.key === KEY && e.newValue !== null) { load(); applyTheme(); render(); }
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
  navigator.serviceWorker.register('sw.js').then((reg) => {
    checkForUpdate();
    return reg.update(); // sw.js lui-même a pu changer
  }).catch(() => {});
}
