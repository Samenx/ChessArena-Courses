import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/*
 * Floating 3D chess pieces for the home hero (WebGL, transparent background).
 * Pieces are turned on a lathe from Staunton-like profiles; the knight is a carved, bevelled
 * extrusion. Ivory and ebony use physical materials lit by a studio environment plus a warm key
 * and a cool rim light. Distant pawns are instanced. The scene pauses off-screen and in hidden
 * tabs, follows the cursor gently, and renders a single still frame when motion is off.
 * This module is loaded lazily, so three.js never weighs on other pages.
 */

const V = (x, y) => new THREE.Vector2(x, y);
const SEG = 56;

// shared base: foot, plinth and collar (radius, height), in units where a king is ~2.0 tall
const BASE = [V(0, 0), V(0.42, 0), V(0.44, 0.04), V(0.43, 0.09), V(0.38, 0.12), V(0.36, 0.16), V(0.39, 0.19), V(0.37, 0.23), V(0.3, 0.26)];

const PROFILES = {
  p: [...BASE.slice(0, 7), V(0.3, 0.22), V(0.2, 0.3), V(0.15, 0.5), V(0.13, 0.62), V(0.22, 0.65), V(0.22, 0.68), V(0.12, 0.71), V(0.17, 0.76), V(0.2, 0.84), V(0.19, 0.93), V(0.14, 1.0), V(0.07, 1.03), V(0, 1.04)],
  r: [...BASE, V(0.26, 0.4), V(0.23, 0.8), V(0.25, 1.0), V(0.32, 1.04), V(0.32, 1.1), V(0.27, 1.12), V(0.27, 1.32), V(0.2, 1.32), V(0.2, 1.26), V(0, 1.26)],
  b: [...BASE, V(0.22, 0.45), V(0.15, 0.95), V(0.27, 1.0), V(0.27, 1.04), V(0.16, 1.07), V(0.21, 1.15), V(0.25, 1.3), V(0.23, 1.45), V(0.16, 1.58), V(0.08, 1.66), V(0.1, 1.7), V(0.06, 1.76), V(0, 1.77)],
  q: [...BASE, V(0.26, 0.45), V(0.15, 1.1), V(0.28, 1.17), V(0.28, 1.21), V(0.16, 1.25), V(0.2, 1.32), V(0.3, 1.55), V(0.27, 1.6), V(0.18, 1.6), V(0.14, 1.66), V(0.09, 1.7), V(0, 1.7)],
  k: [...BASE, V(0.27, 0.45), V(0.16, 1.15), V(0.3, 1.22), V(0.3, 1.26), V(0.17, 1.3), V(0.21, 1.38), V(0.3, 1.62), V(0.29, 1.67), V(0.12, 1.7), V(0.06, 1.72), V(0.05, 1.77), V(0.1, 1.795), V(0.1, 1.815), V(0.05, 1.835), V(0.08, 1.87), V(0.105, 1.92), V(0.1, 1.97), V(0.075, 2.01), V(0.04, 2.035), V(0, 2.045)],
};

function lathe(profile) {
  const g = new THREE.LatheGeometry(profile, SEG);
  return g.toNonIndexed ? g : g;
}

function box(w, h, d, x, y, z) { const g = new THREE.BoxGeometry(w, h, d, 2, 2, 2); g.translate(x, y, z); return g.toNonIndexed(); }
function ball(r, x, y, z) { const g = new THREE.SphereGeometry(r, 24, 16); g.translate(x, y, z); return g.toNonIndexed(); }

