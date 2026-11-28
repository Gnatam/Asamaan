/**
 * Globe orbital 3D (three.js).
 * - Terre en points (masque terrestre world-atlas), éclairée côté soleil : le terminateur est visible.
 * - Orbites circulaires à partir de l'altitude, de l'inclinaison et du RAAN de chaque objet.
 * - Altitudes exagérées (×4) pour rester lisibles : vue illustrative, pas à l'échelle.
 */
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { geoEquirectangular, geoPath } from 'd3-geo';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import landTopo from 'world-atlas/land-110m.json';
import type { Conjunction, SpaceObject } from '../types';

const EARTH_RADIUS_KM = 6371;
const ALT_EXAGGERATION = 4;
const MU = 398600.4418; // km³/s²
const TIME_ACCEL = 95; // une orbite LEO en ~1 minute à l'écran
const SUN_DIR = new THREE.Vector3(1, 0.35, 0.55).normalize();

export interface Globe3DProps {
  objects: SpaceObject[];
  conjunctions: Conjunction[];
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
  autoRotate?: boolean;
  /** Zoom et rotation à la souris. */
  interactive?: boolean;
  /** Mode vitrine (pages publiques) : satellites plus gros, halo et traînée lumineuse. */
  showcase?: boolean;
  /** Distance de la caméra au centre de la Terre (rayons terrestres). */
  cameraDistance?: number;
}

// ------------------------------------------------------------------ masque terrestre (calculé une fois)
let landPoints: Float32Array | null = null;
function buildLandPoints(): Float32Array {
  if (landPoints) return landPoints;
  const W = 1024, H = 512;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const topo = landTopo as unknown as Topology<{ land: GeometryCollection }>;
  const land = feature(topo, topo.objects.land);
  const projection = geoEquirectangular().fitSize([W, H], { type: 'Sphere' });
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  geoPath(projection, ctx)(land);
  ctx.fill();
  const pixels = ctx.getImageData(0, 0, W, H).data;
  const out: number[] = [];
  const step = 1.05; // degrés
  for (let lat = -84; lat <= 84; lat += step) {
    const ring = Math.max(1, Math.round((360 / step) * Math.cos((lat * Math.PI) / 180)));
    for (let i = 0; i < ring; i++) {
      const lon = -180 + (i * 360) / ring;
      const [px, py] = projection([lon, lat])!;
      if (pixels[(Math.floor(py) * W + Math.floor(px)) * 4] > 128) out.push(...lonLatToVec(lon, lat, 1.001).toArray());
    }
  }
  landPoints = new Float32Array(out);
  return landPoints;
}

function lonLatToVec(lon: number, lat: number, r: number) {
  const la = (lat * Math.PI) / 180, lo = (lon * Math.PI) / 180;
  return new THREE.Vector3(r * Math.cos(la) * Math.sin(lo), r * Math.sin(la), r * Math.cos(la) * Math.cos(lo));
}

// ------------------------------------------------------------------ orbites
function orbitRadius(o: SpaceObject) {
  return 1 + (o.altitude_km / EARTH_RADIUS_KM) * ALT_EXAGGERATION;
}
function orbitQuaternion(o: SpaceObject) {
  const qInc = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), (o.inclination_deg * Math.PI) / 180);
  const qRaan = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (o.raan_deg * Math.PI) / 180);
  return qRaan.multiply(qInc);
}
function positionOnOrbit(o: SpaceObject, angle: number, target: THREE.Vector3) {
  const r = orbitRadius(o);
  return target.set(r * Math.cos(angle), 0, -r * Math.sin(angle)).applyQuaternion(orbitQuaternion(o));
}
function angularRate(o: SpaceObject) {
  const a = EARTH_RADIUS_KM + o.altitude_km;
  return Math.sqrt(MU / (a * a * a)) * TIME_ACCEL; // rad/s (écran)
}

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(127,214,255,0.85)');
  grad.addColorStop(1, 'rgba(127,214,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

const TRAIL_POINTS = 64;
const TRAIL_SPAN = 0.9; // radians d'orbite couverts par la traînée

function ringTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.strokeStyle = '#ff5a5f';
  g.lineWidth = 6;
  g.beginPath();
  g.arc(64, 64, 52, 0, Math.PI * 2);
  g.stroke();
  return new THREE.CanvasTexture(c);
}

const DOT_VERTEX = /* glsl */ `
  uniform vec3 uSun;
  uniform float uSize;
  varying float vLight;
  void main() {
    vec3 n = normalize((modelMatrix * vec4(position, 0.0)).xyz);
    vLight = dot(n, uSun);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = uSize * (5.2 / -mv.z);
    gl_Position = projectionMatrix * mv;
  }`;
const DOT_FRAGMENT = /* glsl */ `
  varying float vLight;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    if (dot(c, c) > 0.25) discard;
    float day = smoothstep(-0.15, 0.35, vLight);
    vec3 night = vec3(0.16, 0.27, 0.48);
    vec3 dayc = vec3(0.62, 0.85, 1.0);
    vec3 dusk = vec3(1.0, 0.70, 0.48);
    float edge = 1.0 - abs(vLight - 0.05) * 5.0;
    vec3 col = mix(night, dayc, day) + dusk * max(edge, 0.0) * 0.55;
    gl_FragColor = vec4(col, 0.55 + day * 0.4);
  }`;
