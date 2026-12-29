// Autoprueba sin navegador:  node tests/check.js
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const root = path.join(__dirname, '..');
const THREE = require(path.join(root, 'vendor/three.min.js'));
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const code = html.slice(html.lastIndexOf('<script>') + 8, html.lastIndexOf('</script>'));
const hook = `
  globalThis.__kb = {
    EXERCISES, state,
    build() { athlete = buildAthlete(); props = buildProps(); camera = new THREE.PerspectiveCamera(); },
    strengthDay: () => strengthDay(), swapDay: () => swapDay(), home: () => renderHome(),
    ALL, ROUTINES, setRoutine: (r) => setRoutine(r), list: () => list,
    pose(i, u, err) { showErrorMode = err; updatePose(ALL[i], u * ALL[i].cycleSec); athlete.root.updateMatrixWorld(true); },
    get athlete() { return athlete; }, get props() { return props; },
    breathAt: (ex, sec) => breathAt(ex, sec), rollDates: (d) => rollDates(d),
    hf: () => hf, openHF: () => openHandsFree(), hfTick: (dt) => hfTick(dt),
    skip: () => skipStage(), complete: () => completeSession(), at: (d, fn) => { const real = Date; Date = class extends real { constructor(...a) { a.length ? super(...a) : super(d.getTime()); } }; try { fn(); } finally { Date = real; } }, hfClock: (now) => hfClock(now),
    shown: () => shownExercise(), reset: () => resetToday(),
    feel: (f) => setFeel(f), toggleShort: () => toggleShort(), minutes: () => minutesLeft(), month: (d) => monthHtml(d), plan: () => renderPlanTab(), sheet: (open) => setSheet(open),
    endSet: () => endSet(), more: () => moreRest(), pause: () => openPause(), resume: () => resume(), startToday: () => startToday(),
    skipExercise: () => skipExercise(), pain: (z) => showPain(z), softer: () => softer(),
    say: (...p) => say(...p), setVoicePack: (p) => { voicePack = p; }, hush: () => hush(), isTalking: () => isTalking(),
    frameDue: (now, last) => frameDue(now, last),
    go: (v) => go(v), theme: (t) => { state.theme = t; applyTheme(); },
    backup: () => JSON.stringify(state), restore: (text) => restoreBackup(text)
  };
`;
const src = code.slice(0, code.lastIndexOf('})();')) + hook + '})();';

// DOM mínimo
function fakeEl() {
  return {
    style: { setProperty() {} }, dataset: {}, textContent: '', innerHTML: '', clientWidth: 360, clientHeight: 360,
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    addEventListener() {}, appendChild() {}, setAttribute() {}, querySelectorAll: () => [],
    prepend() {}, getContext: () => new Proxy({}, { get: () => () => {} })
  };
}
function boot({ three = true, stored, voice, Audio } = {}) {
  const els = {}, events = {}, root = {};
  const store = stored ? { kb6kg_android_v1: JSON.stringify(stored) } : {};
  const ctx = {
    document: {
      getElementById: (id) => (els[id] ||= fakeEl()), createElement: fakeEl,
      querySelectorAll: () => [], addEventListener: (type, fn) => (events[type] ||= []).push(fn), documentElement: { ...fakeEl(), setAttribute: (k, v) => { root[k] = v; } }, hidden: false
    },
    localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
    navigator: { onLine: true }, location: { protocol: 'file:', hostname: '' },
    history: { state: null, pushState() {}, replaceState() {}, back() {}, go() {} },
    performance, setTimeout: () => 1, clearTimeout() {}, setInterval: () => 1, clearInterval() {}, requestAnimationFrame() {}
  };
  ctx.window = { addEventListener() {} };
  if (voice) {
    ctx.speechSynthesis = ctx.window.speechSynthesis = { getVoices: () => [{ lang: 'es-MX', localService: true }], cancel() {}, speak: (u) => voice.push(u.text) };
    ctx.SpeechSynthesisUtterance = function (text) { this.text = text; };
  }
  if (Audio) ctx.window.AudioContext = Audio;
  if (three) ctx.THREE = THREE;
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  ctx.__kb.setRoutine('tarde'); // las pruebas no dependen de la hora en que se corran
  const hide = (hidden) => { ctx.document.hidden = hidden; events.visibilitychange.forEach((fn) => fn()); };
  return { kb: ctx.__kb, els, store, hide, root };
}

const failures = [];
function check(name, fn) {
  try { fn(); console.log('ok   ' + name); }
  catch (e) { failures.push(name); console.log('FAIL ' + name + '\n     ' + e.message.split('\n').slice(0, 12).join('\n     ')); }
}

const pending = [];
const checkAsync = (name, fn) => pending.push(fn().then(() => console.log('ok   ' + name), (e) => { failures.push(name); console.log('FAIL ' + name + '\n     ' + e.message.split('\n').slice(0, 12).join('\n     ')); }));

check('sin Three.js la app arranca y muestra la lista', () => {
  const { els } = boot({ three: false });
  assert.ok(els.drawerList && els.drawerList.innerHTML.includes('drawer-item'), 'lista vacía');
});

check('brazos y piernas sin estirarse, y la pesa en la mano (todos los ejercicios, correcto y evitar)', () => {
  const { kb } = boot(); kb.build();
  const bad = [];
  kb.ALL.forEach((ex, i) => [false, true].forEach((err) => {
    let arm = 0, leg = 0, bell = 0;
    for (let s = 0; s < 60; s++) {
      kb.pose(i, s / 60, err);
      const j = kb.athlete.joints, len = kb.athlete.L;
      for (const d of ['L', 'R']) {
        arm = Math.max(arm, Math.abs(j['elbow' + d].distanceTo(j['hand' + d]) - len.forearm));
        leg = Math.max(leg, Math.abs(j['knee' + d].distanceTo(j['ankle' + d]) - len.shin));
      }
      const k = kb.props.kettlebell;
      if (k.visible) bell = Math.max(bell, Math.min(k.position.distanceTo(j.handL), k.position.distanceTo(j.handR)));
    }
    if (arm > 0.005 || leg > 0.005 || bell > 0.09) {
      bad.push(`${ex.id}${err ? ' (evitar)' : ''}: brazo ${(arm * 100).toFixed(1)} cm, pierna ${(leg * 100).toFixed(1)} cm, pesa ${(bell * 100).toFixed(1)} cm`);
    }
  }));
  assert.strictEqual(bad.length, 0, bad.join('\n'));
});

check('manos apoyadas en el respaldo de la silla y en las paredes', () => {
  const { kb } = boot(); kb.build();
  const bad = [];
  const at = (id) => kb.ALL.findIndex((e) => e.id === id);
  for (const [id, hands] of [['kb_chair_row', ['L']], ['cool_chair_stretch', ['L', 'R']], ['calf_raises', ['L', 'R']]]) {
    for (let s = 0; s < 20; s++) {
      kb.pose(at(id), s / 20, false);
      const c = kb.props.chair;
      const top = new THREE.Vector3(0, 0.96, -0.20).applyAxisAngle(new THREE.Vector3(0, 1, 0), c.rotation.y).add(c.position);
      for (const d of hands) {
        const h = kb.athlete.joints['hand' + d];
        const off = Math.max(Math.abs(h.y - top.y), Math.abs(h.z - top.z));
        if (off > 0.04 || Math.abs(h.x - top.x) > 0.23) { bad.push(`${id} mano ${d}: a ${(off * 100).toFixed(0)} cm del respaldo`); break; }
      }
      if (bad.length && bad[bad.length - 1].startsWith(id)) break;
    }
  }
  for (let s = 0; s < 20; s++) {
    kb.pose(at('side_leg_raise'), s / 20, false);
    const h = kb.athlete.joints.handL, c = kb.props.chair;
    const top = new THREE.Vector3(0, 0.96, -0.20).applyAxisAngle(new THREE.Vector3(0, 1, 0), c.rotation.y).add(c.position);
    if (h.distanceTo(top) > 0.04) { bad.push('pierna al lado: mano a ' + (h.distanceTo(top) * 100).toFixed(0) + ' cm del respaldo'); break; }
  }
  for (let s = 0; s < 20; s++) {
    kb.pose(at('wall_pushup'), s / 20, false);
    const z = kb.athlete.joints.handL.z;
    if (Math.abs(z - (kb.props.wall.position.z - 0.05)) > 0.03) { bad.push('pared: mano despegada'); break; }
  }
  for (let s = 0; s < 20; s++) {
    kb.pose(at('wall_angels'), s / 20, false);
    const face = kb.props.wall.position.z + 0.03;
    for (const d of ['L', 'R']) {
      const gap = kb.athlete.joints['hand' + d].z - face;
      if (gap < 0 || gap > 0.05) { bad.push('ángeles: mano a ' + (gap * 100).toFixed(0) + ' cm de la pared'); s = 99; break; }
    }
  }
  for (let s = 0; s < 20; s++) {
    kb.pose(at('chest_wall_stretch'), s / 20, false);
    const gap = (kb.props.wall.position.x - 0.03) - kb.athlete.joints.handR.x;
    if (gap < -0.005 || gap > 0.04) { bad.push('pecho: mano a ' + (gap * 100).toFixed(0) + ' cm de la pared'); break; }
  }
  kb.pose(at('calf_raises'), 0, false); const low = kb.athlete.joints.ankleL.y;
  kb.pose(at('calf_raises'), 0.5, false); const high = kb.athlete.joints.ankleL.y;
  if (high - low < 0.04) bad.push('talones: casi no suben');
  assert.strictEqual(bad.length, 0, bad.join('\n'));
});

