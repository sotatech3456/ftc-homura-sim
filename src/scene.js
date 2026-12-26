import * as THREE from 'three';
import meta from './model.json';
import { FIELD, FLOWERS, CAD } from './physics.js';
import { HOLE, PIVOT, TILT, centerX } from './hive.js';
const H = FIELD / 2;
const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: .7, metalness: .1, ...o });
function dots() {                              // 穴の模様。転がりが見えるように
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#f1c232'; g.fillRect(0, 0, 256, 128); g.fillStyle = '#6b4f0c';
  for (const [y, n] of [[14, 3], [42, 7], [86, 7], [114, 3]]) for (let i = 0; i < n; i++) { g.beginPath(); g.ellipse((i + .5) * 256 / n, y, 8 / Math.sin(y / 128 * Math.PI), 8, 0, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export function buildScene(canvas) {
  THREE.Object3D.DEFAULT_UP.set(0, 0, 1);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x1b1e22);
  const camera = new THREE.PerspectiveCamera(55, 1, .03, 40);
  scene.add(new THREE.HemisphereLight(0xeaf2ff, 0x5a5550, 1.7));
  const sun = new THREE.DirectionalLight(0xfff4e6, 2.4); sun.position.set(-2.2, -2.6, 5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -4e-4; sun.shadow.normalBias = .008;
  Object.assign(sun.shadow.camera, { left: -2.8, right: 2.8, top: 2.8, bottom: -2.8, near: 1, far: 11 }); scene.add(sun);
  const add = (g, m, x = 0, y = 0, z = 0, p = scene, shadow = true) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = shadow; o.receiveShadow = true; p.add(o); return o; };
  const box = (x, y, z, m, px, py, pz, p, s) => add(new THREE.BoxGeometry(x, y, z), m, px, py, pz, p, s);
  const rod = (a, b, w, m, p = scene) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), o = add(new THREE.BoxGeometry(w, w, A.distanceTo(B)), m, 0, 0, 0, p); o.position.copy(A).add(B).multiplyScalar(.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), B.sub(A).normalize()); return o; };
  // 床と壁
  box(16, 16, .02, mat(0x3a3d41, { roughness: 1 }), 0, 0, -.03, scene, false);
  const tile = [mat(0x77797c, { roughness: 1 }), mat(0x717376, { roughness: 1 })];
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) box(FIELD / 6 - .003, FIELD / 6 - .003, .015, tile[(i + j) % 2], (i - 2.5) * FIELD / 6, (j - 2.5) * FIELD / 6, -.0075, scene, false);
  const alu = mat(0xaab0b5, { metalness: .6, roughness: .45 }), glass = mat(0xc4d2da, { transparent: true, opacity: .16, depthWrite: false, side: THREE.DoubleSide });
  for (const a of [0, 1, 2, 3]) { const w = new THREE.Group(); w.rotation.z = a * Math.PI / 2; scene.add(w);
    box(.027, FIELD + .05, .027, alu, H + .014, 0, .282, w); box(.027, FIELD + .05, .027, alu, H + .014, 0, .014, w); box(.004, FIELD, .25, glass, H + .014, 0, .148, w, false);
    for (let i = 0; i <= 3; i++) box(.03, .03, .296, alu, H + .015, (i / 3 - .5) * FIELD, .148, w); }
  // テープ
  const red = mat(0xc93838), blue = mat(0x3767cf), tape = (m, x0, x1, y0, y1) => { const t = .024; for (const [w, d, x, y] of [[x1 - x0, t, (x0 + x1) / 2, y0 + t / 2], [x1 - x0, t, (x0 + x1) / 2, y1 - t / 2], [t, y1 - y0, x0 + t / 2, (y0 + y1) / 2], [t, y1 - y0, x1 - t / 2, (y0 + y1) / 2]]) box(w, d, .001, m, x, y, .001, scene, false); };
  tape(red, -H, -H + .28, .6225, 1.2065); tape(blue, H - .28, H, -1.2065, -.6225); tape(red, -H, -H + .584, -H, -H + .051); tape(blue, H - .584, H, H - .051, H);
  // FLOWER
  const green = mat(0x3f8a4a), yellow = mat(0xf0b83a), ballM = mat(0xffffff, { map: dots() }), sphere = new THREE.SphereGeometry(.0356, 20, 14);
  for (const [x, y] of FLOWERS) { for (const [z, h] of [[.0045, .009], [.116, .034], [.529, .029]]) { const s = new THREE.Shape().absarc(0, 0, .061, 0, 2 * Math.PI); s.holes.push(new THREE.Path().absarc(0, 0, .044, 0, 2 * Math.PI, true)); add(new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 20 }), z > .5 ? yellow : mat(0x24282c), x, y, z - h / 2); }
    for (const a of [1, 3, 5, 7]) { const p = add(new THREE.CylinderGeometry(.0133, .0133, .432, 12), green, x + .062 * Math.cos(a * Math.PI / 4), y + .062 * Math.sin(a * Math.PI / 4), .324); p.rotation.x = Math.PI / 2; }
  }
  // HIVE
  const dark = mat(0x24282c), panel = mat(0xe6d58a);
  rod([-.31, 0, 1.053], [.31, 0, 1.053], .026, alu);
  for (const x of [-1, 1]) { box(.05, .989, .004, alu, x * .603, 0, .002); box(.004, .94, .05, alu, x * .625, 0, .027);
    for (const y of [-1, 1]) { rod([x * .322, y * .012, 1.045], [x * .592, y * .468, .012], .026, alu); box(.05, .035, .05, dark, x * .603, y * .48, .025); } }
  for (const y of [-1, 1]) { const p = box(.765, .003, .165, panel, 0, y * .073, .94); p.rotation.x = y * .42; }
  const outline = [[-.2286, -.048], [.2286, -.048], [.2667, -.0099], [.2667, .1489], [.2491, .181], [.0205, .327], [-.0205, .327], [-.2491, .181], [-.2667, .1489], [-.2667, -.0099]];
  const shell = new THREE.Shape(outline.map(p => new THREE.Vector2(...p))); shell.holes.push(new THREE.Path(HOLE.map(p => new THREE.Vector2(...p))));
  const cells = { red: [], blue: [] };
  for (const [side, m] of [['red', red], ['blue', blue]]) for (const end of [-1, 1]) {
    const g = new THREE.Group(); scene.add(g); g.matrixAutoUpdate = false; cells[side].push([end, g]);
    for (const q of [.24, .5197]) add(new THREE.ExtrudeGeometry(shell, { depth: .025, bevelEnabled: false }), m, 0, 0, q, g);
    add(new THREE.ExtrudeGeometry(shell, { depth: .255, bevelEnabled: false }), glass, 0, 0, .265, g, false);
    box(.03, .03, .29, alu, 0, -.062, .12, g); box(.46, .012, .3, alu, 0, -.056, .392, g);
  }
  const setHive = (side, angle) => { const n = Math.sin(angle), k = Math.cos(angle); for (const [end, g] of cells[side]) g.matrix.makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -n, k), new THREE.Vector3(0, k * end, n * end)).setPosition(centerX(side), 0, PIVOT); };
  setHive('red', -TILT); setHive('blue', TILT);
  // 機体
  const raw = Uint8Array.from(atob(document.getElementById('mesh').textContent), c => c.charCodeAt(0)).buffer;
  const colors = { plate: [0x4b5157, .55, .5], metal: [0x969ca2, .6, .45], steel: [0xc3c8cc, .8, .35], black: [0x1d2023, .1, .7], motor: [0xd9a72c, .5, .4], print: [0xd9502f, 0, .75], rubber: [0x282b2e, 0, .95], wheel: [0x858c92, .4, .5] };
  const robot = new THREE.Group(), turret = new THREE.Group(), wheels = []; turret.position.x = CAD.turretX; robot.add(turret); scene.add(robot);
  for (const [x, y] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const w = new THREE.Group(); w.position.set(x * CAD.halfBase, y * CAD.halfTrack, CAD.wheelR); robot.add(w); wheels.push(w); }
  for (const p of meta) {
    const q = new Uint16Array(raw, p.o, p.nv * 3), pos = new Float32Array(p.nv * 3); for (let i = 0; i < pos.length; i++) pos[i] = q[i] / 65535 * p.s + p.lo[i % 3];
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(raw, p.o + Math.ceil(p.nv * 6 / 4) * 4, p.nf * 3), 1)); g.computeBoundingSphere();
    const [c, metalness, roughness] = colors[p.c];
    add(g, mat(c, { metalness, roughness, flatShading: true, side: THREE.DoubleSide }), 0, 0, 0, p.g === 'chassis' ? robot : p.g === 'turret' ? turret : wheels[+p.g[5]], !['steel', 'metal'].includes(p.c));
  }
  const addBall = kind => { const o = add(sphere, kind === 'pollen' ? ballM : kind === 'red' ? red : blue, 0, 0, .0356); if (kind !== 'pollen') o.scale.setScalar(.0455 / .0356); return o; };
  // 狙いの線
  const line = new THREE.Mesh(new THREE.BoxGeometry(1, .006, .006), new THREE.MeshBasicMaterial({ color: 0x5fbf8a, transparent: true, opacity: .75 })); line.position.set(0, 0, .36); turret.add(line);
  const env = new THREE.Scene(); env.background = new THREE.Color(0x9aa4ad); const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(env).texture; scene.environmentIntensity = .45;
  return { THREE, renderer, scene, camera, robot, turret, wheels, setHive, line, sun, addBall };
}