function knight() {
  const base = lathe([...BASE, V(0.26, 0.3), V(0, 0.3)]).toNonIndexed();
  const s = new THREE.Shape();
  // horse head in profile (x forward, y up), drawn as one outline
  s.moveTo(-0.28, 0.28);
  s.bezierCurveTo(-0.36, 0.5, -0.24, 0.62, -0.3, 0.82);           // back of the neck
  s.bezierCurveTo(-0.36, 1.02, -0.22, 1.3, -0.05, 1.38);          // mane up to behind the ears
  s.lineTo(0.0, 1.56); s.lineTo(0.1, 1.39);                        // ear
  s.bezierCurveTo(0.3, 1.33, 0.52, 1.12, 0.62, 0.93);             // forehead down to the nose
  s.bezierCurveTo(0.67, 0.84, 0.61, 0.75, 0.5, 0.75);             // muzzle
  s.bezierCurveTo(0.38, 0.75, 0.3, 0.82, 0.2, 0.8);               // jaw
  s.bezierCurveTo(0.12, 0.78, 0.2, 0.55, 0.26, 0.44);             // throat
  s.lineTo(0.3, 0.28);
  s.lineTo(-0.28, 0.28);
  const head = new THREE.ExtrudeGeometry(s, { depth: 0.26, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.05, bevelSegments: 5, curveSegments: 28 });
  head.translate(0, 0, -0.13);
  return mergeGeometries([base, head.toNonIndexed()]);
}

function buildGeometries() {
  const k = lathe(PROFILES.k); // crown with a rounded finial on top
  const crown = [];
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; crown.push(ball(0.045, Math.cos(a) * 0.27, 1.6, Math.sin(a) * 0.27)); }
  const q = mergeGeometries([lathe(PROFILES.q).toNonIndexed(), ball(0.075, 0, 1.76, 0), ...crown]);
  const merlons = [];
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; const m = box(0.13, 0.12, 0.1, Math.cos(a) * 0.24, 1.37, Math.sin(a) * 0.24); merlons.push(m.rotateY ? m : m); }
  const r = mergeGeometries([lathe(PROFILES.r).toNonIndexed(), ...merlons]);
  const geos = { k, q, r, b: lathe(PROFILES.b), p: lathe(PROFILES.p), n: knight() };
  for (const g of Object.values(geos)) g.translate(0, -0.85, 0);
  return geos;
}

// [type, colour, x, y, z, scale, spins] — large foreground pieces and smaller ones further back
/*
 * Layout for a wide hero (aspect ~1.9). x is mirrored for right-to-left pages and compressed on
 * narrow screens. Big pieces sit on the open side and run off the edges; the text side only gets
 * small, distant pieces. [type, material, x, y, z, scale, facing (radians) or null]
 */
const PIECES = [
  ['k', 'ivory', 2.5, -0.55, 1.7, 1.2, null],
  ['n', 'graphite', 4.55, 0.85, 0.6, 1.15, 2.75],
  ['q', 'graphite', 0.95, 1.7, -1.6, 0.95, null],
  ['r', 'ivory', 5.85, -2.15, 0.9, 1.05, null],
  ['b', 'brass', 3.55, 2.75, -2.6, 0.72, null],
  ['p', 'ivory', 0.35, -2.55, 0.6, 0.85, null],
  ['b', 'ivory', -4.7, 2.7, -3.6, 0.66, null],
  ['p', 'graphite', -5.9, -2.45, -0.8, 0.82, null],
  ['n', 'ivory', -2.2, 3.1, -6.2, 0.62, 0.4],
];
const PAWNS = [
  ['graphite', -7.6, 3.3, -8.5], ['ivory', -3.6, -2.9, -6.5], ['graphite', 1.9, 3.4, -8], ['ivory', 6.8, 2.2, -7.5],
  ['graphite', 7.6, -0.6, -9.5], ['ivory', 7.2, 0.3, -11], ['graphite', 4.6, -3.2, -6.8],
];