check('atleta: pocas mallas y sin costuras rotas (el hombro nace dentro de la playera)', () => {
  const { kb } = boot(); kb.build();
  const bad = [];
  let meshes = 0, tris = 0;
  kb.ALL.forEach((ex, i) => [0, 0.25, 0.5].forEach((u) => {
    kb.pose(i, u, false);
    const { root, chestGroup } = kb.athlete;
    const all = []; root.traverseVisible((o) => o.isMesh && all.push(o));
    meshes = Math.max(meshes, all.length);
    tris = Math.max(tris, all.reduce((n, o) => n + o.geometry.index.count / 3, 0));
    all.forEach((o) => { if (o.geometry.attributes.position.array.some(Number.isNaN) || o.geometry.attributes.normal.array.some(Number.isNaN)) bad.push(ex.id + ': punto roto'); });
    // Los brazos son los dos últimos tubos: su primer anillo queda pegado al cuello, no en el hombro
    const arms = root.children.filter((o) => o.isMesh).slice(-2);
    arms.forEach((o) => {
      const p = new THREE.Vector3().fromBufferAttribute(o.geometry.attributes.position, 0);
      if (Math.abs(chestGroup.worldToLocal(p).x) > 0.12) bad.push(ex.id + ': brazo despegado del cuello');
    });
  }));
  assert.strictEqual(bad.length, 0, [...new Set(bad)].join('\n'));
  assert.ok(meshes <= 13 && tris <= 26000, `${meshes} mallas y ${tris} triángulos`);
});

// Grados que se dobla una articulación (0 = recta)
const flex = (j, a, b, c) => j[b].clone().sub(j[a]).angleTo(j[c].clone().sub(j[b])) * 180 / Math.PI;
const maxFlex = (kb, id, joints, us) => {
  const i = kb.ALL.findIndex((e) => e.id === id);
  return Math.max(...us.flatMap((u) => { kb.pose(i, u, false); return ['L', 'R'].map((d) => flex(kb.athlete.joints, ...joints.map((n) => n + d))); }));
};
const LEG = ['hip', 'knee', 'ankle'], ARM = ['sh', 'elbow', 'hand'], CYCLE = Array.from({ length: 40 }, (_, i) => i / 40);

check('de pie se ve derecho: rodillas casi rectas, también con los talones arriba', () => {
  const { kb } = boot(); kb.build();
  const bad = [];
  const whole = ['warmup_shoulders', 'kb_chest_press', 'wall_pushup', 'kb_around_waist', 'cool_chest_open', 'wall_angels', 'calf_raises', 'chest_wall_stretch', 'belly_breath', 'kb_shoulder_press', 'side_leg_raise', 'kb_curl'];
  for (const { id } of kb.ALL) {
    const limit = ['kb_chair_row', 'cool_chair_stretch', 'hip_circles', 'kb_stagger_deadlift'].includes(id) ? 28 : 14; // inclinado, en círculos o con un pie atrás: rodillas suaves
    const deg = maxFlex(kb, id, LEG, whole.includes(id) || (limit === 28 && id !== 'kb_stagger_deadlift') ? CYCLE : [0]);
    if (deg > limit) bad.push(id + ': ' + deg.toFixed(0) + '°');
  }
  assert.strictEqual(bad.length, 0, bad.join('\n'));
});

check('peso muerto con un pie atrás: la rodilla que carga casi no se dobla', () => {
  const { kb } = boot(); kb.build();
  const i = kb.ALL.findIndex((e) => e.id === 'kb_stagger_deadlift');
  const deg = Math.max(...CYCLE.map((u) => { kb.pose(i, u, false); return flex(kb.athlete.joints, 'hipR', 'kneeR', 'ankleR'); }));
  assert.ok(deg < 35, deg.toFixed(0) + '°');
});

check('estiramiento en silla: brazos largos todo el tiempo', () => {
  const { kb } = boot(); kb.build();
  const deg = maxFlex(kb, 'cool_chair_stretch', ARM, CYCLE);
  assert.ok(deg < 30, 'codos a ' + deg.toFixed(0) + '°');
});

check('cabeza y manos: una sola pieza cada una', () => {
  const { kb } = boot(); kb.build();
  const meshes = (o) => { let n = 0; o.traverse((c) => { if (c.isMesh) n++; }); return n; };
  assert.strictEqual(meshes(kb.athlete.headGroup), 1);
  for (const h of kb.athlete.hands) assert.strictEqual(meshes(h.userData.fist) + meshes(h.userData.open), 2);
});

check('60 cuadros parejos en pantalla de 120 Hz', () => {
  const { kb } = boot();
  const gaps = (hz) => {
    let last = 0; const out = [];
    for (let i = 1; i <= hz; i++) { const now = i * 1000 / hz; if (kb.frameDue(now, last)) { out.push(now - last); last = now; } }
    return out;
  };
  assert.strictEqual(gaps(120).length, 60);
  assert.ok(gaps(120).every((g) => Math.abs(g - 1000 / 60) < 0.01), 'intervalos desparejos');
  assert.strictEqual(gaps(60).length, 60, 'en 60 Hz no se pierde ninguno');
});

check('malla: sin valores rotos, normales hacia afuera y guías válidas en todos', () => {
  const { kb } = boot(); kb.build();
  const bad = new Set();
  kb.ALL.forEach((ex, i) => [false, true].forEach((err) => {
    for (const u of [0, 0.25, 0.5, 0.75]) {
      kb.pose(i, u, err);
      kb.athlete.root.traverse((o) => {
        if (!o.userData.tube) return;
        const p = o.geometry.attributes.position.array, n = o.geometry.attributes.normal.array;
        if (!p.every(Number.isFinite) || !n.every(Number.isFinite)) bad.add(ex.id + ': vértices rotos');
        let out = 0;
        const rad = o.userData.tube, step = rad * 3;
        for (let ring = 0; ring < p.length; ring += step) {
          const c = [0, 0, 0];
          for (let v = 0; v < step; v++) c[v % 3] += p[ring + v] / rad;
          for (let v = 0; v < step; v++) out += n[ring + v] * (p[ring + v] - c[v % 3]);
        }
        if (out <= 0) bad.add(ex.id + ': pieza invertida');
      });
      for (const [at, v] of Object.entries(kb.athlete.anchors)) if (!Number.isFinite(v.x + v.y + v.z)) bad.add(ex.id + ': ancla ' + at);
    }
    for (const [at] of ex.tags) if (!(at in kb.athlete.anchors)) bad.add(ex.id + ': etiqueta sin ancla ' + at);
    if (ex.tags.length > 4) bad.add(ex.id + ': demasiadas etiquetas');
  }));
  assert.strictEqual(bad.size, 0, [...bad].join('\n'));
});

