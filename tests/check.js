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
    ALL, ROUTINES, setRoutine: (r) => setRoutine(r), list: () => list,
    pose(i, u, err) { showErrorMode = err; updatePose(ALL[i], u * ALL[i].cycleSec); athlete.root.updateMatrixWorld(true); },
    get athlete() { return athlete; }, get props() { return props; },
    breathAt: (ex, sec) => breathAt(ex, sec), rollDates: (d) => rollDates(d),
    hf: () => hf, openHF: () => openHandsFree(), hfTick: (dt) => hfTick(dt),
    skip: () => skipStage(), complete: () => completeSession(), hfClock: (now) => hfClock(now),
    shown: () => shownExercise(), reset: () => resetToday()
  };
`;
const src = code.slice(0, code.lastIndexOf('})();')) + hook + '})();';

// DOM mínimo
function fakeEl() {
  return {
    style: {}, dataset: {}, textContent: '', innerHTML: '', clientWidth: 360, clientHeight: 360,
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    addEventListener() {}, appendChild() {}, setAttribute() {}, querySelectorAll: () => [],
    prepend() {}, getContext: () => new Proxy({}, { get: () => () => {} })
  };
}
function boot({ three = true, stored, voice } = {}) {
  const els = {};
  const store = stored ? { kb6kg_android_v1: JSON.stringify(stored) } : {};
  const ctx = {
    document: {
      getElementById: (id) => (els[id] ||= fakeEl()), createElement: fakeEl,
      querySelectorAll: () => [], addEventListener() {}, documentElement: fakeEl(), hidden: false
    },
    localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } },
    navigator: { onLine: true }, location: { protocol: 'file:', hostname: '' },
    history: { state: null, pushState() {}, replaceState() {}, back() {}, go() {} },
    performance, setTimeout() {}, setInterval: () => 1, clearInterval() {}, requestAnimationFrame() {}
  };
  ctx.window = { addEventListener() {} };
  if (voice) {
    ctx.speechSynthesis = ctx.window.speechSynthesis = { getVoices: () => [{ lang: 'es-MX', localService: true }], cancel() {}, speak: (u) => voice.push(u.text) };
    ctx.SpeechSynthesisUtterance = function (text) { this.text = text; };
  }
  if (three) ctx.THREE = THREE;
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  ctx.__kb.setRoutine('tarde'); // las pruebas no dependen de la hora en que se corran
  return { kb: ctx.__kb, els, store };
}

const failures = [];
function check(name, fn) {
  try { fn(); console.log('ok   ' + name); }
  catch (e) { failures.push(name); console.log('FAIL ' + name + '\n     ' + e.message.split('\n').slice(0, 12).join('\n     ')); }
}

check('sin Three.js la app arranca y muestra la lista', () => {
  const { els } = boot({ three: false });
  assert.ok(els.drawerList && els.drawerList.innerHTML.includes('drawer-item'), 'lista vacía');
});

check('brazos y piernas sin estirarse, y la pesa en la mano (los 17 ejercicios, correcto y evitar)', () => {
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
      const top = new THREE.Vector3(0, 0.90, -0.20).applyAxisAngle(new THREE.Vector3(0, 1, 0), c.rotation.y).add(c.position);
      for (const d of hands) {
        const h = kb.athlete.joints['hand' + d];
        const off = Math.max(Math.abs(h.y - top.y), Math.abs(h.z - top.z));
        if (off > 0.04 || Math.abs(h.x - top.x) > 0.23) { bad.push(`${id} mano ${d}: a ${(off * 100).toFixed(0)} cm del respaldo`); break; }
      }
      if (bad.length && bad[bad.length - 1].startsWith(id)) break;
    }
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

check('malla: sin valores rotos, normales hacia afuera y guías válidas en los 17', () => {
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
  assert.strictEqual(kb.state.phase, 1);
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
  run('prep'); assert.strictEqual(kb.EXERCISES[kb.state.exIdx].id, row.id, 'falta la serie 2');
  run('rest'); assert.strictEqual(kb.state.setsDone[row.id], 2);
  run('prep'); assert.strictEqual(kb.EXERCISES[kb.state.exIdx].id, 'kb_suitcase_march', 'debe avanzar de ejercicio');
});

check('saltar pasos avanza sin esperar', () => {
  const { kb } = boot();
  kb.openHF(); kb.skip(); assert.strictEqual(kb.hf().stage, 'work');
  kb.skip(); assert.strictEqual(kb.hf().stage, 'rest');
  kb.skip(); assert.strictEqual(kb.hf().stage, 'prep');
});

check('sesión completa: vuelve a los pendientes y marca el día una sola vez', () => {
  const { kb } = boot();
  const run = runner(kb);
  // todo hecho menos el 2.º ejercicio; se empieza por el último
  kb.EXERCISES.forEach((e, i) => { if (i !== 1 && i !== 11) kb.state.setsDone[e.id] = setsOf(kb, e); });
  kb.state.exIdx = 11;
  kb.openHF(); run('rest'); run('prep');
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
  run('prep'); said.length = 0; run('rest');
  const next = kb.EXERCISES[idx(kb, 'kb_chest_press')];
  assert.strictEqual(kb.shown().id, next.id, 'el atleta debe hacer el siguiente');
  assert.ok(els.hfNextName.textContent.includes(next.name));
  assert.ok(els.hfPrep.textContent.includes('pesa'), 'qué preparar: ' + els.hfPrep.textContent);
  assert.ok(els.hfTips.innerHTML.includes(next.cues[0]) && els.hfTips.innerHTML.includes(next.cues[1]));
  assert.ok(said.join(' ').includes(next.cues[0]), 'la voz explica cómo se hace');
  assert.ok(kb.hf().dur >= 20, 'tiempo suficiente para leer: ' + kb.hf().dur);
  run('prep');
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

check('el Service Worker precachea archivos que existen, incluido el motor 3D', () => {
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const list = sw.match(/LOCAL_ASSETS = \[([\s\S]*?)\]/)[1].match(/'[^']+'/g).map((s) => s.slice(1, -1));
  assert.ok(list.includes('./vendor/three.min.js'), 'falta ./vendor/three.min.js');
  for (const f of list) assert.ok(fs.existsSync(path.join(root, f)), 'no existe ' + f);
  assert.ok(!html.includes('cdn.jsdelivr.net'), 'index.html todavía usa el CDN');
});

if (failures.length) { console.log(`\n${failures.length} pruebas fallaron`); process.exit(1); }
console.log('\nTodo en orden');