const hasWebGL = () => {
  try { const c = document.createElement('canvas'); return Boolean(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
};

/** Darken a material toward its silhouette so pieces keep a defined edge on light backgrounds. */
function edgeShade(material, amount) {
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>
      float edge = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 2.4);
      gl_FragColor.rgb *= mix(1.0, ${amount.toFixed(2)}, edge);`);
  };
  return material;
}

const cssColor = name => {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  try { return new THREE.Color(v || '#f4f1ea'); } catch { return new THREE.Color('#f4f1ea'); }
};

export default function HeroScene({ animate = true, rtl = false, onReady, onFail }) {
  const host = useRef(null);

  useEffect(() => {
    const el = host.current;
    if (!el || !hasWebGL()) { onFail?.(); return undefined; }
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || !animate;
    const small = window.matchMedia?.('(max-width: 860px)').matches;

    let renderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' }); }
    catch { onFail?.(); return undefined; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.85;
    renderer.shadowMap.enabled = !small;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    // distant pieces sink into the page background (light or dark), never into a glow
    scene.fog = new THREE.Fog(cssColor('--bg'), 13, 26);
    const themeWatch = new MutationObserver(() => { scene.fog.color = cssColor('--bg'); if (!running) renderer.render(scene, camera); });
    themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

    const pmrem = new THREE.PMREMGenerator(renderer);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    scene.environmentIntensity = 0.7;

    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 80);
    camera.position.set(0, 0, 10.5);

    scene.add(new THREE.HemisphereLight(0xfff2dc, 0x2a2620, 0.35));
    const key = new THREE.DirectionalLight(0xffe6c2, 2.8);
    key.position.set(-5, 6, 7);
    key.castShadow = !small;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.radius = 8;
    key.shadow.bias = -0.0004;
    Object.assign(key.shadow.camera, { left: -9, right: 9, top: 6, bottom: -6, near: 1, far: 34 });
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xb8d9c8, 1.4);
    rim.position.set(6, 3, -6);
    scene.add(rim);
    const fill = new THREE.DirectionalLight(0xffffff, 0.35);
    fill.position.set(2, -4, 6);
    scene.add(fill);

    const materials = {
      ivory: edgeShade(new THREE.MeshPhysicalMaterial({ color: 0xdcc8a2, roughness: 0.48, clearcoat: 0.45, clearcoatRoughness: 0.4, sheen: 0.2, sheenColor: new THREE.Color(0xfff1d6) }), 0.62),
      graphite: edgeShade(new THREE.MeshPhysicalMaterial({ color: 0x2b2c30, metalness: 0.55, roughness: 0.34, clearcoat: 0.7, clearcoatRoughness: 0.25 }), 0.8),
      brass: edgeShade(new THREE.MeshPhysicalMaterial({ color: 0xb08440, metalness: 1, roughness: 0.3, clearcoat: 0.3 }), 0.75),
    };

    const geos = buildGeometries();
    const group = new THREE.Group();
    scene.add(group);
    const rand = (i, k) => { const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
    const flip = rtl ? -1 : 1;
    let spread = 1;

    // every piece gets its own slow path: different speeds, directions and phases
    const motion = i => ({
      ax: 0.12 + rand(i, 11) * 0.2, ay: 0.14 + rand(i, 12) * 0.18,
      fx: 0.07 + rand(i, 13) * 0.11, fy: 0.11 + rand(i, 14) * 0.14,
      px: rand(i, 15) * 6.28, py: rand(i, 16) * 6.28,
      spin: (rand(i, 17) < 0.5 ? -1 : 1) * (0.04 + rand(i, 18) * 0.12),
      wobble: 0.04 + rand(i, 19) * 0.06, fw: 0.09 + rand(i, 20) * 0.1,
    });

    const movers = PIECES.map(([type, matName, x, y, z, s, facing], i) => {
      const mesh = new THREE.Mesh(geos[type], materials[matName]);
      mesh.scale.setScalar(s);
      const tilt = { x: (rand(i, 1) - 0.5) * 0.4, z: (rand(i, 3) - 0.5) * 0.35 };
      mesh.rotation.set(tilt.x, facing != null ? facing * flip : rand(i, 2) * Math.PI * 2, tilt.z);
      mesh.castShadow = mesh.receiveShadow = !small;
      group.add(mesh);
      return { obj: mesh, x, y, z, tilt, spinning: type !== 'n', ...motion(i) };
    });

    const dummy = new THREE.Object3D();
    const pawnSets = ['ivory', 'graphite'].map((matName, set) => {
      const list = PAWNS.filter(p => p[0] === matName);
      const inst = new THREE.InstancedMesh(geos.p, materials[matName], list.length);
      group.add(inst);
      return { inst, list: list.map(([, x, y, z], i) => ({ x, y, z, rot: rand(i + 30 * set, 8) * 6.28, tilt: (rand(i + 30 * set, 9) - 0.5) * 0.6, s: 0.6 + rand(i + 30 * set, 10) * 0.25, ...motion(i + 50 + 20 * set) })) };
    });

    const place = t => {
      for (const m of movers) {
        m.obj.position.set((m.x * spread + Math.sin(t * m.fx + m.px) * m.ax) * flip, m.y + Math.sin(t * m.fy + m.py) * m.ay, m.z);
        if (m.spinning) m.obj.rotation.y = m.obj.rotation.y + m.spin * 0.016;
        m.obj.rotation.x = m.tilt.x + Math.sin(t * m.fw + m.px) * m.wobble;
        m.obj.rotation.z = m.tilt.z + Math.cos(t * m.fw + m.py) * m.wobble;
      }
      for (const { inst, list } of pawnSets) {
        list.forEach((p, i) => {
          dummy.position.set((p.x * spread + Math.sin(t * p.fx + p.px) * p.ax) * flip, p.y + Math.sin(t * p.fy + p.py) * p.ay, p.z);
          dummy.rotation.set(p.tilt, p.rot + t * p.spin, p.tilt * 0.5);
          dummy.scale.setScalar(p.s);
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
        });
        inst.instanceMatrix.needsUpdate = true;
      }
    };

    const resize = () => {
      const w = el.clientWidth || 1, h = el.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      spread = Math.min(1, Math.max(0.42, camera.aspect / 1.9)); // keep the layout inside narrow frames
      camera.position.z = camera.aspect < 1.5 ? 10.5 * Math.pow(1.5 / camera.aspect, 0.75) : 10.5; // step back on narrow frames so pieces stay whole
      camera.updateProjectionMatrix();
      if (!running) { place(clock.getElapsedTime()); renderer.render(scene, camera); }
    };
    const clock = new THREE.Clock();
    let raf = 0, running = false, visible = true;
    const ro = new ResizeObserver(resize);
    ro.observe(el);

    // parallax: the camera eases toward the cursor, so near pieces shift more than far ones
    const target = { x: 0, y: 0 };
    const onPointer = e => { target.x = (e.clientX / window.innerWidth - 0.5) * 2; target.y = (e.clientY / window.innerHeight - 0.5) * 2; };
    if (!reduce) window.addEventListener('pointermove', onPointer, { passive: true });

    const frame = () => {
      place(clock.getElapsedTime());
      camera.position.x += ((target.x * 0.6) - camera.position.x) * 0.035;
      camera.position.y += ((-target.y * 0.35) - camera.position.y) * 0.035;
      camera.lookAt(0, 0, 0);
      renderer.render(scene, camera);
      if (running) raf = requestAnimationFrame(frame);
    };
    const start = () => { if (running || reduce) return; running = true; clock.start(); raf = requestAnimationFrame(frame); };
    const stop = () => { running = false; cancelAnimationFrame(raf); };

    resize();
    place(0);
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
    onReady?.();
    if (!reduce) start();

    const io = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible && !document.hidden) start(); else stop(); }, { threshold: 0.05 });
    io.observe(el);
    const onVisibility = () => { if (document.hidden) stop(); else if (visible) start(); };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      stop();
      io.disconnect(); ro.disconnect(); themeWatch.disconnect();
      window.removeEventListener('pointermove', onPointer);
      document.removeEventListener('visibilitychange', onVisibility);
      for (const g of Object.values(geos)) g.dispose();
      for (const m of Object.values(materials)) m.dispose();
      env.dispose(); pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [animate, rtl]);

  return <div className="hero-scene-canvas" ref={host} aria-hidden="true" />;
}