check('respiración al paso del movimiento (apertura de pecho y estiramiento)', () => {
  const { kb } = boot();
  const ex = (id) => kb.EXERCISES.find((e) => e.id === id);
  const open = ex('cool_chest_open');
  for (let rep = 0; rep < 12; rep++) {
    assert.strictEqual(kb.breathAt(open, (rep + 0.2) * open.cycleSec).cls, 'inhale', 'al abrir, repetición ' + (rep + 1));
    assert.strictEqual(kb.breathAt(open, (rep + 0.8) * open.cycleSec).cls, 'exhale', 'al cerrar, repetición ' + (rep + 1));
  }
  assert.strictEqual(ex('cool_chair_stretch').cycleSec, 6.4);
});

check('series se reinician al cambiar de día y el calendario cada lunes, sin perder datos viejos', () => {
  const old = { setsDone: { chair_squat: 2 }, daysDone: [true, false, false, false, false, false, false], phase: 1 };
  const { kb } = boot({ stored: old });
  assert.strictEqual(kb.state.setsDone.chair_squat, 2, 'datos sin fecha se conservan');
  assert.strictEqual(kb.state.phase, 3, 'la etapa guardada conserva sus repeticiones (3 x 12)');
  kb.rollDates(new Date(2027, 0, 5, 9));   // martes
  kb.state.setsDone = { chair_squat: 1 }; kb.state.daysDone[1] = true;
  kb.rollDates(new Date(2027, 0, 5, 23));
  assert.strictEqual(kb.state.setsDone.chair_squat, 1, 'mismo día');
  kb.rollDates(new Date(2027, 0, 6, 8));
  assert.strictEqual(Object.keys(kb.state.setsDone).length, 0, 'día nuevo');
  assert.strictEqual(kb.state.daysDone[1], true, 'misma semana');
  kb.rollDates(new Date(2027, 0, 11, 8));  // lunes siguiente
  assert.ok(kb.state.daysDone.every((d) => !d), 'semana nueva');
});

const runner = (kb) => (stage, max = 40000) => {
  let n = 0;
  while (kb.hf().stage !== stage) { kb.hfTick(0.25); assert.ok(++n < max, 'no llegó a ' + stage + ', quedó en ' + kb.hf().stage); }
};
const idx = (kb, id) => kb.EXERCISES.findIndex((e) => e.id === id);
const setsOf = (kb, ex) => ex.phases[kb.state.phase].sets;

check('Manos Libres: cambio de lado, descanso y avance de serie y ejercicio', () => {
  const { kb } = boot();
  const run = runner(kb);
  kb.state.exIdx = idx(kb, 'kb_chair_row');
  const row = kb.EXERCISES[kb.state.exIdx];
  kb.openHF(); run('work'); run('switch'); run('work'); run('rest');
  assert.strictEqual(kb.state.setsDone[row.id], 1);
  run('work'); assert.strictEqual(kb.EXERCISES[kb.state.exIdx].id, row.id, 'falta la serie 2');
  assert.strictEqual(kb.hf().half, 1, 'la serie 2 empieza por el primer lado');
  run('rest'); assert.strictEqual(kb.state.setsDone[row.id], 2);
  run('work'); assert.strictEqual(kb.EXERCISES[kb.state.exIdx].id, 'kb_suitcase_march', 'debe avanzar de ejercicio');
});

check('un solo conteo: 10 s al tocar el celular; el descanso termina en "Prepárate" y arranca', () => {
  const said = [];
  const { kb, els } = boot({ voice: said });
  const run = runner(kb);
  kb.state.exIdx = idx(kb, 'kb_deadlift');
  kb.openHF(); assert.strictEqual(kb.hf().dur, 10);
  kb.softer(); assert.strictEqual(kb.hf().dur, 10, 'acabas de tocar el teléfono');
  for (const next of ['kb_deadlift', 'kb_chest_press']) { // otra serie, y luego otro ejercicio
    run('rest'); said.length = 0;
    const hf = kb.hf();
    while (hf.dur - hf.t > 5.1) { kb.hfTick(0.1); }
    assert.strictEqual(els.hfStatus.textContent, 'Descansa');
    kb.hfTick(0.2); assert.strictEqual(els.hfStatus.textContent, 'Prepárate');
    while (hf.stage === 'rest') kb.hfTick(0.1);
    assert.strictEqual(hf.stage, 'work', 'sin segundo conteo');
    assert.strictEqual(kb.list()[kb.state.exIdx].id, next);
    assert.ok(said.join('|').includes('Prepárate.|3.|2.|1.|1. '), 'cuenta hablada: ' + said.join('|'));
  }
});

check('descansos: 50 s o más entre ejercicios de fuerza, cortos en calentamiento y enfriamiento', () => {
  const { kb } = boot();
  const run = runner(kb);
  const restAfter = (id, sets) => {
    kb.state.setsDone = sets ? { [id]: sets } : {};
    kb.state.exIdx = idx(kb, id); kb.openHF(); run('rest');
    return kb.hf().dur;
  };
  const of = (id) => kb.EXERCISES[idx(kb, id)].phases[0];
  assert.strictEqual(restAfter('warmup_hinge'), 20, 'calentamiento');
  assert.strictEqual(restAfter('kb_chest_press', 1), 50, 'entre ejercicios de fuerza');
  assert.strictEqual(restAfter('kb_chest_press'), of('kb_chest_press').rest, 'entre series no cambia');
  assert.strictEqual(restAfter('kb_suitcase_march', of('kb_suitcase_march').sets - 1), Math.max(20, of('kb_suitcase_march').rest), 'hacia el enfriamiento');
  assert.strictEqual(restAfter('cool_chest_open'), 20, 'enfriamiento');
});

check('cambio de lado: 8 s si hay que rodear la silla, 5 en los demás', () => {
  const { kb } = boot();
  const run = runner(kb);
  for (const r of ['tarde', 'tardeB', 'manana', 'noche']) {
    kb.setRoutine(r);
    kb.list().forEach((ex, i) => {
      if (!ex.unilateral) return;
      kb.state.exIdx = i; kb.openHF(); run('switch');
      assert.strictEqual(kb.hf().dur, ['kb_chair_row', 'side_leg_raise'].includes(ex.id) ? 8 : 5, ex.id);
    });
  }
});

check('Terminar serie: la pausa dice si contará; cuenta desde la mitad', () => {
  const said = [];
  const { kb, els } = boot({ voice: said });
  const start = (id) => { kb.state.setsDone = {}; kb.state.exIdx = idx(kb, id); kb.openHF(); kb.skip(); };
  const reps = (id, n) => { for (let i = 0; i < n * 10; i++) kb.hfTick(kb.EXERCISES[idx(kb, id)].cycleSec / 10); };
  start('kb_deadlift'); reps('kb_deadlift', 5); kb.pause();
  assert.strictEqual(kb.hf().paused, true);
  assert.strictEqual(els.hfEndNote.textContent, 'Llevas 5 de 10: sí cuenta');
  kb.endSet(); assert.strictEqual(kb.state.setsDone.kb_deadlift, 1, '5 de 10 cuenta');
  assert.strictEqual(kb.hf().paused, false, 'el descanso corre');

  start('kb_deadlift'); reps('kb_deadlift', 4); kb.pause();
  assert.strictEqual(els.hfEndNote.textContent, 'Llevas 4 de 10: es muy poco, no contará');
  kb.resume(); assert.strictEqual(kb.hf().stage, 'work', 'Seguir continúa donde ibas');
  assert.ok(Math.abs(kb.hf().t - 4 * 4.4) < 0.01);
  kb.endSet();
  assert.strictEqual(kb.hf().stage, 'rest');
  assert.strictEqual(kb.state.setsDone.kb_deadlift, undefined, 'no contó');
  assert.strictEqual(els.hfSeries.textContent, 'La serie 1 no contó');
  assert.strictEqual(kb.shown().id, 'kb_deadlift', 'la vuelve a pedir');
  said.length = 0; kb.skipExercise();
  assert.ok(!said.join().includes('no contó'), 'saltar no repite el aviso');
  kb.state.skipped = {};

  // Dos lados: se suman los dos (10 + 10)
  start('kb_chair_row'); reps('kb_chair_row', 3); kb.skip();
  assert.strictEqual(kb.hf().stage, 'switch', 'pasar al otro lado');
  kb.skip(); reps('kb_chair_row', 6); kb.pause();
  assert.strictEqual(els.hfEndNote.textContent, 'Llevas 9 de 20: es muy poco, no contará');
  kb.resume(); reps('kb_chair_row', 1); kb.endSet();
  assert.strictEqual(kb.state.setsDone.kb_chair_row, 1, '3 + 7 de 20 cuenta');

  // Por tiempo: segundos
  start('warmup_march'); kb.hfTick(1); kb.pause();
  assert.ok(els.hfEndNote.textContent.endsWith('no contará'));
  kb.resume(); for (let i = 0; i < 25; i++) kb.hfTick(1);
  kb.endSet(); assert.strictEqual(kb.state.setsDone.warmup_march, 1);
});

