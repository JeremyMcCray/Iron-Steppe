// Iron Steppe — bootstrap and main loop.
import * as THREE from 'three';
import { G, HALF } from './state.js';
import { RULES } from './config.js';
import { Nav } from './nav.js';
import { World } from './world.js';
import { FX } from './fx.js';
import { GameAudio } from './audio.js';
import { UI } from './ui.js';
import { Input } from './input.js';
import { Commander } from './ai.js';
import { spawnUnit, updateVision, applyFog, updateRules } from './game.js';

const canvas = document.getElementById('c');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
catch (e) { document.getElementById('nogl').style.display = 'flex'; throw e; }
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const SKY = 0xc4c8b2;
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, 240, 880);
const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 1, 2400);
scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x6e6040, 1.0));
const sun = new THREE.DirectionalLight(0xffe6bd, 2.6);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.6;
sun.shadow.camera.near = 10; sun.shadow.camera.far = 520;
scene.add(sun, sun.target);

G.scene = scene; G.camera = camera; G.renderer = renderer; G.tmpV = new THREE.Vector3(); G.showIcons = true; G.dt = 0;
G.nav = new Nav();
G.world = new World(scene, G.nav);
G.fx = new FX(scene);
G.audio = new GameAudio();
G.ui = new UI();
G.world.build();
G.input = new Input(canvas);
G.input.cam.tx = 0; G.input.cam.tz = 0; G.input.cam.dist = 190; G.input.cam.pitch = 0.6;
G.toggleShadows = () => { sun.castShadow = !sun.castShadow; return sun.castShadow; };
const DEBUG = location.search.includes('debug');
if (DEBUG) window.__G = G;

let commander = null, visT = 0, ruleT = 0, engT = 0;

function startGame(faction, mult) {
  const mk = (f, m) => ({ faction: f, mp: RULES.startMP, pop: 0, tickets: RULES.tickets, kills: 0, lost: 0, mult: m, owned: 0, income: 0 });
  G.teams = [mk(faction, 1), mk(faction === 'ger' ? 'sov' : 'ger', mult)];
  G.teams[0].rally = { x: 0, z: HALF - 62 }; G.teams[1].rally = { x: -10, z: -HALF + 62 };
  const N = Math.PI, S = 0; // player faces north (-z), enemy faces south (+z)
  const start = [
    [0, 'rifle', -131, 100, N], [0, 'rifle', 124, 114, N], [0, 'mg', -122, 97, N], [0, 'atgun', 12, 132, N], [0, 'medium', -4, 196, N],
    [1, 'rifle', -121, -119, S], [1, 'rifle', 129, -98, S], [1, 'mg', 124, -95, S], [1, 'atgun', -2, -138, S], [1, 'medium', -18, -196, S], [1, 'assault', 14, -186, S],
  ];
  for (const [t, role, x, z, h] of start) { const u = spawnUnit(t, role, x, z, h); if (u.isSquad) u.moveTo(x, z, h); }
  commander = new Commander(1);
  G.ui.buildCards();
  G.audio.init();
  const c = G.input.cam; c.tx = -4; c.tz = 178; c.dist = 105; c.pitch = 0.92; c.yaw = 0;
  document.getElementById('menu').style.display = 'none';
  document.getElementById('hud').style.display = 'block';
  G.started = true; G.paused = false;
  updateVision(); updateRules(0.001);
  G.ui.log('Hold your points, take the village, break their line.', 'info');
}

// ----- menu wiring -----
let pickFaction = 'ger', pickDiff = 1;
for (const b of document.querySelectorAll('[data-fac]')) b.onclick = () => { pickFaction = b.dataset.fac; document.querySelectorAll('[data-fac]').forEach((q) => q.classList.toggle('on', q === b)); };
for (const b of document.querySelectorAll('[data-diff]')) b.onclick = () => { pickDiff = +b.dataset.diff; document.querySelectorAll('[data-diff]').forEach((q) => q.classList.toggle('on', q === b)); };
document.getElementById('start').onclick = () => startGame(pickFaction, pickDiff);
if (DEBUG) { window.__start = startGame; window.__spawn = spawnUnit; }

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
});

function step(dt) {
  G.dt = dt; G.time += dt;
  commander.update(dt);
  for (const s of G.squads) s.update(dt);
  for (let i = G.soldiers.length - 1; i >= 0; i--) if (!G.soldiers[i].update(dt)) G.soldiers.splice(i, 1);
  for (const v of G.vehicles) v.update(dt);
  visT -= dt; if (visT <= 0) { visT = 0.3; updateVision(); }
  applyFog();
  ruleT += dt; if (ruleT >= 0.25) { updateRules(ruleT); ruleT = 0; }
  engT -= dt;
  if (engT <= 0) {
    engT = 0.25;
    if (G.units.some((u) => !u.alive)) { G.units = G.units.filter((u) => u.alive); G.squads = G.squads.filter((u) => u.alive); }
    const c = G.input.cam; let best = 0;
    for (const v of G.vehicles) if (v.alive && Math.abs(v.v) > 0.6 && v.def.cls !== 'gun' && (v.team === 0 || v.spotted)) {
      const d = Math.hypot(v.x - c.tx, v.z - c.tz) + c.dist * 0.3;
      best = Math.max(best, 1 / (1 + (d / 60) * (d / 60)));
    }
    G.audio.engine(best);
  }
}

if (DEBUG) window.__sim = (secs) => { for (let t = 0; t < secs && !G.over; t += 0.05) step(0.05); };

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const running = G.started && !G.paused;
  if (running && !G.over) step(dt);
  if (!G.started) G.input.cam.yaw += dt * 0.04;
  G.input.update(dt);
  const c = G.input.cam, sc = sun.shadow.camera, ext = Math.max(70, Math.min(190, c.dist * 1.15));
  if (sc.right !== ext) { sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.updateProjectionMatrix(); }
  sun.target.position.set(c.tx, 0, c.tz); sun.position.set(c.tx + 150, 170, c.tz + 85); sun.target.updateMatrixWorld();
  G.fx.update(running || !G.started ? dt : 0, camera, innerHeight * renderer.getPixelRatio());
  if (running) G.ui.update(dt);
  for (const p of G.points) p.flag.rotation.y = Math.sin(now * 0.002 + p.x) * 0.25;
  renderer.render(scene, camera);
}
requestAnimationFrame(frame);