const ATMO_VERTEX = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vWorldNormal;
  void main() {
    vNormal = normalize(normalMatrix * normal);
    vWorldNormal = normalize((modelMatrix * vec4(normal, 0.0)).xyz);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
const ATMO_FRAGMENT = /* glsl */ `
  uniform vec3 uSun;
  varying vec3 vNormal;
  varying vec3 vWorldNormal;
  void main() {
    float rim = pow(0.72 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 2.6);
    float sun = smoothstep(-0.3, 0.6, dot(vWorldNormal, uSun));
    vec3 col = mix(vec3(0.18, 0.45, 0.85), vec3(0.55, 0.85, 1.0), sun);
    col = mix(col, vec3(1.0, 0.7, 0.48), smoothstep(0.25, 0.0, abs(dot(vWorldNormal, uSun) - 0.05)) * 0.6);
    gl_FragColor = vec4(col, 1.0) * rim * (0.35 + sun);
  }`;

export default function Globe3D({ objects, conjunctions, selectedId = null, onSelect, autoRotate = true, interactive = true, showcase = false, cameraDistance = 4.5 }: Globe3DProps) {
  const host = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const selectedRef = useRef(selectedId);
  const onSelectRef = useRef(onSelect);
  const [failed, setFailed] = useState(false);
  selectedRef.current = selectedId;
  onSelectRef.current = onSelect;

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch {
      setFailed(true);
      return;
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    camera.position.set(0.75, 1.05, 4.38).normalize().multiplyScalar(cameraDistance);

    // Terre : sphère sombre + points de terres émergées éclairés côté soleil.
    const earth = new THREE.Group();
    earth.rotation.y = (17 * Math.PI) / 180; // Afrique de l'Ouest face caméra
    scene.add(earth);
    earth.add(new THREE.Mesh(new THREE.SphereGeometry(0.995, 72, 72), new THREE.MeshBasicMaterial({ color: '#081230' })));
    const dotGeo = new THREE.BufferGeometry();
    dotGeo.setAttribute('position', new THREE.BufferAttribute(buildLandPoints(), 3));
    const dotMat = new THREE.ShaderMaterial({ uniforms: { uSun: { value: SUN_DIR }, uSize: { value: 2.3 * Math.min(window.devicePixelRatio, 2) } }, vertexShader: DOT_VERTEX, fragmentShader: DOT_FRAGMENT, transparent: true, depthWrite: false });
    earth.add(new THREE.Points(dotGeo, dotMat));
    const atmo = new THREE.Mesh(
      new THREE.SphereGeometry(1.12, 64, 64),
      new THREE.ShaderMaterial({ uniforms: { uSun: { value: SUN_DIR } }, vertexShader: ATMO_VERTEX, fragmentShader: ATMO_FRAGMENT, side: THREE.BackSide, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }),
    );
    scene.add(atmo);

    // Orbites et objets
    const involved = new Map<string, Conjunction['risk_level']>();
    for (const c of conjunctions) {
      if (c.status === 'mitigated') continue;
      for (const id of [c.primary_id, c.secondary_id]) if (!involved.has(id) || c.risk_level === 'critical') involved.set(id, c.risk_level);
    }
    const orbitGroup = new THREE.Group();
    scene.add(orbitGroup);
    const bodies: { obj: SpaceObject; mesh: THREE.Mesh; line: THREE.LineLoop; rate: number; trail?: THREE.Line }[] = [];
    const glow = showcase ? glowTexture() : null;
    for (const o of objects) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i < 160; i++) pts.push(positionOnOrbit(o, (i / 160) * Math.PI * 2, new THREE.Vector3()));
      const color = o.kind === 'debris' ? '#ff8a8d' : '#7fd6ff';
      const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.16 }));
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(o.kind === 'debris' ? 0.016 : 0.021, 12, 12), new THREE.MeshBasicMaterial({ color }));
      mesh.userData.id = o.id;
      orbitGroup.add(line, mesh);
      let trail: THREE.Line | undefined;
      if (glow) {
        mesh.scale.setScalar(1.6);
        const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
        halo.scale.setScalar(0.11);
        mesh.add(halo);
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL_POINTS * 3), 3));
        const colors = new Float32Array(TRAIL_POINTS * 3);
        const base = new THREE.Color(color);
        for (let k = 0; k < TRAIL_POINTS; k++) {
          const f = (1 - k / TRAIL_POINTS) ** 1.6;
          colors.set([base.r * f, base.g * f, base.b * f], k * 3);
        }
        geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        trail = new THREE.Line(geo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
        orbitGroup.add(trail);
      }
      bodies.push({ obj: o, mesh, line, rate: angularRate(o), trail });
    }

    // Marqueur pulsant sur l'objet primaire de la conjonction la plus critique.
    const critical = conjunctions.filter((c) => c.status !== 'mitigated').sort((a, b) => b.pc - a.pc)[0];
    const pulse = new THREE.Sprite(new THREE.SpriteMaterial({ map: ringTexture(), transparent: true, depthWrite: false }));
    pulse.visible = Boolean(critical && critical.risk_level !== 'low');
    scene.add(pulse);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.enablePan = false;
    controls.enableZoom = interactive;
    controls.enableRotate = interactive;
    controls.minDistance = 2.6;
    controls.maxDistance = 9;
    controls.autoRotate = autoRotate && !reduced;
    controls.autoRotateSpeed = 0.35;

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const pick = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.set(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      raycaster.params.Points = { threshold: 0.05 };
      const hit = raycaster.intersectObjects(bodies.map((b) => b.mesh), false)[0];
      return hit ? (hit.object.userData.id as string) : null;
    };
    let downAt = 0;
    const onDown = () => { downAt = performance.now(); };
    const onUp = (ev: PointerEvent) => { if (performance.now() - downAt < 250) onSelectRef.current?.(pick(ev)); };
    const onMove = (ev: PointerEvent) => { renderer.domElement.style.cursor = pick(ev) ? 'pointer' : interactive ? 'grab' : 'default'; };
    if (onSelect) {
      renderer.domElement.addEventListener('pointerdown', onDown);
      renderer.domElement.addEventListener('pointerup', onUp);
      renderer.domElement.addEventListener('pointermove', onMove);
    }

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = el;
      renderer.setSize(w, h, false);
      camera.aspect = w / Math.max(h, 1);
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();

    const start = performance.now();
    const elapsed = () => (performance.now() - start) / 1000;
    const tmp = new THREE.Vector3();
    const screen = new THREE.Vector3();
    let frame = 0;
    const render = () => {
      const t = reduced ? 0 : elapsed();
      const sel = selectedRef.current;
      for (const b of bodies) {
        const angle = (b.obj.phase_deg * Math.PI) / 180 + t * b.rate;
        positionOnOrbit(b.obj, angle, b.mesh.position);
        const isSel = sel === b.obj.id;
        const risk = involved.get(b.obj.id);
        (b.line.material as THREE.LineBasicMaterial).opacity = showcase
          ? 0.14
          : isSel ? 0.85 : risk === 'critical' ? 0.5 : risk === 'high' ? 0.3 : sel ? 0.08 : 0.16;
        if (!showcase) b.mesh.scale.setScalar(isSel ? 1.8 : 1);
        if (b.trail) {
          const attr = b.trail.geometry.getAttribute('position') as THREE.BufferAttribute;
          for (let k = 0; k < TRAIL_POINTS; k++) {
            positionOnOrbit(b.obj, angle - (k / TRAIL_POINTS) * TRAIL_SPAN, tmp);
            attr.setXYZ(k, tmp.x, tmp.y, tmp.z);
          }
          attr.needsUpdate = true;
        }
      }
      if (critical && pulse.visible) {
        const body = bodies.find((b) => b.obj.id === critical.primary_id);
        if (body) {
          pulse.position.copy(body.mesh.position);
          const k = (elapsed() % 1.6) / 1.6;
          pulse.scale.setScalar(0.08 + k * 0.22);
          pulse.material.opacity = 1 - k;
        }
      }
      // Étiquette DOM sur l'objet sélectionné
      const label = labelRef.current;
      const selBody = bodies.find((b) => b.obj.id === sel);
      if (label) {
        if (selBody) {
          screen.copy(selBody.mesh.position).project(camera);
          // Masqué si la Terre (rayon 1) se trouve entre la caméra et l'objet.
          const d = tmp.copy(selBody.mesh.position).sub(camera.position);
          const k = -camera.position.dot(d) / d.lengthSq();
          const behind = k > 0 && k < 1 && camera.position.clone().addScaledVector(d, k).length() < 1;
          label.style.opacity = screen.z < 1 && !behind ? '1' : '0';
          label.style.transform = `translate(${((screen.x + 1) / 2) * el.clientWidth}px, ${((1 - screen.y) / 2) * el.clientHeight}px)`;
          label.textContent = `${selBody.obj.id}  ${Math.round(selBody.obj.altitude_km)} km`;
        } else label.style.opacity = '0';
      }
      controls.update();
      renderer.render(scene, camera);
      frame = requestAnimationFrame(render);
    };
    render();

    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointerup', onUp);
      renderer.domElement.removeEventListener('pointermove', onMove);
      scene.traverse((node) => {
        const mesh = node as THREE.Mesh;
        mesh.geometry?.dispose();
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
        (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((m) => m.dispose());
      });
      renderer.dispose();
      renderer.domElement.remove();
    };
    // On reconstruit la scène uniquement si les données changent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [objects, conjunctions, autoRotate, interactive, showcase, cameraDistance]);

  if (failed) {
    return <div className="globe-fallback">La vue 3D nécessite WebGL, qui n’est pas disponible dans ce navigateur.</div>;
  }
  return (
    <div className="globe-host" ref={host}>
      <div className="globe-label mono" ref={labelRef} aria-hidden="true" />
    </div>
  );
}