check('repasar con todo hecho: terminar una serie muy corta cierra Manos Libres, sin trabarse', () => {
  const { kb } = boot();
  kb.EXERCISES.forEach((e) => { kb.state.setsDone[e.id] = 9; });
  kb.state.exIdx = idx(kb, 'kb_deadlift');
  kb.openHF(); kb.skip(); kb.hfTick(1); kb.pause(); kb.endSet();
  assert.strictEqual(kb.hf().active, false);
  assert.ok(kb.shown(), 'el atleta se quedó sin ejercicio');
});

check('tema claro: la barra del celular sigue oscura en Manos Libres', () => {
  const { kb, els } = boot();
  let bar; els.metaThemeColor.setAttribute = (k, v) => { bar = v; };
  kb.go('train'); kb.theme('light'); assert.strictEqual(bar, '#F4EFE6');
  kb.openHF(); assert.strictEqual(bar, '#131312');
});

check('de lejos: lado en grande e indicación corta mientras te mueves', () => {
  const { kb, els } = boot();
  kb.state.exIdx = idx(kb, 'kb_chair_row');
  kb.openHF(); assert.strictEqual(els.hfSide.textContent, 'Lado 1 de 2');
  kb.skip(); assert.strictEqual(els.hfSide.textContent, 'Lado 1 de 2');
  kb.skip(); assert.strictEqual(els.hfSide.textContent, 'Lado 2 de 2', 'al cambiar anuncia el que viene');
  kb.skip(); assert.strictEqual(els.hfSide.textContent, 'Lado 2 de 2');
  kb.skip(); kb.skip(); assert.strictEqual(els.hfSide.textContent, '', 'en el descanso no');
  for (const r of Object.keys(kb.ROUTINES)) {
    kb.setRoutine(r);
    kb.list().forEach((ex, i) => {
      kb.state.exIdx = i; kb.openHF(); kb.skip();
      for (let s = 0; s < 40; s++) { kb.hfTick(0.2); assert.ok(els.hfCue.textContent.length <= 35, ex.id + ': ' + els.hfCue.textContent); }
    });
  }
});

check('Inicio: título del día, color del momento y Empezar va directo a la serie', () => {
  const { kb, els, root } = boot();
  kb.setRoutine('tardeB');
  assert.ok(els.homeBig.innerHTML.startsWith('Día') && els.homeBig.innerHTML.includes('>B<'), els.homeBig.innerHTML);
  assert.strictEqual(root['data-look'], 'tardeB');
  assert.strictEqual(els.btnOpenList.textContent, 'Ver 11 ejercicios');
  assert.strictEqual(els.btnSwapDay.textContent, 'Hacer Día A');
  assert.strictEqual(kb.shown().id, 'kb_chest_march', 'el atleta de la portada');
  kb.setRoutine('noche');
  assert.strictEqual(root['data-look'], 'noche');
  assert.strictEqual(els.btnSwapDay.style.display, 'none');
  kb.setRoutine('tarde');
  kb.EXERCISES.slice(0, 3).forEach((e) => { kb.state.setsDone[e.id] = 9; });
  kb.home(); assert.strictEqual(els.btnStart.textContent, 'Continuar');
  kb.startToday();
  assert.strictEqual(kb.hf().stage, 'prep');
  assert.strictEqual(kb.state.exIdx, 3, 'sigue en el pendiente');
  assert.strictEqual(root['data-look'], 'work');
  kb.EXERCISES.forEach((e) => { kb.state.setsDone[e.id] = 9; });
  kb.home(); assert.ok(els.homeBig.innerHTML.includes('listo'));
});

check('descanso: +15 s suma, el color cambia al prepararte y se puede pausar', () => {
  const { kb, els, root } = boot();
  const run = runner(kb);
  kb.state.exIdx = idx(kb, 'kb_deadlift');
  kb.openHF(); run('rest');
  const before = kb.hf().dur;
  assert.strictEqual(root['data-look'], 'rest');
  kb.skip(); assert.strictEqual(root['data-look'], 'work', 'últimos 5 s');
  kb.more(); assert.strictEqual(kb.hf().dur, before + 15);
  assert.strictEqual(els.hfStatus.textContent, 'Descansa'); assert.strictEqual(root['data-look'], 'rest');
  kb.pause(); kb.hfTick(1); const t = kb.hf().t; kb.hfTick(1);
  assert.strictEqual(kb.hf().t, t, 'en pausa no corre');
  assert.strictEqual(els.hfBtnEnd.style.display, 'none', 'en el descanso no hay serie que terminar');
  kb.resume(); kb.hfTick(1); assert.ok(kb.hf().t > t);
});

check('saltar pasos avanza sin esperar', () => {
  const { kb } = boot();
  kb.openHF(); kb.skip(); assert.strictEqual(kb.hf().stage, 'work');
  kb.hfTick(39); kb.skip(); assert.strictEqual(kb.hf().stage, 'rest');
  kb.skip(); assert.strictEqual(kb.hf().stage, 'rest');
  assert.strictEqual(kb.hf().dur - kb.hf().t, 5, 'quedan 5 s para acomodarte');
  kb.skip(); assert.strictEqual(kb.hf().stage, 'work');
});

check('sesión completa: vuelve a los pendientes y marca el día una sola vez', () => {
  const { kb } = boot();
  const run = runner(kb);
  // todo hecho menos el 2.º ejercicio; se empieza por el último
  kb.EXERCISES.forEach((e, i) => { if (i !== 1 && i !== 11) kb.state.setsDone[e.id] = setsOf(kb, e); });
  kb.state.exIdx = 11;
  kb.openHF(); run('rest'); run('work');
  assert.strictEqual(kb.state.exIdx, 1, 'debe regresar al pendiente');
  run('done');
  const today = (new Date().getDay() + 6) % 7;
  assert.strictEqual(kb.state.daysDone[today], true, 'día marcado');
  assert.strictEqual(kb.state.history.length, 1);
  kb.complete();
  assert.strictEqual(kb.state.history.length, 1, 'no se duplica');
});

check('voz: prepara, cuenta repeticiones con la respiración, avisa el descanso y se puede apagar', () => {
  const said = [];
  const { kb } = boot({ voice: said });
  const run = runner(kb);
  kb.state.exIdx = idx(kb, 'kb_deadlift');
  kb.openHF(); run('rest');
  const all = said.join(' | ');
  for (const phrase of ['Prepárate. Peso Muerto', '1. Inhala', 'Exhala', '2. Inhala', '10. Inhala', 'Descansa']) {
    assert.ok(all.includes(phrase), 'falta decir "' + phrase + '" en: ' + all.slice(0, 300));
  }
  assert.ok(!all.includes('11. '), 'contó de más');
  said.length = 0;
  kb.state.voice = false;
  kb.skip(); kb.skip();
  assert.strictEqual(said.length, 0, 'habló con la voz apagada');
});

check('el atleta avanza en cada cuadro, no solo cuando avanza el contador', () => {
  const { kb } = boot();
  kb.openHF(); kb.skip();
  const hf = kb.hf();
  hf.last = 1000;
  const a = kb.hfClock(1008), b = kb.hfClock(1016), c = kb.hfClock(1025);
  assert.ok(b > a && c > b, `se queda quieto: ${a} ${b} ${c}`);
  assert.ok(Math.abs((c - a) - 0.017) < 1e-9, 'debe avanzar al ritmo real');
  hf.paused = true;
  assert.strictEqual(kb.hfClock(1090), hf.t, 'en pausa no avanza');
});

