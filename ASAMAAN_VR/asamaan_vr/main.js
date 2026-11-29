// ASAMAAN VR : scène WebXR pour casques Meta Quest (navigateur du casque) et ordinateur.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { VRButton } from "three/addons/webxr/VRButton.js";
import { DEMO_OBJECTS, DEMO_CONJUNCTIONS, RISK } from "./data.js";

// ------------------------------------------------------------------ réglages
const EARTH_KM = 6371;
const GLOBE_R = 0.6;              // rayon du globe en mode orbital (m)
const ALT_EXAG = 3.0;             // exagération des altitudes pour qu'on les voie
const GLOBE_POS = new THREE.Vector3(0, 1.25, -1.7);
const ORBIT_SECONDS = 45;         // durée d'une orbite à 550 km dans la maquette
const SUN_DIR = new THREE.Vector3(1, 0.35, 0.6).normalize();
const params = new URLSearchParams(location.search);

// ------------------------------------------------------------------ rendu
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType("local-floor");
renderer.xr.setFoveation(1);
document.body.appendChild(renderer.domElement);
document.body.appendChild(VRButton.createButton(renderer, { optionalFeatures: ["local-floor", "bounded-floor"] }));

const scene = new THREE.Scene();
scene.background = new THREE.Color("#03050a");
const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.05, 40000);
const rig = new THREE.Group();            // on déplace le « joueur » en déplaçant ce groupe
rig.add(camera);
scene.add(rig);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

// ------------------------------------------------------------------ lumières
const sun = new THREE.DirectionalLight("#fff6e8", 3.2);
sun.position.copy(SUN_DIR).multiplyScalar(100);
scene.add(sun, sun.target);
scene.add(new THREE.AmbientLight("#2a3550", 0.55));
const earthshine = new THREE.DirectionalLight("#5d8fd6", 0.6); // lumière renvoyée par la Terre (mode proximité)
scene.add(earthshine);