check('descanso: enseña el siguiente ejercicio, qué preparar y cómo se hace', () => {
  const said = [];
  const { kb, els } = boot({ voice: said });
  const run = runner(kb);
  // una serie más del mismo ejercicio: consejo para hacerla mejor
  kb.state.exIdx = idx(kb, 'kb_deadlift');
  const dead = kb.EXERCISES[kb.state.exIdx];
  kb.openHF(); run('rest');
  assert.strictEqual(kb.shown().id, 'kb_deadlift');
  assert.ok(els.hfTips.innerHTML.includes(dead.avoid), 'falta el consejo');
  // última serie: se ve el ejercicio que sigue
  run('work'); said.length = 0; run('rest');
  const next = kb.EXERCISES[idx(kb, 'kb_chest_press')];
  assert.strictEqual(kb.shown().id, next.id, 'el atleta debe hacer el siguiente');
  assert.ok(els.hfNextName.textContent.includes(next.name));
  assert.ok(els.hfPrep.textContent.includes('pesa'), 'qué preparar: ' + els.hfPrep.textContent);
  assert.ok(els.hfTips.innerHTML.includes(next.cues[0]) && els.hfTips.innerHTML.includes(next.cues[1]));
  assert.ok(said.join(' ').includes(next.cues[0]), 'la voz explica cómo se hace');
  assert.ok(kb.hf().dur >= 20, 'tiempo suficiente para leer: ' + kb.hf().dur);
  run('work');
  assert.strictEqual(kb.shown().id, next.id);
});

check('empezar de nuevo borra las series de hoy y conserva tus días', () => {
  const { kb } = boot();
  kb.state.setsDone = { chair_squat: 2 }; kb.state.daysDone[0] = true; kb.state.history = ['2027-1-4']; kb.state.exIdx = 6;
  kb.reset();
  assert.strictEqual(Object.keys(kb.state.setsDone).length, 0);
  assert.strictEqual(kb.state.exIdx, 0);
  assert.strictEqual(kb.state.daysDone[0], true);
  assert.strictEqual(kb.state.history.length, 1);
});

check('rutinas: mañana y noche no marcan la de la tarde ni el día de fuerza', () => {
  const { kb } = boot();
  const run = runner(kb);
  for (const [name, r] of Object.entries(kb.ROUTINES)) {
    for (const [, ids] of r.blocks) for (const id of ids) assert.ok(kb.ALL.some((e) => e.id === id), name + ': no existe ' + id);
  }
  kb.setRoutine('manana');
  assert.strictEqual(kb.list().map((e) => e.id).join(), 'warmup_shoulders,wall_angels,hip_circles,warmup_hinge,calf_raises,warmup_march');
  kb.openHF(); run('done', 200000);
  assert.strictEqual(kb.state.setsDone['manana:warmup_shoulders'], 1);
  assert.strictEqual(kb.state.setsDone.warmup_shoulders, undefined, 'marcó la tarde');
  assert.ok(kb.state.daysDone.every((d) => !d), 'la mañana no cuenta como día de fuerza');
  assert.strictEqual(kb.state.history.length, 0);
  kb.setRoutine('tarde');
  assert.strictEqual(kb.state.exIdx, 0);
  assert.strictEqual(kb.list().length, 12);
  kb.setRoutine('noche');
  kb.openHF(); run('done', 200000);
  assert.strictEqual(kb.list().length, 4);
  kb.reset();
  assert.strictEqual(kb.state.setsDone['noche:belly_breath'], undefined);
  assert.strictEqual(kb.state.setsDone['manana:warmup_shoulders'], 1, 'borró otra rutina');
});

check('respiración abdominal: inhala mientras se infla', () => {
  const { kb } = boot();
  const ex = kb.ALL.find((e) => e.id === 'belly_breath');
  assert.strictEqual(kb.breathAt(ex, 0.2 * ex.cycleSec).cls, 'inhale');
  assert.strictEqual(kb.breathAt(ex, 0.8 * ex.cycleSec).cls, 'exhale');
});

check('al salir de la app la serie se pausa y no cuenta sola', () => {
  const { kb, hide } = boot();
  kb.state.exIdx = idx(kb, 'kb_deadlift');
  kb.openHF(); kb.skip(); kb.hfTick(1);
  hide(true);
  for (let i = 0; i < 1200; i++) kb.hfTick(1);
  assert.strictEqual(kb.hf().stage, 'work');
  assert.strictEqual(kb.state.setsDone.kb_deadlift, undefined, 'contó una serie sin ti');
  hide(false);
  assert.strictEqual(kb.hf().paused, true, 'espera a que toques Reanudar');
});

check('saltar ejercicio no lo cuenta, sigue con el próximo y no lo vuelve a pedir hoy', () => {
  const { kb } = boot();
  const run = runner(kb);
  kb.state.exIdx = idx(kb, 'chair_squat');
  kb.openHF(); kb.skip(); kb.skipExercise();
  assert.strictEqual(kb.state.setsDone.chair_squat, undefined);
  assert.strictEqual(kb.hf().stage, 'rest');
  assert.strictEqual(kb.shown().id, 'kb_around_waist');
  kb.skipExercise(); // en el descanso salta el que se está enseñando
  assert.strictEqual(kb.shown().id, 'kb_chair_row');
  run('done', 200000);
  assert.strictEqual(kb.state.setsDone.chair_squat, undefined);
  assert.strictEqual(kb.state.history.length, 1, 'con casi todo hecho, el día cuenta');
  kb.rollDates(new Date(2030, 0, 5));
  assert.strictEqual(Object.keys(kb.state.skipped).length, 0, 'mañana vuelve a aparecer');
});

check('saltar casi todo termina la sesión sin marcar el día', () => {
  const { kb } = boot();
  kb.openHF();
  for (let i = 0; i < 12; i++) kb.skipExercise();
  assert.strictEqual(kb.hf().stage, 'done');
  assert.strictEqual(kb.state.history.length, 0);
  assert.ok(kb.state.daysDone.every((d) => !d));
});

check('Me duele: detiene sin contar, y con dolor de pecho no ofrece seguir', () => {
  const { kb, els } = boot();
  kb.state.exIdx = idx(kb, 'chair_squat');
  kb.openHF(); kb.skip(); kb.hfTick(3);
  kb.pain('knee');
  assert.strictEqual(kb.hf().paused, true);
  assert.strictEqual(els.painSoft.style.display, '');
  assert.strictEqual(els.painCall.style.display, 'none');
  kb.softer();
  assert.strictEqual(kb.hf().stage, 'prep', 'la serie empieza otra vez');
  assert.strictEqual(kb.state.setsDone.chair_squat, undefined);
  kb.pain('alarm');
  assert.strictEqual(els.painSoft.style.display, 'none');
  assert.strictEqual(els.painSkip.style.display, 'none');
  assert.strictEqual(els.painCall.style.display, '');
  assert.ok(els.painText.textContent.includes('911'));
});

check('progresión: cada etapa sube como mucho 25 % las repeticiones de fuerza', () => {
  const { kb } = boot();
  for (const r of ['tarde', 'tardeB']) {
    const strength = kb.ROUTINES[r].blocks[1][1].map((id) => kb.ALL.find((e) => e.id === id));
    const reps = [0, 1, 2, 3, 4].map((p) => strength.filter((e) => !e.timed)
      .reduce((sum, e) => sum + e.phases[p].sets * e.phases[p].reps * (e.unilateral ? 2 : 1), 0));
    for (let p = 1; p < 5; p++) assert.ok(reps[p] > reps[p - 1] && reps[p] <= reps[p - 1] * 1.25, r + ': ' + reps.join(' > '));
  }
  kb.ALL.forEach((e) => assert.strictEqual(e.phases.length, 5, e.id));
  kb.ALL.forEach((e) => ['name', 'target', 'avoid', 'prop', 'cues', 'defaultCam', 'cycleSec'].forEach((f) => assert.ok(e[f], `${e.id} sin ${f}`)));
  assert.strictEqual((html.match(/class="phase-btn/g) || []).length, 5, 'un botón por etapa');
});

check('segundo lado: el atleta hace el movimiento en espejo', () => {
  const { kb } = boot(); kb.build();
  const run = runner(kb);
  for (const ex of kb.ALL.filter((e) => e.unilateral && e.id !== 'hip_circles')) {
    const i = kb.ALL.indexOf(ex);
    kb.setRoutine(Object.keys(kb.ROUTINES).find((r) => kb.ROUTINES[r].blocks.some(([, ids]) => ids.includes(ex.id))));
    kb.state.exIdx = kb.list().indexOf(ex);
    kb.openHF(); kb.skip();
    const snap = () => { kb.pose(i, 0.3, false); return { ...kb.athlete.joints, ...Object.fromEntries(['wall', 'chair', 'kettlebell'].map((p) => [p, kb.props[p].visible ? kb.props[p].position.clone() : new THREE.Vector3()])) }; };
    const one = snap();
    kb.skip();
    const two = snap();
    for (const [a, b] of [['handL', 'handR'], ['handR', 'handL'], ['kneeL', 'kneeR'], ['ankleL', 'ankleR'], ['ankleR', 'ankleL'], ['kettlebell', 'kettlebell'], ['wall', 'wall'], ['chair', 'chair']]) {
      const d = Math.hypot(one[a].x + two[b].x, one[a].y - two[b].y, one[a].z - two[b].z);
      assert.ok(d < 1e-6, ex.id + ': ' + a + ' a ' + d);
    }
    run('rest');
    kb.state.setsDone = {};
  }
});

check('respaldo: se recupera en otro celular, se suma a lo que hay y rechaza archivos ajenos', () => {
  const a = boot().kb;
  a.state.history = ['2027-1-4', '2027-1-6']; a.state.phase = 2; a.state.setsDone = { kb_deadlift: 2 }; a.state.daysDone[0] = true;
  const file = a.backup();
  const { kb: b, store } = boot();
  b.state.history = ['2027-1-6', '2027-1-8']; b.state.setsDone = { chair_squat: 1 };
  b.restore(file);
  assert.strictEqual(b.state.history.join(), '2027-1-6,2027-1-8,2027-1-4');
  assert.strictEqual(b.state.phase, 2);
  assert.strictEqual(b.state.setsDone.kb_deadlift, 2);
  assert.strictEqual(b.state.setsDone.chair_squat, 1, 'no borra lo de este celular');
  assert.strictEqual(b.state.daysDone[0], true);
  assert.ok(store.kb6kg_android_v1.includes('2027-1-4'), 'queda guardado');
  const before = b.backup();
  for (const bad of ['hola', 'null', '{}', '{"setsDone":[],"history":"x","daysDone":3}']) assert.throws(() => b.restore(bad), undefined, bad);
  assert.strictEqual(b.backup(), before, 'un archivo malo no cambia nada');
  b.restore(JSON.stringify({ setsDone: { x: '<b>' }, history: ['<img>', 5], daysDone: [], phase: 99, plan: 2, day: b.state.day, week: b.state.week }));
  assert.ok(!b.backup().includes('<'), 'se coló texto raro');
  assert.strictEqual(b.state.phase, 2);
});

check('Día B: contenido, y marca el día sin tocar las series del Día A', () => {
  const { kb, els } = boot();
  const run = runner(kb);
  kb.setRoutine('tardeB');
  assert.strictEqual(kb.list().map((e) => e.id).join(), 'warmup_shoulders,warmup_hinge,warmup_march,kb_stagger_deadlift,kb_shoulder_press,kb_chair_row,side_leg_raise,kb_curl,kb_chest_march,cool_chest_open,cool_chair_stretch');
  kb.openHF(); run('done', 200000);
  assert.strictEqual(kb.state.setsDone['tardeB:kb_chair_row'], 2);
  assert.strictEqual(kb.state.setsDone.kb_chair_row, undefined, 'marcó el Día A');
  assert.strictEqual(kb.state.history.length, 1);
  assert.strictEqual(kb.state.historyB.join(), kb.state.day);
  assert.ok(kb.state.daysDone.includes(true), 'calendario');
  assert.ok(els.finishStats.textContent.includes('Esta semana llevas 1 día'));
  assert.ok(els.todayProgressTxt.textContent.includes('100%'), els.todayProgressTxt.textContent);
});

check('alternancia: toca el contrario al último terminado, y se puede cambiar por hoy', () => {
  assert.strictEqual(boot().kb.strengthDay(), 'tarde', 'sin historial empieza en A');
  // progreso de la v1.7.0: todo cuenta como A, y nada se pierde
  const { kb } = boot({ stored: { setsDone: { kb_deadlift: 1 }, history: ['2026-12-9', '2026-12-10'], daysDone: [true, false, false, false, false, false, false], phase: 2, plan: 5 } });
  assert.strictEqual(kb.strengthDay(), 'tardeB');
  assert.strictEqual(kb.state.history.length, 2); assert.strictEqual(kb.state.phase, 2); assert.strictEqual(kb.state.setsDone.kb_deadlift, 1);
  // cuenta la fecha más reciente, aunque el respaldo la haya dejado en desorden
  kb.state.history = ['2026-12-10', '2026-12-9']; kb.state.historyB = ['2026-12-10'];
  assert.strictEqual(kb.strengthDay(), 'tarde');
  // cambio a mano: vale por hoy
  kb.setRoutine('tarde'); kb.swapDay();
  assert.strictEqual(kb.state.routine, 'tardeB'); assert.strictEqual(kb.strengthDay(), 'tardeB');
  kb.rollDates(new Date(2030, 0, 5));
  assert.strictEqual(kb.strengthDay(), 'tarde', 'al día siguiente vuelve a tocar el que era');
  // al terminar, hoy se queda en el mismo y mañana toca el otro
  const c = boot().kb;
  c.list().forEach((e) => { c.state.setsDone[e.id] = 9; }); c.complete();
  assert.strictEqual(c.strengthDay(), 'tarde');
  c.rollDates(new Date(2030, 0, 5));
  assert.strictEqual(c.strengthDay(), 'tardeB');
});

// Termina la rutina elegida en una fecha dada (completeSession usa la fecha de hoy)
const finishAllAt = (kb, when) => { kb.at(when, () => finishAll(kb)); };
const finishAll = (kb) => { kb.list().forEach((e) => { kb.state.setsDone[(kb.state.routine === 'tarde' ? '' : kb.state.routine + ':') + e.id] = 9; }); kb.complete(); };

check('al día siguiente: propone el turno nuevo desde cualquier pantalla y cierra el final de ayer', () => {
  const mon = new Date(2027, 0, 4, 15), tue = new Date(2027, 0, 5, 15);
  const a = boot();
  a.kb.at(mon, () => { a.kb.rollDates(); a.kb.setRoutine('tarde'); finishAll(a.kb); a.kb.go('train'); });
  a.kb.at(tue, () => a.hide(false));
  assert.strictEqual(a.kb.state.routine, 'tardeB', 'se quedó en el Día A de ayer');
  const b = boot();
  b.kb.at(mon, () => { b.kb.rollDates(); b.kb.setRoutine('tarde'); b.kb.openHF(); runner(b.kb)('done', 200000); });
  b.kb.at(tue, () => b.hide(false));
  assert.notStrictEqual(b.kb.hf().stage, 'done', 'la respuesta se guardaría con la fecha de hoy');
});

check('sesión de 10 min: dura lo que dice, marca el día y no cambia el turno A/B', () => {
  const { kb, els } = boot();
  kb.setRoutine(kb.strengthDay());
  assert.strictEqual(els.btnShort.textContent, 'Solo tengo 10 min');
  kb.toggleShort();
  assert.strictEqual(kb.state.routine, 'corta');
  assert.strictEqual(els.btnShort.textContent, 'Sesión completa');
  assert.strictEqual(els.btnSwapDay.style.display, 'none');
  for (let p = 0; p < 5; p++) { kb.state.phase = p; assert.ok(kb.minutes() >= 7 && kb.minutes() <= 10, `etapa ${p}: ${kb.minutes()} min`); }
  kb.state.phase = 0;
  kb.openHF(); runner(kb)('done', 200000);
  assert.strictEqual(kb.state.history.length, 1, 'marca el día');
  assert.ok(kb.state.daysDone.some(Boolean));
  assert.strictEqual(kb.state.setsDone.kb_chair_row, undefined, 'no marca series del Día A');
  assert.strictEqual(kb.state.setsDone['tardeB:kb_chair_row'], undefined, 'ni del Día B');

  // Lunes A, miércoles corta: el viernes sigue tocando B
  const w = boot().kb;
  w.rollDates(new Date(2027, 0, 4, 15)); w.setRoutine('tarde'); finishAllAt(w, new Date(2027, 0, 4, 15));
  w.rollDates(new Date(2027, 0, 6, 15)); assert.strictEqual(w.strengthDay(), 'tardeB');
  w.setRoutine('tardeB'); w.toggleShort(); finishAllAt(w, new Date(2027, 0, 6, 15));
  assert.strictEqual(w.state.historyShort.join(), '2027-1-6');
  w.rollDates(new Date(2027, 0, 8, 15)); assert.strictEqual(w.strengthDay(), 'tardeB', 'el turno no cambió');
});

check('10 min y sesión completa el mismo día: manda la completa', () => {
  const day = new Date(2027, 0, 6, 15), { kb } = boot();
  kb.rollDates(day); kb.setRoutine('tardeB'); kb.toggleShort(); finishAllAt(kb, day);
  kb.toggleShort(); assert.notStrictEqual(kb.state.routine, 'corta');
  kb.setRoutine('tardeB'); finishAllAt(kb, day);
  assert.strictEqual(kb.state.historyShort.length, 0);
  assert.strictEqual(kb.state.historyB.join(), '2027-1-6');
  kb.setRoutine('corta'); finishAllAt(kb, day);
  assert.strictEqual(kb.state.historyShort.length, 0, 'una corta después no la rebaja');
  assert.strictEqual(kb.state.historyB.join(), '2027-1-6');
  assert.strictEqual(kb.state.history.length, 1);
});

check('¿Cómo te sentiste?: se guarda por fecha, solo sugiere y no toca la etapa', () => {
  const { kb, els } = boot();
  const days = [[0, 4], [0, 6], [0, 8], [0, 11], [0, 13], [0, 15]];
  days.forEach(([m, d], i) => {
    kb.state.day = `2027-${m + 1}-${d}`; kb.feel('facil');
    assert.strictEqual(els.finishAnswer.textContent.includes('puedes subir'), i === 5, 'día ' + (i + 1) + ': ' + els.finishAnswer.textContent);
  });
  assert.ok(els.finishAnswer.textContent.includes('Semanas 3–4') && els.finishAnswer.textContent.includes('dolor'));
  assert.strictEqual(kb.state.phase, 0, 'nunca cambia la etapa sola');
  kb.feel('bien'); assert.ok(!els.finishAnswer.textContent.includes('puedes subir'), 'se puede corregir el mismo día');
  assert.strictEqual(Object.keys(kb.state.feels).length, 6);
  // Seis fáciles en menos de dos semanas no bastan
  const q = boot(); for (let d = 1; d <= 6; d++) { q.kb.state.day = '2027-2-' + d; q.kb.feel('facil'); }
  assert.ok(!q.els.finishAnswer.textContent.includes('puedes subir'));
  // Dos pesadas seguidas en la misma etapa proponen bajar; en la primera no hay a dónde
  const h = boot(); h.kb.state.phase = 2;
  h.kb.state.day = '2027-3-1'; h.kb.feel('pesado'); assert.ok(!h.els.finishAnswer.textContent.includes('puedes bajar'));
  h.kb.state.day = '2027-3-3'; h.kb.feel('pesado'); assert.ok(h.els.finishAnswer.textContent.includes('puedes bajar a Semanas 3–4'));
  h.kb.state.phase = 0; h.kb.state.day = '2027-3-5'; h.kb.feel('pesado'); h.kb.state.day = '2027-3-8'; h.kb.feel('pesado');
  assert.ok(!h.els.finishAnswer.textContent.includes('bajar'));
});

check('calendario del mes: A, B y 10 en su día, con la semana en lunes', () => {
  const { kb } = boot();
  kb.state.history = ['2026-12-21', '2026-12-23', '2026-12-28', '2026-11-30']; kb.state.historyB = ['2026-12-23']; kb.state.historyShort = ['2026-12-28'];
  const m = kb.month(new Date(2026, 11, 28));
  const cells = m.match(/<i[^>]*>[^<]*<\/i>/g).map((c) => c.replace(/<[^>]+>/g, ''));
  assert.strictEqual(cells.length, 32, 'diciembre de 2026 empieza en martes: un hueco y 31 días');
  assert.strictEqual(cells[0], ''); assert.strictEqual(cells[1], '1');
  assert.strictEqual(cells[21], 'A'); assert.strictEqual(cells[23], 'B'); assert.strictEqual(cells[28], '10');
  assert.strictEqual(cells.filter((c) => c === 'A').length, 1, 'noviembre no se cuela');
});

// Texto de un trozo de HTML, sin etiquetas
const textOf = (h) => h.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ');
const sectionOf = (id) => html.slice(html.indexOf(`id="${id}"`), html.indexOf('</section>', html.indexOf(`id="${id}"`)));

check('Guía segura: ningún aviso se quitó, y lo urgente se ve sin tocar nada', () => {
  const guide = sectionOf('secGuide');
  const all = textOf(guide), open = textOf(guide.replace(/<details[\s\S]*?<\/details>/g, ''));
  const urgent = [
    'Consulta a tu médico si tienes presión alta, diabetes, algún problema del corazón, dolor de rodilla o espalda, o si llevas mucho tiempo sin moverte. Esta guía no sustituye su opinión.',
    'Punzada aguda en rodilla, espalda u hombro. Deja la pesa en la silla y salta ese ejercicio.',
    'Dolor o presión en el pecho, mareo, desmayo o falta de aire fuera de lo normal. Siéntate. Si es fuerte, no se quita en unos minutos o se pasa al brazo, cuello o mandíbula, llama al 911.'
  ];
  const folded = [
    'Nunca dejes la pesa de 6 kg en el suelo entre series. Descánsala siempre sobre el asiento de una silla firme. Así la tomas a la altura de tu cadera sin doblar rodillas ni forzar la espalda baja.',
    'usa una silla sin ruedas que soporte bien tu peso y trábala contra la pared. Para apoyarte en el respaldo, pega el asiento a la pared; para la sentadilla, pega el respaldo. El respaldo es para equilibrarte, no para colgar tu peso.',
    'Brazos relajados y largos, muñecas rectas.', 'Para Sentadilla a la silla, Press de pecho, Curl de bíceps y Marcha con la pesa al pecho.', 'Hombros siempre nivelados.',
    'Calor en el músculo, ligero cansancio o latido más rápido.', 'Tensión en espalda baja o fatiga fuerte. Acorta el recorrido, baja velocidad o descansa 20 s extra.'
  ];
  urgent.forEach((t) => assert.ok(open.includes(t), 'debe verse sin tocar: ' + t));
  folded.forEach((t) => assert.ok(all.includes(t), 'falta: ' + t));
  assert.ok(open.includes('Llamar al 911') && guide.includes('href="tel:911"'));
  (guide.match(/<summary[\s\S]*?<\/summary>/g) || []).forEach((x) => assert.ok(textOf(x).trim().length > 5, 'pliegue sin nombre'));
});

check('Mi plan: etapa con su explicación, mes con A/B/10, semana, copia y lista de 10 kg', () => {
  const { kb, els } = boot();
  kb.at(new Date(2027, 0, 8, 15), () => {
    kb.state.history = ['2027-1-4', '2027-1-6']; kb.state.historyB = ['2027-1-6'];
    kb.state.phase = 2; kb.state.readyChecks = [true, false, true, false];
    kb.plan();
    assert.strictEqual(els.planMonth.innerHTML, kb.month(new Date(2027, 0, 8, 15)));
  });
  assert.strictEqual(els.planMonthName.textContent, 'Enero');
  assert.ok(els.phaseName.textContent.includes('Semanas 5–6') && els.phaseName.textContent.includes('Tercera serie'), els.phaseName.textContent);
  assert.ok(els.phaseText.textContent.includes('Una serie más'));
  assert.ok(els.readyCount.textContent.startsWith('2 de 4'));
  const plan = sectionOf('secPlan'), open = textOf(plan.replace(/<details[\s\S]*?<\/details>/g, ''));
  ['Sube solo si terminaste dos semanas sin dolor; si dudas, repite la etapa.', 'Deja un día de descanso entre cada día de fuerza.', 'se borra si limpias los datos de Chrome'].forEach((t) => assert.ok(open.includes(t), 'debe verse: ' + t));
  ['weekRow', 'btnResetToday', 'btnBackup', 'btnRestore', 'restoreFile'].forEach((id) => assert.ok(plan.includes(`id="${id}"`), id));
  assert.strictEqual((plan.match(/data-chk=/g) || []).length, 4);
});

check('vista del ejercicio: todos sus controles siguen, y el panel dice qué guarda', () => {
  const train = sectionOf('secTrain');
  ['btnCam', 'btnToggleMuscles', 'btnGuides', 'btnPlayPause', 'btnSpeed', 'btnModeOk', 'btnModeErr', 'setDots', 'btnHandsFree', 'btnPrev', 'btnNext', 'btnOpenDrawer', 'avoidText', 'cuesList', 'exTarget'].forEach((id) => assert.ok(train.includes(`id="${id}"`), id));
  const { kb, els } = boot();
  kb.sheet(false); assert.strictEqual(els.sheetLabel.textContent, 'Cómo se hace');
  kb.sheet(true); assert.strictEqual(els.sheetLabel.textContent, 'Cerrar');
});

check('final: cada rutina con su título; si saltaste casi todo, lo dice y no pregunta', () => {
  const { kb, els } = boot();
  const run = runner(kb);
  kb.setRoutine('noche'); kb.openHF(); run('done', 200000);
  assert.ok(els.finishBig.innerHTML.startsWith('Noche')); assert.strictEqual(els.finishFeel.style.display, 'none');
  const b = boot(); b.kb.setRoutine('tardeB'); b.kb.openHF(); runner(b.kb)('done', 200000);
  assert.ok(b.els.finishBig.innerHTML.startsWith('Día B') && b.els.finishBig.innerHTML.includes('hecho'));
  assert.strictEqual(b.els.finishFeel.style.display, '');
  const c = boot(); c.kb.openHF(); for (let i = 0; i < 12; i++) c.kb.skipExercise();
  assert.strictEqual(c.els.finishFeel.style.display, 'none');
  assert.ok(c.els.finishStats.textContent.includes('no marqué el día'));
});

check('respaldo: lleva los días cortos y cómo te sentiste, y descarta lo que no reconoce', () => {
  const a = boot().kb;
  a.state.history = ['2027-1-4', '2027-1-6', '2027-1-8']; a.state.historyShort = ['2027-1-6']; a.state.historyB = ['2027-1-8'];
  a.state.feels = { '2027-1-4': { how: 'facil', phase: 0 }, malo: { how: 'facil', phase: 0 }, '2027-1-8': { how: '<b>', phase: 0 }, '2027-1-6': { how: 'toString', phase: 0 } };
  const b = boot().kb;
  b.state.history = ['2027-1-4', '2027-1-8']; b.state.historyShort = ['2027-1-4', '2027-1-8'];
  b.restore(a.backup());
  assert.strictEqual(b.state.historyShort.join(), '2027-1-6', 'la completa del respaldo gana a la corta de aquí');
  assert.strictEqual(b.state.historyB.join(), '2027-1-8');
  assert.strictEqual(JSON.stringify(b.state.feels), '{"2027-1-4":{"how":"facil","phase":0}}');
  const old = JSON.parse(a.backup()); delete old.historyShort; delete old.feels;
  boot().kb.restore(JSON.stringify(old)); // copias de la v1.8.0
});

check('respaldo: conserva qué días fueron B', () => {
  const a = boot().kb;
  a.state.history = ['2027-1-4', '2027-1-6']; a.state.historyB = ['2027-1-6', '<b>']; a.state.setsDone = { 'tardeB:kb_curl': 2 };
  const b = boot().kb;
  b.restore(a.backup());
  assert.strictEqual(b.state.historyB.join(), '2027-1-6');
  assert.strictEqual(b.state.setsDone['tardeB:kb_curl'], 2);
  assert.strictEqual(b.strengthDay(), 'tarde');
  const c = boot().kb; a.state.historyB = []; c.restore(a.backup());
  assert.strictEqual(c.state.routine, 'tardeB', 'Inicio propone el turno de la copia');
  const old = JSON.parse(a.backup()); delete old.historyB;
  boot().kb.restore(JSON.stringify(old)); // una copia de la v1.7.0 también sirve
});

// AudioContext de mentira: apunta cuándo empieza cada frase y de qué trozo del archivo salió
function fakeAudio(log) {
  const node = () => ({ connect() {}, start() {}, stop() {}, gain: { value: 1, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, frequency: { setValueAtTime() {} } });
  return class {
    currentTime = 0; state = 'running'; destination = {};
    createOscillator() { return node(); } createGain() { return node(); }
    decodeAudioData(b) { return Promise.resolve({ duration: 1, size: b.byteLength }); }
    createBufferSource() { const n = { ...node(), start(at) { log.push({ size: n.buffer.size, at, n }); }, stop() { n.stopped = true; } }; return n; }
  };
}
const voz = () => ({ index: JSON.parse(fs.readFileSync(path.join(root, 'vendor/voz/voz.json'), 'utf8')), data: new Uint8Array(fs.readFileSync(path.join(root, 'vendor/voz/voz.bin'))).buffer });
const soon = () => new Promise((r) => setImmediate(r));

check('voz grabada: ninguna frase de la app le toca al teléfono, en las 5 rutinas y las 5 etapas', () => {
  const said = [], pack = voz();
  const { kb } = boot({ voice: said, Audio: fakeAudio([]) });
  kb.setVoicePack(pack);
  for (const r of Object.keys(kb.ROUTINES)) for (let p = 0; p < 5; p++) {
    kb.state.phase = p; kb.state.setsDone = {}; kb.state.skipped = {}; kb.setRoutine(r); kb.openHF(); runner(kb)('done', 200000);
  }
  kb.state.setsDone = {}; kb.setRoutine('tarde'); kb.openHF(); kb.skip(); kb.endSet(); kb.endSet(); // una serie que no cuenta
  ['knee', 'back', 'arm', 'alarm'].forEach((z) => kb.pain(z));
  assert.strictEqual([...new Set(said)].join('\n'), '');
  Object.entries(pack.index).forEach(([t, [from, size]]) => assert.ok(size > 500 && from + size <= pack.data.byteLength, t));
});

checkAsync('voz grabada: une las frases en orden, se calla al cambiar y, si falta una, habla el teléfono', async () => {
  const said = [], log = [];
  const { kb } = boot({ voice: said, Audio: fakeAudio(log) });
  kb.setVoicePack({ index: { 'Uno.': [0, 10], 'Dos.': [10, 20] }, data: new ArrayBuffer(30) });
  kb.say('Uno.', 'Dos.'); await soon();
  assert.deepStrictEqual(log.map((x) => x.size), [10, 20]);
  assert.ok(log[1].at >= log[0].at + 1, 'se enciman');
  assert.strictEqual(said.length, 0);
  assert.ok(kb.isTalking(), 'debe saber que sigue hablando');
  kb.say('Dos.'); assert.ok(log[0].n.stopped && log[1].n.stopped, 'la frase anterior sigue sonando');
  kb.hush(); await soon();
  assert.strictEqual(log.length, 2, 'sonó algo después de callarla'); assert.ok(!kb.isTalking());
  kb.say('Uno.', 'Frase nueva.');
  assert.deepStrictEqual(said, ['Uno. Frase nueva.'], 'no se mezclan dos voces');
  kb.state.sound = false; kb.say('Uno.'); await soon();
  assert.strictEqual(log.length, 3, 'la voz no depende de los tonos');
  kb.state.voice = false; kb.say('Uno.'); await soon();
  assert.strictEqual(log.length, 3); assert.strictEqual(said.length, 1);
});

check('el Service Worker precachea archivos que existen, incluido el motor 3D', () => {
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const list = sw.match(/LOCAL_ASSETS = \[([\s\S]*?)\]/)[1].match(/'[^']+'/g).map((s) => s.slice(1, -1));
  assert.ok(list.includes('./vendor/three.min.js'), 'falta ./vendor/three.min.js');
  for (const f of list) assert.ok(fs.existsSync(path.join(root, f)), 'no existe ' + f);
  for (const [, f] of html.matchAll(/url\('?\.\/(vendor\/fonts\/[^')]+)/g)) assert.ok(list.includes('./' + f), 'letra sin guardar: ' + f);
  assert.ok(html.includes('vendor/fonts/'), 'faltan las letras');
  for (const f of ['voz.json', 'voz.bin']) assert.ok(list.includes('./vendor/voz/' + f) && html.includes('./vendor/voz/' + f), 'voz sin guardar: ' + f);
  assert.ok(!/cdn\.jsdelivr\.net|googleapis|gstatic/.test(html), 'index.html depende de internet');
});

Promise.all(pending).then(() => {
  if (failures.length) { console.log(`\n${failures.length} pruebas fallaron`); process.exit(1); }
  console.log('\nTodo en orden');
});