// ------------------------------------------------------------------ environnement (reflets des métaux)
{
  const envScene = new THREE.Scene();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { sunDir: { value: SUN_DIR } },
    vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 sunDir; varying vec3 vD;
      void main(){
        float earth = smoothstep(0.1, -0.5, vD.y);              // la Terre éclairée en dessous
        vec3 c = mix(vec3(0.02,0.025,0.04), vec3(0.18,0.32,0.55), earth);
        c += vec3(6.0,5.6,5.0) * pow(max(dot(vD, sunDir), 0.0), 400.0);   // disque solaire
        gl_FragColor = vec4(c, 1.0);
      }` }));
  envScene.add(sky);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(envScene, 0.02).texture;
}

// ------------------------------------------------------------------ étoiles
function makeStars(n, radius) {
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const v = new THREE.Vector3().randomDirection().multiplyScalar(radius);
    pos.set([v.x, v.y, v.z], i * 3);
    c.setHSL(0.58 + Math.random() * 0.1, 0.4, 0.55 + Math.random() * 0.45);
    col.set([c.r, c.g, c.b], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const m = new THREE.PointsMaterial({ size: 2, sizeAttenuation: false, vertexColors: true, depthWrite: false });
  const p = new THREE.Points(g, m);
  p.frustumCulled = false;
  return p;
}
const stars = makeStars(4000, 20000);
scene.add(stars);

// ------------------------------------------------------------------ Terre (shaders jour / nuit, nuages, atmosphère)
const texLoader = new THREE.TextureLoader();
function tex(url) {
  const t = texLoader.load(url);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const dayMap = tex("assets/earth_day.jpg"), nightMap = tex("assets/earth_night.jpg"), cloudMap = tex("assets/earth_clouds.jpg");

function makeEarth(radius, segments = 96) {
  const g = new THREE.Group();
  const surface = new THREE.Mesh(
    new THREE.SphereGeometry(radius, segments, segments / 2),
    new THREE.ShaderMaterial({
      uniforms: { dayMap: { value: dayMap }, nightMap: { value: nightMap }, sunDir: { value: SUN_DIR } },
      vertexShader: `varying vec2 vUv; varying vec3 vN;
        void main(){ vUv=uv; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.0); }`,
      fragmentShader: `uniform sampler2D dayMap; uniform sampler2D nightMap; uniform vec3 sunDir; varying vec2 vUv; varying vec3 vN;
        void main(){
          float d = dot(normalize(vN), sunDir);
          vec3 day = texture2D(dayMap, vUv).rgb * (0.08 + 1.1*max(d,0.0));
          vec3 night = texture2D(nightMap, vUv).rgb * vec3(1.6,1.25,0.8) * 1.4;
          float t = smoothstep(-0.12, 0.18, d);
          gl_FragColor = vec4(mix(night, day, t), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
  const clouds = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.006, segments, segments / 2),
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { cloudMap: { value: cloudMap }, sunDir: { value: SUN_DIR } },
      vertexShader: `varying vec2 vUv; varying vec3 vN;
        void main(){ vUv=uv; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.0); }`,
      fragmentShader: `uniform sampler2D cloudMap; uniform vec3 sunDir; varying vec2 vUv; varying vec3 vN;
        void main(){
          float a = texture2D(cloudMap, vUv).r;
          float d = dot(normalize(vN), sunDir);
          float l = 0.05 + 0.95*smoothstep(-0.1, 0.4, d);
          gl_FragColor = vec4(vec3(l), a*0.85);
          #include <colorspace_fragment>
        }`,
    }));
  const atmo = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.07, 64, 32),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { sunDir: { value: SUN_DIR } },
      vertexShader: `varying vec3 vN; varying vec3 vV;
        void main(){ vec4 w = modelMatrix*vec4(position,1.0); vN=normalize(mat3(modelMatrix)*normal); vV=normalize(cameraPosition-w.xyz); gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `uniform vec3 sunDir; varying vec3 vN; varying vec3 vV;
        void main(){
          float rim = pow(1.0 - abs(dot(vN, vV)), 2.2);
          float lit = 0.25 + 0.75*smoothstep(-0.3, 0.5, dot(-vN, sunDir));
          vec3 c = mix(vec3(0.25,0.5,1.0), vec3(0.55,0.8,1.0), lit);
          gl_FragColor = vec4(c, rim*lit*0.9);
        }`,
    }));
  g.add(surface, clouds, atmo);
  g.userData = { surface, clouds };
  return g;
}

// ------------------------------------------------------------------ étiquettes (texte dessiné sur canvas)
function labelSprite(text, color = "#F4F5F7", worldHeight = 0.045) {
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d");
  const font = "600 44px 'Open Sans', Arial, sans-serif";
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width) + 36;
  c.width = w; c.height = 72;
  ctx.font = font;
  ctx.fillStyle = "rgba(7,9,13,0.72)";
  ctx.beginPath(); ctx.roundRect(0, 0, w, 72, 18); ctx.fill();
  ctx.fillStyle = color; ctx.textBaseline = "middle"; ctx.fillText(text, 18, 38);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
  s.scale.set(worldHeight * w / 72, worldHeight, 1);
  s.renderOrder = 10;
  return s;
}

// ------------------------------------------------------------------ panneau d'information flottant
class Panel {
  constructor(width = 1.1, height = 0.62) {
    this.canvas = document.createElement("canvas");
    this.canvas.width = 1100; this.canvas.height = 620;
    this.ctx = this.canvas.getContext("2d");
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height),
      new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, side: THREE.DoubleSide }));
  }
  draw(lines) {
    const ctx = this.ctx, W = this.canvas.width, H = this.canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "rgba(7,9,13,0.86)";
    ctx.beginPath(); ctx.roundRect(0, 0, W, H, 28); ctx.fill();
    ctx.strokeStyle = "rgba(127,214,255,0.55)"; ctx.lineWidth = 4; ctx.stroke();
    let y = 64;
    for (const l of lines) {
      ctx.font = l.font || "400 34px 'Open Sans', Arial, sans-serif";
      ctx.fillStyle = l.color || "#C3CAD6";
      ctx.fillText(l.text, 40, y);
      y += l.gap || 50;
    }
    this.texture.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ données (démo ou API)
let OBJECTS = DEMO_OBJECTS.map(o => ({ ...o }));
let CONJ = DEMO_CONJUNCTIONS.map(c => ({ ...c }));
let dataSource = "Données de démonstration intégrées";

const SUP = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
function fmtPc(pc) {
  const e = Math.floor(Math.log10(pc)); const m = pc / 10 ** e;
  return `${m.toFixed(1).replace(".", ",")}·10${String(e).split("").map(ch => SUP[ch]).join("")}`;
}

// ------------------------------------------------------------------ MODE ORBITAL : maquette de la Terre et des orbites
const orbital = new THREE.Group();
orbital.position.copy(GLOBE_POS);
scene.add(orbital);
const globeSpin = new THREE.Group();           // rotation lente de la Terre seule
const smallEarth = makeEarth(GLOBE_R);
globeSpin.add(smallEarth);
orbital.add(globeSpin);

const orbitsGroup = new THREE.Group();
orbital.add(orbitsGroup);
const markers = new Map();   // id -> { mesh, label, obj }
const conjLines = [];

function orbitRadius(altKm) { return GLOBE_R * (1 + ALT_EXAG * altKm / EARTH_KM); }
function orbitPos(o, u, target = new THREE.Vector3()) {
  const r = orbitRadius(o.altitude_km), i = THREE.MathUtils.degToRad(o.inclination_deg), W = THREE.MathUtils.degToRad(o.raan_deg);
  const x = r * (Math.cos(W) * Math.cos(u) - Math.sin(W) * Math.sin(u) * Math.cos(i));
  const y = r * (Math.sin(W) * Math.cos(u) + Math.cos(W) * Math.sin(u) * Math.cos(i));
  const z = r * (Math.sin(u) * Math.sin(i));
  return target.set(x, z, -y);   // repère inertiel (Z nord) -> three.js (Y haut)
}

function buildOrbital() {
  const prevU = new Map([...markers].map(([id, m]) => [id, m.u]));   // garde la position des objets entre deux mises à jour
  orbitsGroup.clear(); markers.clear(); conjLines.length = 0;
  const risky = new Set(CONJ.filter(c => c.risk_level !== "low").flatMap(c => [c.primary_id, c.secondary_id]));
  for (const o of OBJECTS) {
    const isDeb = o.kind === "debris";
    const col = new THREE.Color(isDeb ? "#FFB27A" : "#7FD6FF");
    const pts = [];
    for (let k = 0; k <= 160; k++) pts.push(orbitPos(o, (k / 160) * Math.PI * 2));
    const ring = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: risky.has(o.id) ? 0.55 : 0.22 }));
    orbitsGroup.add(ring);
    const mesh = new THREE.Mesh(isDeb ? new THREE.IcosahedronGeometry(0.012, 0) : new THREE.SphereGeometry(0.014, 16, 12),
      new THREE.MeshBasicMaterial({ color: col }));
    mesh.userData.id = o.id;
    const label = labelSprite(o.id, isDeb ? "#FFB27A" : "#7FD6FF", 0.032);
    orbitsGroup.add(mesh, label);
    markers.set(o.id, { mesh, label, obj: o, u: prevU.get(o.id) ?? THREE.MathUtils.degToRad(o.phase_deg) });
  }
  for (const c of CONJ) {
    const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    const line = new THREE.Line(g, new THREE.LineBasicMaterial({ color: RISK[c.risk_level]?.color || "#fff", transparent: true, opacity: 0.9 }));
    orbitsGroup.add(line);
    conjLines.push({ line, c });
  }
}
buildOrbital();

// petit modèle du satellite ASAMAAN qui suit SAT-001 dans la maquette
const miniSatHolder = new THREE.Group();
orbitsGroup.parent.add(miniSatHolder);

const panelOrbital = new Panel();
panelOrbital.mesh.position.set(-1.25, 1.45, -1.35);
panelOrbital.mesh.rotation.y = 0.55;
scene.add(panelOrbital.mesh);

// ------------------------------------------------------------------ MODE PROXIMITÉ : le satellite à taille réelle
const proximity = new THREE.Group();
scene.add(proximity);
const bigEarth = makeEarth(2600, 160);
bigEarth.position.set(0, -2700, -900);
{ // tourne la Terre pour que le Sénégal (14° N, 17° O) soit sous le satellite
  const lon = THREE.MathUtils.degToRad(-17 + 180), lat = THREE.MathUtils.degToRad(14);
  const th = Math.PI / 2 - lat;
  const d = new THREE.Vector3(-Math.cos(lon) * Math.sin(th), Math.cos(th), Math.sin(lon) * Math.sin(th));
  bigEarth.quaternion.setFromUnitVectors(d, new THREE.Vector3(0.0, 0.94, 0.34).normalize());
}
proximity.add(bigEarth);
const satHolder = new THREE.Group();          // le satellite, centré à 7 m devant l'utilisateur
satHolder.position.set(0, 1.6, -7);
proximity.add(satHolder);

// débris qui passe près du satellite (illustration de CNJ-2026-001, distances réduites)
const debris = new THREE.Mesh(new THREE.DodecahedronGeometry(0.45, 0),
  new THREE.MeshStandardMaterial({ color: "#8a7f74", roughness: 0.9, metalness: 0.2, flatShading: true }));
const trailGeo = new THREE.BufferGeometry().setFromPoints(Array.from({ length: 40 }, () => new THREE.Vector3()));
const trail = new THREE.Line(trailGeo, new THREE.LineBasicMaterial({ color: "#FF5A5F", transparent: true, opacity: 0.8 }));
const debrisLabel = labelSprite("DEB-042 · passage au plus près (échelle réduite)", "#FF5A5F", 0.35);
proximity.add(debris, trail, debrisLabel);

const panelProx = new Panel(1.3, 0.73);
panelProx.mesh.position.set(-1.45, 1.0, -2.2);
panelProx.mesh.rotation.y = 0.45;
proximity.add(panelProx.mesh);

const plaqueLabel = labelSprite("ASAMAAN-Observer A · SAT-001", "#7FD6FF", 0.3);
plaqueLabel.position.set(0, 4.3, -7);
proximity.add(plaqueLabel);

// ------------------------------------------------------------------ chargement du satellite (export Blender)
const loader = new GLTFLoader();
loader.load("assets/asamaan_satellite.glb", gltf => {
  const sat = gltf.scene;
  sat.traverse(o => { if (o.isMesh) { o.material.envMapIntensity = 1.0; } });
  const box = new THREE.Box3().setFromObject(sat);
  const center = box.getCenter(new THREE.Vector3());
  sat.position.sub(center);
  const turn = new THREE.Group();        // ailes de gauche à droite plutôt que vers l'utilisateur
  turn.rotation.y = -Math.PI / 2;
  turn.add(sat);
  satHolder.add(turn);
  const mini = turn.clone();
  const size = box.getSize(new THREE.Vector3()).length();
  mini.scale.setScalar(0.09 / size);
  miniSatHolder.add(mini);
  setStatus("Satellite chargé");
}, undefined, err => setStatus("Erreur de chargement du satellite : " + err.message));

// ------------------------------------------------------------------ modes
let mode = params.get("mode") === "proximite" ? "proximite" : "orbital";
let showLabels = true;
let selected = "SAT-001";
function applyMode() {
  const orb = mode === "orbital";
  orbital.visible = orb; panelOrbital.mesh.visible = orb; miniSatHolder.visible = orb;
  proximity.visible = !orb;
  rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0);
  if (orb) {
    camera.position.set(0, 1.5, 0.6); controls.target.copy(GLOBE_POS);
    earthshine.intensity = 0;
  } else {
    camera.position.set(0, 1.6, 2.5); controls.target.set(0, 1.6, -7);
    earthshine.position.set(0, -1, 0.2); earthshine.intensity = 0.7;
  }
  controls.update();
  document.getElementById("mode").textContent = orb ? "Vue orbitale" : "Vue proximité";
  refreshPanels();
}
function toggleMode() { mode = mode === "orbital" ? "proximite" : "orbital"; applyMode(); }
window.addEventListener("keydown", e => {
  if (e.key === "m" || e.key === "M") toggleMode();
  if (e.key === "l" || e.key === "L") { showLabels = !showLabels; }
});
document.getElementById("mode").addEventListener("click", toggleMode);

function refreshPanels() {
  const sorted = [...CONJ].sort((a, b) => b.pc - a.pc);
  const lines = [
    { text: "ASAMAAN · Conjonctions surveillées", color: "#F4F5F7", font: "700 40px 'Open Sans', Arial, sans-serif", gap: 58 },
    { text: dataSource, color: "#7FD6FF", font: "400 28px 'Open Sans', Arial, sans-serif", gap: 56 },
  ];
  for (const c of sorted.slice(0, 4)) {
    const r = RISK[c.risk_level] || RISK.low;
    lines.push({ text: `${c.primary_id} / ${c.secondary_id}   ${r.label}`, color: r.color, font: "700 32px 'Open Sans', Arial, sans-serif", gap: 40 });
    const tca = c.tca_hours != null ? `TCA dans ${c.tca_hours.toFixed(1).replace(".", ",")} h · ` : "";
    lines.push({ text: `${tca}${c.miss_distance_m} m · Pc ${fmtPc(c.pc)}`, gap: 52 });
  }
  const sel = markers.get(selected)?.obj;
  if (sel) lines.push({ text: `Sélection : ${sel.id} · ${sel.name} · ${sel.altitude_km} km · ${sel.inclination_deg}°`, color: "#FFB27A", font: "600 28px 'Open Sans', Arial, sans-serif" });
  panelOrbital.draw(lines);

  const c1 = CONJ.find(c => c.primary_id === "SAT-001") || CONJ[0];
  panelProx.draw([
    { text: "ASAMAAN-Observer A · SAT-001", color: "#F4F5F7", font: "700 40px 'Open Sans', Arial, sans-serif", gap: 60 },
    { text: `Conjonction ${c1.id} avec ${c1.secondary_id}`, color: "#FF5A5F", font: "700 32px 'Open Sans', Arial, sans-serif", gap: 52 },
    { text: `Distance minimale prévue : ${c1.miss_distance_m} m` },
    { text: `Probabilité de collision : ${fmtPc(c1.pc)}` },
    { text: c1.tca_hours != null ? `Rapprochement dans ${c1.tca_hours.toFixed(1).replace(".", ",")} h` : "Rapprochement à venir", gap: 70 },
    { text: "Le passage du débris est accéléré et rapproché", color: "#8C95A5", font: "400 26px 'Open Sans', Arial, sans-serif", gap: 38 },
    { text: "pour être visible : ce n'est pas l'échelle réelle.", color: "#8C95A5", font: "400 26px 'Open Sans', Arial, sans-serif" },
  ]);
}

// ------------------------------------------------------------------ manettes (Quest)
const raycaster = new THREE.Raycaster();
const controllers = [0, 1].map(i => {
  const ctl = renderer.xr.getController(i);
  const ray = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]),
    new THREE.LineBasicMaterial({ color: "#7FD6FF", transparent: true, opacity: 0.7 }));
  ray.scale.z = 3;
  ctl.add(ray);
  ctl.userData.grab = null;
  ctl.addEventListener("selectstart", () => onSelect(ctl));
  ctl.addEventListener("squeezestart", () => startGrab(ctl));
  ctl.addEventListener("squeezeend", () => { ctl.userData.grab = null; });
  rig.add(ctl);
  return ctl;
});

const tmpMat = new THREE.Matrix4();
function onSelect(ctl) {
  if (mode !== "orbital") return;
  tmpMat.identity().extractRotation(ctl.matrixWorld);
  raycaster.ray.origin.setFromMatrixPosition(ctl.matrixWorld);
  raycaster.ray.direction.set(0, 0, -1).applyMatrix4(tmpMat);
  raycaster.params.Points = { threshold: 0.02 };
  const meshes = [...markers.values()].map(m => m.mesh);
  const hit = raycaster.intersectObjects(meshes, false)[0];
  if (hit) { selected = hit.object.userData.id; refreshPanels(); }
}
function yawOf(obj) { return new THREE.Euler().setFromQuaternion(obj.getWorldQuaternion(new THREE.Quaternion()), "YXZ").y; }
function startGrab(ctl) {
  const target = mode === "orbital" ? orbital : satHolder;
  ctl.userData.grab = { target, startYaw: yawOf(ctl), startRot: target.rotation.y };
}

let snapLatch = [false, false];
let btnLatch = {};
function handleGamepads(dt) {
  const session = renderer.xr.getSession();
  if (!session) return;
  const speed = mode === "orbital" ? 0.8 : 3.5;
  for (const src of session.inputSources) {
    const gp = src.gamepad; if (!gp) continue;
    const ax = gp.axes.length >= 4 ? [gp.axes[2], gp.axes[3]] : [gp.axes[0] || 0, gp.axes[1] || 0];
    const hand = src.handedness;
    if (hand === "left") {
      // déplacement dans la direction du regard
      if (Math.abs(ax[0]) > 0.15 || Math.abs(ax[1]) > 0.15) {
        const dir = new THREE.Vector3(); camera.getWorldDirection(dir);
        const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
        rig.position.addScaledVector(dir, -ax[1] * speed * dt).addScaledVector(right, ax[0] * speed * dt);
      }
    } else if (hand === "right") {
      // rotation par crans de 30° et montée / descente
      const i = 1;
      if (Math.abs(ax[0]) > 0.7 && !snapLatch[i]) { rig.rotation.y -= Math.sign(ax[0]) * Math.PI / 6; snapLatch[i] = true; }
      if (Math.abs(ax[0]) < 0.3) snapLatch[i] = false;
      if (Math.abs(ax[1]) > 0.2) rig.position.y -= ax[1] * speed * 0.5 * dt;
    }
    // A / X : changer de vue ; B / Y : afficher ou masquer les étiquettes
    const a = gp.buttons[4]?.pressed, b = gp.buttons[5]?.pressed;
    const key = hand;
    if (a && !btnLatch[key + "a"]) toggleMode();
    if (b && !btnLatch[key + "b"]) showLabels = !showLabels;
    btnLatch[key + "a"] = a; btnLatch[key + "b"] = b;
  }
  for (const ctl of controllers) {
    const g = ctl.userData.grab;
    if (g) g.target.rotation.y = g.startRot + (yawOf(ctl) - g.startYaw) * 1.5;
  }
}

// ------------------------------------------------------------------ mode « live » : API ASAMAAN locale
function setStatus(t) { const el = document.getElementById("status"); if (el) el.textContent = t; }
async function connectLive(api) {
  try {
    const email = params.get("email") || "operateur@asamaan.space";
    const password = params.get("password") || "asamaan-demo";
    const login = await fetch(`${api}/api/auth/login`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
    if (!login.ok) throw new Error(`connexion refusée (${login.status})`);
    const { token } = await login.json();
    const headers = { Authorization: `Bearer ${token}` };
    async function pull() {
      const [objs, conj] = await Promise.all([
        fetch(`${api}/api/satellites`, { headers }).then(r => r.json()),
        fetch(`${api}/api/conjunctions`, { headers }).then(r => r.json()),
      ]);
      OBJECTS = objs;
      CONJ = conj.map(c => ({ ...c, tca_hours: (new Date(c.tca) - Date.now()) / 3.6e6 }));
      buildOrbital(); refreshPanels();
    }
    await pull();
    dataSource = `En direct · ${api}`;
    refreshPanels();
    const ws = new WebSocket(`${api.replace(/^http/, "ws")}/ws/events?token=${encodeURIComponent(token)}`);
    let pending = null;
    ws.onmessage = () => { clearTimeout(pending); pending = setTimeout(pull, 400); };
    ws.onclose = () => { dataSource = "API déconnectée · dernières données affichées"; refreshPanels(); };
    setStatus("Connecté à l'API ASAMAAN");
  } catch (e) {
    dataSource = "API injoignable · données de démonstration";
    refreshPanels();
    setStatus("API injoignable : " + e.message);
  }
}
if (params.get("api")) connectLive(params.get("api").replace(/\/$/, ""));

// ------------------------------------------------------------------ boucle d'animation
const clock = new THREE.Clock();
const p1 = new THREE.Vector3(), p2 = new THREE.Vector3(), tmp = new THREE.Vector3();
let flyT = 0;
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;
  handleGamepads(dt);
  if (!renderer.xr.isPresenting) controls.update();

  if (mode === "orbital") {
    globeSpin.rotation.y += dt * 0.04;
    for (const m of markers.values()) {
      const r = orbitRadius(m.obj.altitude_km), r0 = orbitRadius(550);
      m.u += dt * (Math.PI * 2 / ORBIT_SECONDS) * Math.pow(r0 / r, 1.5);
      orbitPos(m.obj, m.u, m.mesh.position);
      m.label.position.copy(m.mesh.position).multiplyScalar(1.07).add(tmp.set(0, 0.03, 0));
      m.label.visible = showLabels;
      const isSel = m.obj.id === selected;
      m.mesh.scale.setScalar(isSel ? 1.8 + 0.3 * Math.sin(t * 6) : 1);
    }
    for (const { line, c } of conjLines) {
      const a = markers.get(c.primary_id), b = markers.get(c.secondary_id);
      if (!a || !b) { line.visible = false; continue; }
      line.visible = true;
      const pos = line.geometry.attributes.position;
      pos.setXYZ(0, a.mesh.position.x, a.mesh.position.y, a.mesh.position.z);
      pos.setXYZ(1, b.mesh.position.x, b.mesh.position.y, b.mesh.position.z);
      pos.needsUpdate = true;
      line.material.opacity = c.risk_level === "critical" ? 0.5 + 0.5 * Math.sin(t * 5) : 0.8;
    }
    const s1 = markers.get("SAT-001");
    if (s1) { miniSatHolder.position.copy(s1.mesh.position); miniSatHolder.rotation.y = t * 0.3; }
  } else {
    satHolder.rotation.y = Math.sin(t * 0.08) * 0.6;
    bigEarth.userData.clouds.rotation.y += dt * 0.002;
    // passage du débris toutes les 14 s
    flyT = (t % 14) / 14;
    p1.set(-60, 5, -12); p2.set(60, -1, -3);
    debris.position.lerpVectors(p1, p2, flyT);
    debris.rotation.x += dt * 1.3; debris.rotation.y += dt * 0.9;
    const tp = trail.geometry.attributes.position;
    for (let k = 0; k < 40; k++) {
      tmp.lerpVectors(p1, p2, Math.max(0, flyT - k * 0.004));
      tp.setXYZ(k, tmp.x, tmp.y, tmp.z);
    }
    tp.needsUpdate = true;
    debrisLabel.position.copy(debris.position).add(tmp.set(0, 1.4, 0));
    debrisLabel.visible = showLabels && flyT > 0.3 && flyT < 0.7;
    plaqueLabel.visible = showLabels;
  }
  renderer.render(scene, camera);
});

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

applyMode();
window.__asamaan = { toggleMode, get mode() { return mode; } };
