// The hall in 3D: the six agents at one long table in a vaulted Romanesque room you can look around.
// Built with three.js, fetched only when the hall first comes into view. The page script draws the flat SVG hall first; this takes over once its first
// frame is ready, and leaves the SVG in place if WebGL or the library is unavailable. The figures are
// the portrait drawings painted onto planes, like a paper theatre: the body, the head (which turns on
// the neck), and hair that falls behind the shoulders. Every movement eases toward a target each
// frame, so nothing jumps when the pointer moves quickly from one agent to the next.
let THREE, POST = null;   // three.js and its post-processing passes, from the page's import map (jsDelivr, r160)
const PASSES = ["EffectComposer", "RenderPass", "UnrealBloomPass", "ShaderPass", "OutputPass"];
let RoomEnvironment = null;   // a soft studio environment, so the busts have gentle reflections and fill
let MERGE = null;   // BufferGeometryUtils.mergeGeometries: the hall's still things are drawn as a few meshes (bake)
async function load() {
  THREE = await import("three");
  try { MERGE = (await import("three/addons/utils/BufferGeometryUtils.js")).mergeGeometries; } catch (e) { MERGE = null; }
  try {   // the glow and the film grade are a finish; the hall works without them
    const mods = await Promise.all(PASSES.map(n => import(`three/addons/postprocessing/${n}.js`)));
    POST = Object.fromEntries(PASSES.map((n, i) => [n, mods[i][n]]));
  } catch (e) { POST = null; }
  try { RoomEnvironment = (await import("three/addons/environments/RoomEnvironment.js")).RoomEnvironment; } catch (e) { RoomEnvironment = null; }
}

const H = window.femswarmHall;
const art = document.getElementById("hall-art");
const canWebGL = () => { try { return !!document.createElement("canvas").getContext("webgl2"); } catch (e) { return false; } };
if (H && art && canWebGL()) {
  // build when the hall first comes into view (the page may open on an edition instead)
  const io = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    io.disconnect();
    // the page waits for the 3D hall rather than showing the flat drawing (html.gl); if it cannot start, or has not
    // drawn in 25 s, the drawing comes back, and a late 3D hall still fades in over it
    const fallBack = () => document.documentElement.classList.remove("gl");
    const late = setTimeout(() => { if (!art.querySelector("canvas.ready")) fallBack(); }, 25000);
    const go = () => load().then(build).catch(err => { clearTimeout(late); fallBack(); console.warn("femswarm hall:", err); });
    if (window.requestIdleCallback) requestIdleCallback(go, { timeout: 1200 }); else setTimeout(go, 200);   // after the page settles, but never later than a second
  });
  io.observe(art);
}

const WALK = !!(art && art.closest(".walk"));   // on the home page the hall is walked by scrolling (site_html.walk)
let PLACE = (art && art.dataset.place) || "";
const EXPLORE = () => document.documentElement.classList.contains("explore");   // the home page as a hall to explore (no scrolling)   // changes in place when the page swaps to another place (H.goPlace)   // every other page is a place in the hall: "agent:<key>", "wells", "door", "arrive"
const ORDER = ["trota", "gilbreth", "elion", "lamarr", "walker", "wells"];   // left to right at the table
const SEAT = { trota: -3.05, gilbreth: -2.0, elion: -0.95, lamarr: 0.95, walker: 2.0, wells: 3.05 };
const HALF = 3.6;                // half the table's length: short of the walls by enough for an agent to walk round its ends
const TILT = { trota: 2, gilbreth: -4, elion: 3, lamarr: 5, walker: -2, wells: -3 };   // degrees, as in the page CSS
const U = 0.006;                 // metres per unit of the 200-unit portrait canvas
const TABLE_Y = 0.78, FIG_Z = -0.92, Z0 = 12, Z1 = -19, NAVE = 5;
const TOP = TABLE_Y + 185 * U;   // world height of the portrait's top edge: the table cuts the bust at y = 185
/* Where things stand, so that nothing passes through anything else (each is checked against its neighbours):
   the low bookcases stand clear of the stone plinth along the foot of each wall (which comes 0.16 into the room),
   so their fronts are at CASE_X - 0.23. The arcade's end columns stand beside the walls, in the bay whose bookcases
   stand back toward the doorway (CASE_Z), clear of the arcade and of the next pilasters' bases. */
const CASE_X = NAVE - 0.37;      // the middle of each low bookcase, across the nave
const CASE_Z = [1.25, -3.62, -6.75, -10.75, -14.75];   // along the nave: under the windows and banners
const ARC_X = 4.5;               // the arcade's outermost columns, either side of the nave
const vaultY = x => 4 + Math.sqrt(Math.max(0, NAVE * NAVE - x * x));   // the height of the vault over a point across the nave
/* Each agent has a study behind a door in the right-hand wall, beside her banner (toward the doorway end, clear of the
   pilaster), and her page is that room: the camera walks from the hall through her door. The right-hand wall has no
   low bookcases, so the doors are clear; the editions' glazed press stands on the left-hand wall. */
const DOOR = { half: 0.45, spring: 2.1, frame: 0.1 };   // her door: 0.9 wide, its arch springing at 2.1, so 2.55 high
const DOOR_Z = Object.fromEntries(ORDER.map((k, i) => [k, 5.25 - 4 * i - 1.11]));   // along the nave; her banner is at 5.25 - 4i
const ROOM = { x0: NAVE + 0.3, x1: NAVE + 6.3, half: 2.6, wall: 3.4 };   // the study beyond the wall: 6 deep, 5.2 wide, a barrel vault over it
const SEATED = { x: NAVE + 4.4, z: -0.9 };   // where she sits in her study, facing the door (z from her door)
/* Standing, to walk to her study (Dec 2026, Adriana: she stands up and walks the reader there), an agent is STAND of
   her seated size, her hips at 0.95: lifted by LIFT, so that her gown's hem (FOOT, in her own measure) meets the floor.
   Behind the chairs runs an aisle (AISLE) between their backs and the arcade, where the sideboard used to stand. */
const STAND = 0.8, LIFT = 0.95 - 0.47 * STAND, FOOT = -LIFT / STAND, AISLE = -1.87, STAND_W = 1;   // STAND_W: standing, her bodice as wide as seated (it was slimmer before her arms)
// an arched opening along the foot of a wall outline: up one side, over the arch, down the other
const notch = (sh, u, v0 = 0, half = DOOR.half, spring = DOOR.spring) => { sh.lineTo(u - half, v0); sh.lineTo(u - half, v0 + spring); sh.absarc(u, v0 + spring, half, Math.PI, 0, true); sh.lineTo(u + half, v0); };
// a shape's uvs spread across its box, as a plane's are, so a tiled texture lies on it the same way
function boxUV(geo, u0, v0, w, h) {
  const p = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - u0) / w, (p.getY(i) - v0) / h);
  uv.needsUpdate = true;
  return geo;
}
const FACE = {                   // the three faces each agent can show, as styles for her head drawing
  rest: ".pf-open,.pf-smile,.pf-blush{opacity:0}",
  listen: ".pf-shut,.pf-smile,.pf-blush{opacity:0}",
  // happy, while the reader reads her card: a wider smile, warm cheeks, lifted brows, and eyes narrowed by the smile
  awake: ".pf-shut,.pf-rest{opacity:0}.pf-blush{opacity:.62}.pf-brow{transform:translateY(-2.6px)}"
    + ".pf-smile{transform-box:fill-box;transform-origin:center;transform:scale(1.5,1.7)}"
    + ".pf-open,.pf-look{transform-box:fill-box;transform-origin:center;transform:scaleY(.8)}",
};
// a blink while she smiles: eyes closed, the smile and the warm cheeks kept, so happiness does not flicker to neutral
FACE.happyBlink = ".pf-open,.pf-look,.pf-rest{opacity:0}.pf-blush{opacity:.62}.pf-brow{transform:translateY(-2.6px)}"
  + ".pf-smile{transform-box:fill-box;transform-origin:center;transform:scale(1.5,1.7)}";
const rad = d => d * Math.PI / 180;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));   // an angle brought into -PI..PI
const damp = (v, to, rate, dt) => to + (v - to) * Math.exp(-rate * dt);   // ease toward a target; interruptible at any point
const side = k => (SEAT[k] < 0 ? -1 : 1);

/* ---------- textures drawn in the browser ---------- */
function canvasTexture(w, h, draw, repeat) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
// plaster: fine speckle and faint horizontal striations, the same grain as the flat drawings
function plaster(g, w, h, base = [240, 235, 228]) {
  const d = g.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const row = Math.sin(y * 0.9) * 2 + Math.sin(y * 0.23) * 3;
    for (let x = 0; x < w; x++) {
      const n = (Math.random() - 0.5) * 9 + row, i = (y * w + x) * 4;
      d.data[i] = base[0] + n; d.data[i + 1] = base[1] + n; d.data[i + 2] = base[2] + n; d.data[i + 3] = 255;
    }
  }
  g.putImageData(d, 0, 0);
}
const radial = (stops, size = 128) => canvasTexture(size, size, (g, w) => {
  const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
  stops.forEach(([o, c]) => gr.addColorStop(o, c));
  g.fillStyle = gr; g.fillRect(0, 0, w, w);
});

async function raster(svg, scale, style = "") {
  const vb = svg.match(/viewBox="([^"]+)"/)[1].split(" ").map(Number);
  const w = Math.round(vb[2] * scale), h = Math.round(vb[3] * scale);
  const src = svg.replace("<svg ", `<svg width="${w}" height="${h}" `).replace(/(<svg[^>]*>)/, `$1<style>${style}</style>`);
  const img = new Image();
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(src);
  await img.decode();
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  c.getContext("2d").drawImage(img, 0, 0, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.premultiplyAlpha = true;
  t.anisotropy = 4;
  return t;
}

// a figure plane: two textures and a mix, so a face can change smoothly. Unlit, so the drawing keeps its own colours.
// Textures are premultiplied and blended as such: edges stay clean against whatever is behind, with no pale fringe.
const FIG_VS = "varying vec2 vUv; varying vec3 vN; void main() { vUv = uv; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }";
const FIG_FS = `uniform sampler2D a; uniform sampler2D b; uniform float t; varying vec2 vUv; varying vec3 vN;
void main() { vec4 c = mix(texture2D(a, vUv), texture2D(b, vUv), t); if (c.a < 0.004) discard;
  float shade = 0.74 + 0.26 * max(dot(normalize(vN), normalize(vec3(-0.45, 0.5, 0.75))), 0.0);   // the features take the head's light
  gl_FragColor = vec4(c.rgb / c.a * shade, 1.0);
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * c.a, c.a); }`;
const figMaterial = tex => new THREE.ShaderMaterial({
  uniforms: { a: { value: tex }, b: { value: tex }, t: { value: 0 } },
  vertexShader: FIG_VS, fragmentShader: FIG_FS, transparent: true, premultipliedAlpha: true, depthWrite: false,
});

/* ---------- the room ---------- */
function room(scene, T, shadows) {
  const L = Z0 - Z1, zc = (Z0 + Z1) / 2;
  const tile = (t, u, v) => { const c = t.clone(); c.repeat.set(u, v); c.needsUpdate = true; return c; };
  const stone = (c, w = 2.5, h = 2.5) => new THREE.MeshLambertMaterial({ color: c, map: tile(T.plaster, w / 2.5, h / 2.5) });
  const ashlar = (c, w, h) => new THREE.MeshLambertMaterial({ color: c, map: tile(T.ashlar, w / 4, h / 4) });   // walls of dressed stone
  const add = (geo, mat, x = 0, y = 0, z = 0, cast = false) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.receiveShadow = shadows; m.castShadow = shadows && cast;
    scene.add(m);
    return m;
  };
  const floor = add(new THREE.PlaneGeometry(NAVE * 2, L), new THREE.MeshStandardMaterial({ color: 0xEDE6DC, map: T.floor, roughness: 0.38, metalness: 0, envMapIntensity: 0.5 }), 0, 0, zc);
  floor.rotation.x = -Math.PI / 2;
  const plinthMat = new THREE.MeshLambertMaterial({ color: 0xE2D9CC });
  [-1, 1].forEach(s => {
    let geo = new THREE.PlaneGeometry(L, 4);
    if (s > 0) {   // the right-hand wall has the agents' doors in it
      const sh = new THREE.Shape(); sh.moveTo(-L / 2, -2);
      ORDER.map(k => DOOR_Z[k] - zc).sort((a, b) => a - b).forEach(u => notch(sh, u, -2));
      sh.lineTo(L / 2, -2); sh.lineTo(L / 2, 2); sh.lineTo(-L / 2, 2); sh.closePath();
      geo = boxUV(new THREE.ShapeGeometry(sh, 24), -L / 2, -2, L, 4);
    }
    const wall = add(geo, ashlar(s < 0 ? 0xF6F2EC : 0xF0EBE4, L, 4), s * NAVE, 2, zc);
    // a stone plinth along the foot of the wall, stopping at each door's frame
    const gaps = s > 0 ? ORDER.map(k => DOOR_Z[k]).sort((a, b) => a - b) : [];
    let from = Z1;
    [...gaps, Z0 + DOOR.half + DOOR.frame].forEach(dz => {
      const to = dz - DOOR.half - DOOR.frame;
      if (to > from) add(new THREE.BoxGeometry(0.16, 0.28, to - from), plinthMat, s * (NAVE - 0.08), 0.14, (from + to) / 2);
      from = dz + DOOR.half + DOOR.frame;
    });
    wall.rotation.y = -s * Math.PI / 2;
    add(new THREE.BoxGeometry(0.22, 0.14, L), new THREE.MeshLambertMaterial({ color: 0xF7F4EF }), s * (NAVE - 0.1), 4.02, zc);   // the impost moulding at the springing
  });
  // the barrel vault: half a cylinder seen from inside, coffered by its texture
  const vaultGeo = new THREE.CylinderGeometry(NAVE, NAVE, L, 72, 1, true, Math.PI / 2, Math.PI);
  vaultGeo.rotateX(Math.PI / 2);
  add(vaultGeo, new THREE.MeshLambertMaterial({ color: 0xF6F3EE, map: T.coffers, side: THREE.BackSide }), 0, 4, zc);
  // transverse arches carried down the walls as pilasters
  const rib = new THREE.Shape();
  rib.moveTo(NAVE, 0); rib.absarc(0, 0, NAVE, 0, Math.PI, false); rib.lineTo(-NAVE + 0.42, 0); rib.absarc(0, 0, NAVE - 0.42, Math.PI, 0, true); rib.closePath();
  const ribGeo = new THREE.ExtrudeGeometry(rib, { depth: 0.46, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2, curveSegments: 56 });
  const ribMat = new THREE.MeshLambertMaterial({ color: 0xFAF8F4 });
  for (let z = 7; z > Z1; z -= 4) {
    add(ribGeo, ribMat, 0, 4, z);
    [-1, 1].forEach(s => {
      add(new THREE.BoxGeometry(0.46, 4, 0.46), ribMat, s * (NAVE - 0.2), 2, z + 0.23);
      add(new THREE.BoxGeometry(0.6, 0.28, 0.6), new THREE.MeshLambertMaterial({ color: 0xEFEBE5 }), s * (NAVE - 0.24), 0.14, z + 0.23);
    });
  }
  // the back wall, with the doorway cut through it
  const wall = new THREE.Shape();
  wall.moveTo(-NAVE, 0); wall.lineTo(NAVE, 0); wall.lineTo(NAVE, 4); wall.absarc(0, 4, NAVE, 0, Math.PI, false); wall.closePath();
  const door = new THREE.Path();
  door.moveTo(-2, 0); door.lineTo(-2, 4); door.absarc(0, 4, 2, Math.PI, 0, true); door.lineTo(2, 0); door.closePath();
  wall.holes.push(door);
  add(new THREE.ShapeGeometry(wall, 48), stone(0xF3EFE9, 10, 9), 0, 0, Z1);
  const jamb = new THREE.Shape();
  jamb.moveTo(-2.32, 0); jamb.lineTo(-2.32, 4); jamb.absarc(0, 4, 2.32, Math.PI, 0, true); jamb.lineTo(2.32, 0); jamb.lineTo(2, 0); jamb.lineTo(2, 4);
  jamb.absarc(0, 4, 2, 0, Math.PI, false); jamb.lineTo(-2, 0); jamb.closePath();
  add(new THREE.ExtrudeGeometry(jamb, { depth: 0.4, bevelEnabled: false, curveSegments: 40 }), new THREE.MeshLambertMaterial({ color: 0xFAF8F4 }), 0, 0, Z1 - 0.05);
  entrance(scene, add, ashlar);
  // tall arched windows on the left wall, blind arches on the right
  const win = new THREE.Shape();
  win.moveTo(-0.5, 0); win.lineTo(-0.5, 1.5); win.absarc(0, 1.5, 0.5, Math.PI, 0, true); win.lineTo(0.5, 0); win.closePath();
  const winGeo = new THREE.ShapeGeometry(win, 24);
  const glass = new THREE.MeshBasicMaterial({ color: 0xFFFBF3, fog: false });
  const blind = new THREE.MeshLambertMaterial({ color: 0xE2DCD4 });
  for (let z = 5.25; z > Z1; z -= 4) {
    const l = add(winGeo, glass, -NAVE + 0.01, 1.7, z);
    l.rotation.y = Math.PI / 2;
    const r = add(winGeo, blind, NAVE - 0.01, 1.7, z);
    r.rotation.y = -Math.PI / 2;
  }
}

// the entrance wall, behind the visitor: a great double door of oak boards and iron straps, shut, in a stepped stone
// arch, under a round window with stone tracery. It closes the hall, so a reader who turns right round finds a wall.
function entrance(scene, add, ashlar) {
  const arch = (r, h) => { const s = new THREE.Path(); s.moveTo(-r, 0); s.lineTo(-r, h); s.absarc(0, h, r, Math.PI, 0, true); s.lineTo(r, 0); s.closePath(); return s; };
  const GATE = 1.5, SPRING = 3.1, EYE = { y: 6.55, r: 1.05 };
  const wall = new THREE.Shape();
  wall.moveTo(-NAVE, 0); wall.lineTo(NAVE, 0); wall.lineTo(NAVE, 4); wall.absarc(0, 4, NAVE, 0, Math.PI, false); wall.closePath();
  const eye = new THREE.Path(); eye.absarc(0, EYE.y, EYE.r, 0, Math.PI * 2, true);
  wall.holes.push(arch(GATE, SPRING), eye);
  add(new THREE.ShapeGeometry(wall, 48), ashlar(0xF1ECE5, 1, 1), 0, 0, Z0).rotation.y = Math.PI;   // facing into the hall
  // the stepped arch: two orders of stone round the door
  const ring = (r0, r1) => {
    const s = new THREE.Shape();
    s.moveTo(-r1, 0); s.lineTo(-r1, SPRING); s.absarc(0, SPRING, r1, Math.PI, 0, true); s.lineTo(r1, 0); s.lineTo(r0, 0); s.lineTo(r0, SPRING);
    s.absarc(0, SPRING, r0, 0, Math.PI, false); s.lineTo(-r0, 0); s.closePath();
    return s;
  };
  add(new THREE.ExtrudeGeometry(ring(GATE, GATE + 0.28), { depth: 0.32, bevelEnabled: false, curveSegments: 40 }), new THREE.MeshLambertMaterial({ color: 0xFAF8F4 }), 0, 0, Z0 - 0.32);
  add(new THREE.ExtrudeGeometry(ring(GATE + 0.28, GATE + 0.52), { depth: 0.16, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2, curveSegments: 40 }),
    new THREE.MeshLambertMaterial({ color: 0xF2EDE6 }), 0, 0, Z0 - 0.16);
  // the doors: oak boards, set back in the opening
  const planks = canvasTexture(256, 512, (g, w, h) => {
    const base = g.createLinearGradient(0, 0, w, 0);
    base.addColorStop(0, "#7E5F45"); base.addColorStop(0.5, "#8C6B4F"); base.addColorStop(1, "#7A5B42");
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    let s = 7;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let b = 0; b < 4; b++) {
      const x0 = b * w / 4;
      g.fillStyle = `rgba(${b % 2 ? "60,40,25" : "255,235,210"},${0.05 + rnd() * 0.05})`; g.fillRect(x0, 0, w / 4, h);
      g.strokeStyle = "rgba(55,36,22,.22)"; g.lineWidth = 1;
      for (let n = 0; n < 9; n++) {   // the grain runs down each board
        const gx = x0 + 6 + rnd() * (w / 4 - 12), amp = 1 + rnd() * 3;
        g.beginPath(); for (let y = 0; y <= h; y += 16) g.lineTo(gx + Math.sin(y / (40 + n * 7) + b) * amp, y); g.stroke();
      }
      g.fillStyle = "rgba(40,26,15,.75)"; g.fillRect(x0, 0, 2, h);   // the joint between boards
    }
  }, [0.9, 0.34]);
  const oak = new THREE.MeshStandardMaterial({ color: 0xFFFFFF, map: planks, roughness: 0.62, envMapIntensity: 0.35 });
  const leaves = new THREE.Shape(); leaves.moveTo(-GATE, 0); leaves.lineTo(-GATE, SPRING); leaves.absarc(0, SPRING, GATE, Math.PI, 0, true); leaves.lineTo(GATE, 0); leaves.closePath();
  add(new THREE.ExtrudeGeometry(leaves, { depth: 0.1, bevelEnabled: false, curveSegments: 40 }), oak, 0, 0, Z0 + 0.02);
  const iron = new THREE.MeshStandardMaterial({ color: 0x3A3530, roughness: 0.5, metalness: 0.6, envMapIntensity: 0.6 });
  add(new THREE.BoxGeometry(0.026, SPRING + GATE - 0.02, 0.02), iron, 0, (SPRING + GATE) / 2, Z0 + 0.01);   // where the two leaves meet
  const studs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.018, 8, 6), iron, 3 * 2 * 8);
  const m4 = new THREE.Matrix4();
  let n = 0;
  [0.55, 1.6, 2.65].forEach(y => [-1, 1].forEach(s => {
    add(new THREE.BoxGeometry(1.3, 0.075, 0.02), iron, s * 0.76, y, Z0 + 0.008);   // the straps, studded
    for (let i = 0; i < 8; i++) { m4.makeTranslation(s * (0.16 + i * 0.17), y, Z0 - 0.004); studs.setMatrixAt(n++, m4); }
  }));
  scene.add(studs);
  [-1, 1].forEach(s => {   // ring pulls on round plates
    add(new THREE.CylinderGeometry(0.07, 0.07, 0.012, 24), iron, s * 0.2, 1.38, Z0 - 0.004).rotation.x = Math.PI / 2;
    add(new THREE.TorusGeometry(0.085, 0.011, 8, 32), iron, s * 0.2, 1.3, Z0 - 0.02);
  });
  // the round window: light through stone tracery
  add(new THREE.CircleGeometry(EYE.r, 64), new THREE.MeshBasicMaterial({ color: 0xFFFBF3, fog: false }), 0, EYE.y, Z0 + 0.03).rotation.y = Math.PI;
  const tracery = new THREE.MeshLambertMaterial({ color: 0xF7F3EC });
  add(new THREE.TorusGeometry(EYE.r, 0.07, 10, 72), tracery, 0, EYE.y, Z0 - 0.04);
  add(new THREE.TorusGeometry(EYE.r + 0.16, 0.1, 10, 72), new THREE.MeshLambertMaterial({ color: 0xF2EDE6 }), 0, EYE.y, Z0 - 0.06);
  add(new THREE.TorusGeometry(0.36, 0.05, 10, 48), tracery, 0, EYE.y, Z0 - 0.03);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4, r = (0.36 + EYE.r) / 2;
    add(new THREE.BoxGeometry(0.05, EYE.r - 0.36, 0.05), tracery, Math.sin(a) * r, EYE.y + Math.cos(a) * r, Z0 - 0.03).rotation.z = -a;
  }
}

function beams(scene, T) {
  // light falling from the windows: crossed soft planes, additive, so they read from any angle
  const dir = new THREE.Vector3(1, -0.78, 0.32).normalize();
  const mat = new THREE.MeshBasicMaterial({ map: T.beam, transparent: true, opacity: 0.13, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const geo = new THREE.PlaneGeometry(1.0, 9.5);
  const spots = [];
  [1.25, -2.75, -6.75].forEach((z, i) => {
    const from = new THREE.Vector3(-NAVE + 0.1, 3.1, z);
    const mid = from.clone().addScaledVector(dir, 4.75);
    spots.push(from.clone().addScaledVector(dir, 6.2));
    [0, Math.PI / 2].forEach(turn => {
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(mid);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      m.rotateY(turn + i * 0.3);
      scene.add(m);
    });
  });
  return spots;
}

function dust(scene, spots, T) {
  // motes drifting in the window light; they move on the GPU
  const n = 180, pos = new Float32Array(n * 3), phase = new Float32Array(n);
  const dir = new THREE.Vector3(1, -0.78, 0.32).normalize();
  for (let i = 0; i < n; i++) {
    const s = spots[i % spots.length], along = (Math.random() - 0.5) * 7;
    pos[i * 3] = s.x - dir.x * 1.4 + dir.x * along + (Math.random() - 0.5) * 0.7;
    pos[i * 3 + 1] = s.y - dir.y * 1.4 + dir.y * along + (Math.random() - 0.5) * 0.7;
    pos[i * 3 + 2] = s.z + dir.z * along + (Math.random() - 0.5) * 0.7;
    phase[i] = Math.random() * 6.28;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("phase", new THREE.BufferAttribute(phase, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, px: { value: 1 }, map: { value: T.glow } },
    vertexShader: `attribute float phase; uniform float time; uniform float px; varying float vA;
      void main() { vec3 p = position + vec3(sin(time * .11 + phase) * .25, sin(time * .07 + phase * 1.7) * .3, cos(time * .09 + phase) * .25);
        vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
        vA = .35 + .35 * sin(time * .5 + phase * 3.0); gl_PointSize = px * 9.0 / -mv.z; }`,
    fragmentShader: `uniform sampler2D map; varying float vA; void main() { gl_FragColor = vec4(1.0, .98, .93, texture2D(map, gl_PointCoord).a * vA); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(geo, mat);
  scene.add(pts);
  return mat;
}

function corona(scene, T) {
  // the wheel chandelier, ringed with candles
  const g = new THREE.Group();
  g.position.set(0, 5.3, -5);
  const iron = new THREE.MeshLambertMaterial({ color: 0x8A7C6B });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.035, 8, 96), iron);
  ring.rotation.x = Math.PI / 2;
  g.add(ring);
  const ring2 = ring.clone(); ring2.position.y = -0.09; ring2.scale.setScalar(0.995); g.add(ring2);
  const flames = [];
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2, x = Math.cos(a) * 2.1, z = Math.sin(a) * 2.1;
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.16, 10), new THREE.MeshLambertMaterial({ color: 0xFFFDF7 }));
    c.position.set(x, 0.09, z);
    g.add(c);
    if (i % 3 === 1) { const t = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.13, 0.1), new THREE.MeshLambertMaterial({ color: 0xD2C6B7 })); t.position.set(x * 0.98, 0.02, z * 0.98); g.add(t); }
    flames.push(flame(g, new THREE.Vector3(x, 0.2, z), T, 0.55));
  }
  const chainMat = new THREE.LineBasicMaterial({ color: 0x8A7C6B, transparent: true, opacity: 0.7 });
  // four chains from the top of the ring, between its candles, up to the underside of the transverse arch it hangs from
  // (the arch at z -5, whose underside is 8.55 high over the middle of the nave)
  [0, Math.PI / 2, Math.PI, Math.PI * 1.5].map(a => a + Math.PI / 12).forEach(a => {
    const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(Math.cos(a) * 2.1, 0.035, Math.sin(a) * 2.1), new THREE.Vector3(0, 8.55 - 5.3, 0)]);
    g.add(new THREE.Line(geo, chainMat));
  });
  scene.add(g);
  return flames;
}

function flame(parent, at, T, size = 1) {
  const f = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.flame, color: 0xFFE2B0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  f.position.copy(at); f.scale.set(0.07 * size, 0.12 * size, 1);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.glow, color: 0xFFD49A, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  halo.position.copy(at); halo.scale.setScalar(0.5 * size);
  parent.add(f, halo);
  return { f, halo, base: f.scale.clone(), seed: Math.random() * 100 };
}

/* ---------- the table and what is on it ---------- */
function table(scene, T, shadows) {
  const linen = new THREE.MeshLambertMaterial({ color: 0xF8F4EE, map: T.plaster });
  const top = new THREE.Mesh(new THREE.BoxGeometry(HALF * 2, 0.06, 1.25), linen);
  top.position.set(0, TABLE_Y - 0.03, 0);
  top.castShadow = top.receiveShadow = shadows;
  scene.add(top);
  const cloth = new THREE.MeshLambertMaterial({ map: T.cloth, alphaTest: 0.5, side: THREE.DoubleSide });
  const front = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2 + 0.01, TABLE_Y - 0.04), cloth);   // hanging from the top's front edge (0.625)
  front.position.set(0, (TABLE_Y + 0.04) / 2, 0.63);
  front.castShadow = shadows;
  scene.add(front);
  [-1, 1].forEach(s => {
    const end = new THREE.Mesh(new THREE.PlaneGeometry(1.26, TABLE_Y - 0.04), new THREE.MeshLambertMaterial({ color: 0xF1ECE6 }));
    end.position.set(s * (HALF + 0.005), (TABLE_Y + 0.04) / 2, 0);   // and from its ends
    end.rotation.y = s * Math.PI / 2;
    scene.add(end);
  });
  // the table stands on four turned legs of dark wood, at its corners, inside the cloth (and clear of the end agents' robes)
  const legMat = new THREE.MeshStandardMaterial({ color: 0x6E5240, roughness: 0.5, envMapIntensity: 0.5 });
  [-1, 1].forEach(sx => [-1, 1].forEach(sz => {
    const leg = lathe([[0, 0], [0.04, 0], [0.045, 0.04], [0.03, 0.09], [0.034, 0.32], [0.027, 0.5], [0.04, 0.6], [0.04, TABLE_Y - 0.06], [0, TABLE_Y - 0.06]], legMat, 20);
    leg.position.set(sx * (HALF - 0.06), 0, sz * 0.5); leg.castShadow = leg.receiveShadow = shadows; scene.add(leg);
  }));
  // floor shadow under the table, soft
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2.4, 2.6), new THREE.MeshBasicMaterial({ map: T.shadow, transparent: true, depthWrite: false }));
  pool.rotation.x = -Math.PI / 2; pool.position.set(0, 0.005, 0.1);
  scene.add(pool);
}

const lathe = (pts, mat, seg = 28) => new THREE.Mesh(new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg), mat);
// glass that catches the light: clear, with a clearcoat that takes the room's reflections, so its outline reads (Dec 2026,
// Adriana: polish the things on the table)
// It grows more opaque and brighter toward its outline, as glass does where it is seen edge on, so a clear glass reads
// by its rim and sides without clouding what is in it.
const crystal = (o = {}) => {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xFFFFFF, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.08,
    clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1, depthWrite: false, side: THREE.DoubleSide, ...o });
  m.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace("#include <opaque_fragment>", `#include <opaque_fragment>
      float edgeOn = pow(1.0 - clamp(abs(dot(geometryNormal, geometryViewDir)), 0.0, 1.0), 2.2);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.0), edgeOn * 0.3);
      gl_FragColor.a = clamp(gl_FragColor.a + edgeOn * 0.5, 0.0, 0.85);`);
  };
  m.customProgramCacheKey = () => "crystal";
  return m;
};
// a soft round light, for the spark that runs along Gilbreth's wire
let SPARK = null;
const sparkTexture = () => SPARK || (SPARK = canvasTexture(64, 64, (c, w, h) => {
  const r = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.25, "rgba(255,236,200,.8)"); r.addColorStop(1, "rgba(255,220,160,0)");
  c.fillStyle = r; c.fillRect(0, 0, w, h);
}));
// a liquid: glossy, its surface flat
const liquid = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.16, clearcoat: 0.5, clearcoatRoughness: 0.12, envMapIntensity: 0.5, ...o });

function wineGlass(wine) {
  const g = new THREE.Group(), pivot = new THREE.Group();
  // a fine tulip glass: a thin foot, a slender stem with a small knop, a bowl that narrows a little toward its rim
  pivot.add(lathe([[0, 0], [0.031, 0], [0.032, 0.002], [0.026, 0.004], [0.007, 0.007], [0.0034, 0.014], [0.003, 0.05], [0.0046, 0.056], [0.003, 0.062],
    [0.0032, 0.086], [0.009, 0.093], [0.022, 0.103], [0.031, 0.118], [0.0345, 0.135], [0.0335, 0.155], [0.0305, 0.17]], crystal(), 48));
  // the wine, in her colour, deepened: up to the bowl's widest part, clear of the glass all round
  pivot.add(lathe([[0, 0.091], [0.008, 0.0935], [0.021, 0.1035], [0.0295, 0.118], [0.032, 0.128], [0, 0.128]],
    liquid(new THREE.Color(wine).lerp(new THREE.Color(0x2A0C18), 0.45).multiplyScalar(0.5)), 48));
  g.add(pivot);
  return { g, pivot };
}

// the object on her desk, as her persona file says (Desk:), modelled with care: materials that read as leather,
// paper, brass, glass, and wood, and a little life where the object has some (a light running along Gilbreth's wire,
// Lamarr's roll turning, bubbles in Elion's flask). g.userData.tick(time) moves them; g.userData.live names the meshes
// that move, which are never merged. Everything rests on the table or on something that does.
function emblem(k, t, fonts) {
  const g = new THREE.Group();
  g.userData.live = [];
  const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, metalness: 0, ...o });
  const brass = mat(0xC9A66B, { metalness: 0.88, roughness: 0.3, envMapIntensity: 0.9 });
  const paper = mat(0xF4EDDF, { roughness: 0.92 });
  const hex = c => "#" + new THREE.Color(c).getHexString();
  const add = (m, x = 0, y = 0, z = 0) => { m.position.set(x, y, z); g.add(m); return m; };
  const rnd = (s => () => ((s = (s * 16807) % 2147483647) / 2147483647))(ORDER.indexOf(k) * 977 + 11);
  const rounded = (w, d, r) => {   // a rectangle with rounded corners, w across and d deep, centred
    const s = new THREE.Shape();
    s.moveTo(-w / 2 + r, -d / 2); s.lineTo(w / 2 - r, -d / 2); s.quadraticCurveTo(w / 2, -d / 2, w / 2, -d / 2 + r);
    s.lineTo(w / 2, d / 2 - r); s.quadraticCurveTo(w / 2, d / 2, w / 2 - r, d / 2); s.lineTo(-w / 2 + r, d / 2);
    s.quadraticCurveTo(-w / 2, d / 2, -w / 2, d / 2 - r); s.lineTo(-w / 2, -d / 2 + r); s.quadraticCurveTo(-w / 2, -d / 2, -w / 2 + r, -d / 2);
    return s;
  };
  // a slab of that shape, `th` thick with softened edges, lying with its underside at y = 0
  const slab = (w, d, th, r, bev = 0.002) => {
    const geo = new THREE.ExtrudeGeometry(rounded(w - 2 * bev, d - 2 * bev, Math.max(0.001, r - bev)), { depth: th - 2 * bev, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 2, curveSegments: 6 });
    geo.rotateX(-Math.PI / 2); geo.translate(0, bev, 0);   // its depth runs up from the table, the bevel inside the thickness
    return geo;
  };
  // the leaves of a book seen at its edges: fine lines, a little uneven
  const leaves = canvasTexture(64, 64, (c, w, h) => {
    c.fillStyle = "#F2E9D7"; c.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2) { c.fillStyle = `rgba(120,98,68,${0.06 + rnd() * 0.14})`; c.fillRect(0, y, w, 1); }
  });
  const leafMat = mat(0xFFFFFF, { map: leaves, roughness: 0.95 });
  // a book: boards with softened edges, a page block, a rounded spine with raised bands, and a cover drawn on canvas
  const book = (w, h, d, coverTex, boardColor, bands = 4) => {
    const b = new THREE.Group(), leather = mat(boardColor, { roughness: 0.62 }), board = slab(w, d, 0.008, 0.006);
    b.add(new THREE.Mesh(board, leather));                                                     // the lower board, on the table
    const pages = new THREE.Mesh(new THREE.BoxGeometry(w - 0.01, h, d - 0.008), leafMat); pages.position.set(0.003, 0.008 + h / 2, 0); b.add(pages);
    const top = new THREE.Mesh(board, leather); top.position.y = 0.008 + h; b.add(top);         // the upper board, on the pages
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.014, d - 0.014), mat(0xFFFFFF, { map: coverTex, roughness: 0.6 }));
    face.rotation.x = -Math.PI / 2; face.position.y = 0.0162 + h; b.add(face);
    const R = h / 2 + 0.008, mid = 0.008 + h / 2;
    const spine = new THREE.Mesh(new THREE.CylinderGeometry(R, R, d, 24, 1, false, Math.PI, Math.PI), leather);
    spine.rotation.x = Math.PI / 2; spine.position.set(-w / 2 + 0.004, mid, 0); b.add(spine);
    for (let i = 0; i < bands; i++) {   // raised bands across the spine
      const band = new THREE.Mesh(new THREE.TorusGeometry(R, 0.0021, 6, 18, Math.PI), leather);
      band.rotation.z = Math.PI / 2; band.position.set(-w / 2 + 0.004, mid, (i - (bands - 1) / 2) * d / (bands + 0.6)); b.add(band);
    }
    b.userData.top = 0.016 + h;
    return b;
  };
  const cover = (bg, ink, lines, emblemFn) => lettered(256, 360, (c, w, h) => {
    c.fillStyle = bg; c.fillRect(0, 0, w, h);
    let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 2400; i++) { c.fillStyle = `rgba(0,0,0,${r() * 0.07})`; c.fillRect(r() * w, r() * h, 2, 2); }   // the leather's grain
    const wear = c.createRadialGradient(w / 2, h / 2, h * 0.25, w / 2, h / 2, h * 0.7);   // darker where hands have held it
    wear.addColorStop(0, "rgba(0,0,0,0)"); wear.addColorStop(1, "rgba(0,0,0,.22)"); c.fillStyle = wear; c.fillRect(0, 0, w, h);
    c.strokeStyle = ink; c.lineWidth = 3; c.strokeRect(14, 14, w - 28, h - 28); c.lineWidth = 1.2; c.strokeRect(22, 22, w - 44, h - 44);
    c.fillStyle = ink; c.textAlign = "center";
    lines.forEach(([text, font, y]) => { c.font = font; c.fillText(text, w / 2, y); });
    if (emblemFn) emblemFn(c, w, h);
  }, fonts);

  if (k === "trota") {   // the Trotula: a leather-bound book with brass corners and clasps and a tooled rosette, a second volume beneath
    const tex = cover(hex(t.t5), "#D9B98A", [["TROTULA", '600 34px "EB Garamond", Georgia, serif', 300]], (c, w) => {
      c.strokeStyle = "#D9B98A"; c.lineWidth = 3;
      c.beginPath(); c.arc(w / 2, 150, 58, 0, 6.29); c.stroke(); c.beginPath(); c.arc(w / 2, 150, 14, 0, 6.29); c.stroke();
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; c.beginPath(); c.moveTo(w / 2 + Math.cos(a) * 14, 150 + Math.sin(a) * 14); c.lineTo(w / 2 + Math.cos(a) * 58, 150 + Math.sin(a) * 58); c.stroke(); }
      for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8 + Math.PI / 16; c.beginPath(); c.arc(w / 2 + Math.cos(a) * 68, 150 + Math.sin(a) * 68, 3, 0, 6.29); c.fill(); }
    });
    const under = add(book(0.15, 0.025, 0.2, cover(hex(t.t4), "#E8D3B0", []), t.t4, 3), 0.01, 0, 0.005); under.rotation.y = 0.18;
    const H = 0.03, main = add(book(0.14, H, 0.19, tex, t.t5, 4), 0, under.userData.top, 0); main.rotation.y = -0.12;
    const top = main.userData.top;
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {   // brass corners, lying on the upper board
      const cn = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.003, 0.02), brass); cn.position.set(sx * 0.062, top + 0.0015, sz * 0.087); main.add(cn);
    });
    const boss = lathe([[0, 0], [0.011, 0], [0.01, 0.002], [0.006, 0.004], [0, 0.0045]], brass, 20); boss.position.y = top; main.add(boss);
    [-1, 1].forEach(sz => {   // two clasps over the fore-edge, from the lower board's edge to a catch on the upper
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.003, top + 0.002, 0.013), brass); strap.position.set(0.0715, (top + 0.002) / 2, sz * 0.05); main.add(strap);
      const catchPlate = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.002, 0.013), brass); catchPlate.position.set(0.064, top + 0.001, sz * 0.05); main.add(catchPlate);
    });
  }
  if (k === "gilbreth") {   // a wire model of a worker's hand movements, as the Gilbreths bent from their light-trail photographs: one
    // looping cycle of reach, grasp, and return in copper wire, held up on two brass rods from an ebonised plinth
    add(new THREE.Mesh(slab(0.15, 0.09, 0.016, 0.008, 0.003), mat(0x3B2C24, { roughness: 0.35, envMapIntensity: 0.6 })));
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.008, 0.001), brass); plate.position.set(0, 0.008, 0.0455); g.add(plate);   // its brass plate
    const pts = [];
    for (let i = 0; i < 160; i++) {
      const u = i / 160, a = u * Math.PI * 2;
      pts.push(new THREE.Vector3(0.046 * Math.sin(a) + 0.016 * Math.sin(3 * a + 0.5), 0.11 + 0.026 * Math.sin(3 * a + 0.9) + 0.018 * Math.cos(a), 0.026 * Math.cos(a + 0.4) + 0.012 * Math.sin(2 * a)));
    }
    const path = new THREE.CatmullRomCurve3(pts, true);
    add(new THREE.Mesh(new THREE.TubeGeometry(path, 420, 0.0017, 8, true), mat(0xB8754A, { metalness: 0.9, roughness: 0.28 })));
    // the rods stand under the loop's two lowest points, from the plinth's top up to the wire
    const lows = [];
    const ys = pts.map(p => p.y);
    ys.forEach((y, i) => { if (y < ys[(i + 1) % ys.length] && y <= ys[(i + ys.length - 1) % ys.length]) lows.push(i); });
    lows.sort((a, b) => ys[a] - ys[b]).slice(0, 2).forEach(i => {
      const p = pts[i], len = p.y - 0.016;
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.0016, 0.0016, len, 8), brass); rod.position.set(p.x, 0.016 + len / 2, p.z); g.add(rod);
      const foot = lathe([[0, 0], [0.006, 0], [0.005, 0.002], [0.0022, 0.004], [0, 0.004]], brass, 16); foot.position.set(p.x, 0.016, p.z); g.add(foot);
    });
    const spark = new THREE.Sprite(new THREE.SpriteMaterial({ map: sparkTexture(), color: 0xFFE7B8, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    spark.scale.setScalar(0.03); g.add(spark);
    g.userData.tick = time => { spark.position.copy(path.getPointAt((time * 0.12) % 1)); };
  }
  if (k === "elion") {   // a flask of 6-MP, stoppered with cork and labelled in her hand, bubbles rising; two test tubes in a little rack
    const glass = crystal({ opacity: 0.26 });
    g.add(lathe([[0, 0], [0.06, 0], [0.064, 0.006], [0.062, 0.016], [0.024, 0.11], [0.017, 0.13], [0.017, 0.163], [0.0205, 0.166], [0.0205, 0.17], [0.017, 0.171]], glass, 48));
    g.add(lathe([[0, 0.003], [0.057, 0.003], [0.059, 0.014], [0.045, 0.045], [0, 0.045]], liquid(t.t4, { transparent: true, opacity: 0.88 }), 48));
    add(lathe([[0, 0], [0.0148, 0], [0.0168, 0.018], [0.0195, 0.03], [0.0185, 0.032], [0, 0.032]], mat(0xB08A5E, { roughness: 0.92 }), 24), 0, 0.15, 0);   // the cork, pressed into the neck
    // the label, on the flask's sloping side, facing the room
    const tag = lettered(256, 128, (c, w, h) => {
      c.fillStyle = "#F6F0E2"; c.fillRect(0, 0, w, h); c.strokeStyle = "#8A7A66"; c.lineWidth = 3; c.strokeRect(6, 6, w - 12, h - 12);
      c.fillStyle = "#2E3A3A"; c.textAlign = "center"; c.font = 'italic 500 58px "EB Garamond", Georgia, serif'; c.fillText("6-MP", w / 2, 78);
      c.font = '500 18px "Instrument Sans", system-ui, sans-serif'; c.fillText("G. B. ELION", w / 2, 108);
    }, fonts);
    const rAt = y => 0.062 - (y - 0.016) * (0.038 / 0.094) + 0.0007;
    const label = new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(rAt(0.034), 0.034), new THREE.Vector2(rAt(0.064), 0.064)], 24, -0.62, 1.24), mat(0xFFFFFF, { map: tag, roughness: 0.85 }));
    g.add(label);
    const bubbles = [0, 1, 2, 3].map(i => add(new THREE.Mesh(new THREE.SphereGeometry(0.004 + i * 0.001, 12, 10), glass), 0, 0.01, 0));
    g.userData.tick = time => bubbles.forEach((b, i) => {
      const u = (time * 0.35 + i * 0.27) % 1;
      b.position.set(Math.sin(i * 2.1 + u * 4) * 0.012, 0.01 + u * 0.03, Math.cos(i * 1.3) * 0.01);
      b.visible = u < 0.95;
    });
    // the rack: a base, two end posts, and a rail in front of and behind the tubes; each tube stands on the base
    const rack = add(new THREE.Group(), 0.097, 0, 0.034), wood = mat(0x8A6A4E, { roughness: 0.5 });
    const piece = (w, h, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wood); m.position.set(x, y, z); rack.add(m); };
    piece(0.054, 0.008, 0.03, 0, 0.004, 0);
    [-1, 1].forEach(s => { piece(0.005, 0.052, 0.022, s * 0.0245, 0.034, 0); piece(0.054, 0.005, 0.004, 0, 0.0565, s * 0.0115); });
    [[-0.0115, t.t4, 0.05], [0.0115, t.t2, 0.072]].forEach(([x, c, fill]) => {
      const tube = lathe([[0, 0.008], [0.004, 0.0086], [0.0065, 0.0105], [0.0075, 0.014], [0.0075, 0.108], [0.0083, 0.1095]], glass, 24); tube.position.x = x; rack.add(tube);
      const inTube = lathe([[0, 0.0092], [0.0035, 0.0098], [0.0058, 0.0112], [0.0067, 0.014], [0.0067, fill], [0, fill]], liquid(c), 20); inTube.position.x = x; rack.add(inTube);
    });
  }
  if (k === "lamarr") {   // a player-piano roll on its spool, its leader drawn out across the table: 88 lanes of notes, punched in paper
    let s = 41; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const punch = (c, w, h) => {   // lanes across the paper, time along it; chords and runs, as music falls
      c.fillStyle = "#F2EAD8"; c.fillRect(0, 0, w, h);
      c.fillStyle = "rgba(90,70,50,.18)"; c.fillRect(0, 0, 3, h); c.fillRect(w - 3, 0, 3, h);
      c.fillStyle = "#3A3036";
      for (let y = 6; y < h - 6; y += 7 + r() * 10) {
        const notes = 1 + Math.floor(r() * 4), root = 14 + Math.floor(r() * 56);
        for (let n = 0; n < notes; n++) {
          const lane = root + [0, 4, 7, 12][n] + (r() < 0.2 ? 1 : 0), len = 3 + r() * 18;
          c.fillRect(6 + lane * ((w - 12) / 88), y, Math.max(1.6, (w - 12) / 88 - 0.6), len);
        }
      }
    };
    const tailTex = canvasTexture(256, 512, punch), rollTex = canvasTexture(256, 512, punch);
    tailTex.wrapT = THREE.RepeatWrapping;
    rollTex.center.set(0.5, 0.5); rollTex.rotation = Math.PI / 2;   // on the spool the lanes run round it
    const R = 0.026, Y = 0.0325;   // the paper wound on the spool; the spool rests on its two flanges
    const roll = add(new THREE.Group(), 0, Y, 0);
    const paperRoll = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 0.15, 48, 1, true), mat(0xFFFFFF, { map: rollTex, roughness: 0.85, side: THREE.DoubleSide }));
    paperRoll.rotation.z = Math.PI / 2; roll.add(paperRoll);
    g.userData.live.push(paperRoll);
    const flangeMat = mat(t.t5, { roughness: 0.35, envMapIntensity: 0.6 });
    [-1, 1].forEach(sd => {
      const flange = lathe([[0, -0.003], [0.032, -0.003], [0.0325, -0.0015], [0.0325, 0.0015], [0.032, 0.003], [0, 0.003]], flangeMat, 48);
      flange.rotation.z = Math.PI / 2; flange.position.x = sd * 0.078; roll.add(flange);
      const hub = lathe([[0, 0], [0.008, 0], [0.0085, 0.004], [0.006, 0.009], [0, 0.01]], brass, 20);
      hub.rotation.z = -sd * Math.PI / 2; hub.position.x = sd * 0.081; roll.add(hub);
    });
    // the leader: from under the spool, where the paper leaves it, down onto the table and on, cut to a point with a tab
    const LEN = 0.15, tail = new THREE.PlaneGeometry(0.15, LEN, 1, 24);
    tail.rotateX(-Math.PI / 2); tail.translate(0, 0, LEN / 2);
    const tp = tail.attributes.position;
    for (let i = 0; i < tp.count; i++) { const z = tp.getZ(i), q = Math.min(1, z / 0.05), lift = 1 - q * q * (3 - 2 * q); tp.setY(i, 0.0008 + (Y - R - 0.0008) * lift); }
    tail.computeVertexNormals();
    const cut = canvasTexture(64, 256, (c, w, h) => {   // the point at its end: white is paper, black is cut away
      c.fillStyle = "#FFF"; c.fillRect(0, 0, w, h); c.fillStyle = "#000";
      c.beginPath(); c.moveTo(0, h); c.lineTo(0, h * 0.86); c.lineTo(w * 0.4, h); c.fill();
      c.beginPath(); c.moveTo(w, h); c.lineTo(w, h * 0.86); c.lineTo(w * 0.6, h); c.fill();
    });
    cut.colorSpace = THREE.NoColorSpace; cut.flipY = true;
    const tailMesh = new THREE.Mesh(tail, mat(0xFFFFFF, { map: tailTex, alphaMap: cut, alphaTest: 0.5, roughness: 0.85, side: THREE.DoubleSide }));
    g.add(tailMesh); g.userData.live.push(tailMesh);
    const eyelet = new THREE.Mesh(new THREE.TorusGeometry(0.0035, 0.0012, 8, 20), brass);   // the tab's brass eyelet, near the point
    eyelet.rotation.x = -Math.PI / 2; eyelet.position.set(0, 0.002, LEN - 0.03); g.add(eyelet);
    g.userData.tick = time => { const turn = time * 0.06; paperRoll.rotation.x = -turn; tailTex.offset.y = (turn * R / LEN) % 1; };
  }
  if (k === "walker") {   // a savings passbook from the St. Luke Penny Savings Bank, lying open, and a few coins in stacks
    const left = lettered(256, 340, (c, w, h) => {
      c.fillStyle = "#FBF6EA"; c.fillRect(0, 0, w, h);
      c.fillStyle = "#4A3A2A"; c.textAlign = "center";
      c.font = '600 20px "EB Garamond", Georgia, serif'; c.fillText("ST. LUKE PENNY", w / 2, 60); c.fillText("SAVINGS BANK", w / 2, 86);
      c.font = '500 13px "Instrument Sans", system-ui, sans-serif'; c.fillText("RICHMOND, VIRGINIA", w / 2, 112);
      c.strokeStyle = "rgba(74,58,42,.5)"; c.beginPath(); c.moveTo(40, 130); c.lineTo(w - 40, 130); c.stroke();
      c.font = 'italic 400 18px "EB Garamond", Georgia, serif'; c.fillText("Depositor's Book", w / 2, 170);
    }, fonts);
    const right = lettered(256, 340, (c, w, h) => {
      c.fillStyle = "#FBF6EA"; c.fillRect(0, 0, w, h);
      c.strokeStyle = "rgba(74,58,42,.45)"; c.lineWidth = 1.2;
      for (let y = 46; y < h - 20; y += 22) { c.beginPath(); c.moveTo(16, y); c.lineTo(w - 16, y); c.stroke(); }
      [70, 150, 200].forEach(x => { c.beginPath(); c.moveTo(x, 30); c.lineTo(x, h - 20); c.stroke(); });
      c.fillStyle = "rgba(60,50,90,.75)"; c.font = 'italic 400 15px "EB Garamond", Georgia, serif';
      for (let i = 0; i < 9; i++) c.fillText(["10", "25", "5", "50", "15", "20", "5", "30", "10"][i] + "c", 160, 64 + i * 22);   // pennies and nickels, saved
    }, fonts);
    const coverMat = mat(t.t5, { roughness: 0.6 }), W2 = 0.072, D2 = 0.1;
    // each half: its board on the table, the leaves on it rising from the outer edge toward the spine and dipping into it
    const rise = x => 0.0045 + 0.006 * Math.pow(Math.sin(Math.PI * Math.min(1, x / W2)), 0.55) * (1 - 0.55 * x / W2);   // x: out from the spine
    [-1, 1].forEach(sd => {
      const board = new THREE.Mesh(slab(W2 + 0.006, D2 + 0.008, 0.003, 0.004, 0.001), coverMat); board.position.x = sd * (W2 + 0.006) / 2; g.add(board);
      const prof = new THREE.Shape(); prof.moveTo(sd * 0.0008, 0.003);
      for (let i = 0; i <= 24; i++) { const x = 0.0008 + (W2 - 0.0016) * i / 24; prof.lineTo(sd * x, rise(x) - 0.0005); }
      prof.lineTo(sd * (W2 - 0.0008), 0.003);
      const block = new THREE.ExtrudeGeometry(prof, { depth: D2 - 0.004, bevelEnabled: false, curveSegments: 24 }); block.translate(0, 0, -(D2 - 0.004) / 2);
      g.add(new THREE.Mesh(block, leafMat));
      const page = new THREE.PlaneGeometry(W2 - 0.002, D2 - 0.004, 24, 1); page.rotateX(-Math.PI / 2);
      const pp = page.attributes.position;
      for (let i = 0; i < pp.count; i++) { const x = pp.getX(i) + (W2 - 0.002) / 2 + 0.001; pp.setX(i, sd * x); pp.setY(i, rise(x) - 0.0002); }
      if (sd < 0) { const uv = page.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i)); }
      page.computeVertexNormals();
      g.add(new THREE.Mesh(page, mat(0xFFFFFF, { map: sd < 0 ? left : right, roughness: 0.9, side: THREE.DoubleSide })));
    });
    // coins with a raised rim, stacked: each on the one below
    const coinGeo = new THREE.LatheGeometry([[0, 0], [0.0135, 0], [0.014, 0.0007], [0.014, 0.0033], [0.0135, 0.004], [0.0122, 0.0036], [0, 0.0034]].map(([x, y]) => new THREE.Vector2(x, y)), 36);
    const copper = mat(0xB0704A, { metalness: 0.9, roughness: 0.34 }), nickel = mat(0xC2BDB2, { metalness: 0.9, roughness: 0.3 });
    [[0.112, 0.022, 4], [0.136, -0.024, 2]].forEach(([x, z, n], j) => {
      for (let i = 0; i < n; i++) { const c = new THREE.Mesh(coinGeo, j && i === n - 1 ? nickel : copper); c.position.set(x + (rnd() - 0.5) * 0.002, i * 0.004, z + (rnd() - 0.5) * 0.002); g.add(c); }
    });
  }
  if (k === "wells") {   // The Red Record (1895), and a quill standing in a square glass inkwell with a brass collar
    const tex = cover("#6E2622", "#E2C690", [["THE", '500 22px "EB Garamond", Georgia, serif', 110], ["RED RECORD", '600 34px "EB Garamond", Georgia, serif', 150],
      ["1895", '500 18px "Instrument Sans", system-ui, sans-serif', 300]], (c, w) => { c.fillStyle = "#E2C690"; c.fillRect(w / 2 - 40, 178, 80, 2); });
    const rec = add(book(0.12, 0.014, 0.17, tex, 0x6E2622, 3), 0, 0, 0); rec.rotation.y = 0.15;
    const ink = new THREE.Group(); ink.position.set(0.106, 0, -0.022); g.add(ink);
    const body = new THREE.Mesh(slab(0.046, 0.046, 0.036, 0.007, 0.003), crystal({ opacity: 0.3 })); ink.add(body);
    const well = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.016, 0.036), liquid(0x15131A)); well.position.y = 0.012; ink.add(well);
    const collar = lathe([[0.0105, 0], [0.0135, 0], [0.0138, 0.007], [0.0122, 0.0085], [0.0105, 0.0085]], brass, 28); collar.position.y = 0.036; ink.add(collar);
    const hinge = new THREE.Group(); hinge.position.set(0, 0.0445, -0.0138); hinge.rotation.x = -1.95; ink.add(hinge);   // the lid, open on its hinge at the back
    const lid = lathe([[0, 0], [0.0145, 0], [0.0145, 0.0015], [0.008, 0.003], [0.003, 0.006], [0, 0.0065]], brass, 28); lid.position.z = 0.0145; hinge.add(lid);
    // the quill: a feather drawn with its barbs (cut out where there is none), bent a little along its length, its bare
    // shaft down through the collar into the ink
    const vane = canvasTexture(128, 512, (c, w, h) => {
      c.clearRect(0, 0, w, h);
      const width = v => (v < 0.28 ? 0 : Math.sin(Math.PI * Math.min(1, (v - 0.28) / 0.72) ** 0.8) * (0.42 - 0.14 * v));
      for (let y = 0; y < h; y += 1.5) {
        const v = 1 - y / h, half = width(v) * w;
        if (!half) continue;
        c.strokeStyle = `rgba(${236 + rnd() * 14},${230 + rnd() * 14},${218 + rnd() * 14},1)`; c.lineWidth = 1.2;
        [-1, 1].forEach(sd => { c.beginPath(); c.moveTo(w / 2, y); c.quadraticCurveTo(w / 2 + sd * half * 0.6, y - 6, w / 2 + sd * half * (sd < 0 ? 0.8 : 1), y - 14); c.stroke(); });
      }
      c.strokeStyle = "#E6DCC6"; c.lineWidth = 3; c.beginPath(); c.moveTo(w / 2, h); c.lineTo(w / 2, 6); c.stroke();   // the shaft
    });
    const feather = new THREE.PlaneGeometry(0.05, 0.2, 1, 10);
    const fp = feather.attributes.position;
    for (let i = 0; i < fp.count; i++) { const v = (fp.getY(i) + 0.1) / 0.2; fp.setZ(i, -0.014 * v * v); }
    feather.translate(0, 0.1, 0); feather.computeVertexNormals();
    const quill = new THREE.Group();
    quill.add(new THREE.Mesh(feather, mat(0xFFFFFF, { map: vane, alphaTest: 0.4, roughness: 0.8, side: THREE.DoubleSide })));
    quill.position.set(0, 0.014, 0); quill.rotation.set(0.12, 0.6, -0.3); ink.add(quill);   // leaning away from the lid and the book
  }
  return g;
}

function center(scene, T) {
  const flames = [];
  const brass = new THREE.MeshStandardMaterial({ color: 0xC9A66B, metalness: 0.85, roughness: 0.3, envMapIntensity: 0.8 });
  const wax = new THREE.MeshStandardMaterial({ color: 0xF6EFE2, roughness: 0.55, emissive: 0x4A3214, emissiveIntensity: 0.22 });
  [-0.6, 0.6].forEach((x, n) => {   // either side of the scroll, clear of its sheet (to 0.4) and its knobs (to 0.48)
    const g = new THREE.Group();
    g.position.set(x, TABLE_Y, -0.12);
    // turned brass: a stepped foot, a knop, a slender stem, a drip pan, and the socket the candle stands in
    g.add(lathe([[0, 0], [0.054, 0], [0.056, 0.004], [0.052, 0.009], [0.04, 0.016], [0.026, 0.024], [0.017, 0.034], [0.021, 0.041], [0.015, 0.048],
      [0.0105, 0.062], [0.0095, 0.09], [0.015, 0.096], [0.0105, 0.102], [0.012, 0.108], [0.034, 0.112], [0.037, 0.116], [0.019, 0.118], [0.0175, 0.122],
      [0.0175, 0.125], [0, 0.125]], brass, 40));
    // the candle, its top melted into a shallow cup, the wick standing in it, a drip run down its side
    g.add(lathe([[0, 0.12], [0.0165, 0.12], [0.0167, 0.262], [0.0162, 0.273], [0.0135, 0.278], [0.0045, 0.2745], [0, 0.2755]], wax, 32));
    const wick = new THREE.Mesh(new THREE.CylinderGeometry(0.0011, 0.0013, 0.014, 6), new THREE.MeshStandardMaterial({ color: 0x2A2018, roughness: 0.9 }));
    wick.position.y = 0.2805; g.add(wick);
    const a = n ? 2.2 : 0.7, drip = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), wax);
    drip.scale.set(0.0042, 0.021, 0.0042); drip.position.set(Math.sin(a) * 0.0158, 0.252, Math.cos(a) * 0.0158); g.add(drip);
    flames.push(flame(g, new THREE.Vector3(0, 0.305, 0), T, 0.5));
    scene.add(g);
  });
  // a glass carafe of wine, beyond the open sheet's edge and clear of Elion's glass
  const carafe = new THREE.Group();
  carafe.position.set(-0.66, TABLE_Y, 0.42);
  carafe.add(lathe([[0, 0], [0.058, 0], [0.06, 0.003], [0.056, 0.006], [0.07, 0.03], [0.078, 0.065], [0.074, 0.1], [0.058, 0.135], [0.032, 0.17],
    [0.022, 0.2], [0.02, 0.245], [0.024, 0.262], [0.029, 0.27], [0.027, 0.274]], crystal({ opacity: 0.05 }), 56));
  carafe.add(lathe([[0, 0.006], [0.054, 0.008], [0.066, 0.03], [0.074, 0.065], [0.0725, 0.085], [0, 0.085]], liquid(0x3E1424), 56));
  scene.add(carafe);
  // (the edition itself is the scroll in the middle of the table: `scroll`, below)
  // a bunch of grapes on a pewter plate: each grape laid down in turn where it comes to rest, on the plate or on the
  // grapes already there, so none floats and none passes into another; its stem out of the bunch's wide end
  const fruit = new THREE.Group();
  fruit.position.set(0.64, TABLE_Y, 0.42); fruit.rotation.y = 0.5;
  fruit.add(lathe([[0, 0], [0.07, 0], [0.072, 0.003], [0.068, 0.005], [0.084, 0.009], [0.108, 0.016], [0.112, 0.019], [0.109, 0.0205], [0.082, 0.0125],
    [0.06, 0.0085], [0, 0.0085]], new THREE.MeshStandardMaterial({ color: 0xA9A49B, metalness: 0.7, roughness: 0.42, envMapIntensity: 0.7 }), 48));
  const floor = r => r < 0.06 ? 0.0085 : r < 0.082 ? 0.0085 + (r - 0.06) / 0.022 * 0.004 : 0.0125 + (r - 0.082) / 0.027 * 0.008;
  const Rg = 0.0108, laid = [];
  const drop = (x, z) => {
    let y = floor(Math.hypot(x, z) + Rg * 0.6) + Rg;
    laid.forEach(([px, py, pz]) => { const d = Math.hypot(x - px, z - pz); if (d < 2 * Rg) y = Math.max(y, py + Math.sqrt(4 * Rg * Rg - d * d)); });
    laid.push([x, y, z]);
  };
  for (let layer = 0; layer < 4; layer++) for (let row = 0; row < 7 - layer; row++) {   // a bunch lying on its side: wide at the stem, tapering to its tip
    const a = -0.044 + row * 0.0158 + layer * 0.008, wide = 0.068 * Math.pow(1 - (row + layer) / 8, 0.8) * (1 - layer * 0.18);
    const n = Math.max(1, Math.round(wide / (2 * Rg)) + 1);
    for (let j = 0; j < n; j++) drop(a + ((j + layer) % 2) * 0.004, (j - (n - 1) / 2) * 2.02 * Rg + (layer % 2) * Rg * 0.5);
  }
  const grape = new THREE.MeshPhysicalMaterial({ color: 0x3E1A31, roughness: 0.38, sheen: 0.55, sheenColor: new THREE.Color(0x8C86A3), sheenRoughness: 0.55, clearcoat: 0.35, clearcoatRoughness: 0.4 });
  const ball = new THREE.SphereGeometry(Rg, 18, 14);
  laid.forEach(([x, y, z]) => { const b = new THREE.Mesh(ball, grape); b.position.set(x, y, z); fruit.add(b); });
  const crown = laid.filter(([x]) => x < -0.02).sort((p, q) => q[1] - p[1])[0];   // the highest grape at the wide end, where the stem goes in
  const stem = new THREE.CatmullRomCurve3([[crown[0], crown[1] + Rg * 0.7, crown[2]], [crown[0] - 0.018, crown[1] + Rg + 0.004, crown[2] + 0.002],
    [crown[0] - 0.036, crown[1] + Rg + 0.002, crown[2] + 0.008], [crown[0] - 0.048, crown[1] + Rg - 0.004, crown[2] + 0.016]].map(p => new THREE.Vector3(...p)));
  fruit.add(new THREE.Mesh(new THREE.TubeGeometry(stem, 24, 0.0019, 8, false), new THREE.MeshStandardMaterial({ color: 0x6B5A3A, roughness: 0.8 })));
  scene.add(fruit);
  return flames;
}

// a canvas texture with lettering, drawn again once the page's fonts have arrived
function lettered(w, h, draw, fonts) {
  const t = canvasTexture(w, h, draw);
  fonts.then(() => { const g = t.image.getContext("2d"); g.clearRect(0, 0, w, h); draw(g, w, h); t.needsUpdate = true; });
  return t;
}
const spacing = (g, px) => { if ("letterSpacing" in g) g.letterSpacing = `${px}px`; };
// words set into lines no wider than `width`; at most `most` lines, the last one ending in an ellipsis if cut
function setLines(g, text, width, most) {
  const words = String(text || "").split(/\s+/).filter(Boolean), lines = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (g.measureText(next).width <= width || !line) line = next;
    else { lines.push(line); line = w; }
  }
  if (line) lines.push(line);
  if (lines.length > most) {
    const cut = lines.slice(0, most);
    let last = cut[most - 1];
    while (last && g.measureText(`${last}…`).width > width) last = last.replace(/\s*\S+$/, "");
    cut[most - 1] = `${last}…`;
    return cut;
  }
  return lines;
}

/* ---------- the edition: a broadsheet rolled up in the middle of the table, tied with a ribbon and tagged with its
   number. Chosen, it rolls out toward the reader: the masthead first, then Wells's headline and the top five. The sheet
   is one strip of vertices; the part not yet unrolled winds round a spiral that thins as it unwinds. ---------- */
function scroll(scene, T, view, fonts) {
  const W = 0.8, L = 0.92, Z0 = -0.42, Y0 = TABLE_Y + 0.003, CORE = 0.011, TH = 0.0016, N = 240;   // wide enough to read on (Dec 2026, Adriana)
  const P = view.paper || { issue: view.issue, dates: "", headline: "", top: [] };
  const ROMAN = ["I", "II", "III", "IV", "V"];
  const print = lettered(1024, 1178, (g, w, h) => {   // the sheet's proportions, W by L
    g.fillStyle = "#FFFFFF"; g.fillRect(0, 0, w, h);
    let s = 5; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 5000; i++) { g.fillStyle = `rgba(110,90,60,${rnd() * 0.05})`; g.fillRect(rnd() * w, rnd() * h, 2, 2); }   // the paper's tooth
    const edge = g.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, h * 0.75);
    edge.addColorStop(0, "rgba(120,108,96,0)"); edge.addColorStop(1, "rgba(120,108,96,.12)");
    g.fillStyle = edge; g.fillRect(0, 0, w, h);
    const m = 58, ink = "#1D1915", soft = "#5E5244";
    g.fillStyle = ink; g.fillRect(m, 64, w - 2 * m, 3);
    g.font = '400 36px "EB Garamond", Georgia, serif'; spacing(g, 0);   // the wordmark, as on the title card
    g.textAlign = "left"; g.fillText("femswarm", m, 104);
    g.font = '600 17px "Instrument Sans", system-ui, sans-serif'; spacing(g, 5);
    g.textAlign = "right"; g.fillText(`WEEK ${P.issue}`, w - m, 100);
    g.textAlign = "center"; spacing(g, 0);
    let size = 66;
    do { g.font = `500 ${size}px "EB Garamond", Georgia, serif`; size -= 2; } while (g.measureText("The Week’s Findings").width > w - 2 * m && size > 30);
    g.fillText("The Week’s Findings", w / 2, 178);
    g.fillStyle = soft; g.font = 'italic 400 25px "EB Garamond", Georgia, serif';
    g.fillText(P.dates || "", w / 2, 222);
    g.fillStyle = ink; g.fillRect(m, 246, w - 2 * m, 3); g.fillRect(m, 254, w - 2 * m, 1);
    g.font = '500 50px "EB Garamond", Georgia, serif';
    let y = 330;
    setLines(g, P.headline, w - 2 * m, 4).forEach(line => { g.fillText(line, w / 2, y); y += 58; });
    g.fillStyle = soft; g.fillRect(w / 2 - 40, y - 10, 80, 2);
    y += 52;
    g.font = '600 16px "Instrument Sans", system-ui, sans-serif'; spacing(g, 5); g.fillStyle = soft;
    g.fillText("THE TOP FIVE", w / 2, y); spacing(g, 0);
    y += 40;
    (P.top || []).slice(0, 5).forEach((it, i) => {
      g.textAlign = "left"; g.fillStyle = soft; g.font = '500 26px "EB Garamond", Georgia, serif';
      g.fillText(ROMAN[i], m, y + 2);
      g.fillStyle = ink; g.font = '500 28px "EB Garamond", Georgia, serif';
      setLines(g, it.title, w - 2 * m - 54, 2).forEach((line, n) => g.fillText(line, m + 54, y + n * 32));
      const used = Math.min(2, setLines(g, it.title, w - 2 * m - 54, 2).length);
      g.fillStyle = soft; g.font = '600 13px "Instrument Sans", system-ui, sans-serif'; spacing(g, 3);
      if (it.by) g.fillText(`FOUND BY ${it.by.toUpperCase()}`, m + 54, y + used * 32 + 4);
      spacing(g, 0);
      g.fillStyle = "rgba(124,110,93,.35)"; g.fillRect(m, y + used * 32 + 26, w - 2 * m, 1);
      y += used * 32 + 62;
    });
    g.textAlign = "center"; g.fillStyle = ink; g.fillRect(m, h - 92, w - 2 * m, 1);
    g.fillStyle = soft; g.font = 'italic 400 22px "EB Garamond", Georgia, serif';
    g.fillText("Six agents read the week. Wells picks what matters most.", w / 2, h - 56);
  }, fonts);
  // the strip: two vertices across, N+1 along; the printed side faces up where it lies flat (and inward on the roll)
  const geo = new THREE.BufferGeometry(), pos = new Float32Array((N + 1) * 6), uv = new Float32Array((N + 1) * 4), idx = [];
  for (let i = 0; i <= N; i++) for (let j = 0; j < 2; j++) { uv[(i * 2 + j) * 2] = j; uv[(i * 2 + j) * 2 + 1] = 1 - i / N; }
  for (let i = 0; i < N; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3)); geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); geo.setIndex(idx);
  const group = new THREE.Group();
  scene.add(group);
  const front = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: print, color: 0xE9E7E3, roughness: 0.95, envMapIntensity: 0.12 }));   // toned down: the table candle burns right above it
  const back = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xF2F0EC, roughness: 0.9, side: THREE.BackSide, envMapIntensity: 0.3 }));
  front.castShadow = back.castShadow = true; front.receiveShadow = true;
  group.add(front, back);
  // the rod it is wound on, with turned knobs; a red ribbon and a paper tag while it is still rolled
  const oak = new THREE.MeshStandardMaterial({ color: 0x5A3C28, roughness: 0.62, envMapIntensity: 0.3 });
  const rod = new THREE.Group(); group.add(rod);
  const ROD_R = 0.0075;
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(ROD_R, ROD_R, W + 0.09, 16), oak); bar.rotation.z = Math.PI / 2; rod.add(bar);
  // a turned finial at each end, no wider than the rod stands above the table when the sheet lies open (CORE), so it never
  // goes into the cloth
  const KNOB = [[0, 0], [0.0095, 0], [0.0105, 0.003], [0.0085, 0.006], [0.012, 0.012], [0.0135, 0.018], [0.0115, 0.024], [0.006, 0.029], [0.002, 0.031], [0, 0.0312]];
  [-1, 1].forEach(sd => { const knob = lathe(KNOB, oak, 24); knob.rotation.z = -sd * Math.PI / 2; knob.position.x = sd * (W / 2 + 0.045); rod.add(knob); });
  const R0 = Math.sqrt(CORE * CORE + L * TH / Math.PI);
  const tie = new THREE.Group(); group.add(tie);
  const ribbon = new THREE.MeshStandardMaterial({ color: 0x8E2F2A, roughness: 0.35, envMapIntensity: 0.6 });
  const band = new THREE.Mesh(new THREE.CylinderGeometry(R0 + 0.0022, R0 + 0.0022, 0.026, 48, 1, true), ribbon); band.rotation.z = Math.PI / 2; band.position.x = 0.1; tie.add(band);
  [-1, 1].forEach(sd => { const end = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.003, 0.09), ribbon); end.position.set(0.1 + sd * 0.012, -R0 + 0.0055, R0 + 0.04); end.rotation.set(0.15, sd * 0.25, 0); tie.add(end); });
  const tag = lettered(160, 96, (g, w, h) => {
    g.fillStyle = "#F4EDDD"; g.fillRect(0, 0, w, h); g.strokeStyle = "#B5A795"; g.lineWidth = 3; g.strokeRect(4, 4, w - 8, h - 8);
    g.fillStyle = "#3E3326"; g.textAlign = "center"; g.font = '600 15px "Instrument Sans", system-ui, sans-serif'; spacing(g, 4); g.fillText("THIS WEEK", w / 2, 36);
    g.font = '500 36px "EB Garamond", Georgia, serif'; spacing(g, 0); g.fillText(`Week ${P.issue}`, w / 2, 78);
  }, fonts);
  const label = new THREE.Mesh(new THREE.PlaneGeometry(0.075, 0.045), new THREE.MeshStandardMaterial({ map: tag, roughness: 0.8 }));
  label.position.set(-0.08, R0 + 0.004, 0.006); label.rotation.x = -Math.PI / 2 + 0.25; tie.add(label);
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.7), new THREE.MeshBasicMaterial({ map: T.glow, color: 0xFFF3DC, transparent: true, opacity: 0,
    depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.rotation.x = -Math.PI / 2; halo.position.set(0, Y0 + 0.001, Z0 + 0.1);
  group.add(halo);
  const ease = t => t * t * (3 - 2 * t);
  function set(p) {   // p: 0 rolled up, 1 lying open
    const s = ease(Math.min(1, Math.max(0, p))) * L, R = Math.sqrt(CORE * CORE + (L - s) * TH / Math.PI), zc = Z0 + s, yc = Y0 + R;
    let phi = 0, r = R, wound = false;
    for (let i = 0; i <= N; i++) {
      const u = i / N * L;
      let y = Y0, z = Z0 + u;
      if (u > s) {
        phi = wound ? phi + (L / N) / Math.max(r, CORE) : (u - s) / R;
        wound = true;
        r = Math.max(CORE, R - TH * phi / (Math.PI * 2));
        z = zc + r * Math.sin(phi); y = yc - r * Math.cos(phi);
      }
      for (let j = 0; j < 2; j++) { const o = (i * 2 + j) * 3; pos[o] = (j ? 1 : -1) * W / 2; pos[o + 1] = y; pos[o + 2] = z; }
    }
    geo.attributes.position.needsUpdate = true;
    geo.computeVertexNormals(); geo.computeBoundingSphere();
    rod.position.set(0, yc, zc); rod.rotation.x = s / ((R0 + CORE) / 2);   // it turns as it travels
    tie.position.set(0, Y0 + R0, Z0); tie.visible = p < 0.02;              // the ribbon slips off as it starts to roll
  }
  set(0);
  // where the open sheet lies, corner by corner from the masthead's left (for pinning the readable broadsheet onto it)
  const corners = [[-W / 2, Z0], [W / 2, Z0], [W / 2, Z0 + L], [-W / 2, Z0 + L]].map(([x, z]) => new THREE.Vector3(x, Y0 + 0.0005, z));
  return { group, halo, set, corners, rod, rodR: ROD_R, aspect: W / L, size: { W, L, Z0 }, lift: 0, liftTo: 0, open: 0, openTo: 0, shown: 0 };
}

/* ---------- the doorway, which works as a screen ---------- */
function portal(scene, T, view) {
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(4.1, 6.1), new THREE.MeshBasicMaterial({ map: T.portal, fog: false }));
  plane.position.set(0, 3.05, Z1 - 0.45);
  scene.add(plane);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.glow, color: 0xFFFBF4, transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  glow.position.set(0, 3.4, Z1 + 1); glow.scale.set(11, 11, 1);
  scene.add(glow);
  const floorGlow = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), new THREE.MeshBasicMaterial({ map: T.glow, color: 0xFFFBF4, transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  floorGlow.rotation.x = -Math.PI / 2; floorGlow.position.set(0, 0.01, Z1 + 3);
  scene.add(floorGlow);
  // the week's finds as stars, one constellation per agent, brighter when more relevant
  const scouts = ORDER.filter(k => k !== "wells"), pos = [], col = [], size = [], phase = [], who = [];
  const lines = [];
  scouts.forEach((k, i) => {
    const ax = -1.4 + i * 0.7, ay = 3.25 + (i % 2 ? -0.32 : 0.3), c = new THREE.Color(H.agents[k].color);
    const pts = view.items.filter(it => it.scout === k).map(it => [ax + (H.hash01(`x${it.id}`) - 0.5) * 0.62, ay + (H.hash01(`y${it.id}`) - 0.5) * 0.56, it.rel])
      .sort((p, q) => p[0] - q[0]);
    pts.forEach(([x, y, r]) => { pos.push(x, y, Z1 - 0.4); col.push(c.r, c.g, c.b); size.push(0.6 + r * 0.32); phase.push(H.hash01(`${x}${y}`) * 6.28); who.push(i); });
    if (pts.length > 1) {
      const geo = new THREE.BufferGeometry().setFromPoints(pts.map(([x, y]) => new THREE.Vector3(x, y, Z1 - 0.41)));
      const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: 0.35, fog: false }));
      line.userData.k = k;
      scene.add(line);
      lines.push(line);
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute("size", new THREE.Float32BufferAttribute(size, 1));
  geo.setAttribute("phase", new THREE.Float32BufferAttribute(phase, 1));
  geo.setAttribute("who", new THREE.Float32BufferAttribute(who, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, focus: { value: -1 }, px: { value: 1 } },
    vertexShader: `attribute vec3 color; attribute float size; attribute float phase; attribute float who;
      uniform float time; uniform float focus; uniform float px; varying vec3 vC; varying float vA;
      void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
        float on = focus < -0.5 ? 1.0 : (abs(who - focus) < 0.5 ? 1.2 : 0.22);
        vA = (0.72 + 0.28 * sin(time * 1.4 + phase)) * on; vC = color; gl_PointSize = px * size * 56.0 / -mv.z; }`,
    fragmentShader: `varying vec3 vC; varying float vA; void main() { float r = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vC, smoothstep(0.5, 0.18, r) * vA);
      #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false,
  });
  scene.add(new THREE.Points(geo, mat));
  return { stars: mat, lines };
}

/* ---------- the agents as sculpted busts ---------- */
const Y = py => TOP - py * U;   // a height on the 200-unit portrait canvas, in the hall
const HEAD = { rx: 31 * U, ry: 37 * U, rz: 37 * U, at: (150 - 94) * U };   // the head ellipsoid, and its centre above the neck pivot
const clay = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.62, metalness: 0, envMapIntensity: 0.55 });
const fabric = c => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.92, sheen: 0.8, sheenRoughness: 0.6,
  sheenColor: new THREE.Color(c).lerp(new THREE.Color(0xFFFFFF), 0.45), envMapIntensity: 0.35 });
const glaze = c => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.45, envMapIntensity: 0.7 });
const ellipsoid = (sx, sy, sz, mat, seg = 40) => { const m = new THREE.Mesh(new THREE.SphereGeometry(1, seg, Math.round(seg * 0.7)), mat); m.scale.set(sx, sy, sz); return m; };

// the head, sculpted from one sphere: a fuller cranium, a jaw that narrows to the chin, a softly flattened face,
// cheeks, and a nose grown out of it, so the light runs over it in one smooth surface
function sculptHead(x, y, z) {
  let X = x, Yy = y, Z = z;
  if (Yy < 0) { const j = Math.pow(-Yy, 1.6); X *= 1 - 0.24 * j; Z *= 1 - 0.1 * j; }   // jaw to chin
  if (Z < 0) Z *= 1.1;                                                                  // the back of the head
  if (Yy > 0.25) X *= 1 + 0.04 * (Yy - 0.25);                                          // a broad brow
  const front = Math.max(0, Z);
  Z += 0.06 * front * Math.exp(-((Math.abs(X) - 0.5) ** 2) / 0.04 - ((Yy + 0.15) ** 2) / 0.05);   // cheeks
  Z += 0.16 * front * Math.exp(-(X * X) / 0.006 - ((Yy + 0.1) ** 2) / 0.03);                      // the nose
  return [X * HEAD.rx, Yy * HEAD.ry, Z * HEAD.rz];
}
function headGeometry() {
  const g = new THREE.SphereGeometry(1, 72, 56), pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setXYZ(i, ...sculptHead(pos.getX(i), pos.getY(i), pos.getZ(i)));
  g.computeVertexNormals();
  return g;
}

// the face's features, drawn flat, wrapped onto the sculpted head as if projected from in front
function faceGeometry() {
  const g = new THREE.PlaneGeometry(1, 1, 28, 28), pos = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const px = 70 + uv.getX(i) * 60, py = 66 + (1 - uv.getY(i)) * 60;   // FACE_BOX in portraits.py
    const u = (px - 100) / 31, v = (py - 94) / 37, d = u * u + v * v;
    const [X, Yy, Z] = sculptHead(u, -v, d < 1 ? Math.sqrt(1 - d) : 0);   // the same surface as the head, a hair in front of it
    pos.setXYZ(i, X * 1.008, Yy * 1.008, Z * 1.012 + 0.003);
  }
  g.computeVertexNormals();
  return g;
}

/* Her dress (Dec 2026, Adriana: the outfits were boxy, "add more flow"): a fitted bodice with sloping shoulders, a soft
   chest and a waist; her arms in sleeves, hanging at her sides with her hands folded in front of her waist (on her lap,
   under the table's top, as she sits); and a skirt from the waist that flares to a round hem in deep, soft folds that
   run a little on the slant, sways as she walks, and trails a little behind. Each agent's cut is her own (OUTFIT). */
// the bodice's line (turned on a lathe in `bust`), shared with what must lie clear of it; below the waist (0.67) it is
// her hips, always inside the skirt
const TORSO_PROF = [[0.001, 0.47], [0.255, 0.47], [0.28, 0.5], [0.282, 0.56], [0.272, 0.62], [0.258, 0.67], [0.262, 0.72], [0.28, 0.78],
  [0.288, 0.83], [0.282, 0.87], [0.262, 0.905], [0.215, 0.935], [0.155, 0.962], [0.1, 0.988], [0.066, 1.004], [0.001, 1.014]];
const TORSO_F = 0.66, TORSO_B = 0.52;   // the bodice's depth in front and behind, as a share of its width
const torsoLine = () => new THREE.SplineCurve(TORSO_PROF.map(([r, y]) => new THREE.Vector2(r, y))).getPoints(48);
const torsoSquare = c2 => 1 + 0.05 * Math.pow(c2, 4);   // a little broader across than deep (c2: |sin| of the turn)
// a point of the lathe's surface (x = r sin, z = r cos) as the bodice is shaped: broader across, deeper in front, with
// a soft swell across the chest
function shapeTorso(x, y, z) {
  const r = Math.hypot(x, z) || 1, cs = z / r, Y_ = Math.max(0.47, y);
  let Z = z * (z > 0 ? TORSO_F : TORSO_B);
  if (z > 0) Z += 0.026 * Math.exp(-(((Y_ - 0.81) / 0.06) ** 2)) * cs ** 3 * Math.min(1, r / 0.2);
  return [x * torsoSquare(Math.abs(x) / r), Y_, Z];
}
const bodiceFront = y => {   // how far the bodice comes forward at height y, on her middle line
  const P = torsoLine();
  for (let i = 0; i < P.length - 1; i++) if (y >= P[i].y && y <= P[i + 1].y) return shapeTorso(0, y, P[i].x + (P[i + 1].x - P[i].x) * (y - P[i].y) / (P[i + 1].y - P[i].y))[2];
  return 0;
};
// the skirt's side line, from inside the bodice at the waist to the hem
const ROBE_SIDE = [[0.24, 0.7], [0.268, 0.665], [0.287, 0.61], [0.302, 0.55], [0.312, 0.48], [0.33, 0.3], [0.35, 0.05], [0.369, -0.3], [0.384, -0.55],
  [0.394, FOOT + 0.1], [0.398, FOOT + 0.04], [0.39, FOOT + 0.01], [0.365, FOOT]];
const robeLine = () => new THREE.SplineCurve(ROBE_SIDE.map(([r, y]) => new THREE.Vector2(r, y))).getPoints(96).map(v => [v.x, Math.max(FOOT, v.y)]);
// each agent's cut: how many folds and how deep, a train behind, a bustle (Wells), the lab coat over her dress (Elion),
// her sleeves (radii from the shoulder to the wrist), and what she wears at the waist
const OUTFIT = {
  trota: { folds: 9, amp: 0.085, train: 0.08, sleeve: [0.062, 0.066, 0.06, 0.055, 0.055, 0.058], waist: "girdle", chevron: true },
  gilbreth: { folds: 8, amp: 0.065, train: 0.04, sleeve: [0.06, 0.064, 0.058, 0.052, 0.047, 0.045], waist: "band", cuffs: true },
  elion: { folds: 7, amp: 0.055, train: 0.05, sleeve: [0.062, 0.066, 0.061, 0.055, 0.051, 0.053], coat: true },
  lamarr: { folds: 11, amp: 0.095, train: 0.08, sleeve: [0.056, 0.058, 0.053, 0.048, 0.043, 0.041], waist: "sash" },
  walker: { folds: 8, amp: 0.07, train: 0.06, sleeve: [0.064, 0.08, 0.064, 0.053, 0.047, 0.045], waist: "belt", cuffs: true },
  wells: { folds: 9, amp: 0.045, train: 0.04, bustle: 0.1, sleeve: [0.068, 0.098, 0.088, 0.056, 0.046, 0.044], buttons: true, cuffs: true },
};
// her arms: from inside her shoulder, down her side to the elbow, then forward to her hands, folded in front of her
// waist (on her lap, under the table's top, as she sits). Mirrored for the left (s = -1)
const ARM = s => [[s * 0.19, 0.862, -0.005], [s * 0.305, 0.862, 0], [s * 0.35, 0.775, -0.008], [s * 0.352, 0.714, 0.02], [s * 0.27, 0.708, 0.14], [s * 0.095, 0.708, 0.212]];
function armCurve(s) { return new THREE.CatmullRomCurve3(ARM(s).map(p => new THREE.Vector3(...p)), false, "centripetal"); }
// a sleeve's radius along the arm (t from shoulder to wrist), from the cut's radii at the arm's points
function sleeveRadius(curve, radii) {
  const pts = ARM(1), L = [0];
  for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(...pts[i].map((v, j) => v - pts[i - 1][j])));
  const knots = L.map(l => l / L[L.length - 1]);
  return t => {
    let i = 0;
    while (i < knots.length - 2 && t > knots[i + 1]) i++;
    const f = THREE.MathUtils.clamp((t - knots[i]) / (knots[i + 1] - knots[i]), 0, 1), e = f * f * (3 - 2 * f);
    return radii[i] + (radii[i + 1] - radii[i]) * e;
  };
}
// points all over a sleeve's surface (for what must lie clear of it)
function sleevePoints(s, radii, nt = 160, na = 40) {
  const c = armCurve(s), rad = sleeveRadius(c, radii), out = [], fr = c.computeFrenetFrames(nt, false);
  for (let i = 0; i <= nt; i++) {
    const t = i / nt, P = c.getPointAt(t), N = fr.normals[i], B = fr.binormals[i], r = rad(t);
    for (let j = 0; j < na; j++) { const a = j / na * Math.PI * 2, cs = Math.cos(a), sn = Math.sin(a); out.push([P.x + r * (cs * N.x + sn * B.x), P.y + r * (cs * N.y + sn * B.y), P.z + r * (cs * N.z + sn * B.z)]); }
  }
  const sh = ARM(s)[1];   // and the round of her shoulder
  for (let i = 0; i < 400; i++) { const u = Math.acos(1 - 2 * (i + 0.5) / 400), v = i * 2.399963; out.push([sh[0] + radii[1] * Math.sin(u) * Math.cos(v), sh[1] + radii[1] * Math.cos(u), sh[2] + radii[1] * Math.sin(u) * Math.sin(v)]); }
  return out;
}

/* What hangs from her head and lies on her shoulders (Dec 2026, Adriana: Trota's veil was cut off by her body as she
   walked): one sheet, with a little thickness, from her head down to a hem on her shoulders and back. Its top turns
   with her head and its hem stays on her shoulders; between them it twists by degrees, each row turning `w` of the way
   her head does (1 where it lies on her head, 0 where it lies on her body), so it never shrinks as it twists. It is
   built clear of everything it could meet: pushed out, row by row, until its inside is clear of her torso and the
   robe's top (by REACH, how far they come out at each height and turn) and of what her head carries (ellipsoids), in
   every pose her head takes (turned either way as far as she looks, up and down, tilted), then smoothed, never in. */
const REACH = {};
function reach(k = "trota") {   // how far her bodice, the skirt's top, and her arms come out from her middle line: [turn][height], seated
  if (REACH[k]) return REACH[k];
  const NT = 360, Y0 = 0.47, DY = 0.004, NY = Math.ceil((1.05 - Y0) / DY) + 1, far = new Float32Array(NT * NY);
  const mark = (line, shape) => {
    for (let i = 0; i < line.length - 1; i++) {
      const [r0, y0] = line[i], [r1, y1] = line[i + 1];
      const b0 = Math.ceil((Math.min(y0, y1) - Y0) / DY), b1 = Math.floor((Math.max(y0, y1) - Y0) / DY);
      for (let b = Math.max(0, b0); b <= Math.min(NY - 1, b1); b++) {
        const y = Y0 + b * DY, r = Math.abs(y1 - y0) < 1e-9 ? Math.max(r0, r1) : r0 + (r1 - r0) * (y - y0) / (y1 - y0);
        for (let j = 0; j < 720; j++) {
          const ph = j / 720 * Math.PI * 2, [x, z] = shape(r * Math.sin(ph), r * Math.cos(ph), y);
          const t = Math.floor(((Math.atan2(x, z) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2) * NT) % NT, o = t * NY + b;
          far[o] = Math.max(far[o], Math.hypot(x, z));
        }
      }
    }
  };
  mark(torsoLine().map(v => [v.x, Math.max(0.47, v.y)]), (x, z, y) => { const q = shapeTorso(x, y, z); return [q[0], q[2]]; });
  const o = OUTFIT[k] || OUTFIT.trota;
  mark(robeLine().filter(([, y]) => y >= 0.4), (x, z, y) => { const q = robeShape(o, x, y, z, 0); return [q[0], q[2]]; });
  [-1, 1].forEach(sd => sleevePoints(sd, o.sleeve).forEach(([x, y, z]) => {   // her arms
    const b = Math.round((y - Y0) / DY); if (b < 0 || b >= NY) return;
    const t = Math.floor(((Math.atan2(x, z) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2) * NT) % NT, i = t * NY + b;
    far[i] = Math.max(far[i], Math.hypot(x, z));
  }));
  const at = (th, y) => {   // the farthest reach near this turn and height (the neighbouring bins too: never short)
    const b = Math.round((y - Y0) / DY);
    if (b < -1 || b > NY) return 0;
    const t = Math.floor((((th % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2) * NT);
    let m = 0;
    for (let dt = -1; dt <= 1; dt++) for (let db = -1; db <= 1; db++) { const bb = THREE.MathUtils.clamp(b + db, 0, NY - 1); m = Math.max(m, far[((t + dt + NT) % NT) * NY + bb]); }
    return m;
  };
  return (REACH[k] = at);
}
// her head's motion about the neck, as the frame loop sets it (the neck tilts, then the head nods and turns), taken `w`
// of the way: a 3x4 matrix in a flat array
const PIVOT_Y = Y(150);
function headMotion(w, tilt, nod, yaw, out = new Float64Array(12)) {
  const a = w * tilt, b = w * nod, c = w * yaw, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c);
  // Rz(a) * Rx(b) * Ry(c)
  const m00 = ca * cc - sa * sb * sc, m01 = -sa * cb, m02 = ca * sc + sa * sb * cc;
  const m10 = sa * cc + ca * sb * sc, m11 = ca * cb, m12 = sa * sc - ca * sb * cc;
  const m20 = -cb * sc, m21 = sb, m22 = cb * cc;
  out[0] = m00; out[1] = m01; out[2] = m02; out[3] = -m01 * PIVOT_Y;
  out[4] = m10; out[5] = m11; out[6] = m12; out[7] = PIVOT_Y - m11 * PIVOT_Y;
  out[8] = m20; out[9] = m21; out[10] = m22; out[11] = -m21 * PIVOT_Y;
  return out;
}
const POSES = [];
[-0.75, -0.4, 0, 0.4, 0.75].forEach(yaw => [-0.32, 0, 0.28].forEach(nod => [-0.1, 0, 0.1].forEach(tilt => POSES.push([tilt, nod, yaw]))));
function sheet({ grid, w, push, heads, gap = 0.012, thick, mat, k }) {
  // grid[r][c]: [x, y, z] the inside of the sheet as drawn; w[r]: how far row r turns with her head; push[r]: whether
  // row r may be pushed out (the rows on her head are drawn clear already); heads: ellipsoids her head carries, at rest
  const R = grid.length, N = grid[0].length, far = reach(k);
  const th = grid.map(row => row.map(([x, , z]) => Math.atan2(x, z)));
  const rho = grid.map(row => row.map(([x, , z]) => Math.hypot(x, z)));
  const inv = POSES.map(() => new Float64Array(12));
  POSES.forEach(([t, n, yw], i) => {   // the head's own motion, and its inverse (a rotation: the transpose)
    const m = headMotion(1, t, n, yw), q = inv[i];
    q[0] = m[0]; q[1] = m[4]; q[2] = m[8]; q[4] = m[1]; q[5] = m[5]; q[6] = m[9]; q[8] = m[2]; q[9] = m[6]; q[10] = m[10];
    q[3] = -(q[0] * m[3] + q[1] * m[7] + q[2] * m[11]); q[7] = -(q[4] * m[3] + q[5] * m[7] + q[6] * m[11]); q[11] = -(q[8] * m[3] + q[9] * m[7] + q[10] * m[11]);
  });
  const ap = (m, x, y, z) => [m[0] * x + m[1] * y + m[2] * z + m[3], m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11]];
  const rowM = [];   // each row's share of every pose, worked out once
  const clear = (r, x, y, z) => {   // is this point of row r clear of everything, in every pose?
    const Mr = rowM[r] || (rowM[r] = POSES.map(([t, n, yw]) => headMotion(w[r], t, n, yw)));
    for (let i = 0; i < POSES.length; i++) {
      const [px, py, pz] = ap(Mr[i], x, y, z);
      if (Math.hypot(px, pz) < far(Math.atan2(px, pz), py) + gap) return false;
      const [hx, hy, hz] = ap(inv[i], px, py, pz);
      for (const e of heads) {
        const dx = (hx - e.c[0]) / (e.r[0] + gap), dy = (hy - e.c[1]) / (e.r[1] + gap), dz = (hz - e.c[2]) / (e.r[2] + gap);
        if (dx * dx + dy * dy + dz * dz < 1) return false;
      }
    }
    return true;
  };
  const need = rho.map(row => row.slice());
  for (let r = 0; r < R; r++) {
    if (!push[r]) continue;
    for (let c = 0; c < N; c++) {
      const y = grid[r][c][1];
      for (let k = 0; k < 60 && !clear(r, need[r][c] * Math.sin(th[r][c]), y, need[r][c] * Math.cos(th[r][c])); k++) need[r][c] += 0.004;
    }
  }
  // how far each point had to go, smoothed, never less: the most of each point's neighbours, then their mean (never less
  // than the point's own); the sheet's own shape (its waves) is kept
  let out = need.map((row, r) => row.map((v, c) => v - rho[r][c]));
  for (let pass = 0; pass < 2; pass++) {
    const mx = out.map((row, r) => row.map((v, c) => { if (!push[r]) return v; let m = v; for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { const rr = r + dr, cc = c + dc; if (rr >= 0 && rr < R && cc >= 0 && cc < N && push[rr]) m = Math.max(m, out[rr][cc]); } return m; }));
    out = mx.map((row, r) => row.map((v, c) => { if (!push[r]) return v; let s = 0, k = 0; for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { const rr = r + dr, cc = c + dc; if (rr >= 0 && rr < R && cc >= 0 && cc < N && push[rr]) { s += mx[rr][cc]; k++; } } return s / k; }));
  }
  const inner = grid.map((row, r) => row.map(([x, y, z], c) => { const q = rho[r][c] + out[r][c]; return push[r] ? [q * Math.sin(th[r][c]), y, q * Math.cos(th[r][c])] : [x, y, z]; }));
  for (let r = 0; r < R; r++) if (push[r]) for (let c = 0; c < N; c++) {   // and anything the smoothing left short, out again
    const p = inner[r][c];
    for (let k = 0; k < 30 && !clear(r, ...p); k++) { const f = (Math.hypot(p[0], p[2]) + 0.003) / Math.hypot(p[0], p[2]); p[0] *= f; p[2] *= f; }
  }
  // the outside, `thick` out along the surface's own normal
  const V = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const nrm = inner.map((row, r) => row.map((p, c) => {
    const du = V(row[Math.min(N - 1, c + 1)], row[Math.max(0, c - 1)]), dv = V(inner[Math.min(R - 1, r + 1)][c], inner[Math.max(0, r - 1)][c]);
    let n = [du[1] * dv[2] - du[2] * dv[1], du[2] * dv[0] - du[0] * dv[2], du[0] * dv[1] - du[1] * dv[0]];
    const out = [p[0], p[1] - Math.min(p[1], PIVOT_Y + HEAD.at), p[2]];   // away from her middle line, and up over her head
    if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0) n = n.map(v => -v);
    const l = Math.hypot(...n) || 1;
    return n.map(v => v / l);
  }));
  const outer = inner.map((row, r) => row.map((p, c) => p.map((v, i) => v + nrm[r][c][i] * thick(r))));
  // one mesh: outside, inside, and the edges between them (the two front edges, the hem, the top), each face turned out
  const pos = [], wt = [], idx = [];
  const vert = (p, r) => { pos.push(...p); wt.push(w[r]); return pos.length / 3 - 1; };
  const quad = (a, b, c, d, want) => {   // a b / c d, facing `want`
    const P = i => pos.slice(i * 3, i * 3 + 3), e1 = V(P(b), P(a)), e2 = V(P(c), P(a));
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    if (n[0] * want[0] + n[1] * want[1] + n[2] * want[2] >= 0) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
  };
  const O = outer.map((row, r) => row.map(p => vert(p, r))), I = inner.map((row, r) => row.map(p => vert(p, r)));
  for (let r = 0; r < R - 1; r++) for (let c = 0; c < N - 1; c++) {
    quad(O[r][c], O[r][c + 1], O[r + 1][c], O[r + 1][c + 1], nrm[r][c]);
    quad(I[r][c], I[r][c + 1], I[r + 1][c], I[r + 1][c + 1], nrm[r][c].map(v => -v));
  }
  const edge = (cells, want) => {   // cells: [r, c] along an edge; a strip from outside to inside, with its own corners
    const E = cells.map(([r, c]) => [vert(outer[r][c], r), vert(inner[r][c], r)]);
    for (let i = 0; i < E.length - 1; i++) quad(E[i][0], E[i + 1][0], E[i][1], E[i + 1][1], want(cells[i]));
  };
  const along = (r, c, dr, dc) => V(inner[THREE.MathUtils.clamp(r + dr, 0, R - 1)][THREE.MathUtils.clamp(c + dc, 0, N - 1)], inner[r][c]);
  edge([...Array(R).keys()].map(r => [r, 0]), ([r, c]) => along(r, c, 0, -1).map((v, i) => -along(r, c, 0, 1)[i]));
  edge([...Array(R).keys()].map(r => [r, N - 1]), ([r, c]) => along(r, c, 0, 1).map((v, i) => -along(r, c, 0, -1)[i]));
  edge([...Array(N).keys()].map(c => [R - 1, c]), ([r, c]) => along(r, c, -1, 0).map(v => -v));
  edge([...Array(N).keys()].map(c => [0, c]), ([r, c]) => along(r, c, 1, 0).map(v => -v));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  geo.computeBoundingSphere(); geo.boundingSphere.radius += 0.12;   // as it turns with her head
  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.part = "sheet";
  // turning with her head: each row's own share of the motion, applied to where it rests
  const rest = Float32Array.from(pos), restN = Float32Array.from(geo.attributes.normal.array);
  const ws = [...new Set(wt)], which = Uint8Array.from(wt.map(v => ws.indexOf(v))), mats = ws.map(() => new Float64Array(12));
  let last = null;
  const pose = (tilt, nod, yaw) => {
    if (last && Math.abs(last[0] - tilt) < 0.0015 && Math.abs(last[1] - nod) < 0.0015 && Math.abs(last[2] - yaw) < 0.0015) return false;
    last = [tilt, nod, yaw];
    ws.forEach((v, i) => headMotion(v, tilt, nod, yaw, mats[i]));
    const P = geo.attributes.position.array, Nn = geo.attributes.normal.array;
    for (let i = 0, n = which.length; i < n; i++) {
      const m = mats[which[i]], o = i * 3, x = rest[o], y = rest[o + 1], z = rest[o + 2], a = restN[o], b = restN[o + 1], c = restN[o + 2];
      P[o] = m[0] * x + m[1] * y + m[2] * z + m[3]; P[o + 1] = m[4] * x + m[5] * y + m[6] * z + m[7]; P[o + 2] = m[8] * x + m[9] * y + m[10] * z + m[11];
      Nn[o] = m[0] * a + m[1] * b + m[2] * c; Nn[o + 1] = m[4] * a + m[5] * b + m[6] * c; Nn[o + 2] = m[8] * a + m[9] * b + m[10] * c;
    }
    geo.attributes.position.needsUpdate = true; geo.attributes.normal.needsUpdate = true;
    return true;
  };
  return { mesh, pose };
}
const smooth = (a, b, x) => { const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const HEAD_Y = () => PIVOT_Y + HEAD.at;   // the head's centre, at rest
// Trota's veil: over her head (round her wimple, open in front of it), falling from her head over her shoulders and down
// her back, its front edges coming forward a little over her shoulders, its hem lower behind
function veilSheet(mat, k = "trota") {
  const hc = HEAD_Y() + 0.01, ex = HEAD.rx * 1.3, ey = HEAD.ry * 1.3, ez = HEAD.rz * 1.28, PSI = Math.PI * 0.56, N = 56, RH = 16, RD = 30;
  const grid = [], w = [], push = [];
  const open = v => 1.15 - 0.22 * v;   // half the opening in front, from her head (1.15) to the hem
  for (let r = 0; r < RH; r++) {   // over her head: the hood
    const ps = 0.03 + (PSI - 0.03) * r / (RH - 1), o = open(0), row = [];
    for (let c = 0; c < N; c++) { const t = o + (Math.PI * 2 - 2 * o) * c / (N - 1); row.push([ex * Math.sin(ps) * Math.sin(t), hc + ey * Math.cos(ps), ez * Math.sin(ps) * Math.cos(t)]); }
    grid.push(row); w.push(1); push.push(false);
  }
  const y0 = hc + ey * Math.cos(PSI), a0 = ex * Math.sin(PSI), b0 = ez * Math.sin(PSI);
  for (let r = 1; r <= RD; r++) {   // and down over her shoulders
    const v = r / RD, o = open(v), row = [];
    for (let c = 0; c < N; c++) {
      const t = o + (Math.PI * 2 - 2 * o) * c / (N - 1), back = (1 - Math.cos(t)) / 2;   // 0 in front, 1 behind
      // its hem low down her back, over her upper arms at her sides (above her elbows), curving up toward its front
      // edges (above the table's top, as she sits close to it)
      const hem = 0.81 - 0.23 * back * back, y = y0 + (hem - y0) * v, f = Math.pow(v, 0.6);   // drawn a little inside her: pushed out, it lies on her shoulders
      const a = a0 + (0.34 - a0) * f, b = b0 + (0.27 - b0) * f, rr = 1 / Math.hypot(Math.sin(t) / a, Math.cos(t) / b);
      row.push([rr * Math.sin(t), y, rr * Math.cos(t)]);
    }
    grid.push(row); w.push(+smooth(0.98, 1.17, y0 + (0.62 - y0) * v).toFixed(3)); push.push(true);
  }
  const hc0 = HEAD_Y();
  return sheet({ grid, w, push, mat, k, thick: () => 0.007,
    heads: [{ c: [0, hc0 - 0.02, 0], r: [HEAD.rx * 1.14, HEAD.ry * 1.22, HEAD.rz * 1.14] }] });   // her wimple, and her head inside it
}
// Lamarr's long hair: from under her cap, behind her ears, down her back below her shoulders and forward over them,
// in waves
function hairSheet(mat, k = "lamarr") {
  const hc = HEAD_Y(), N = 52, RS = 40, top = hc + 0.1;
  const grid = [], w = [], push = [];
  for (let r = 0; r < RS; r++) {
    const v = r / (RS - 1), row = [];
    const o = v < 0.42 ? 1.78 : 1.78 - (1.78 - 0.78) * smooth(0.42, 1, v);   // behind her ears, then forward over her shoulders
    for (let c = 0; c < N; c++) {
      const t = o + (Math.PI * 2 - 2 * o) * c / (N - 1), back = (1 - Math.cos(t)) / 2;
      // over her shoulders onto her chest (above the table's top, as she sits at it), lower behind, in locks
      const hem = 0.85 - 0.16 * back + 0.018 * Math.sin(t * 11) + 0.01 * Math.sin(t * 5), y = top + (hem - top) * v;
      const f = Math.pow(v, 0.7), a = 0.17 + (0.33 - 0.17) * f, b = 0.225 + (0.25 - 0.225) * f;
      const wave = 0.016 * v * (0.5 + 0.5 * Math.sin(t * 9 + v * 5)), rr = 1 / Math.hypot(Math.sin(t) / a, Math.cos(t) / b) + wave;
      row.push([rr * Math.sin(t), y, rr * Math.cos(t)]);
    }
    grid.push(row); w.push(+smooth(1.0, 1.22, top + (0.75 - top) * v).toFixed(3)); push.push(true);
  }
  return sheet({ grid, w, push, mat, k, gap: 0.01, thick: r => 0.004 + 0.01 * Math.min(1, r / 6, (RS - 1 - r) / 8),   // thin at the top, under her cap, and at its ends
    heads: [{ c: [0, hc, 0], r: [HEAD.rx * 1.02, HEAD.ry, HEAD.rz * 1.1] },   // her head (as far out as it comes behind)
      ...[-1, 1].flatMap(s => [{ c: [s * HEAD.rx * 0.97, hc - 0.03, -0.012], r: [0.03, 0.04, 0.032] },   // her ears
        { c: [s * 31.6 * U, hc - 14 * U, 0.02], r: [0.016, 0.016, 0.016] }, { c: [s * 31.8 * U, hc - 22 * U, 0.015], r: [0.02, 0.02, 0.02] }])] });   // and earrings
}

function bust(k, c, faceTex) {
  const skin = clay(c.skin), hair = glaze(c.hair), cloth = fabric(c.cloth), trim = fabric(c.trim), accent = glaze(c.accent);
  const o = OUTFIT[k];
  const body = dressMaterial(c, o, false), sleeveMat = fabric(c.cloth);
  // the bodice: its line turned on a lathe, then shaped (shapeTorso): sloping shoulders, a soft chest, a waist; below
  // the waist her hips, always inside the skirt
  const torso = new THREE.LatheGeometry(torsoLine(), 96), tp = torso.attributes.position;
  for (let i = 0; i < tp.count; i++) tp.setXYZ(i, ...shapeTorso(tp.getX(i), tp.getY(i), tp.getZ(i)));
  torso.computeVertexNormals();
  const bodyMesh = new THREE.Mesh(torso, body);
  const front = bodiceFront;
  const extra = [];
  const put = (m, x, y, z) => { m.position.set(x, y, z); extra.push(m); return m; };
  const neckMesh = put(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.074, Y(118) - Y(172), 40, 1, true), skin), 0, (Y(118) + Y(172)) / 2, -0.01);
  // her arms, in sleeves of her cut, with her hands folded in front of her waist
  [-1, 1].forEach(sd => {
    const cv = armCurve(sd), rad = sleeveRadius(cv, o.sleeve), NT = 64, NA = 28, fr = cv.computeFrenetFrames(NT, false), pos = [], idx = [];
    for (let i = 0; i <= NT; i++) {
      const t = i / NT, P = cv.getPointAt(t), N = fr.normals[i], B = fr.binormals[i], r = rad(t);
      for (let j = 0; j <= NA; j++) { const q = j / NA * Math.PI * 2, cs = Math.cos(q), sn = Math.sin(q); pos.push(P.x + r * (cs * N.x + sn * B.x), P.y + r * (cs * N.y + sn * B.y), P.z + r * (cs * N.z + sn * B.z)); }
    }
    for (let i = 0; i < NT; i++) for (let j = 0; j < NA; j++) { const a0 = i * (NA + 1) + j, b0 = a0 + NA + 1; idx.push(a0, b0, a0 + 1, b0, b0 + 1, a0 + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    // which way the faces turn depends on the frames: turn them outward if need be
    const nn = g.attributes.normal, mid = cv.getPointAt(0.5); if ((pos[3 * (NT / 2 * (NA + 1)) ] - mid.x) * nn.getX(NT / 2 * (NA + 1)) + (pos[3 * (NT / 2 * (NA + 1)) + 1] - mid.y) * nn.getY(NT / 2 * (NA + 1)) + (pos[3 * (NT / 2 * (NA + 1)) + 2] - mid.z) * nn.getZ(NT / 2 * (NA + 1)) < 0) { for (let q = 0; q < idx.length; q += 3) [idx[q + 1], idx[q + 2]] = [idx[q + 2], idx[q + 1]]; g.setIndex(idx); g.computeVertexNormals(); }
    extra.push(new THREE.Mesh(g, sleeveMat));
    const sh = ARM(sd)[1];
    put(ellipsoid(o.sleeve[1], o.sleeve[1], o.sleeve[1], sleeveMat, 28), ...sh);   // the round of her shoulder
    const st = cv.getPointAt(0), r0 = rad(0);
    put(ellipsoid(r0, r0, r0, sleeveMat, 20), st.x, st.y, st.z);   // and the sleeve closed where it starts, deep in her shoulder
    const end = cv.getPointAt(1), tan = cv.getTangentAt(1), re = rad(1);
    put(ellipsoid(re * 0.98, re * 0.98, re * 0.98, o.cuffs ? trim : sleeveMat, 24), end.x, end.y, end.z);   // the sleeve's end (a cuff of her collar's colour)
    // her hand, out of the sleeve toward her middle; the right resting over the left
    const hand = ellipsoid(0.038, 0.024, 0.066, skin, 24), at = end.clone().addScaledVector(tan, 0.048);
    hand.position.set(at.x, at.y + (sd > 0 ? 0.012 : -0.002), at.z);
    hand.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tan.clone().setY(0).normalize());
    extra.push(hand);
  });
  // clothes: a collar, a neckline, a brooch, pearls; and at her waist, a band, a belt, a sash, or a girdle
  if (["gilbreth", "walker", "wells"].includes(k)) {
    const collar = put(new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.022, 12, 40), trim), 0, Y(145), 0.005); collar.rotation.x = Math.PI / 2 - 0.25; collar.scale.set(1, 0.8, 1);
  }
  if (k === "gilbreth") {   // her tie: a knot under the collar, and its blade lying on her chest, down to a point
    const y0 = 0.985, y1 = 0.855;
    // a ribbon, finely divided so that it can follow her chest: narrow under the knot, widening, then to a point
    const g = new THREE.PlaneGeometry(1, 1, 4, 24), gp = g.attributes.position;
    const width = t => (t < 0.08 ? 0.012 + 0.08 * t : t < 0.78 ? 0.0184 + 0.0046 * (t - 0.08) / 0.7 : 0.023 * (1 - (t - 0.78) / 0.22));
    for (let i = 0; i < gp.count; i++) {   // each point set out from the bodice at its own height
      const t = 0.5 - gp.getY(i), y = y0 + (y1 - y0) * t, x = gp.getX(i) * 2 * width(t);
      const lp = torsoLine(); let r = 0.2; for (let j = 0; j < lp.length - 1; j++) if (y >= lp[j].y && y <= lp[j + 1].y) r = lp[j].x + (lp[j + 1].x - lp[j].x) * (y - lp[j].y) / (lp[j + 1].y - lp[j].y);
      gp.setXYZ(i, x, y, front(y) * Math.sqrt(Math.max(0, 1 - (x / r) ** 2)) + 0.007);   // across her chest as it curves at that height
    }
    g.computeVertexNormals();
    put(new THREE.Mesh(g, glaze(c.accent).clone()), 0, 0, 0).material.side = THREE.DoubleSide;
    put(ellipsoid(0.016, 0.014, 0.012, accent, 16), 0, y0 + 0.004, front(y0) + 0.012);
  }
  if (k === "walker") put(ellipsoid(0.026, 0.026, 0.012, accent), 0, Y(168), front(Y(168)) + 0.01);
  if (k === "wells") put(ellipsoid(0.033, 0.027, 0.012, accent), 0, Y(167), front(Y(167)) + 0.01);
  if (k === "elion") for (let i = -2; i <= 2; i++) put(ellipsoid(0.017, 0.017, 0.017, trim, 12), i * 0.034, Y(147) - Math.abs(i) * -0.006 - 0.012, 0.07 - Math.abs(i) * 0.012);
  const ring = (y0, h, out, mat, bulge = 0) => {   // a band round her waist, lying on the bodice (or the skirt's top)
    const P = [[0, y0], [out, y0], [out + bulge, y0 + h / 2], [out, y0 + h], [0, y0 + h]].map(([d, y]) => [d, y]);
    const lp = torsoLine(), rAt = y => { for (let i = 0; i < lp.length - 1; i++) if (y >= lp[i].y && y <= lp[i + 1].y) return lp[i].x + (lp[i + 1].x - lp[i].x) * (y - lp[i].y) / (lp[i + 1].y - lp[i].y); return 0.26; };
    const skirt = y => { const R = robeLine(); for (let i = 0; i < R.length - 1; i++) { const [r0, ya] = R[i], [r1, yb] = R[i + 1]; if (y <= ya && y >= yb) return r0 + (r1 - r0) * (y - ya) / (yb - ya); } return 0; };
    const g = new THREE.LatheGeometry(P.map(([d, y]) => new THREE.Vector2(Math.max(rAt(y), skirt(y) * 0.98) + d, y)), 96), gp = g.attributes.position;
    for (let i = 0; i < gp.count; i++) { const q = shapeTorso(gp.getX(i), gp.getY(i), gp.getZ(i)); gp.setXYZ(i, q[0], gp.getY(i), q[2] * (gp.getZ(i) > 0 ? 1.04 : 1.08)); }
    g.computeVertexNormals();
    return put(new THREE.Mesh(g, mat), 0, 0, 0);
  };
  const W0 = 0.648;   // her waist
  if (o.waist === "band") ring(W0, 0.04, 0.012, fabric(c.deep));
  if (o.waist === "belt") { ring(W0 + 0.004, 0.034, 0.012, glaze(c.deep)); put(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.042, 0.012), accent), 0, W0 + 0.021, front(0.67) + 0.03); }
  if (o.waist === "sash") {   // a soft sash, tied in a bow behind her left hip, its ends falling a little way
    const sash = fabric(new THREE.Color(c.cloth).lerp(new THREE.Color(0xFFFFFF), 0.35).getHex());
    ring(W0 - 0.01, 0.06, 0.012, sash, 0.006);
    const bx = -0.2, bz = -0.17, by = W0 + 0.02;
    [-1, 1].forEach(sd => { const l = put(ellipsoid(0.05, 0.03, 0.022, sash, 20), bx + sd * 0.045 * 0.6, by + 0.008, bz - sd * 0.045 * 0.8); l.rotation.set(0, 0.65, sd * 0.35); });
    put(ellipsoid(0.022, 0.024, 0.02, sash, 16), bx, by, bz - 0.012);
    [-1, 1].forEach(sd => { const t = put(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, 0.008), sash), bx + sd * 0.025, by - 0.09, bz - 0.03); t.rotation.set(-0.12, 0.65, sd * 0.12); });
  }
  if (o.waist === "girdle") {   // a cord at her hips, knotted at her right side
    const cord = glaze(c.trim), y = 0.6;
    const R = robeLine(); let rr = 0.3; for (let i = 0; i < R.length - 1; i++) if (y <= R[i][1] && y >= R[i + 1][1]) rr = R[i][0];
    const g = new THREE.TorusGeometry(1, 0.012 / rr, 10, 96), gp = g.attributes.position;
    for (let i = 0; i < gp.count; i++) { const x = gp.getX(i) * rr, z = gp.getY(i) * rr, q = robeShape(o, x, y, z, 1); gp.setXYZ(i, q[0] * 1.03, y + gp.getZ(i) * rr, q[2] * 1.05); }
    g.computeVertexNormals();
    put(new THREE.Mesh(g, cord), 0, 0, 0);
    const kx = 0.3, kz = 0.07;
    put(ellipsoid(0.02, 0.018, 0.018, cord, 14), kx, y - 0.004, kz);
    [0, 1].forEach(i => { const e = put(new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.09, 8), cord), kx + 0.005 + i * 0.012, y - 0.05, kz + 0.01 - i * 0.015); e.rotation.z = 0.06 + i * 0.05; });
  }
  if (o.chevron) [-1, 1].forEach(sd => {   // the band at her neckline, as in her portrait: a chevron, point down
    const pts = []; for (let i = 0; i <= 12; i++) { const f = i / 12, x = sd * 0.1 * f, y = 0.85 + 0.07 * f; pts.push(new THREE.Vector3(x, y, front(y) * Math.sqrt(Math.max(0, 1 - (x / 0.28) ** 2)) + 0.006)); }
    put(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.007, 8), trim), 0, 0, 0);
  });
  if (o.buttons) for (let i = 0; i < 6; i++) { const y = 0.955 - i * 0.05; put(ellipsoid(0.012, 0.012, 0.007, accent, 12), 0, y, front(y) + 0.004); }
  if (o.coat) [0.69, 0.635].forEach(y => put(ellipsoid(0.011, 0.011, 0.006, glaze(0xD9D4CB), 12), 0, y, front(Math.max(y, 0.67)) + 0.006));
  // the head, on a pivot at the neck: tilt in `neck`, turn in `turn`
  const neck = new THREE.Group(), turn = new THREE.Group();
  neck.position.set(0, Y(150), 0);
  neck.add(turn);
  const head = new THREE.Group();
  head.position.y = HEAD.at;
  turn.add(head);
  head.add(new THREE.Mesh(headGeometry(), skin));
  [-1, 1].forEach(s => { const ear = ellipsoid(0.016, 0.036, 0.024, skin, 24); ear.position.set(s * HEAD.rx * 0.97, -0.03, -0.012); ear.rotation.y = s * 0.3; head.add(ear); });
  const headMat = figMaterial(faceTex);
  const faceMesh = new THREE.Mesh(faceGeometry(), headMat);
  faceMesh.renderOrder = 2;
  head.add(faceMesh);
  // hair over the crown: a cap tipped back so the hairline sits high in front, made from the head's own surface a little
  // way out from it (s), so the head never shows through it, however the head is shaped behind
  const cap = (theta, tilt, s = 1.12, side = 0) => {
    const g = new THREE.SphereGeometry(1, 56, 32, 0, Math.PI * 2, 0, theta), gp = g.attributes.position;
    const R = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-tilt, 0, side)), v = new THREE.Vector3();
    for (let i = 0; i < gp.count; i++) { v.fromBufferAttribute(gp, i).applyMatrix4(R); const [x, y, z] = sculptHead(v.x, v.y, v.z); gp.setXYZ(i, x * s, y * s, z * s * 1.02); }
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, hair); m.position.y = 0.006; head.add(m); return m;
  };
  const ball = (px, py, r, z, mat = hair) => { const m = ellipsoid(r * U, r * U, r * U, mat, 20); m.position.set((px - 100) * U, (94 - py) * U, z); head.add(m); return m; };
  const surfaceZ = (px, py, f = 1) => { const u = (px - 100) / 31, v = (py - 94) / 37; return Math.sqrt(Math.max(0, 1 - u * u - v * v)) * HEAD.rz * f; };
  const puff = (sx, sy, sz, x, y, z) => { const m = ellipsoid(sx, sy, sz, hair, 28); m.position.set(x, y, z); head.add(m); return m; };
  if (k === "gilbreth") { cap(1.2, 0.42); ball(128, 62, 16, -0.07); [-1, 1].forEach(s => puff(0.06, 0.09, 0.1, s * 0.165, 0.1, -0.03)); }
  if (k === "elion") {
    cap(1.1, 0.62, 1.04);   // down to the nape behind; the curls make the hairline in front
    [[74, 72, 14], [88, 60, 15], [104, 57, 15], [120, 63, 14], [130, 78, 12], [69, 88, 10], [131, 93, 9], [96, 66, 12],
     [84, 74, 11], [116, 74, 11], [100, 52, 13], [80, 56, 12], [122, 52, 12]].forEach(([px, py, r]) => ball(px, py, r * 0.95, surfaceZ(px, py, 0.55) - 0.01));
  }
  if (k === "lamarr") {
    cap(1.25, 0.3, 1.12, 0.12);   // her long waves fall from under it, behind her ears, over her shoulders (a sheet, below)
    [-1, 1].forEach(sd => { ball(100 + sd * 31.5, 108, 2.2, 0.02, accent); ball(100 + sd * 31.8, 116, 3, 0.015, accent); });
  }
  if (k === "walker") { cap(1.5, 0.3, 1.1); [-1, 1].forEach(s => puff(0.07, 0.11, 0.12, s * 0.17, 0.08, -0.03)); const up = ellipsoid(36 * U, 16 * U * 1.2, 0.15, hair); up.position.set(0, (94 - 46) * U, -0.02); head.add(up); ball(100, 30, 12, -0.03); }
  if (k === "wells") {
    cap(1.45, 0.32, 1.1); [-1, 1].forEach(s => puff(0.065, 0.1, 0.11, s * 0.17, 0.07, -0.03));
    const bun = ellipsoid(18 * U, 12 * U * 1.1, 0.09, hair); bun.position.set(0, 0.28, -0.05); head.add(bun);   // set down into the hair, not above it
    [[82, 74, 5], [90, 70, 5.5], [99, 69, 5.5], [108, 70, 5.5], [117, 74, 5]].forEach(([px, py, r]) => ball(px, py, r, surfaceZ(px, py, 0.9)));
  }
  if (k === "trota") {   // a white wimple round the face, the dark veil over it, both open in front
    const shell = (sx, sy, sz, open, theta, mat, y) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28, Math.PI / 2 + open / 2, Math.PI * 2 - open, 0, theta), mat);
      m.scale.set(sx, sy, sz); m.position.y = y; head.add(m); return m;
    };
    shell(HEAD.rx * 1.14, HEAD.ry * 1.22, HEAD.rz * 1.14, 1.75, Math.PI * 0.86, new THREE.MeshStandardMaterial({ color: c.trim, roughness: 0.85, side: THREE.DoubleSide }), -0.02);
  }
  // what hangs from her head and lies on her shoulders: Trota's veil (over her head, open round her wimple), Lamarr's long
  // hair (from under her cap, behind her ears); see `sheet`
  const hang = k === "trota" ? veilSheet(new THREE.MeshStandardMaterial({ color: c.hair, roughness: 0.9 }))
    : k === "lamarr" ? hairSheet(hair) : null;
  if (hang) extra.push(hang.mesh);
  // below the bust, one robe from her waist to the floor (robeGeometry), seated or standing, with her shoes stepping out
  // from under its hem: she never shows legs, and she sits down and stands up in one continuous shape
  const robe = new THREE.Mesh(robeGeometry(k), dressMaterial(c, o, true));
  robe.morphTargetInfluences[0] = 1;   // seated
  extra.push(robe);
  const shoe = glaze(0x3A2E26);
  const feet = [-1, 1].map(s => { const f = ellipsoid(0.055, 0.04, 0.11, shoe); f.position.set(s * 0.1, ROBE_FEET.sit[0], ROBE_FEET.sit[1]); extra.push(f); return f; });
  neckMesh.userData.part = "neck";
  return { bodyMesh, neck, turn, headMat, extra, robe, feet, hang };
}

/* Her robe (Dec 2026, Adriana: no legs when she sits, so that sitting down and standing up is one shape): a long robe
   falling from the bust's shoulder line to the floor, like a column statue's, fuller in front and flatter behind as
   her bodice is, with shallow pleats that deepen toward a rolled hem. Its top lies inside the shoulder line and meets it
   flush, so she reads as one figure from head to hem. Standing is the robe's own shape (at STAND of her seated size,
   lifted so the hem meets the floor: FOOT is the floor in her own measure); seated is a morph target of the same
   surface: below her waist the robe bends forward over her lap to the knees (resting on the seat, under the table's
   top) and falls to the floor in front of the seat (clear of its front edge and of the table's legs), its back tucked
   under her on the seat. One geometry, shared by all six. */
const ROBE_FEET = { sit: [0.04, 0.56], stand: [FOOT + 0.04, 0.16] };   // her shoes' height and how far forward, seated and standing
// a point of the skirt's lathe (x = r sin, z = r cos, at height y) as the agent's skirt is cut, standing: rounder
// toward the hem, deeper in front than behind, with her train and (Wells) a bustle, in deep soft folds that run a little
// on the slant and lift the hem a little where they fall. `lap` (seated, 0 to 1): smoothed over her lap, no train
function robeShape(o, x, y, z, lap = 0) {
  const r = Math.hypot(x, z) || 1e-6, sn = x / r, cs = z / r, th = Math.atan2(x, z);
  const down = THREE.MathUtils.clamp((0.5 - y) / (0.5 - FOOT), 0, 1), ease = down * down * (3 - 2 * down);
  const slant = th + 0.35 * down;
  const wave = 0.72 * Math.sin(slant * o.folds + 0.6) + 0.28 * Math.sin(slant * (o.folds - 3) + 2.1);
  const R = r * (1 + (wave * 1.3 - 0.35) * o.amp * Math.pow(down, 1.3) * (1 - 0.75 * lap));   // folds mostly in: deep valleys, soft ridges
  const zf = 0.6 + 0.18 * ease, zb = 0.54 + 0.12 * ease + (1 - lap) * (o.train * Math.pow(down, 2.2) + (o.bustle || 0) * Math.exp(-(((y - 0.36) / 0.13) ** 2)));
  const lift = (1 - lap) * 0.016 * (0.5 + 0.5 * wave) * THREE.MathUtils.clamp(1 - (y - FOOT) / 0.12, 0, 1) * (y > FOOT + 0.001 ? 1 : 0);
  return [R * sn * (1 + 0.04 * sn ** 4), y + lift, R * cs * (cs > 0 ? zf : zb)];
}
const ROBE_GEO = {};
function robeGeometry(k) {
  if (ROBE_GEO[k]) return ROBE_GEO[k];
  const o = OUTFIT[k];
  const rows = robeLine();
  rows.push([0.24, FOOT], [0.12, FOOT], [0.001, FOOT]);   // the underside of the hem, closed
  const J = 120, n = rows.length, stand = [], sit = [];
  const WAIST = 0.47, LEN = WAIST - FOOT;
  // seated, the robe's centre line below the waist (u from waist to hem): which way it runs (phi: 0 down, pi/2 forward),
  // where it is, and how wide and deep it is across (sx, sz)
  const bend = (u, back) => {
    const sm = t => t * t * (3 - 2 * t), U1 = 0.15, U2 = 0.36, U3 = 0.47;
    if (u <= U1) { const f = sm(u / U1), phi = f * Math.PI / 2, sz = 1 - 0.58 * f; return { phi, sx: 1 - 0.22 * f, sz, y: WAIST + back * sz * Math.sin(phi), z: 0.1 * f }; }
    const top = WAIST + back * 0.42;   // over her lap, its underside on the seat
    if (u <= U2) return { phi: Math.PI / 2, sx: 0.78, sz: 0.42, y: top, z: 0.1 + 0.3 * (u - U1) / (U2 - U1) };
    if (u <= U3) { const f = sm((u - U2) / (U3 - U2)), a = f * Math.PI / 2; return { phi: Math.PI / 2 - a, sx: 0.78 - 0.06 * f, sz: 0.42 + 0.03 * f, y: WAIST + (top - WAIST) * Math.cos(a), z: 0.4 + 0.08 * Math.sin(a) }; }
    const f = (u - U3) / (1 - U3);   // down to the floor in front of the seat, a little narrower than her lap
    return { phi: 0, sx: 0.72 + 0.02 * f, sz: 0.45 + 0.05 * f, y: WAIST * (1 - f), z: 0.48 + 0.04 * f };
  };
  rows.forEach(([r, y]) => {
    for (let j = 0; j <= J; j++) {
      const th = j / J * Math.PI * 2, x = r * Math.sin(th), z = r * Math.cos(th);
      stand.push(...robeShape(o, x, y, z, 0));
      if (y >= WAIST) { sit.push(...robeShape(o, x, y, z, 0)); continue; }
      const u = (WAIST - y) / LEN, [L, , D] = robeShape(o, x, y, z, u < 0.47 ? 1 : 0.55);
      const b = bend(u, r * 0.55 * 1.03);
      sit.push(L * b.sx, b.y + D * b.sz * Math.sin(b.phi), b.z + D * b.sz * Math.cos(b.phi));
    }
  });
  const index = [];
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < J; j++) { const a = i * (J + 1) + j, c = a + J + 1; index.push(a, c, a + 1, c, c + 1, a + 1); }
  const normalsOf = pos => {
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(index); g.computeVertexNormals();
    const nr = g.attributes.normal;
    for (let i = 0; i < n; i++) {   // one normal where the surface closes on itself
      const a = i * (J + 1), b = a + J, v = new THREE.Vector3(nr.getX(a) + nr.getX(b), nr.getY(a) + nr.getY(b), nr.getZ(a) + nr.getZ(b)).normalize();
      nr.setXYZ(a, v.x, v.y, v.z); nr.setXYZ(b, v.x, v.y, v.z);
    }
    return nr;
  };
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(stand, 3));
  geo.setIndex(index);
  geo.setAttribute("normal", normalsOf(stand));
  geo.morphAttributes.position = [new THREE.Float32BufferAttribute(sit, 3)];
  geo.morphAttributes.normal = [normalsOf(sit)];
  geo.computeBoundingSphere();
  geo.boundingSphere.radius += 0.6;   // seated, the robe reaches forward past the standing shape's bounds
  return (ROBE_GEO[k] = geo);
}

// her dress's cloth: on the skirt, a sway as she walks (the hem swings a little behind each step and trails); and for
// Elion, her lab coat over her dress (white, open in a V at the neck and below the waist, ending below the knee),
// decided from the dress's own standing shape so it stays put as she sits
function dressMaterial(c, o, skirt) {
  const m = fabric(c.cloth), u = { sway: { value: new THREE.Vector3() }, dress: { value: new THREE.Color(c.deep) } };
  m.userData.u = u;
  m.onBeforeCompile = sh => {
    sh.uniforms.uSway = u.sway; sh.uniforms.uDress = u.dress;
    sh.vertexShader = "uniform vec3 uSway;\nvarying vec3 vRest;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvRest = position;");
    if (skirt) sh.vertexShader = sh.vertexShader.replace("#include <morphtarget_vertex>", `#include <morphtarget_vertex>
      { float f = pow(clamp((0.45 - position.y) / ${(0.45 - FOOT).toFixed(4)}, 0.0, 1.0), 1.6);
        transformed.x += uSway.x * f * sin(uSway.z - f * 1.3); transformed.z -= uSway.y * f; }`);
    if (o.coat) {
      sh.fragmentShader = "uniform vec3 uDress;\nvarying vec3 vRest;\n" + sh.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
      { float th = atan(vRest.x, vRest.z), d = 0.0;
        if (vRest.y > 0.73 && vRest.z > 0.0) d = step(abs(vRest.x), 0.125 * (vRest.y - 0.73) / 0.27);
        if (vRest.y < 0.6) d = max(d, step(abs(th), 0.15 + 0.2 * clamp((0.6 - vRest.y) / 0.9, 0.0, 1.0)));
        if (vRest.y < -0.3) d = 1.0;
        diffuseColor.rgb = mix(diffuseColor.rgb, uDress, d); }`);
    }
  };
  m.customProgramCacheKey = () => (skirt ? "skirt" : "bodice") + (o.coat ? "+coat" : "");
  return m;
}

/* ---------- the hall's furnishings: a rug under the table, low bookcases along both walls, iron candle stands,
   olive trees in terracotta pots, a globe, and a lectern by the doorway. Built once; only the candles move. ---------- */
function furnish(scene, T, shadows) {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const std = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, ...o });
  const wood = std(0x6E5240, { roughness: 0.5, envMapIntensity: 0.5 }), iron = std(0x3B3631, { metalness: 0.7, roughness: 0.45 });
  const brass = std(0xC1A06A, { metalness: 0.85, roughness: 0.3 });
  const put = (m, x, y, z, ry = 0) => { m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = shadows; scene.add(m); return m; };
  const flames = [];

  // a rug under the long table, woven in the hall's stone colours with a border of arches
  const rugTex = canvasTexture(1024, 420, (g, w, h) => {
    g.fillStyle = "#B9A58C"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#8E6F55"; g.fillRect(18, 18, w - 36, h - 36);
    g.fillStyle = "#CDBBA2"; g.fillRect(40, 40, w - 80, h - 80);
    g.strokeStyle = "#7D5F49"; g.lineWidth = 6;
    for (let x = 60; x < w - 60; x += 48) { g.beginPath(); g.arc(x + 24, 64, 18, Math.PI, 0); g.stroke(); g.beginPath(); g.arc(x + 24, h - 64, 18, 0, Math.PI); g.stroke(); }
    g.fillStyle = "rgba(125,95,73,.35)";
    for (let i = 0; i < 9; i++) { const cx = 140 + i * 95; g.beginPath(); g.moveTo(cx, h / 2 - 50); g.lineTo(cx + 34, h / 2); g.lineTo(cx, h / 2 + 50); g.lineTo(cx - 34, h / 2); g.closePath(); g.fill(); }
    for (let i = 0; i < 6000; i++) { g.fillStyle = `rgba(60,40,30,${Math.random() * 0.06})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 1); }   // the weave
  });
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(10.4, 4.3), std(0xFFFFFF, { map: rugTex, roughness: 0.95, envMapIntensity: 0.2 }));
  rug.rotation.x = -Math.PI / 2; rug.position.set(0, 0.006, -0.2); rug.receiveShadow = shadows; scene.add(rug);

  // low bookcases under the windows, full of books (the wall opposite has the agents' doors)
  const cases = [];
  CASE_Z.forEach(z => cases.push([-CASE_X, z, -1]));
  const bookGeo = new THREE.BoxGeometry(1, 1, 1), bookMat = std(0xFFFFFF, { roughness: 0.7 });
  const covers = [0x7A3B2E, 0x5C4A3A, 0x3F4B3A, 0x2F3B52, 0x8A6A3F, 0xE8DFCF, 0x6B2F3A, 0x4E5A4B, 0xA0855C, 0x34302C];
  const perShelf = 30, books = new THREE.InstancedMesh(bookGeo, bookMat, cases.length * 3 * perShelf);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
  let bi = 0;
  cases.forEach(([x, z, sd]) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = -sd * Math.PI / 2; scene.add(g);
    const box = (w, h, d, px, py, pz) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wood); b.position.set(px, py, pz); b.castShadow = b.receiveShadow = shadows; g.add(b); };
    box(1.6, 1.15, 0.03, 0, 0.575, -0.19); [-0.8, 0.8].forEach(px => box(0.04, 1.15, 0.4, px, 0.575, 0)); box(1.68, 0.05, 0.44, 0, 1.17, 0.01);
    [0.06, 0.42, 0.78].forEach(py => box(1.56, 0.03, 0.38, 0, py, 0));
    g.updateMatrixWorld();
    [0.075, 0.435, 0.795].forEach(py => {
      if (z === 1.25 && py === 0.795) return;   // this top shelf holds the bound editions (stations)
      // books stand side by side between the case's sides (inner faces at +-0.78). Now and then one leans: it stands on
      // its lower corner with its top resting on the book before it (on that book's side, or on its top corner if that
      // book is shorter), so it never passes into its neighbour or the shelf.
      let bx = -0.76, right = -0.76, prevH = 0, prevLean = true;
      for (let n = 0; n < perShelf; n++) {
        const w = 0.025 + rnd() * 0.03, h = 0.2 + rnd() * 0.11, d = 0.22 + rnd() * 0.08, a = rnd() < 0.08 && !prevLean ? 0.18 : 0;
        const x0 = a ? right + Math.min(h * Math.sin(a), prevH * Math.tan(a)) : bx;   // where its lower corner stands
        const reach = x0 + w * Math.cos(a);
        if (reach > 0.775) break;
        q.setFromEuler(new THREE.Euler(0, 0, a));
        m4.compose(new THREE.Vector3(x0 + w / 2 * Math.cos(a) - h / 2 * Math.sin(a), py + w / 2 * Math.sin(a) + h / 2 * Math.cos(a), -0.02), q, new THREE.Vector3(w, h, d));
        m4.premultiply(g.matrixWorld);
        books.setMatrixAt(bi, m4); books.setColorAt(bi, col.setHex(covers[Math.floor(rnd() * covers.length)]).multiplyScalar(0.85 + rnd() * 0.3));
        bi++; right = reach; prevH = h; prevLean = !!a; bx = reach + 0.002 + (rnd() < 0.06 ? 0.06 : 0);
      }
    });
  });
  books.count = bi; books.castShadow = books.receiveShadow = shadows; scene.add(books);

  // iron candle stands along the nave, three candles each
  [[-3.7, -4.6], [3.7, -4.6], [-3.7, -12.6], [3.7, -12.6]].forEach(([x, z]) => {
    const st = put(lathe([[0, 0], [0.2, 0], [0.2, 0.03], [0.05, 0.08], [0.03, 0.12], [0.025, 1.45], [0.06, 1.48], [0, 1.5]], iron, 32), x, 0, z);
    const arm = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.012, 8, 40, Math.PI), iron); arm.position.y = 1.45; st.add(arm);
    [-0.16, 0, 0.16].forEach(dx => {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.16, 12), std(0xFBF6EC, { roughness: 0.4 })); c.position.set(dx, 1.53 + (dx ? 0 : 0.08), 0); st.add(c);
      flames.push(flame(st, new THREE.Vector3(dx, 1.63 + (dx ? 0 : 0.08), 0), T, 0.65));
    });
  });

  // olive trees in terracotta pots, by the entrance and either side of the doorway (the entrance pair stand clear of
  // the pilasters beside them: pot and leaves within 4.45 of the middle of the nave)
  const leaf = std(0x7C8A62, { roughness: 0.8 }), leaf2 = std(0x95A07A, { roughness: 0.8 }), clay = std(0xB4693F, { roughness: 0.85 }), bark = std(0x6B5B4B, { roughness: 0.9 });
  [[-3.88, 7.4], [3.88, 7.4], [-3.0, Z1 + 1.5], [3.0, Z1 + 1.5]].forEach(([x, z], i) => {
    const pot = put(lathe([[0, 0], [0.22, 0], [0.3, 0.5], [0.34, 0.52], [0.34, 0.56], [0, 0.56]], clay, 32), x, 0, z);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.06, 1.0, 10), bark); trunk.position.y = 1.0; trunk.rotation.z = (i % 2 ? 1 : -1) * 0.08; pot.add(trunk);
    for (let n = 0; n < 9; n++) {
      const r = 0.16 + rnd() * 0.12, blob = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 2), n % 3 ? leaf : leaf2);
      blob.position.set((rnd() - 0.5) * 0.55, 1.45 + rnd() * 0.45, (rnd() - 0.5) * 0.45); blob.scale.y = 0.8; blob.castShadow = shadows; pot.add(blob);
    }
  });

  // a globe on a wooden stand, near the entrance
  const globeTex = canvasTexture(512, 256, (g, w, h) => {
    g.fillStyle = "#D9CDB4"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#A88C62";
    for (let i = 0; i < 40; i++) { g.beginPath(); g.ellipse(rnd() * w, h * (0.2 + rnd() * 0.6), 10 + rnd() * 40, 6 + rnd() * 24, rnd() * 3, 0, 6.29); g.fill(); }
    g.strokeStyle = "rgba(90,70,50,.35)"; g.lineWidth = 1;
    for (let x = 0; x < w; x += w / 12) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    for (let y = h / 6; y < h; y += h / 6) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  });
  const globe = put(new THREE.Group(), 3.5, 0, 5.0, -0.6);   // clear of the way to Trota's door
  globe.add(lathe([[0, 0], [0.22, 0], [0.22, 0.03], [0.06, 0.06], [0.04, 0.75], [0, 0.75]], wood, 32));
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.24, 48, 32), std(0xFFFFFF, { map: globeTex, roughness: 0.45, envMapIntensity: 0.6 }));
  sphere.position.y = 1.0; sphere.rotation.z = 0.41; globe.add(sphere);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.008, 8, 64), brass); ring.position.y = 1.0; ring.rotation.y = Math.PI / 2; globe.add(ring);

  // a lectern by the doorway with a great open book
  const lect = put(new THREE.Group(), -3.1, 0, Z1 + 2.2, 0.5);
  lect.add(lathe([[0, 0], [0.26, 0], [0.26, 0.04], [0.07, 0.08], [0.05, 1.05], [0, 1.05]], wood, 24));
  const desk = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.04, 0.46), wood); desk.position.y = 1.12; desk.rotation.x = -0.35; lect.add(desk);
  const leaves = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.035, 0.4), std(0xF3ECDD, { roughness: 0.9 })); leaves.position.set(0, 1.16, 0.006); leaves.rotation.x = -0.35; lect.add(leaves);

  return { flames, live: [sphere], tick: time => { sphere.rotation.y = time * 0.05; } };
}

/* ---------- behind the agents: a stone arcade framing the far hall, a long sideboard with lamps, books, and
   jars along it, and three lanterns hanging over the table. The doorway stays in view through the arches. ---------- */
function backdrop(scene, T, shadows) {
  const std = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.75, ...o });
  const stoneM = std(0xEEE7DC, { roughness: 0.85 }), dark = std(0x6E5240, { roughness: 0.5, envMapIntensity: 0.5 });
  const brass = std(0xC1A06A, { metalness: 0.85, roughness: 0.3 }), iron = std(0x3B3631, { metalness: 0.7, roughness: 0.45 });
  const add = (m, x, y, z) => { m.position.set(x, y, z); m.castShadow = m.receiveShadow = shadows; scene.add(m); return m; };
  const flames = [];
  // the arcade: columns with bases and cushion capitals, round arches between them, a cornice above. Its end columns
  // stand beside the walls (ARC_X), the bookcases in their bay standing back from them (CASE_Z).
  const AZ = -2.45, step = ARC_X / 4, cols = Array.from({ length: 9 }, (_, i) => (i - 4) * step);
  cols.forEach(x => {
    add(lathe([[0, 0], [0.19, 0], [0.19, 0.08], [0.15, 0.12], [0.13, 0.16], [0, 0.16]], stoneM, 32), x, 0, AZ);
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.115, 2.0, 32), stoneM), x, 1.16, AZ);
    add(lathe([[0, 0], [0.12, 0], [0.2, 0.14], [0.22, 0.16], [0.22, 0.24], [0, 0.24]], stoneM, 4), x, 2.16, AZ).rotation.y = Math.PI / 4;   // a cushion capital, squared
  });
  const archShape = new THREE.Shape(), r = step / 2 - 0.0025, w = 0.12;
  archShape.moveTo(r + w, 0); archShape.absarc(0, 0, r + w, 0, Math.PI, false); archShape.lineTo(-r, 0); archShape.absarc(0, 0, r, Math.PI, 0, true); archShape.closePath();
  const archGeo = new THREE.ExtrudeGeometry(archShape, { depth: 0.26, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 2, curveSegments: 40 });
  for (let i = 0; i < cols.length - 1; i++) add(new THREE.Mesh(archGeo, stoneM), (cols[i] + cols[i + 1]) / 2, 2.4, AZ - 0.13);
  const span = 2 * (ARC_X + 0.3);   // past the end columns, short of the walls
  add(new THREE.Mesh(new THREE.BoxGeometry(span, 0.22, 0.34), stoneM), 0, 3.16, AZ);   // cornice
  // the spandrel wall over the arches: its foot follows the backs of the arches, so each opening is open up to its
  // crown (the agents' threads pass through the openings)
  const R = r + w, meet = Math.acos(step / 2 / R), sp = new THREE.Shape();
  sp.moveTo(-span / 2, 0.71); sp.lineTo(-span / 2, 0); sp.lineTo(cols[0] + step / 2 - R, 0);
  for (let i = 0; i < cols.length - 1; i++) sp.absarc(cols[i] + step / 2, 0, R, i ? Math.PI - meet : Math.PI, i < cols.length - 2 ? meet : 0, true);
  sp.lineTo(span / 2, 0); sp.lineTo(span / 2, 0.71); sp.closePath();
  add(new THREE.Mesh(new THREE.ExtrudeGeometry(sp, { depth: 0.26, bevelEnabled: false, curveSegments: 40 }), stoneM), 0, 2.4, AZ - 0.14);
  // a long sideboard behind the arcade (so the aisle behind the chairs is clear for an agent to walk), with lamps,
  // stacked books, jars, and rolled papers on it. It stops short of the arch at x 2.81, where the agents and the camera
  // pass through, and of the clock in the end bay on the left.
  const SZ = -3.05, SX = [-3.4, 1.95], SW = SX[1] - SX[0], SC = (SX[0] + SX[1]) / 2;
  add(new THREE.Mesh(new THREE.BoxGeometry(SW, 0.85, 0.42), dark), SC, 0.425, SZ);
  add(new THREE.Mesh(new THREE.BoxGeometry(SW + 0.15, 0.04, 0.48), dark), SC, 0.87, SZ);
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const covers = [0x7A3B2E, 0x3F4B3A, 0x2F3B52, 0x8A6A3F, 0xE8DFCF, 0x6B2F3A];
  [-2.85, -1.8, -0.75, 0.3, 1.35].forEach((x, i) => {   // each group reaches from x - 0.34 (books) to x + 0.32 (lamp)
    // an oil lamp
    const lamp = add(lathe([[0, 0], [0.06, 0], [0.065, 0.01], [0.03, 0.03], [0.02, 0.12], [0.05, 0.14], [0.055, 0.17], [0, 0.17]], brass, 28), x + 0.25, 0.89, SZ);
    flames.push(flame(lamp, new THREE.Vector3(0, 0.215, 0), T, 0.5));
    // a stack of books
    let y = 0.89;
    for (let n = 0; n < 2 + (i % 3); n++) { const h = 0.03 + rnd() * 0.03, b = add(new THREE.Mesh(new THREE.BoxGeometry(0.22 + rnd() * 0.06, h, 0.16), std(covers[(i + n) % covers.length], { roughness: 0.7 })), x - 0.2, y + h / 2, SZ + 0.02); b.rotation.y = (rnd() - 0.5) * 0.3; y += h; }
    // a jar, or rolled papers: two lying side by side front to back, a third resting in the groove between them, all
    // between the books (which reach x - 0.05) and the lamp (from x + 0.185)
    if (i % 2) add(lathe([[0, 0], [0.05, 0], [0.07, 0.07], [0.05, 0.16], [0.035, 0.18], [0.04, 0.2], [0, 0.2]], std(0xB4693F, { roughness: 0.8 }), 28), x + 0.06, 0.89, SZ + 0.05);
    else [[0.06, 0.912, 0.01], [0.105, 0.912, -0.02], [0.0825, 0.95, 0.02]].forEach(([dx, y, dz]) => {
      const sc = add(new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.3, 16), std(0xF1E8D6, { roughness: 0.9 })), x + dx, y, SZ + dz); sc.rotation.x = Math.PI / 2;
    });
  });
  // lanterns on chains over the table, warm
  [-2.6, 0, 2.6].forEach(x => {
    const lan = new THREE.Group(); lan.position.set(x, 2.55, -0.25); scene.add(lan);
    const frame = lathe([[0, 0], [0.09, 0], [0.1, 0.02], [0.1, 0.2], [0.11, 0.22], [0.04, 0.3], [0.02, 0.33], [0, 0.33]], iron, 6);
    lan.add(frame);
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.17, 6, 1, true), new THREE.MeshBasicMaterial({ color: 0xFFE2B4, transparent: true, opacity: 0.55, side: THREE.DoubleSide }));
    glass.position.y = 0.11; lan.add(glass);
    flames.push(flame(lan, new THREE.Vector3(0, 0.1, 0), T, 1.1));
    // its chain runs up to the vault, where it hangs from an iron rose set square to the curve of the vault
    const len = vaultY(x) - 2.55 - 0.33;
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, len, 6), iron); chain.position.y = 0.33 + len / 2; lan.add(chain);
    const a = Math.asin(x / NAVE), rose = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.045, 0.03, 20), iron);
    rose.position.set(-Math.sin(a) * 0.012, len + 0.33 - Math.cos(a) * 0.012, 0); rose.rotation.z = -a; lan.add(rose);
  });
  return { flames };
}

/* ---------- the plaque by the entrance: how the hall is made ---------- */
const PLAQUE = { x: -3.9, z: 3.2 };
/* ---------- the menu, kept in the hall: the bound editions in a glazed press (All editions) and the register on its
   writing stand (Subscribe). The book on the table is This issue and the doorway is the Evidence Map. Each has a hit
   box; choosing one walks the camera up to it, then goes there. A longcase clock keeps Pacific time behind the arcade;
   since the newsroom closed (Dec 2026) it is furniture, not part of the menu. ---------- */
const SUBSCRIBE = "https://womenshealthcomputed.substack.com";
/* Both stand clear of the agents' ways round the table (Dec 2026, when the agents began to walk to their studies): the
   clock behind the arcade in its end bay on the left, framed by the arch, clear of the sideboard (from x -3.48) and of
   the low bookcase on the wall (to x -4.41); the register's writing stand by the entrance on the left, between the
   plaque and the olive tree, turned toward the entrance like a visitors' book (and away from the plaque, so the plaque
   stays out of the way of the camera that comes to sign it). */
const CLOCK_AT = { x: -3.94, z: -3.1, turn: 0.12 }, STAND_AT = { x: -4.2, z: 4.95, turn: 0.7 };
const STATION = {
  archive: { url: "/femswarm/editions", at: [-(CASE_X - 0.27), 0.7, 1.25], yaw: Math.PI / 2, r: 2.0, pitch: 0.16, tip: "All weeks: open the case, or point at a volume" },
  register: { url: SUBSCRIBE, at: [STAND_AT.x, 1.05, STAND_AT.z], yaw: STAND_AT.turn - 0.18, r: 1.35, pitch: 0.55, away: true, tip: "Subscribe: sign the register for Women's Health, Computed" },
  // the doorway leads straight to the Evidence Map (Dec 2026, Adriana: no card about the map on the way)
  door: { url: "/femswarm/evidence", at: [0, 2.4, Z1 + 0.4], yaw: 0, r: 2.8, pitch: 0.04, tip: "The doorway: the Evidence Map" },
};
function stations(scene, shadows, view, fonts) {
  const std = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, ...o });
  const walnut = std(0x5A3F2C, { roughness: 0.45, envMapIntensity: 0.55 }), oak = std(0x7A5A40, { roughness: 0.5, envMapIntensity: 0.5 });
  const brass = std(0xC5A46C, { metalness: 0.85, roughness: 0.28 });
  const mesh = (geo, mat, x = 0, y = 0, z = 0, parent) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z);
    m.receiveShadow = shadows; m.castShadow = shadows && !(mat.transparent);   // glass casts no shadow
    parent.add(m); return m;
  };
  const box = (w, h, d, mat, x, y, z, parent) => mesh(new THREE.BoxGeometry(w, h, d), mat, x, y, z, parent);
  const hits = [];
  const hitBox = (k, w, h, d, x, y, z, parent) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ visible: false })); b.position.set(x, y, z); b.userData.k = k; parent.add(b); hits.push(b); };
  // canvas textures with lettering are drawn again once the page's fonts arrive
  const lettered = (w, h, draw) => { const t = canvasTexture(w, h, draw); fonts.then(() => { const g = t.image.getContext("2d"); g.clearRect(0, 0, w, h); draw(g, w, h); t.needsUpdate = true; }); return t; };
  const spaced = (g, px) => { if ("letterSpacing" in g) g.letterSpacing = `${px}px`; };

  /* All editions: the bookcase under the window across from Gilbreth's banner becomes a glazed press; its top shelf holds one bound volume per
     issue. Chosen, its doors swing open and the volumes come forward in a wave; a volume chosen on its own is taken off
     the shelf, lifted, and turned to show its cover, and then its issue opens. */
  const press = new THREE.Group();
  press.position.set(-CASE_X, 0, 1.25); press.rotation.y = Math.PI / 2;   // on the left-hand wall, its front facing into the nave
  scene.add(press);
  const known = (view.editions || []).slice(-16);
  const shelf = known.length ? known : Array.from({ length: Math.max(1, Math.min(16, view.issue || 1)) }, (_, i) => ({ n: Math.max(1, (view.issue || 1) - 15) + i, href: "/femswarm/editions", dates: "" }));
  const cloth = ["#6E2C2A", "#5F2724"], boards = std(0x652927, { roughness: 0.6 }), leaves = std(0xE9DFCB, { roughness: 0.9 });
  const vols = shelf.map((ed, i) => {
    const spine = lettered(64, 256, (g, w, h) => {
      g.fillStyle = cloth[i % 2]; g.fillRect(0, 0, w, h);
      g.fillStyle = "rgba(255,255,255,.06)"; g.fillRect(0, 0, w * 0.35, h);   // the round of the spine catching the light
      g.fillStyle = "#C9A764";
      [18, 26, h - 30, h - 22].forEach(y => g.fillRect(6, y, w - 12, 3));   // gilt bands
      g.textAlign = "center"; g.font = '600 12px "Instrument Sans", system-ui, sans-serif'; spaced(g, 1);
      g.fillText("WEEK", w / 2, 92);
      g.font = '500 34px "EB Garamond", Georgia, serif'; spaced(g, 0);
      g.fillText(String(ed.n), w / 2, 130);
    });
    const cover = lettered(256, 320, (g, w, h) => {
      g.fillStyle = cloth[i % 2]; g.fillRect(0, 0, w, h);
      g.strokeStyle = "#C9A764"; g.lineWidth = 3; g.strokeRect(14, 14, w - 28, h - 28); g.lineWidth = 1; g.strokeRect(22, 22, w - 44, h - 44);
      g.fillStyle = "#D8BC7E"; g.textAlign = "center";
      g.font = '400 32px "EB Garamond", Georgia, serif'; spaced(g, 0); g.fillText("femswarm", w / 2, 82);   // the wordmark
      g.font = '600 12px "Instrument Sans", system-ui, sans-serif'; spaced(g, 3); g.fillText("FINDINGS", w / 2, 106); spaced(g, 0);
      g.font = '500 52px "EB Garamond", Georgia, serif'; g.fillText(`Week ${ed.n}`, w / 2, 186);
      g.font = 'italic 400 19px "EB Garamond", Georgia, serif'; g.fillText(ed.dates || "", w / 2, 240);
    });
    const g = new THREE.Group(), bx = -0.72 + i * 0.078 + 0.036, by = 0.795 + 0.135, bz = -0.02;
    g.position.set(bx, by, bz); press.add(g);
    // its cover board on the side that turns toward the reader, the back board, page edges, and the lettered spine facing out
    const m = mesh(new THREE.BoxGeometry(0.072, 0.27, 0.22), [std(0xFFFFFF, { map: cover, roughness: 0.55 }), boards, leaves, leaves, std(0xFFFFFF, { map: spine, roughness: 0.6 }), leaves], 0, 0, 0, g);
    m.userData.k = `vol:${i}`;
    return { ...ed, g, mesh: m, bx, by, bz, out: 0, outTo: 0, show: 0, showTo: 0, at: 0, next: null };
  });
  // a bookend after the last issue: the rest of the shelf waits for the issues to come
  box(0.012, 0.16, 0.16, brass, -0.72 + vols.length * 0.078 + 0.02, 0.795 + 0.08, -0.02, press);
  // glazed doors in brass frames, each hung on its outer edge so it can swing open, closing under the case's top
  // (which overhangs them from y 1.145); and a lettered plate on the top's front edge
  const glass = new THREE.MeshStandardMaterial({ color: 0xFFFFFF, transparent: true, opacity: 0.1, roughness: 0.05, metalness: 0, envMapIntensity: 1.2, depthWrite: false });
  const doors = [-1, 1].map(sd => {
    const pivot = new THREE.Group(); pivot.position.set(sd * 0.78, 0, 0.201); press.add(pivot);   // against the sides' front edges (0.2)
    const cx = -sd * 0.38;
    mesh(new THREE.PlaneGeometry(0.76, 1.06), glass, cx, 0.59, 0, pivot);
    [[0.78, 0.022, 0, 0.535], [0.78, 0.022, 0, -0.535], [0.022, 1.08, 0.38, 0], [0.022, 1.08, -0.38, 0], [0.76, 0.014, 0, 0]].forEach(([w, h, dx, dy]) => box(w, h, 0.012, brass, cx + dx, 0.59 + dy, 0.007, pivot));
    mesh(new THREE.SphereGeometry(0.012, 12, 8), brass, -sd * 0.74, 0.62, 0.02, pivot);   // a small brass knob
    return { pivot, sign: sd };   // the left door turns one way, the right the other, both out into the room
  });
  const plate = lettered(512, 64, (g, w, h) => {
    g.fillStyle = "#C9A96E"; g.fillRect(0, 0, w, h); g.strokeStyle = "#8C6E3E"; g.lineWidth = 3; g.strokeRect(5, 5, w - 10, h - 10);
    g.fillStyle = "#4A3A22"; g.textAlign = "center"; g.font = '600 26px "Instrument Sans", system-ui, sans-serif'; spaced(g, 9);
    g.fillText("ALL WEEKS", w / 2, 42);
  });
  mesh(new THREE.PlaneGeometry(0.36, 0.045), std(0xFFFFFF, { map: plate, metalness: 0.6, roughness: 0.35 }), 0, 1.17, 0.232, press);   // within the edge (y 1.145 to 1.195)
  hitBox("archive", 1.7, 1.3, 0.6, 0, 0.62, 0.05, press);
  const door = { angle: 0, to: 0 };
  const PULL = 0.45, LIFT = 0.16, smooth = t => t * t * (3 - 2 * t);   // how far a chosen volume comes out, and up
  let chosen = false;
  const shelfApi = {
    vols, press,
    hover(k) {   // pointing at the press sets its doors ajar; pointing at a volume draws it out a little
      if (chosen) return;
      door.to = k === "archive" || String(k).startsWith("vol:") ? 0.22 : 0;
      vols.forEach((v, i) => { v.outTo = k === `vol:${i}` ? 0.045 : 0; });
    },
    choose(k, stay) {
      chosen = true; door.to = 1.75;
      const now = performance.now();
      vols.forEach((v, i) => {
        const mine = k === `vol:${i}`;
        v.at = now + (k === "archive" ? 260 + i * 55 : mine ? 320 : 0);   // after the doors have opened enough
        v.next = k === "archive" ? { out: 0.07, show: 0 } : { out: 0, show: mine ? 1 : 0 };
      });
    },
    reset() { chosen = false; door.to = 0; vols.forEach(v => { v.at = 0; v.outTo = v.showTo = 0; }); },
    hold(n) {   // the week chosen at the press, still held out showing its cover, just as the reader left it: nothing moves
      chosen = true; door.to = door.angle = 1.75;
      vols.forEach(v => { v.at = 0; v.out = v.outTo = 0; v.show = v.showTo = v.n === n ? 1 : 0; });
    },
    open(n) {   // a page at the press: the doors open, and that week's volume comes forward (for the archive, all of them)
      chosen = true; door.to = 1.75;
      const now = performance.now();
      vols.forEach((v, i) => { v.at = now + (n ? 260 : 260 + i * 55); v.next = { out: n ? (v.n === n ? 0.09 : 0) : 0.05, show: 0 }; });
    },
    nearest(point) {
      const p = press.worldToLocal(point.clone());
      if (p.y < 0.78 || p.y > 1.12 || !vols.length) return -1;
      let best = -1, d = 0.06;   // within 6 cm of a volume's middle
      vols.forEach((v, i) => { const dx = Math.abs(p.x - v.bx); if (dx < d) { d = dx; best = i; } });
      return best;
    },
    where(i) {   // where a volume will be held up to the reader, in the hall
      const v = vols[i];
      return press.localToWorld(new THREE.Vector3(v.bx, v.by + LIFT, v.bz + PULL));
    },
    update(dt, calm) {
      const now = performance.now();
      let moving = false;
      door.angle = calm ? door.to : damp(door.angle, door.to, 3.5, dt);
      doors.forEach(d => { d.pivot.rotation.y = d.sign * door.angle; });   // each swings out into the room on its outer hinge
      if (Math.abs(door.angle - door.to) > 0.001) moving = true;
      vols.forEach(v => {
        if (v.at && now >= v.at) { v.outTo = v.next.out; v.showTo = v.next.show; v.at = 0; }
        if (v.at) moving = true;
        v.out = calm ? v.outTo : damp(v.out, v.outTo, 6, dt);
        v.show = calm ? v.showTo : damp(v.show, v.showTo, 3.2, dt);
        // taken out the way a hand would: first drawn straight out along its slot until it is clear of the case (its top
        // overhangs the shelf to z 0.232) and of its neighbours, then lifted, leant back, and turned to show its cover
        // (Dec 2026, Adriana: lifted and turned in one motion, it passed through the case's wood and the books beside it)
        const pull = smooth(Math.min(1, v.show / 0.5)), lift = smooth(Math.max(0, (v.show - 0.45) / 0.55));
        v.g.position.set(v.bx, v.by + lift * LIFT, v.bz + v.out + pull * PULL);
        v.g.rotation.set(-0.2 * lift, -Math.PI / 2 * lift, 0);
        if (Math.abs(v.out - v.outTo) > 0.0005 || Math.abs(v.show - v.showTo) > 0.0005) moving = true;
      });
      return moving;
    },
  };

  /* a longcase clock showing the hour in Pacific time, the agents' time, its pendulum swinging behind glass */
  const clock = new THREE.Group();
  clock.position.set(CLOCK_AT.x, 0, CLOCK_AT.z); clock.rotation.y = CLOCK_AT.turn;
  scene.add(clock);
  box(0.58, 0.32, 0.36, walnut, 0, 0.16, 0, clock);                  // plinth
  box(0.62, 0.04, 0.4, walnut, 0, 0.34, 0, clock);
  box(0.44, 1.12, 0.28, walnut, 0, 0.9, 0, clock);                   // trunk
  box(0.27, 0.74, 0.01, std(0x2A211A, { roughness: 0.8 }), 0, 0.92, 0.141, clock);   // the dark window in the trunk door
  box(0.6, 0.05, 0.38, walnut, 0, 1.48, 0, clock);
  box(0.54, 0.56, 0.34, walnut, 0, 1.78, 0, clock);                  // hood
  const archTop = new THREE.Shape(); archTop.moveTo(-0.27, 0); archTop.absarc(0, 0, 0.27, Math.PI, 0, true); archTop.closePath();
  mesh(new THREE.ExtrudeGeometry(archTop, { depth: 0.34, bevelEnabled: false, curveSegments: 32 }), walnut, 0, 2.06, -0.17, clock);
  [-0.22, 0, 0.22].forEach((x, i) => mesh(new THREE.SphereGeometry(i === 1 ? 0.04 : 0.03, 16, 12), brass, x, i === 1 ? 2.37 : 2.1, 0, clock));   // finials
  [-0.24, 0.24].forEach(x => mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.54, 14), brass, x, 1.78, 0.17, clock));   // hood pillars
  const dial = lettered(512, 512, (g, w, h) => {
    const c = w / 2;
    g.fillStyle = "#F4EDDF"; g.beginPath(); g.arc(c, c, c - 4, 0, 6.29); g.fill();
    g.strokeStyle = "#6B5A44"; g.lineWidth = 3; g.beginPath(); g.arc(c, c, c - 40, 0, 6.29); g.stroke(); g.beginPath(); g.arc(c, c, c - 120, 0, 6.29); g.stroke();
    g.fillStyle = "#3E3326"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = '500 54px "EB Garamond", Georgia, serif';
    ["XII", "I", "II", "III", "IIII", "V", "VI", "VII", "VIII", "IX", "X", "XI"].forEach((s, i) => {
      const a = i * Math.PI / 6; g.save(); g.translate(c + Math.sin(a) * (c - 80), c - Math.cos(a) * (c - 80)); g.rotate(a); g.fillText(s, 0, 0); g.restore();
    });
    for (let i = 0; i < 60; i++) { const a = i * Math.PI / 30, r0 = c - 40, r1 = i % 5 ? c - 50 : c - 58; g.lineWidth = i % 5 ? 2 : 4; g.beginPath(); g.moveTo(c + Math.sin(a) * r0, c - Math.cos(a) * r0); g.lineTo(c + Math.sin(a) * r1, c - Math.cos(a) * r1); g.stroke(); }
    g.font = '600 22px "Instrument Sans", system-ui, sans-serif'; spaced(g, 6); g.fillText("PACIFIC TIME", c, c + 78); spaced(g, 0);
  });
  mesh(new THREE.CircleGeometry(0.2, 64), std(0xFFFFFF, { map: dial, roughness: 0.5 }), 0, 1.78, 0.172, clock);
  mesh(new THREE.TorusGeometry(0.2, 0.012, 10, 64), brass, 0, 1.78, 0.174, clock);
  const hand = (len, wid) => { const p = new THREE.Group(); p.position.set(0, 1.78, 0.182); mesh(new THREE.BoxGeometry(wid, len, 0.004), std(0x2A2420, { metalness: 0.4, roughness: 0.4 }), 0, len * 0.38, 0, p); clock.add(p); return p; };
  const hourHand = hand(0.12, 0.014), minuteHand = hand(0.17, 0.009);
  mesh(new THREE.SphereGeometry(0.012, 12, 8), brass, 0, 1.78, 0.186, clock);
  const pendulum = new THREE.Group(); pendulum.position.set(0, 1.25, 0.152); clock.add(pendulum);
  mesh(new THREE.BoxGeometry(0.01, 0.52, 0.006), brass, 0, -0.26, 0, pendulum);
  mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.012, 32), brass, 0, -0.54, 0, pendulum).rotation.x = Math.PI / 2;
  mesh(new THREE.PlaneGeometry(0.27, 0.74), glass, 0, 0.92, 0.158, clock);
  const pacific = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", minute: "numeric", second: "numeric", hourCycle: "h23" });
  const setHands = () => {
    const p = Object.fromEntries(pacific.formatToParts(new Date()).map(x => [x.type, +x.value || 0]));
    const m = p.minute + p.second / 60;
    minuteHand.rotation.z = -m / 60 * Math.PI * 2;
    hourHand.rotation.z = -((p.hour % 12) + m / 60) / 12 * Math.PI * 2;
  };
  setHands();

  /* Subscribe: a writing stand with the register open on it, and a quill in its inkwell */
  const stand = new THREE.Group();
  stand.position.set(STAND_AT.x, 0, STAND_AT.z); stand.rotation.y = STAND_AT.turn;
  scene.add(stand);
  const foot = new THREE.LatheGeometry([[0, 0], [0.26, 0], [0.26, 0.03], [0.08, 0.07], [0.05, 0.12], [0.045, 0.95], [0.08, 0.98], [0, 0.98]].map(([x, y]) => new THREE.Vector2(x, y)), 32);
  mesh(foot, oak, 0, 0, 0, stand);
  const top = new THREE.Group(); top.position.set(0, 1.02, 0); top.rotation.x = 0.32; stand.add(top);   // sloped toward the writer
  box(0.84, 0.035, 0.46, oak, 0, 0, 0, top);
  box(0.84, 0.03, 0.03, oak, 0, 0.03, 0.23, top);                    // the ledge the book rests on
  box(0.6, 0.025, 0.4, std(0x5B2420, { roughness: 0.6 }), 0, 0.03, -0.005, top);   // the register's red boards
  const page = side => lettered(256, 340, (g, w, h) => {
    g.fillStyle = "#F6F0E3"; g.fillRect(0, 0, w, h);
    const shade = g.createLinearGradient(side ? 0 : w, 0, side ? 40 : w - 40, 0); shade.addColorStop(0, "rgba(120,100,70,.25)"); shade.addColorStop(1, "rgba(120,100,70,0)");
    g.fillStyle = shade; g.fillRect(0, 0, w, h);
    g.fillStyle = "#3E3326"; g.textAlign = "center";
    if (!side) {
      g.font = '600 13px "Instrument Sans", system-ui, sans-serif'; spaced(g, 4); g.fillText("THE REGISTER", w / 2, 70); spaced(g, 0);
      g.font = 'italic 500 26px "EB Garamond", Georgia, serif'; g.fillText("Women's Health,", w / 2, 128); g.fillText("Computed", w / 2, 158);
      g.font = 'italic 400 18px "EB Garamond", Georgia, serif'; g.fillText("Sign here for Adriana’s posts,", w / 2, 220); g.fillText("with her own take.", w / 2, 244);
      g.fillStyle = "#8E5426"; g.font = '600 14px "Instrument Sans", system-ui, sans-serif'; spaced(g, 4); g.fillText("SUBSCRIBE", w / 2, 300);
    } else {   // ruled lines, a few signed in an unreadable hand
      g.strokeStyle = "rgba(110,90,60,.35)"; g.lineWidth = 1;
      for (let y = 50; y < h - 20; y += 26) { g.beginPath(); g.moveTo(22, y); g.lineTo(w - 22, y); g.stroke(); }
      g.strokeStyle = "rgba(40,32,26,.7)"; g.lineWidth = 1.6;
      let s = 3; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      for (let r = 0; r < 6; r++) { const y = 46 + r * 26; g.beginPath(); g.moveTo(30, y); for (let x = 30; x < 90 + rnd() * 110; x += 5) g.lineTo(x, y - 4 - Math.sin(x * 0.4 + r) * 5 * rnd()); g.stroke(); }
    }
  });
  [0, 1].forEach(sd => { const p = mesh(new THREE.PlaneGeometry(0.275, 0.37), std(0xFFFFFF, { map: page(sd), roughness: 0.85 }), (sd ? 1 : -1) * 0.142, 0.045, 0, top); p.rotation.x = -Math.PI / 2; p.rotation.y = (sd ? -1 : 1) * 0.05; });
  mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.05, 20), new THREE.MeshStandardMaterial({ color: 0x2C3E4A, roughness: 0.1, transparent: true, opacity: 0.8 }), 0.37, 0.05, -0.12, top);   // the inkwell, beside the book
  const quill = new THREE.Group(); quill.position.set(0.37, 0.07, -0.12); quill.rotation.set(-0.5, 0, -0.35); top.add(quill);
  mesh(new THREE.CylinderGeometry(0.003, 0.002, 0.3, 6), std(0xEDE6D8), 0, 0.15, 0, quill);
  const vane = new THREE.Shape(); vane.moveTo(0, 0.08); vane.quadraticCurveTo(0.035, 0.2, 0.006, 0.31); vane.quadraticCurveTo(-0.025, 0.2, 0, 0.08);
  mesh(new THREE.ShapeGeometry(vane, 12), new THREE.MeshStandardMaterial({ color: 0xF4EFE6, roughness: 0.8, side: THREE.DoubleSide }), 0, 0, 0, quill);
  hitBox("register", 0.8, 1.4, 0.7, 0, 0.7, 0, stand);

  const live = [...doors.map(d => d.pivot), ...vols.map(v => v.g), hourHand, minuteHand, pendulum];   // never baked: they move
  return { hits, live, shelf: shelfApi, tick: time => { pendulum.rotation.z = Math.sin(time * Math.PI) * 0.07; if (Math.floor(time) !== Math.floor(time - 0.05)) setHands(); }, setHands };
}

/* ---------- the agents' doors: a stone frame round each opening in the right-hand wall, and an oak door hung on the room
   side, which swings into her study when the reader walks in. Closed, the hall shows nothing beyond. ---------- */
function doorways(scene, shadows) {
  const frameShape = new THREE.Shape(), o = DOOR.half + DOOR.frame, i = DOOR.half, sp = DOOR.spring;
  frameShape.moveTo(-o, 0); frameShape.lineTo(-o, sp); frameShape.absarc(0, sp, o, Math.PI, 0, true); frameShape.lineTo(o, 0); frameShape.lineTo(i, 0);
  frameShape.lineTo(i, sp); frameShape.absarc(0, sp, i, 0, Math.PI, false); frameShape.lineTo(-i, 0); frameShape.closePath();
  const frameGeo = new THREE.ExtrudeGeometry(frameShape, { depth: 0.34, bevelEnabled: false, curveSegments: 32 });
  const stone = new THREE.MeshLambertMaterial({ color: 0xFAF8F4 });
  // the leaf: a little larger than the opening, so it closes against the room side of the wall; hung on its hinge edge
  const L = DOOR.half + 0.04, leafShape = new THREE.Shape();
  leafShape.moveTo(0, 0); leafShape.lineTo(0, sp); leafShape.absarc(L, sp, L, Math.PI, 0, true); leafShape.lineTo(2 * L, 0); leafShape.closePath();
  const leafGeo = new THREE.ExtrudeGeometry(leafShape, { depth: 0.05, bevelEnabled: false, curveSegments: 32 });
  boxUV(leafGeo, 0, 0, 2 * L, sp + L); leafGeo.translate(0, 0, -0.05); leafGeo.rotateY(-Math.PI / 2);   // thickness along +x (into the room), width toward +z from the hinge
  const boards = canvasTexture(256, 512, (g, w, h) => {
    g.fillStyle = "#86664B"; g.fillRect(0, 0, w, h);
    for (let b = 0; b < 4; b++) {
      g.fillStyle = `rgba(${b % 2 ? "60,40,25" : "255,235,210"},.06)`; g.fillRect(b * w / 4, 0, w / 4, h);
      g.strokeStyle = "rgba(55,36,22,.2)"; g.lineWidth = 1;
      for (let n = 0; n < 7; n++) { const x = b * w / 4 + 8 + n * 9; g.beginPath(); for (let y = 0; y <= h; y += 16) g.lineTo(x + Math.sin(y / (30 + n * 9) + b) * 2, y); g.stroke(); }
      g.fillStyle = "rgba(40,26,15,.7)"; g.fillRect(b * w / 4, 0, 2, h);
    }
  });
  const oak = new THREE.MeshStandardMaterial({ color: 0xFFFFFF, map: boards, roughness: 0.62, envMapIntensity: 0.35 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x3A3530, roughness: 0.5, metalness: 0.6, envMapIntensity: 0.6 });
  const strapGeo = new THREE.BoxGeometry(0.012, 0.06, 2 * L - 0.08), ringGeo = new THREE.TorusGeometry(0.05, 0.008, 8, 24), plateGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.01, 16);
  const doors = {};
  ORDER.forEach(k => {
    const dz = DOOR_Z[k];
    const frame = new THREE.Mesh(frameGeo, stone); frame.rotation.y = Math.PI / 2; frame.position.set(NAVE - 0.04, 0, dz);
    frame.castShadow = false; frame.receiveShadow = shadows; scene.add(frame);
    const pivot = new THREE.Group(); pivot.position.set(ROOM.x0, 0, dz - L); scene.add(pivot);   // the hinge, on the room side of the wall, toward the doorway end
    const leaf = new THREE.Mesh(leafGeo, oak); leaf.receiveShadow = shadows; pivot.add(leaf);
    [0.45, 1.75].forEach(y => { const st = new THREE.Mesh(strapGeo, iron); st.position.set(-0.006, y, L); pivot.add(st); });   // straps, on the face toward the hall
    const plate = new THREE.Mesh(plateGeo, iron); plate.rotation.z = Math.PI / 2; plate.position.set(-0.005, 1.1, 2 * L - 0.14); pivot.add(plate);
    const ring = new THREE.Mesh(ringGeo, iron); ring.rotation.y = Math.PI / 2; ring.position.set(-0.016, 1.04, 2 * L - 0.14); pivot.add(ring);
    doors[k] = { pivot, angle: 0, to: 0 };
  });
  return {
    live: ORDER.map(k => doors[k].pivot),
    set(k, open) { if (doors[k]) doors[k].to = open ? 1.62 : 0; },   // open: swung into the room, square to its wall
    angle: k => (doors[k] ? doors[k].angle : 0),
    shut() { ORDER.forEach(k => { doors[k].to = 0; }); },
    update(dt, calm) {
      let moving = false;
      ORDER.forEach(k => {
        const d = doors[k];
        d.angle = calm ? d.to : damp(d.angle, d.to, 3.2, dt);
        d.pivot.rotation.y = d.angle;
        if (Math.abs(d.angle - d.to) > 0.001) moving = true;
      });
      return moving;
    },
  };
}

/* ---------- her study: one vaulted stone room, made hers when the reader comes to her door. Her library stands on the far
   wall, one shelf for each source she reads (for Wells, each desk), a volume for every find it has given her and a brass
   plate naming it; her desk faces the door, with her notebook open on it at her newest note; her banner hangs on the wall;
   and she sits at the desk on a chair upholstered in her colour. It is built once and dressed for each agent (`dress`),
   then stands behind her door. ---------- */
function study(scene, T, shadows, fonts, flames, banner) {
  const g = new THREE.Group(); scene.add(g);
  const shell = new THREE.Group(); g.add(shell);   // what never changes, merged once
  const W = ROOM.x1 - ROOM.x0, D = ROOM.half * 2, mid = (ROOM.x0 + ROOM.x1) / 2, WH = ROOM.wall;
  const tile = (t, u, v) => { const c = t.clone(); c.repeat.set(u, v); c.needsUpdate = true; return c; };
  const put = (parent, m, x, y, z) => { m.position.set(x, y, z); m.castShadow = m.receiveShadow = shadows; parent.add(m); return m; };
  const std = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, ...o });
  const wood = std(0x6E5240, { roughness: 0.5, envMapIntensity: 0.5 }), dark = std(0x5A3F2C, { roughness: 0.45, envMapIntensity: 0.55 });
  const brass = std(0xC1A06A, { metalness: 0.85, roughness: 0.3 }), iron = std(0x3B3631, { metalness: 0.7, roughness: 0.45 });
  const ashlar = (w, h) => new THREE.MeshLambertMaterial({ color: 0xF2EDE6, map: tile(T.ashlar, w / 4, h / 4) });
  // the floor, the same limestone flags as the hall
  const floor = put(shell, new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ color: 0xEDE6DC, map: tile(T.floor, W / 4, D / 4), roughness: 0.4, envMapIntensity: 0.5 })), mid, 0, 0);
  floor.rotation.x = -Math.PI / 2; floor.castShadow = false;
  // the end walls: a lunette under the vault; the door wall has her door in it
  const end = door => {
    const sh = new THREE.Shape(); sh.moveTo(-ROOM.half, 0);
    if (door) notch(sh, 0);
    sh.lineTo(ROOM.half, 0); sh.lineTo(ROOM.half, WH); sh.absarc(0, WH, ROOM.half, 0, Math.PI, false); sh.closePath();
    return boxUV(new THREE.ShapeGeometry(sh, 32), -ROOM.half, 0, D, WH + ROOM.half);
  };
  const near = put(shell, new THREE.Mesh(end(true), ashlar(D, WH + ROOM.half)), ROOM.x0, 0, 0); near.rotation.y = Math.PI / 2; near.castShadow = false;
  const far = put(shell, new THREE.Mesh(end(false), ashlar(D, WH + ROOM.half)), ROOM.x1, 0, 0); far.rotation.y = -Math.PI / 2; far.castShadow = false;
  [-1, 1].forEach(s => {   // the side walls, an impost moulding where the vault springs, and a plinth along the foot
    const wall = put(shell, new THREE.Mesh(new THREE.PlaneGeometry(W, WH), ashlar(W, WH)), mid, WH / 2, s * ROOM.half); wall.rotation.y = s > 0 ? Math.PI : 0; wall.castShadow = false;
    put(shell, new THREE.Mesh(new THREE.BoxGeometry(W, 0.14, 0.2), new THREE.MeshLambertMaterial({ color: 0xF7F4EF })), mid, WH + 0.02, s * (ROOM.half - 0.1));
    put(shell, new THREE.Mesh(new THREE.BoxGeometry(W, 0.24, 0.12), new THREE.MeshLambertMaterial({ color: 0xE2D9CC })), mid, 0.12, s * (ROOM.half - 0.06));
  });
  const vaultGeo = new THREE.CylinderGeometry(ROOM.half, ROOM.half, W, 48, 1, true, 0, Math.PI); vaultGeo.rotateZ(Math.PI / 2);
  put(shell, new THREE.Mesh(vaultGeo, new THREE.MeshLambertMaterial({ color: 0xF6F3EE, map: tile(T.coffers, 6, 3), side: THREE.BackSide })), mid, WH, 0).castShadow = false;
  // a round-headed window high in the far wall, over the library, with daylight through it
  const win = new THREE.Shape(); win.moveTo(-0.55, 0); win.lineTo(-0.55, 0.9); win.absarc(0, 0.9, 0.55, Math.PI, 0, true); win.lineTo(0.55, 0); win.closePath();
  const glass = put(shell, new THREE.Mesh(new THREE.ShapeGeometry(win, 24), new THREE.MeshBasicMaterial({ color: 0xFFFBF3, fog: false })), ROOM.x1 - 0.01, 3.55, 0);
  glass.rotation.y = -Math.PI / 2; glass.castShadow = false;
  const sill = put(shell, new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 1.3), new THREE.MeshLambertMaterial({ color: 0xF7F4EF })), ROOM.x1 - 0.08, 3.52, 0);
  // her library: a tall case against the far wall, five shelves
  const LIB = { x: ROOM.x1 - 0.22, half: 1.95, h: 2.6, shelves: [0.06, 0.56, 1.06, 1.56, 2.06] };
  const lib = new THREE.Group(); lib.position.set(LIB.x, 0, 0); shell.add(lib);
  put(lib, new THREE.Mesh(new THREE.BoxGeometry(0.03, LIB.h, LIB.half * 2), wood), 0.19, LIB.h / 2, 0);                  // back
  [-1, 1].forEach(s => put(lib, new THREE.Mesh(new THREE.BoxGeometry(0.42, LIB.h, 0.05), wood), 0, LIB.h / 2, s * (LIB.half + 0.025)));   // sides
  put(lib, new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, LIB.half * 2 + 0.14), wood), -0.01, LIB.h + 0.03, 0);         // top
  LIB.shelves.forEach(y => put(lib, new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.03, LIB.half * 2), wood), 0, y, 0));
  put(lib, new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.06, LIB.half * 2), wood), 0, 0.03, 0);   // the plinth under the lowest shelf
  // her desk, facing the door: its far edge 0.3 in front of her, at the long table's height, so she sits to it as she does there
  const DESK = { x: SEATED.x - 0.3 - 0.35, z: SEATED.z, w: 1.5, d: 0.7 };
  put(shell, new THREE.Mesh(new THREE.BoxGeometry(DESK.d, 0.06, DESK.w), dark), DESK.x, TABLE_Y - 0.03, DESK.z);
  put(shell, new THREE.Mesh(new THREE.BoxGeometry(DESK.d - 0.08, 0.12, 0.03), dark), DESK.x, TABLE_Y - 0.12, DESK.z - DESK.w / 2 + 0.06);   // an apron at each end
  put(shell, new THREE.Mesh(new THREE.BoxGeometry(DESK.d - 0.08, 0.12, 0.03), dark), DESK.x, TABLE_Y - 0.12, DESK.z + DESK.w / 2 - 0.06);
  put(shell, new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.12, DESK.w - 0.08), dark), DESK.x - DESK.d / 2 + 0.06, TABLE_Y - 0.12, DESK.z);   // and along the front
  [-1, 1].forEach(sx => [-1, 1].forEach(sz => put(shell, lathe([[0, 0], [0.032, 0], [0.036, 0.03], [0.024, 0.08], [0.028, 0.3], [0.022, 0.48], [0.032, 0.56], [0.032, TABLE_Y - 0.06], [0, TABLE_Y - 0.06]], dark, 16),
    DESK.x + sx * (DESK.d / 2 - 0.05), 0, DESK.z + sz * (DESK.w / 2 - 0.05))));
  // an oil lamp at the desk's far corner, and its light
  const lamp = put(shell, lathe([[0, 0], [0.06, 0], [0.065, 0.01], [0.03, 0.03], [0.02, 0.12], [0.05, 0.14], [0.055, 0.17], [0, 0.17]], brass, 24), DESK.x - 0.12, TABLE_Y, DESK.z - DESK.w / 2 + 0.16);
  flames.push(flame(lamp, new THREE.Vector3(0, 0.215, 0), T, 0.5));
  const light = new THREE.PointLight(0xFFE0B4, 3.2, 7, 1.6); light.position.set(DESK.x - 0.12, TABLE_Y + 0.5, DESK.z - DESK.w / 2 + 0.16); g.add(light);
  // an inkwell and pen by the notebook
  put(shell, new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.045, 18), new THREE.MeshStandardMaterial({ color: 0x2C3E4A, roughness: 0.1 })), DESK.x + 0.18, TABLE_Y + 0.0225, DESK.z + 0.22);
  // her chair, as at the long table: a seat on four legs and a tall arched back, upholstered in her colour (dressed)
  const chair = new THREE.Group(); chair.position.set(SEATED.x, 0, SEATED.z); chair.rotation.y = -Math.PI / 2; g.add(chair);
  const chairShape = new THREE.Shape();
  chairShape.moveTo(-0.46, 0); chairShape.lineTo(-0.46, 1.0); chairShape.absarc(0, 1.0, 0.46, Math.PI, 0, true); chairShape.lineTo(0.46, 0); chairShape.closePath();
  const carved = std(0x7A5C44, { roughness: 0.45, envMapIntensity: 0.6 });
  put(chair, new THREE.Mesh(new THREE.ExtrudeGeometry(chairShape, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 3, curveSegments: 32 }), carved), 0, 0.485, -0.48);
  [[0.86, 0.06, 0.74, 0, 0.435, -0.13], ...[-0.38, 0.38].flatMap(lx => [[0.05, 0.405, 0.05, lx, 0.2025, 0.2], [0.05, 0.405, 0.05, lx, 0.2025, -0.44]])]
    .forEach(([w, h, d, lx, ly, lz]) => put(chair, new THREE.Mesh(new THREE.BoxGeometry(w, h, d), carved), lx, ly, lz));
  const upholstery = new THREE.MeshPhysicalMaterial({ color: 0xBBBBBB, roughness: 0.9, sheen: 1, sheenRoughness: 0.5, envMapIntensity: 0.3 });
  const panel = put(chair, new THREE.Mesh(new THREE.ExtrudeGeometry(chairShape, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.03, bevelSegments: 4, curveSegments: 32 }), upholstery), 0, 0.565, -0.4);
  panel.scale.set(0.84, 0.88, 1);
  // a rug under the desk and chair, its border in her colour (dressed)
  const rugTex = canvasTexture(512, 384, () => {});
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 3.0), new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.95, envMapIntensity: 0.2 }));
  rug.rotation.x = -Math.PI / 2; rug.position.set(SEATED.x - 0.35, 0.006, SEATED.z + 0.1); rug.receiveShadow = shadows; g.add(rug);
  // her notebook, open on the desk in front of her at her newest note (dressed)
  const nbTex = canvasTexture(1024, 640, () => {});
  const nb = new THREE.Group(); nb.position.set(DESK.x - 0.06, TABLE_Y, DESK.z); nb.rotation.y = -Math.PI / 2 + 0.08; g.add(nb);
  const coverMat = std(0x777777, { roughness: 0.7 });
  put(nb, new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.012, 0.33), coverMat), 0, 0.006, 0);
  put(nb, new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.014, 0.31), std(0xF4EFE5, { roughness: 0.9 })), 0, 0.019, 0);   // the leaves
  const spread = put(nb, new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.3), new THREE.MeshStandardMaterial({ map: nbTex, roughness: 0.85 })), 0, 0.0265, 0);
  spread.rotation.x = -Math.PI / 2; spread.castShadow = false;
  // her banner on the side wall to the right of the door, on its rod
  const hang = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 2.0), new THREE.MeshLambertMaterial({ transparent: true, alphaTest: 0.5, side: THREE.DoubleSide }));
  const BX = ROOM.x0 + 2.2;   // on the wall to the left of the door, beside her desk
  hang.geometry.translate(0, -1.0, 0); hang.position.set(BX, 3.15, -ROOM.half + 0.06); g.add(hang);
  const rod = put(shell, new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.94, 10), iron), BX, 3.15, -ROOM.half + 0.06); rod.rotation.z = Math.PI / 2;
  [-1, 1].forEach(s => { put(shell, new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), iron), BX + s * 0.47, 3.15, -ROOM.half + 0.06);
    put(shell, new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.014, 0.06), iron), BX + s * 0.36, 3.15, -ROOM.half + 0.03); });
  // the library's books, one instanced mesh (dressed), and a brass plate under each of her shelves
  const MAXV = 120, vols = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), std(0xFFFFFF, { roughness: 0.7 }), MAXV * 5 + 200);
  vols.castShadow = vols.receiveShadow = shadows; lib.add(vols);
  const plates = LIB.shelves.map(() => { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.06), std(0xFFFFFF, { metalness: 0.55, roughness: 0.35 })); m.rotation.y = -Math.PI / 2; m.visible = false; lib.add(m); return m; });
  const ends = LIB.shelves.map(() => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 0.012), brass); m.castShadow = shadows; m.visible = false; lib.add(m); return m; });
  const hex = c => "#" + new THREE.Color(c).getHexString();
  let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const api = {
    group: g, k: null,
    seat: () => ({ x: SEATED.x, z: g.position.z + SEATED.z }),
    slide: d => { chair.position.x = SEATED.x + d; },
    slid: () => chair.position.x - SEATED.x,   // her chair, drawn back from the desk (toward the library) as she sits down
    deskSpot: () => ({ x: DESK.x + 0.02, z: g.position.z + DESK.z + 0.5 }),   // her desk object, at her left hand
    dress(k, room) {
      if (api.k === k) return;
      api.k = k; g.position.z = DOOR_Z[k];
      const a = H.agents[k], t = a.layers.tones, ink = a.color || hex(t.t5);
      panel.material.color.set(t.t3); panel.material.sheenColor = new THREE.Color(t.t1);
      coverMat.color.set(t.t5);
      hang.material.map = banner(k); hang.material.needsUpdate = true;
      // the rug: warm stone, her colour in the border
      const rc = rugTex.image.getContext("2d"), rw = rugTex.image.width, rh = rugTex.image.height;
      rc.fillStyle = "#C9B8A0"; rc.fillRect(0, 0, rw, rh); rc.fillStyle = hex(t.t4); rc.fillRect(14, 14, rw - 28, rh - 28);
      rc.fillStyle = "#D8C9B2"; rc.fillRect(34, 34, rw - 68, rh - 68); rc.strokeStyle = hex(t.t5); rc.lineWidth = 5; rc.strokeRect(50, 50, rw - 100, rh - 100);
      for (let n = 0; n < 4000; n++) { rc.fillStyle = `rgba(60,40,30,${Math.random() * 0.06})`; rc.fillRect(Math.random() * rw, Math.random() * rh, 2, 1); }
      rugTex.needsUpdate = true;
      // the notebook: her newest note, in her hand, on the right-hand page; the left-hand page ruled
      const note = room && room.note, write = () => {
        const c = nbTex.image.getContext("2d"), w = nbTex.image.width, h = nbTex.image.height;
        c.fillStyle = "#FBF8F2"; c.fillRect(0, 0, w, h);
        const sh = c.createLinearGradient(w / 2 - 40, 0, w / 2 + 40, 0); sh.addColorStop(0, "rgba(90,70,50,0)"); sh.addColorStop(0.5, "rgba(90,70,50,.22)"); sh.addColorStop(1, "rgba(90,70,50,0)");
        c.fillStyle = sh; c.fillRect(w / 2 - 40, 0, 80, h);
        c.strokeStyle = "rgba(120,108,96,.22)"; c.lineWidth = 2;
        for (let y = 120; y < h - 30; y += 44) { c.beginPath(); c.moveTo(40, y); c.lineTo(w / 2 - 34, y); c.moveTo(w / 2 + 34, y); c.lineTo(w - 40, y); c.stroke(); }
        c.fillStyle = ink; c.textBaseline = "alphabetic";
        if (note) {
          c.font = '600 34px "Caveat", "Segoe Print", cursive'; c.globalAlpha = 0.8; c.fillText(`${note.date}, week ${note.issue}`, w / 2 + 50, 84); c.globalAlpha = 1;
          c.font = '400 38px "Caveat", "Segoe Print", cursive';
          setLines(c, note.text, w / 2 - 100, 9).forEach((l, n) => c.fillText(l, w / 2 + 50, 160 + n * 44));
        }
        c.font = '600 44px "Caveat", "Segoe Print", cursive'; c.textAlign = "right"; c.fillText(a.name, w - 50, h - 40); c.textAlign = "left";
        nbTex.needsUpdate = true;
      };
      write(); fonts.then(write);
      // her library: a shelf for each book of hers, eye level first; a volume for each find (to the shelf's length);
      // the shelves she has no source for hold older books in plain leather
      const books = (room && room.books) || [], order = [3, 2, 4, 1, 0], m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
      let n = 0; seed = 3 + ORDER.indexOf(k) * 7;
      plates.forEach(p => { p.visible = false; }); ends.forEach(e => { e.visible = false; });
      order.forEach((si, row) => {
        const y = LIB.shelves[si] + 0.015, b = books[row], tones = b && b.c ? H.agents[b.c].layers.tones : t;
        const shades = b ? [tones.t3, tones.t4, tones.t5, tones.t4, tones.t6 || tones.t5] : [];
        const plain = [0x5C4A3A, 0x3F4B3A, 0x2F3B52, 0x8A6A3F, 0x6B2F3A, 0x34302C, 0x7A3B2E];
        const run = (from, count, mine) => {   // a run of volumes from `from` along the shelf; hers in her shades, the rest in old leather
          let z = from;
          for (let v = 0; v < count && z < LIB.half - 0.05 && n < vols.instanceMatrix.count; v++) {
            const w = 0.022 + rnd() * 0.012, h2 = (mine ? 0.26 : 0.22) + rnd() * 0.1, d = 0.22 + rnd() * 0.08, sh = mine ? shades : plain;
            m4.compose(new THREE.Vector3(-0.02, y + h2 / 2, z + w / 2), q.identity(), new THREE.Vector3(d, h2, w));
            vols.setMatrixAt(n, m4); vols.setColorAt(n, col.set(sh[Math.floor(rnd() * sh.length)]).multiplyScalar(0.8 + rnd() * 0.32)); n++;
            z += w + 0.0015;
          }
          return z;
        };
        if (!b) { run(-LIB.half + 0.03, 999, false); return; }
        const z = run(-LIB.half + 0.03, Math.min(b.n, MAXV), true);
        const end = ends[si]; end.position.set(-0.02, y + 0.09, Math.min(z + 0.008, LIB.half - 0.01)); end.visible = true;   // a brass bookend after the last volume
        run(z + 0.024, 999, false);   // the rest of the shelf: older books
        // the plate on the shelf's front edge: the source, and what it has given her
        const p = plates[si], pt = canvasTexture(512, 64, () => {}), draw = () => {
          const c = pt.image.getContext("2d");
          c.fillStyle = "#C9A96E"; c.fillRect(0, 0, 512, 64); c.strokeStyle = "#8C6E3E"; c.lineWidth = 3; c.strokeRect(4, 4, 504, 56);
          c.fillStyle = "#3E3020"; c.textAlign = "center"; c.font = '600 22px "Instrument Sans", system-ui, sans-serif';
          if ("letterSpacing" in c) c.letterSpacing = "4px";
          let label = `${b.t.toUpperCase()}  ·  ${b.n} KEPT`;
          while (c.measureText(label).width > 480 && label.length > 8) label = label.slice(0, -1);
          c.fillText(label, 256 + 2, 41); pt.needsUpdate = true;
        };
        draw(); fonts.then(draw);
        if (p.material.map) p.material.map.dispose();
        p.material.map = pt; p.material.needsUpdate = true;
        p.position.set(-0.203, LIB.shelves[si] - 0.015, 0); p.visible = true;   // fixed to the shelf's front edge, hanging a little below it
      });
      vols.count = n; vols.instanceMatrix.needsUpdate = true; if (vols.instanceColor) vols.instanceColor.needsUpdate = true;
    },
  };
  return api;
}

function plaque(scene) {
  const g = new THREE.Group();
  g.position.set(PLAQUE.x, 0, PLAQUE.z);
  g.rotation.y = 0.75;   // turned toward the room
  const stone = new THREE.MeshStandardMaterial({ color: 0xE9E2D8, roughness: 0.9 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.8, 0.3), stone); base.position.y = 0.4; g.add(base);
  const carve = (c, w, h) => {
    c.fillStyle = "#EDE6DC"; c.fillRect(0, 0, w, h);
    let s = 11; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 3000; i++) { c.fillStyle = `rgba(90,80,70,${rnd() * 0.06})`; c.fillRect(rnd() * w, rnd() * h, 2, 2); }
    c.strokeStyle = "#B5A795"; c.lineWidth = 4; c.strokeRect(18, 18, w - 36, h - 36);
    c.fillStyle = "#6B5F52"; c.textAlign = "center";
    c.font = '400 78px "EB Garamond", Georgia, serif'; c.fillText("femswarm", w / 2, 118);   // the wordmark, as on the title card
    c.font = 'italic 400 40px "EB Garamond", Georgia, serif'; c.fillText("How the hall", w / 2, 202); c.fillText("is made", w / 2, 248);
    c.font = '500 18px "Instrument Sans", system-ui, sans-serif'; c.fillText("SIX AGENTS · ONE WEEK · ONE MAP", w / 2, 322);
  };
  const tex = canvasTexture(512, 400, carve);
  if (document.fonts) Promise.all(['400 78px "EB Garamond"', 'italic 400 40px "EB Garamond"', '500 18px "Instrument Sans"'].map(f => document.fonts.load(f)))
    .then(() => { carve(tex.image.getContext("2d"), 512, 400); tex.needsUpdate = true; }).catch(() => {});
  const slab = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.8, 0.12), [stone, stone, stone, stone, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }), stone]);
  slab.position.set(0, 1.19, 0); slab.rotation.x = -0.12; g.add(slab);   // leaning back, its front edge on the base (top 0.8), its back edge set in a slot
  scene.add(g);
  const hit = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.8, 0.6), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.y = 0.9; hit.userData.k = "plaque"; g.add(hit);
  return hit;
}

/* ---------- the film grade: a soft vignette, a little warmth, moving grain, and the fade through the doorway ---------- */
const GRADE = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, fade: { value: 0 }, fadeColor: { value: null }, grain: { value: 0.022 } },
  vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: `uniform sampler2D tDiffuse; uniform float time; uniform float fade; uniform vec3 fadeColor; uniform float grain; varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      vec2 d = (vUv - 0.5) * vec2(1.0, 0.82);
      c.rgb *= 1.0 - 0.2 * smoothstep(0.22, 0.78, length(d) * 1.3);
      c.rgb *= vec3(1.025, 1.0, 0.965);
      float n = fract(sin(dot(vUv * 913.0 + fract(time) * 37.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
      c.rgb += n * grain * (1.0 - fade);
      c.rgb = mix(c.rgb, fadeColor, fade);
      gl_FragColor = c;
    }`,
};

/* ---------- banners: one for each agent on the wall opposite the windows, in her colours. Each hangs from an iron
   rod held out from the wall on two brackets, and sways from its top edge, where the rod runs through its hem. ---------- */
function banners(scene, fonts) {
  const hex = c => "#" + new THREE.Color(c).getHexString();
  const out = [];
  const iron = new THREE.MeshStandardMaterial({ color: 0x3B3631, metalness: 0.7, roughness: 0.45 });
  const HANG = 3.8, OUT = 0.06;   // the rod's height, and how far it stands from the wall
  const rodGeo = new THREE.CylinderGeometry(0.011, 0.011, 1.16, 12); rodGeo.rotateX(Math.PI / 2);
  const tipGeo = new THREE.SphereGeometry(0.02, 12, 8), armGeo = new THREE.BoxGeometry(OUT, 0.014, 0.014), plateGeo = new THREE.BoxGeometry(0.01, 0.07, 0.05);
  const fix = (geo, x, y, z) => { const m = new THREE.Mesh(geo, iron); m.position.set(x, y, z); scene.add(m); };
  ORDER.forEach((k, i) => {
    const a = H.agents[k], t = a.layers.tones;
    const tex = lettered(256, 640, (g, w, h) => {   // drawn again once the page's fonts arrive, so the lettering is measured in them
      g.beginPath(); g.moveTo(0, 0); g.lineTo(w, 0); g.lineTo(w, h); g.lineTo(w / 2, h - 70); g.lineTo(0, h); g.closePath();   // swallowtail
      const bg = g.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, hex(t.t3)); bg.addColorStop(1, hex(t.t4));
      g.fillStyle = bg; g.fill();
      g.save(); g.clip();
      for (let x = 0; x < w; x += 64) {   // soft folds
        const f = g.createLinearGradient(x, 0, x + 64, 0);
        f.addColorStop(0, "rgba(0,0,0,.10)"); f.addColorStop(.5, "rgba(255,255,255,.10)"); f.addColorStop(1, "rgba(0,0,0,.10)");
        g.fillStyle = f; g.fillRect(x, 0, 64, h);
      }
      g.restore();
      g.strokeStyle = hex(t.t5); g.lineWidth = 5; g.strokeRect(16, 16, w - 32, h - 150);
      g.lineWidth = 2; g.strokeRect(26, 26, w - 52, h - 170);
      g.beginPath(); g.arc(w / 2, 190, 62, 0, 6.29); g.fillStyle = "rgba(255,255,255,.18)"; g.fill(); g.lineWidth = 4; g.stroke();
      g.textAlign = "center"; g.fillStyle = hex(t.t6 || t.t5);
      g.font = '500 96px "EB Garamond", Georgia, serif'; g.fillText(a.name[0], w / 2, 222);
      // her name and her beat in letter-spaced capitals, always inside the inner frame (x 26 to w - 26) with a margin:
      // a beat too long for one line goes onto two, broken between words, and anything still too wide is set smaller
      const room = w - 52 - 28, spaced = "letterSpacing" in g;
      const style = (weight, px, sp) => { g.font = `${weight} ${px}px "Instrument Sans", system-ui, sans-serif`; if (spaced) g.letterSpacing = "0px"; return { weight, px, sp: spaced ? sp : 0 }; };
      const wide = (text, st) => { style(st.weight, st.px, st.sp); return g.measureText(text).width + st.sp * (text.length - 1); };
      const fit = (lines, weight, px, sp) => {   // the largest setting at which every line fits
        let st = style(weight, px, sp);
        while (lines.some(l => wide(l, st) > room) && st.px > 9) st = st.sp > 2 ? style(weight, st.px, st.sp - 1) : style(weight, st.px - 1, st.sp);
        return st;
      };
      const put = (lines, st, y, lead) => lines.forEach((l, n) => {
        style(st.weight, st.px, st.sp); if (spaced) g.letterSpacing = `${st.sp}px`;
        g.fillText(l, w / 2 + st.sp / 2, y + n * lead);   // the space after the last letter is given back, so the line is centred
      });
      put([a.name.toUpperCase()], fit([a.name.toUpperCase()], 600, 26, 8), 330, 0);
      const beat = a.role.toUpperCase(), words = beat.split(/\s+/);
      let lines = [beat];
      if (wide(beat, style(500, 16, 4)) > room && words.length > 1) {   // two lines, as even as the words allow
        lines = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(" "), words.slice(i + 1).join(" ")])
          .sort((p, q) => Math.max(...p.map(l => wide(l, style(500, 16, 4)))) - Math.max(...q.map(l => wide(l, style(500, 16, 4)))))[0];
      }
      put(lines, fit(lines, 500, 16, 4), 364, 24);
      if (spaced) g.letterSpacing = "0px";
    }, fonts);
    const geo = new THREE.PlaneGeometry(1.0, 2.5); geo.translate(0, -1.25, 0);   // hung from its top edge
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide }));
    const z = 5.25 - i * 4;
    m.position.set(NAVE - OUT, HANG, z);
    m.rotation.y = -Math.PI / 2;
    fix(rodGeo, NAVE - OUT, HANG, z);
    [-1, 1].forEach(s => { fix(tipGeo, NAVE - OUT, HANG, z + s * 0.58); fix(armGeo, NAVE - OUT / 2, HANG, z + s * 0.44); fix(plateGeo, NAVE - 0.005, HANG, z + s * 0.44); });
    m.userData.seed = i * 1.7;
    scene.add(m);
    out.push(m);
  });
  return out;
}

/* ---------- baking: the hall's still things, drawn as a few meshes ----------
   The room is some 700 meshes, and each costs the browser a draw call every frame. Most never move: the walls,
   the arcade, the bookcases, the chairs' seats. Those that are opaque and look alike (the same material settings)
   are merged into one mesh each, in world space, so hundreds of draw calls become about a hundred. Anything that
   moves, can be pointed at, or is see-through is left as it is: `keep` names those (with everything under them). */
const LOOK = ["type", "roughness", "metalness", "envMapIntensity", "emissiveIntensity", "side", "flatShading", "vertexColors", "alphaTest", "opacity",
  "depthWrite", "depthTest", "toneMapped", "fog", "wireframe", "polygonOffset", "polygonOffsetFactor", "polygonOffsetUnits", "blending", "dithering",
  "clearcoat", "clearcoatRoughness", "sheen", "sheenRoughness", "transmission", "ior", "specularIntensity", "reflectivity", "aoMapIntensity", "lightMapIntensity"];
const MAPS = ["map", "normalMap", "roughnessMap", "metalnessMap", "emissiveMap", "alphaMap", "aoMap", "bumpMap", "lightMap", "envMap", "specularMap", "displacementMap"];
const lookOf = m => JSON.stringify([LOOK.map(p => m[p]), MAPS.map(p => m[p] ? m[p].uuid : 0),
  ["color", "emissive", "sheenColor", "specularColor"].map(p => (m[p] && m[p].isColor ? m[p].getHex() : 0))]);
function bake(scene, keep) {
  if (!MERGE) return 0;
  scene.updateMatrixWorld(true);
  const held = new Set();
  keep.forEach(o => o && o.traverse(q => held.add(q)));
  const groups = new Map();
  scene.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || held.has(o) || o.renderOrder) return;
    let shown = o.visible;
    for (let q = o.parent; q; q = q.parent) shown = shown && q.visible;
    const m = o.material, g = o.geometry;
    if (!shown || Array.isArray(m) || !m || m.isShaderMaterial || m.transparent || m.visible === false) return;
    if (m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile || g.morphAttributes.position || !g.attributes.normal) return;
    if (o.matrixWorld.determinant() <= 0) return;   // a mirrored mesh would turn inside out once baked
    const uv = MAPS.some(p => m[p] && p !== "envMap");
    if (uv && !g.attributes.uv) return;
    const key = `${lookOf(m)}|${o.castShadow}|${o.receiveShadow}|${uv}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(o);
  });
  let merged = 0;
  groups.forEach(list => {
    if (list.length < 2) return;
    const uv = list[0].geometry.attributes.uv && MAPS.some(p => list[0].material[p] && p !== "envMap");
    const flat = list.some(o => !o.geometry.index);
    const geos = list.map(o => {
      let g = o.geometry.clone();
      Object.keys(g.attributes).forEach(n => { if (!(n === "position" || n === "normal" || (uv && n === "uv"))) g.deleteAttribute(n); });
      g.clearGroups();
      if (flat && g.index) g = g.toNonIndexed();
      return g.applyMatrix4(o.matrixWorld);
    });
    const one = MERGE(geos, false);
    geos.forEach(g => g.dispose());
    if (!one) return;
    const mesh = new THREE.Mesh(one, list[0].material);
    mesh.castShadow = list[0].castShadow; mesh.receiveShadow = list[0].receiveShadow;
    mesh.matrixAutoUpdate = false;
    scene.add(mesh);
    list.forEach(o => o.removeFromParent());
    merged += list.length - 1;
  });
  return merged;
}

// the same inside something that moves as a whole (a seated figure): parts that sit still on the same parent and share
// a material (her pearls, the pieces of her hair) become one mesh on that parent, so she still turns and is still named
function bakeLocal(root, skip) {
  if (!MERGE) return;
  root.updateMatrixWorld(true);
  const parents = [];
  root.traverse(o => { if (o.children.length) parents.push(o); });
  parents.forEach(p => {
    const byMat = new Map();
    p.children.forEach(o => {
      const m = o.material, g = o.geometry;
      if (!o.isMesh || o.isInstancedMesh || skip.has(o) || o.children.length || o.renderOrder || !o.visible) return;
      if (!m || Array.isArray(m) || m.isShaderMaterial || m.transparent || !g.attributes.normal || g.morphAttributes.position || o.matrix.determinant() <= 0) return;
      if (!byMat.has(m)) byMat.set(m, []);
      byMat.get(m).push(o);
    });
    byMat.forEach((list, m) => {
      if (list.length < 2) return;
      const uv = !!m.map && list.every(o => o.geometry.attributes.uv), flat = list.some(o => !o.geometry.index);
      const geos = list.map(o => {
        let g = o.geometry.clone();
        Object.keys(g.attributes).forEach(n => { if (!(n === "position" || n === "normal" || (uv && n === "uv"))) g.deleteAttribute(n); });
        g.clearGroups();
        if (flat && g.index) g = g.toNonIndexed();
        return g.applyMatrix4(o.matrix);
      });
      const one = MERGE(geos, false);
      geos.forEach(g => g.dispose());
      if (!one) return;
      const mesh = new THREE.Mesh(one, m);
      mesh.castShadow = list[0].castShadow; mesh.receiveShadow = list[0].receiveShadow;
      list.forEach(o => o.removeFromParent());
      p.add(mesh);
    });
  });
}

/* ---------- the build ---------- */
async function build() {
  const view = H.view();
  const narrow = () => art.clientWidth < 640;
  // a phone on its side, or any short window: exploring, the cards stand at the right as on a wide screen, so the hall's
  // views are the wide screen's too (cardsBelow: a narrow screen whose cards open below what they are about)
  const SHORT = matchMedia("(max-height: 500px)"), cardsBelow = () => narrow() && !SHORT.matches;
  const shadows = !narrow();
  // resolution: at most 1.5 device pixels per CSS pixel (the film grain and glow hide the difference), lowered further
  // while the hall runs if this machine cannot keep up (see `quality` below)
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  // the composer's multisampled target already smooths the edges; antialiasing the canvas as well would only cost
  const renderer = new THREE.WebGLRenderer({ antialias: !POST, alpha: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(dpr);
  renderer.shadowMap.enabled = shadows;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;   // only the table and chairs cast shadows, and they never move: draw the shadows once
  renderer.shadowMap.needsUpdate = true;
  const canvas = renderer.domElement;
  canvas.setAttribute("aria-hidden", "true");
  art.prepend(canvas);

  const fonts = document.fonts ? document.fonts.ready : Promise.resolve();
  const T = {
    plaster: canvasTexture(256, 256, (g, w, h) => plaster(g, w, h), [3, 3]),
    glow: radial([[0, "rgba(255,255,255,1)"], [0.35, "rgba(255,255,255,.45)"], [1, "rgba(255,255,255,0)"]]),
    flame: canvasTexture(64, 128, (g, w, h) => {
      const gr = g.createRadialGradient(w / 2, h * 0.62, 0, w / 2, h * 0.62, w / 2);
      gr.addColorStop(0, "rgba(255,252,240,1)"); gr.addColorStop(0.45, "rgba(255,214,150,.9)"); gr.addColorStop(1, "rgba(255,190,120,0)");
      g.fillStyle = gr; g.beginPath(); g.moveTo(w / 2, 0); g.bezierCurveTo(w * 0.95, h * 0.5, w * 0.9, h, w / 2, h); g.bezierCurveTo(w * 0.1, h, w * 0.05, h * 0.5, w / 2, 0); g.fill();
    }),
    beam: canvasTexture(64, 256, (g, w, h) => {
      const across = g.createLinearGradient(0, 0, w, 0);
      across.addColorStop(0, "rgba(255,250,240,0)"); across.addColorStop(0.5, "rgba(255,250,240,1)"); across.addColorStop(1, "rgba(255,250,240,0)");
      g.fillStyle = across; g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = "destination-in";
      const along = g.createLinearGradient(0, 0, 0, h);
      along.addColorStop(0, "rgba(0,0,0,0)"); along.addColorStop(0.25, "rgba(0,0,0,1)"); along.addColorStop(0.7, "rgba(0,0,0,.8)"); along.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = along; g.fillRect(0, 0, w, h);
    }),
    shadow: canvasTexture(256, 64, (g, w, h) => {
      const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      gr.addColorStop(0, "rgba(92,82,70,.32)"); gr.addColorStop(1, "rgba(92,82,70,0)");
      g.setTransform(1, 0, 0, h / w, 0, 0); g.fillStyle = gr; g.fillRect(0, 0, w, w);   // squashed into an ellipse
    }),
    page: canvasTexture(128, 160, (g, w, h) => {
      g.fillStyle = "#FFFDF8"; g.fillRect(0, 0, w, h);
      g.strokeStyle = "rgba(138,124,107,.55)"; g.lineWidth = 2;
      for (let y = 26; y < h - 16; y += 12) { g.beginPath(); g.moveTo(14, y); g.lineTo(w - (y % 36 ? 14 : 40), y); g.stroke(); }
    }),
    floor: canvasTexture(1024, 1024, (g, w, h) => {   // limestone flags in two tones, set diagonally at the centre, with grout
      plaster(g, w, h, [238, 232, 223]);
      const n = 4, s = w / n;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const tone = (i + j) % 2 ? "rgba(150,128,104,.13)" : "rgba(255,255,255,.08)";
        g.fillStyle = tone; g.fillRect(i * s, j * s, s, s);
        for (let k = 0; k < 6; k++) { g.fillStyle = `rgba(120,100,80,${Math.random() * 0.05})`; g.beginPath(); g.ellipse(i * s + Math.random() * s, j * s + Math.random() * s, 10 + Math.random() * 60, 4 + Math.random() * 18, Math.random() * 3, 0, 6.29); g.fill(); }
        g.fillStyle = "rgba(150,128,104,.18)"; g.beginPath(); g.moveTo(i * s + s / 2, j * s + s * 0.3); g.lineTo(i * s + s * 0.7, j * s + s / 2); g.lineTo(i * s + s / 2, j * s + s * 0.7); g.lineTo(i * s + s * 0.3, j * s + s / 2); g.closePath(); g.fill();
      }
      g.strokeStyle = "rgba(150,132,112,.75)"; g.lineWidth = 3;
      for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo(i * s, 0); g.lineTo(i * s, h); g.moveTo(0, i * s); g.lineTo(w, i * s); g.stroke(); }
    }, [2.5, 7.75]),
    ashlar: canvasTexture(1024, 1024, (g, w, h) => {   // dressed stone laid in courses, each block a slightly different tone
      plaster(g, w, h, [242, 237, 230]);
      const rows = 8, rh = h / rows;
      for (let r = 0; r < rows; r++) {
        let x = (r % 2) * -90;
        while (x < w) {
          const bw = 150 + Math.random() * 110, v = (Math.random() - 0.5) * 16;
          g.fillStyle = v > 0 ? `rgba(255,255,255,${v / 90})` : `rgba(120,100,80,${-v / 110})`; g.fillRect(x, r * rh, bw, rh);
          g.strokeStyle = "rgba(160,142,120,.55)"; g.lineWidth = 2.5; g.strokeRect(x, r * rh, bw, rh);
          g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x + 2, r * rh + 3); g.lineTo(x + bw - 2, r * rh + 3); g.stroke();   // the top edge catches the light
          x += bw;
        }
      }
    }),
    coffers: canvasTexture(256, 256, (g, w, h) => {
      plaster(g, w, h, [243, 238, 231]);
      const inset = 34, deep = 22;
      g.fillStyle = "rgba(196,184,170,.28)"; g.fillRect(inset, inset, w - inset * 2, h - inset * 2);
      g.fillStyle = "rgba(160,146,130,.18)"; g.fillRect(inset, inset, w - inset * 2, deep * 0.6);
      g.fillStyle = "rgba(255,255,255,.35)"; g.fillRect(inset, h - inset - deep * 0.5, w - inset * 2, deep * 0.5);
      g.strokeStyle = "rgba(181,167,149,.55)"; g.lineWidth = 2; g.strokeRect(inset, inset, w - inset * 2, h - inset * 2);
      g.strokeRect(inset + deep, inset + deep, w - (inset + deep) * 2, h - (inset + deep) * 2);
      g.fillStyle = "rgba(181,167,149,.5)"; g.beginPath(); g.arc(w / 2, h / 2, 9, 0, 6.29); g.fill();
    }, [11, 17]),
  };
  T.cloth = canvasTexture(4096, 320, () => {});
  T.portal = canvasTexture(512, 768, () => {});
  const paintCloth = () => {
    const c = T.cloth.image, g = c.getContext("2d"), w = c.width, h = c.height;
    g.clearRect(0, 0, w, h);
    const bg = g.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#F6F1EA"); bg.addColorStop(1, "#E4DACE");
    g.fillStyle = bg;
    g.beginPath(); g.moveTo(0, 0); g.lineTo(w, 0); g.lineTo(w, h - 18);
    for (let x = w; x > 0; x -= 32) g.quadraticCurveTo(x - 16, h, x - 32, h - 18);   // the scalloped hem
    g.closePath(); g.fill();
    for (let x = 30; x < w; x += 58) { const f = g.createLinearGradient(x - 16, 0, x + 16, 0); f.addColorStop(0, "rgba(181,167,149,0)"); f.addColorStop(0.5, "rgba(181,167,149,.22)"); f.addColorStop(1, "rgba(181,167,149,0)"); g.fillStyle = f; g.fillRect(x - 16, 0, 32, h - 20); }
    g.fillStyle = "rgba(181,167,149,.75)"; g.fillRect(0, 26, w, 3); g.fillRect(0, 36, w, 3);
    g.textAlign = "center";
    const at = x => (x + HALF + 0.05) / (HALF * 2 + 0.1) * w;
    const label = (x, name, sub, color) => {
      g.globalAlpha = 0.75;   // stitched into the cloth, not printed on it
      g.fillStyle = color; g.font = '500 30px "Instrument Sans", system-ui, sans-serif';
      if ("letterSpacing" in g) g.letterSpacing = "8px";
      g.fillText(name, at(x), 112);
      g.fillStyle = "#8A7C6B"; g.font = '500 20px "Instrument Sans", system-ui, sans-serif';
      if ("letterSpacing" in g) g.letterSpacing = "5px";
      g.fillText(sub, at(x), 148);
      g.globalAlpha = 1;
    };
    // the cloth carries no lettering where the hall is explored (pointing at someone names her); elsewhere, names and counts
    if (!(WALK && EXPLORE())) {
      ORDER.forEach(k => label(SEAT[k], k.toUpperCase(), k === "wells" ? (view.digest ? "FINDINGS PICKED" : "PICKS FRIDAY") : `${view.counts[k]} ${view.counts[k] === 1 ? "FIND" : "FINDS"}`, H.agents[k].color));
      label(0, "THE FINDINGS", view.current ? "THIS WEEK" : `WEEK ${view.issue}`, "#5C5246");
    }
    T.cloth.needsUpdate = true;
  };
  const paintPortal = () => {
    const c = T.portal.image, g = c.getContext("2d"), w = c.width, h = c.height;
    const bg = g.createRadialGradient(w / 2, h * 0.45, 10, w / 2, h * 0.45, h * 0.65);
    bg.addColorStop(0, "#FFFFFF"); bg.addColorStop(0.55, "#FCF7EF"); bg.addColorStop(1, "#EFE3D2");
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.strokeStyle = "rgba(214,198,178,.55)"; g.lineWidth = 1.5;
    for (let x = 16; x < w; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    for (let y = 16; y < h; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    g.textAlign = "center"; g.fillStyle = "#8A7C6B";
    g.font = '400 112px "EB Garamond", Georgia, serif';
    g.fillText(String(view.items.length), w / 2, 196);
    g.font = '500 20px "Instrument Sans", system-ui, sans-serif';
    if ("letterSpacing" in g) g.letterSpacing = "6px";
    g.fillText(view.current ? "FINDS THIS WEEK" : `FINDS IN WEEK ${view.issue}`, w / 2, 236);
    T.portal.needsUpdate = true;
  };
  paintCloth(); paintPortal();
  fonts.then(() => { paintCloth(); paintPortal(); });

  /* scene */
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xEDE8E1);
  scene.fog = new THREE.Fog(0xF3EEE7, 18, 55);   // a little air down the nave, without washing out the table
  if (RoomEnvironment) {   // soft studio reflections for the busts only (the room's plaster ignores them)
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
  }
  scene.add(new THREE.HemisphereLight(0xFFFFFF, 0xCFC4B6, 1.25));
  // a key light from the front left models the busts (light side, shadow side); the doorway behind them rims their edges
  const key = new THREE.DirectionalLight(0xFFF1E0, 1.35);
  key.position.set(-4, 4.5, 7); key.target.position.set(0, 1.4, -0.6);
  const rim = new THREE.DirectionalLight(0xF4F1FF, 0.9);
  rim.position.set(1.5, 3, -12); rim.target.position.set(0, 1.4, -0.6);
  scene.add(key, key.target, rim, rim.target);
  const sun = new THREE.DirectionalLight(0xFFFBF4, 0.9);
  sun.position.set(-9, 10, 5); sun.target.position.set(1, 0, -3);
  if (shadows) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 });
    sun.shadow.radius = 4; sun.shadow.bias = -0.0005;
  }
  scene.add(sun, sun.target);
  const doorLight = new THREE.PointLight(0xFFF9F0, 26, 22, 1.5);
  doorLight.position.set(0, 3, Z1 + 1.6);
  const candleLight = new THREE.PointLight(0xFFDDB0, 2.6, 6.5, 1.6);   // the table's own warm light
  candleLight.position.set(0, 1.25, 0.3);
  const coronaLight = new THREE.PointLight(0xFFEBD2, 4, 9, 1.8);
  coronaLight.position.set(0, 5.0, -5);
  const eyeLight = new THREE.PointLight(0xFFF4E6, 9, 9, 1.6);   // daylight from the round window over the entrance, which stops short of the table
  eyeLight.position.set(0, 5.2, Z0 - 1.6);
  scene.add(doorLight, candleLight, coronaLight, eyeLight);

  room(scene, T, shadows);
  const furnished = furnish(scene, T, shadows);
  const behind = backdrop(scene, T, shadows);
  const dustMat = dust(scene, beams(scene, T), T);
  const flames = [...corona(scene, T), ...center(scene, T), ...furnished.flames, ...behind.flames];
  center.book = scroll(scene, T, view, fonts);   // the edition, rolled up in the middle of the table
  table(scene, T, shadows);
  const screen = portal(scene, T, view);

  /* the agents */
  const scale = narrow() ? 3 : 4;
  const A = {};
  const hits = [];
  const curveOf = {};
  await Promise.all(ORDER.map(async k => {
    const a = H.agents[k], t = a.layers.tones, x = SEAT[k], d = side(k);
    // her face: the drawn features (eyes, brows, mouth, spectacles), in each of her three expressions, painted on a sculpted head
    const [rest, listen, awake, blink] = await Promise.all([FACE.rest, FACE.listen, FACE.awake, FACE.happyBlink].map(f => raster(a.layers.features, scale * 2.2, f)));
    // her chair: a tall arched back in her colour
    const chairShape = new THREE.Shape();
    chairShape.moveTo(-0.46, 0); chairShape.lineTo(-0.46, 1.0); chairShape.absarc(0, 1.0, 0.46, Math.PI, 0, true); chairShape.lineTo(0.46, 0); chairShape.closePath();
    const chair = new THREE.Mesh(new THREE.ExtrudeGeometry(chairShape, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 3, curveSegments: 32 }),
      new THREE.MeshStandardMaterial({ color: 0x7A5C44, roughness: 0.45, envMapIntensity: 0.6 }));   // dark carved wood
    // the back stands on the rear of the seat (its foot, with the bevel, at the seat's top, 0.465), and the seat on its
    // four legs; she sits on the seat (her body and lap come down to 0.465). The whole chair is one group, set where she
    // sits, so it can be pushed back and drawn aside when she gets up.
    const seat = new THREE.Group();
    seat.position.set(x, 0, FIG_Z);
    scene.add(seat);
    chair.position.set(0, 0.485, -0.48);
    chair.castShadow = chair.receiveShadow = shadows;
    seat.add(chair);
    // and its seat on four legs, for the reader who walks round the table: from the front of her lap back under the chair's back
    [[0.86, 0.06, 0.74, 0, 0.435, -0.13], ...[-0.38, 0.38].flatMap(lx => [[0.05, 0.405, 0.05, lx, 0.2025, 0.2], [0.05, 0.405, 0.05, lx, 0.2025, -0.44]])].forEach(([w, h, dd, lx, ly, lz]) => {
      const part = new THREE.Mesh(new THREE.BoxGeometry(w, h, dd), chair.material);
      part.position.set(lx, ly, lz); part.castShadow = part.receiveShadow = shadows; part.userData.k = k; seat.add(part);
    });
    chair.userData.k = k;
    const panel = new THREE.Mesh(new THREE.ExtrudeGeometry(chairShape, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.03, bevelSegments: 4, curveSegments: 32 }),
      new THREE.MeshPhysicalMaterial({ color: t.t3, roughness: 0.9, sheen: 1, sheenRoughness: 0.5, sheenColor: new THREE.Color(t.t1), envMapIntensity: 0.3 }));   // upholstered in her colour
    panel.scale.set(0.84, 0.88, 1); panel.position.set(0, 0.565, -0.4);
    panel.userData.k = k;
    seat.add(panel);
    // the figure: a sculpted bust, matte like painted plaster. The head turns on the neck; the face is her drawing.
    const fig = new THREE.Group();
    fig.userData.k = k;   // pointing at any part of her names her
    fig.position.set(x, 0, FIG_Z);
    fig.rotation.order = "YXZ";   // she turns (y) first; a walking sway (z) is then about her own front-to-back line
    const { bodyMesh, neck, turn, headMat, extra, robe, feet, hang } = bust(k, a.layers.sculpt, rest);
    fig.add(bodyMesh, neck, ...extra);
    fig.traverse(o => { if (o.isMesh && !o.material.transparent) { o.castShadow = shadows; o.receiveShadow = shadows; } });
    scene.add(fig);
    // on the table: her papers (they glow with how much she found), her object, her glass
    const n = k === "wells" ? (view.digest ? 8 : 0) : view.counts[k];
    const papers = new THREE.Group();   // a few sheets, the top one written on, the ones under it a little askew
    papers.position.set(x + 0.04 * d, TABLE_Y, 0.18);   // clear of her desk object
    [[0.0026, 0.05, 0.007, -0.004], [0.0034, -0.035, -0.005, 0.003], [0.0042, 0, 0, 0]].forEach(([y, turn, dx, dz], i) => {
      const sheet = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.29), new THREE.MeshLambertMaterial(i === 2 ? { map: T.page } : { color: 0xF3EEE6 }));
      sheet.rotation.set(-Math.PI / 2, 0, d * 0.08 + turn); sheet.position.set(dx, y, dz); papers.add(sheet);
    });
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.6), new THREE.MeshBasicMaterial({ map: T.glow, color: 0xFFF6E8, transparent: true, opacity: Math.min(0.5, 0.08 + n / 24), depthWrite: false, blending: THREE.AdditiveBlending }));
    pad.rotation.x = -Math.PI / 2; pad.position.set(papers.position.x, TABLE_Y + 0.003, 0.18);
    const obj = emblem(k, t, fonts);
    obj.userData.owner = k;
    obj.position.set(x + 0.4 * d, TABLE_Y, 0.08);
    obj.rotation.y = -d * 0.35;   // turned a little toward the middle of the table
    const wine = wineGlass(t.t5);
    wine.g.position.set(x - 0.42 * d, TABLE_Y, 0.22);
    scene.add(papers, pad, obj, wine.g);
    // a speech mark, shown when she talks
    const bubble = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.bubble || (T.bubble = bubbleTexture()), transparent: true, opacity: 0, depthWrite: false }));
    bubble.position.set(x + 0.36, TOP + 0.02, FIG_Z + 0.1); bubble.scale.set(0.26, 0.15, 1);
    scene.add(bubble);
    // her line of research: up from behind her chair, over the heads, into the doorway (and out of it, for Wells)
    let pts = [[x, 1.3, FIG_Z - 0.62], [x, 2.25, FIG_Z - 0.66], [x * 0.55, 3.5, -6], [x * 0.15, 3.4, -13], [0, 3.2, Z1 + 0.3]].map(p => new THREE.Vector3(...p));
    if (k === "wells") pts = pts.reverse();
    const curve = curveOf[k] = new THREE.CatmullRomCurve3(pts);
    const thread = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(90)),
      new THREE.LineDashedMaterial({ color: t.t4, dashSize: 0.05, gapSize: 0.22, transparent: true, opacity: 0.4, depthWrite: false }));
    thread.computeLineDistances();
    scene.add(thread);
    // her research travelling to the screen: small sparks of light in her colour, not pages, so they never read as speech
    const motes = n ? [0, 1, 2].map(i => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.glow, color: new THREE.Color(t.t4).lerp(new THREE.Color(0xFFFFFF), 0.35), transparent: true, opacity: 0,
        depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      s.scale.setScalar(0.16);
      s.userData.offset = i / 3 + ORDER.indexOf(k) * 0.11;
      scene.add(s);
      return s;
    }) : [];
    obj.userData.k = k;
    A[k] = { k, x, fig, chair, panel, seat, robe, feet, hang, step: 0, neck, turn, headMat, obj, body: bodyMesh, seed: ORDER.indexOf(k) * 1.3, blink: 0, nextBlink: 2 + ORDER.indexOf(k),
      tex: { rest, listen, awake, blink }, face: "rest", tilt: 0, tiltTo: 0, yaw: 0, yawTo: 0, nod: 0, nodTo: 0,
      fade: 1, wine, lift: 0, liftTo: 0, bubble, say: 0, sayTo: 0, thread, motes, curve, glow: 0, due: [],
      pos: { x, z: FIG_Z }, base: 0, away: false, objHome: { x: obj.position.x, z: obj.position.z, ry: obj.rotation.y } };   // where she sits, and which way she faces
  }));
  const tableHit = new THREE.Mesh(new THREE.BoxGeometry(0.86, 1.5, 1.6), new THREE.MeshBasicMaterial({ visible: false }));
  tableHit.position.set(0, 1.0, 0); tableHit.userData.k = "edition";   // the middle of the table is the edition
  const doorHit = new THREE.Mesh(new THREE.BoxGeometry(4.2, 6.2, 0.4), new THREE.MeshBasicMaterial({ visible: false }));
  doorHit.position.set(0, 3.1, Z1 + 0.2); doorHit.userData.k = "door";
  scene.add(tableHit, doorHit);
  hits.push(tableHit, doorHit);
  if (WALK) hits.push(plaque(scene));   // only the home page has the entrance to explore
  const menu = stations(scene, shadows, view, fonts);   // the site's menu, as things in the hall
  hits.push(...menu.hits);

  /* the camera: it orbits a point over the table, follows the pointer a little, and leans in on whoever is chosen */
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 80);
  const hangings = banners(scene, fonts);
  const doors = doorways(scene, shadows);
  // her study, on the pages inside the hall (each agent's page is her room)
  const STUDY = PLACE && H.rooms ? study(scene, T, shadows, fonts, flames, k => hangings[ORDER.indexOf(k)].material.map) : null;
  // she goes to her study, or back to her place at the long table, with the object from her desk
  function placeHer(k, inRoom) {
    const a = A[k];
    if (!a || a.away === inRoom) return;
    a.away = inRoom;
    if (inRoom) {
      const p = STUDY.seat(), d = STUDY.deskSpot();
      a.pos = { x: p.x, z: p.z }; a.base = -Math.PI / 2;
      a.fig.position.set(p.x, 0, p.z);
      a.obj.position.set(d.x, TABLE_Y, d.z); a.obj.rotation.y = -Math.PI / 2 + 0.35;
      a.sayTo = 0; a.say = 0; a.liftTo = 0; a.lift = 0;   // her glass stays down on the long table
    } else {
      a.pos = { x: a.x, z: FIG_Z }; a.base = 0;
      a.fig.position.set(a.x, 0, FIG_Z);
      a.obj.position.set(a.objHome.x, TABLE_Y, a.objHome.z); a.obj.rotation.y = a.objHome.ry;
    }
    a.fig.rotation.y = a.base;
  }
  // the finish: candles, windows, and the doorway glow; a soft vignette and grain; a fade into the page past the door
  let composer = null, bloom = null, grade = null;
  if (POST) {
    // multisampled, so edges stay clean through the post-processing (a composer's plain target would lose the antialiasing)
    const target = new THREE.WebGLRenderTarget(art.clientWidth || 1, art.clientHeight || 1, { type: THREE.HalfFloatType, samples: narrow() ? 2 : 4 });
    composer = new POST.EffectComposer(renderer, target);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;   // a filmic curve: deeper shadows, softer highlights
    renderer.toneMappingExposure = 0.92;
    composer.addPass(new POST.RenderPass(scene, camera));
    if (!narrow()) { bloom = new POST.UnrealBloomPass(new THREE.Vector2(512, 512), 0.22, 0.5, 0.985); composer.addPass(bloom); }
    grade = new POST.ShaderPass(GRADE);
    const ground = getComputedStyle(document.documentElement).getPropertyValue("--ground").trim() || "#EFEBE6";
    grade.uniforms.fadeColor.value = new THREE.Color(ground);
    composer.addPass(grade);
    composer.addPass(new POST.OutputPass());
  }
  const BASE = { yaw: 0, pitch: 0.012, r: 9.3, x: 0, y: 1.95, z: -2.2 };   // orbiting a point above the middle of the table
  const C = { ...BASE }, to = { ...BASE };
  const drag = { yaw: 0, pitch: 0, on: false, sx: 0, sy: 0, moved: 0, id: null };
  // exploring the home page, the reader moves freely: drag turns all the way round, scroll or pinch comes closer (and
  // walks on past what she looks at), right-drag or two fingers slide, double-click or double-tap goes to anything.
  // F is the point she looks at while she does; the camera never leaves the room.
  const FREE = () => WALK && EXPLORE();
  const F = { on: false, x: 0, y: 0, z: 0, r: 1 }, MINR = 0.45, MAXR = 15;
  const ceil = x => 4 + Math.sqrt(Math.max(0, NAVE * NAVE - x * x)) - 0.5;
  const roomIn = (x, y, z) => Math.abs(x) < NAVE - 0.5 && y > 0.25 && y < ceil(x) && z > Z1 + 0.6 && z < Z0 - 0.4;
  const inTable = (x, y, z) => Math.abs(x) < HALF + 0.15 && Math.abs(z) < 0.75 && y < TABLE_Y + 0.12;   // never inside the table: rise above it
  // how far the camera can stand back from the point along this direction before it would leave the room
  const fit = (x, y, z, dx, dy, dz, r) => {
    if (!roomIn(x, y, z)) return r;
    for (let i = 1; i <= 48; i++) { const t = r * i / 48; if (!roomIn(x + dx * t, y + dy * t, z + dz * t)) return Math.max(0.05, r * (i - 1) / 48); }
    return r;
  };
  const keepIn = () => {
    F.x = THREE.MathUtils.clamp(F.x, -(NAVE - 0.6), NAVE - 0.6);
    F.y = THREE.MathUtils.clamp(F.y, 0.2, 7.6);
    F.z = THREE.MathUtils.clamp(F.z, Z1 + 0.7, Z0 - 0.5);
    if (inTable(F.x, F.y, F.z)) F.y = TABLE_Y + 0.12;
  };
  function enterFree() {
    if (F.on) return;
    Object.assign(F, { on: true, x: C.x, y: C.y, z: C.z, r: C.r });   // from wherever the camera is now
    const t = to.t || 0, w = to.w || 0;   // a view's own tilt and turn (the arrival's) become hers to change, so nothing jumps
    drag.pitch += t; drag.yaw += w; if (drag.on) { drag.pitch0 += t; drag.yaw0 += w; } to.t = 0; to.w = 0;
    if (H.freeView) H.freeView(true);
  }
  function unfree() {
    F.on = false;
    C.yaw = Math.atan2(Math.sin(C.yaw), Math.cos(C.yaw));   // come back the short way round
    drag.yaw = 0; drag.pitch = 0;
    if (H.freeView) H.freeView(false);
  }
  const ahead = () => { const cp = Math.cos(C.pitch); return [-Math.sin(C.yaw) * cp, -Math.sin(C.pitch), -Math.cos(C.yaw) * cp]; };
  function zoomBy(f, toward) {
    enterFree();
    if (toward && f < 1) {   // coming closer to what the pointer is on, not just to the middle of the view
      F.x += (toward.x - F.x) * (1 - f); F.y += (toward.y - F.y) * (1 - f); F.z += (toward.z - F.z) * (1 - f); keepIn();
    }
    const nr = F.r * f;
    if (nr < MINR) {   // already close: walk on, in the direction she is looking
      const [ax, ay, az] = ahead(), step = F.r - nr;
      F.x += ax * step; F.y += ay * step; F.z += az * step; F.r = MINR; keepIn();
    } else F.r = Math.min(MAXR, nr);
    wake();
  }
  function slide(dx, dy) {
    enterFree();
    const e = camera.matrixWorld.elements, s = (F.r + 0.6) * 0.0016;
    F.x += (-e[0] * dx + e[4] * dy) * s; F.y += (-e[1] * dx + e[5] * dy) * s; F.z += (-e[2] * dx + e[6] * dy) * s;
    keepIn(); wake();
  }
  // double-click: go to whatever is under the pointer; the floor means walk there
  const solid = h => { const o = h.object, m = o.material; return o.isMesh && o.visible && m && m.visible !== false && m.blending !== THREE.AdditiveBlending && !(m.transparent && m.opacity < 0.3); };
  const under = (cx, cy) => {
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -(((cy - r.top) / r.height) * 2 - 1)), camera);
    return ray.intersectObjects(scene.children, true).find(solid);
  };
  let aim = { t: 0, x: -1, y: -1, p: null };   // the point under the pointer, kept briefly so a fast scroll does not cast a ray per tick
  const aimAt = (cx, cy) => {
    const now = performance.now();
    if (now - aim.t > 200 || Math.hypot(cx - aim.x, cy - aim.y) > 4) { const h = under(cx, cy); aim = { t: now, x: cx, y: cy, p: h ? h.point.clone() : null }; }
    return aim.p;
  };
  function goTo(cx, cy) {
    const h = under(cx, cy);
    if (!h) return;
    enterFree();
    const p = h.point, up = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld).y : 0;
    if (up > 0.8 && p.y < 0.1) Object.assign(F, { x: p.x, y: 1.35, z: p.z, r: 1.8 });
    else Object.assign(F, { x: p.x, y: p.y, z: p.z, r: THREE.MathUtils.clamp(camera.position.distanceTo(p) * 0.4, 0.7, 2.6) });
    keepIn(); wake();
  }
  const ptr = { x: 0, y: 0, inside: false, dirty: false, ndc: new THREE.Vector2(), last: performance.now() };
  const resize = () => {
    const w = art.clientWidth, h = art.clientHeight;
    renderer.setSize(w, h, false);
    if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); }
    camera.aspect = w / h;
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(rad(66) / 2) / camera.aspect));   // keep the width of the view steady
    if (WALK) camera.fov = Math.min(camera.fov, narrow() ? 78 : 60);   // a full-screen view: never a fish-eye on a tall phone
    camera.updateProjectionMatrix();
    const px = renderer.getPixelRatio() * h / 760;
    screen.stars.uniforms.px.value = px; dustMat.uniforms.px.value = px;
    wake();
  };
  new ResizeObserver(resize).observe(art);

  /* who is chosen, and how everyone reacts */
  const S = { active: null, pinned: false, hover: null, timer: 0, chat: 0, beat: null, start: performance.now() };
  const still = () => H.still();
  const setFace = (a, f) => {
    if (a.face === f) return;
    const u = a.headMat.uniforms;
    u.a.value = u.t.value > 0.5 ? u.b.value : u.a.value;   // start from whatever is showing now
    u.b.value = a.tex[f]; u.t.value = 0; a.fade = 0; a.face = f;
  };
  const at = (a, ms, fn) => a.due.push([performance.now() + ms, fn]);
  function focus(k) {
    if (TRIP && TRIP.a.walk) return;   // while she walks to her study, pointing at people changes nothing
    if (k === "door" || k === "edition") k = "table";
    S.active = k;
    const ki = ORDER.indexOf(k);
    ORDER.forEach((o, i) => {
      const a = A[o];
      a.due = [];
      const delay = k === "table" ? Math.abs(i - 2.5) * 40 : Math.abs(i - ki) * 55;   // the turn ripples out from her
      at(a, delay, () => {
        if (k === "table") { const dir = a.x < 0 ? 1 : -1; setFace(a, "listen"); a.tiltTo = -rad(4) * dir; a.yawTo = 0.13 * dir; a.liftTo = a.away ? 0 : 1; }
        else if (o === k) {   // she looks up at the reader, then, as her card is read, her face eases into a smile
          setFace(a, "listen"); a.tiltTo = -rad(TILT[o]); a.yawTo = 0; a.liftTo = a.away ? 0 : 1;   // in her study her glass stays on the long table
          at(a, still() ? 0 : 700, () => { if (S.active === o) setFace(a, "awake"); });
        }
        else { const dir = Math.sign(A[k].x - a.x); setFace(a, "listen"); a.tiltTo = -rad(5) * dir; a.yawTo = 0.15 * dir; a.liftTo = 0; }
        a.sayTo = 0;
      });
      a.thread.material.opacity = k === "table" || o === k ? 0.95 : 0.1;
    });
    screen.stars.uniforms.focus.value = k === "table" ? -1 : ORDER.indexOf(k);
    screen.lines.forEach(l => { l.material.opacity = k === "table" || l.userData.k === k ? 0.6 : 0.08; });
    // hovering leans in a little; a click or tap walks up to her (or to the middle of the table)
    const near = S.pinned, x = k === "table" ? 0 : A[k].x;
    if (WALK && k !== "table") Object.assign(to, POSE.agent(x));
    else Object.assign(to, near ? { x: x * 0.9, y: 1.5, z: FIG_Z + 0.02, r: k === "table" ? 4.4 : 3.5 } : { x: x * 0.25, y: 1.75, z: -1.9, r: 8.2 });
    H.caption(k);
    wake();
  }
  function relax() {
    if (TRIP && TRIP.a.walk) return;
    S.active = null; S.pinned = false;
    ORDER.forEach((o, i) => {
      const a = A[o];
      a.due = [];
      at(a, i * 30, () => { setFace(a, "rest"); a.tiltTo = 0; a.yawTo = 0; a.liftTo = 0; a.sayTo = 0; });
      a.thread.material.opacity = 0.4;
    });
    screen.stars.uniforms.focus.value = -1;
    screen.lines.forEach(l => { l.material.opacity = 0.35; });
    Object.assign(to, WALK ? POSE.arrive() : { x: BASE.x, y: BASE.y, z: BASE.z, r: BASE.r });
    wake();
  }
  // the walk: each beat on screen moves the camera. Her card sits to the right on a wide screen, so she stands left of
  // centre; on a phone the card is below, so she stands high in the frame.
  // the first view, zoomed out (Dec 2026, Adriana): the whole hall from just inside the entrance. A pose can carry its
  // own tilt (t) and turn (w), added to the reader's. On a wide screen it looks down a little and turns left, so the
  // table sits right of the title card with all six agents in view; on a phone it looks down on the table from above
  // the card, wide enough for all six.
  const ARRIVE = { x: -3.8, y: 1.9, z: -3.4, r: 15, t: 0.05, w: 0.28 };
  const ARRIVE_PHONE = { x: 0, y: 0.25, z: 4.3, r: 7.05, t: 0.3 };
  const POSE = {
    arrive: () => (cardsBelow() ? ARRIVE_PHONE : ARRIVE),
    agent: (x, side) => (narrow() && !side ? { x, y: 0.75, z: FIG_Z + 0.02, r: 2.8 } : { x: x + 1.3, y: 1.5, z: FIG_Z + 0.02, r: 3.6 }),   // side: her card at the right
    door: () => ({ x: 0, y: 3.2, z: Z1 + 0.5, r: 10 }),
  };
  POSE.over = () => ({ x: 1.2, y: 3.1, z: -1.2, r: 7.5 });          // up and back from the table before heading for the door
  POSE.through = () => ({ x: 0, y: 3.05, z: Z1 - 1, r: 3.2 });     // close to the doorway, as the light takes over
  // in her study: she sits left of centre with the library behind her and her card to the right (on a phone, high in the
  // frame, the card below); the camera stands just inside her door, looking into the room
  POSE.room = k => {
    const z = DOOR_Z[k] + SEATED.z;
    return narrow() ? { x: SEATED.x, y: 0.55, z: z + 0.1, r: 3.45, yaw: -Math.PI / 2 + 0.08 } : { x: SEATED.x, y: 1.45, z: z + 1.05, r: 3.55, yaw: -Math.PI / 2 + 0.14 };
  };
  // at the press of bound weeks, face on and looking down a little, so its top shelf sits in the window above the page
  POSE.shelf = () => (narrow() ? { x: -(CASE_X + 0.11), y: 0.5, z: 1.25, r: 2.1, yaw: Math.PI / 2, t: 0.22 }
    : { x: -(CASE_X + 0.11), y: 0.6, z: 1.25, r: 2.3, yaw: Math.PI / 2, t: 0.25 });
  // a week chosen at the press opens with its volume still held up, and the camera where it stood to see it
  POSE.held = n => {
    const i = menu.shelf.vols.findIndex(v => v.n === n), p = menu.shelf.where(Math.max(0, i));
    // looking a little below it, so the volume sits in the window above the week's page
    return { x: p.x, y: p.y - (narrow() ? 0.3 : 0.2), z: p.z, r: 0.95, yaw: Math.PI / 2, t: 0.1 - BASE.pitch };
  };
  POSE.place = () => {
    const [kind, k] = PLACE.split(":");
    if (kind === "wells" && S.held && S.held === +k) return POSE.held(S.held);
    if (kind === "agent" && A[k] && STUDY) return POSE.room(k);
    if (kind === "agent" && A[k]) return POSE.agent(A[k].x);
    if (kind === "shelf" || (kind === "wells" && S.atShelf)) return POSE.shelf();
    if (kind === "wells") return POSE.agent(A.wells.x);
    if (kind === "door") return POSE.door();
    return POSE.arrive();
  };
  // as the reader scrolls down a page, the camera eases back from the place, so the room recedes behind the paper
  const placePose = () => {
    const b = POSE.place(), f = Math.min(1, scrollY / Math.max(1, innerHeight));
    if (b.yaw !== undefined) {   // in a study (or at the press) rise a little instead of stepping back; but where her page
      const beside = roomOf(PLACE) && innerWidth >= 1000;   // stands in a column beside her, the study stays as it is
      return { x: b.x, y: b.y + (beside ? 0 : 0.5 * f), z: b.z, r: b.r + (beside ? 0 : 0.2 * f), yaw: b.yaw, t: b.t || 0 };
    }
    return { x: b.x, y: b.y + 0.35 * f, z: b.z, r: b.r + 1.6 * f, t: b.t || 0, w: b.w || 0 };
  };
  /* walking between places through the agents' doors. The camera follows a few waypoints, each a place to stand and a
     way to look: out of a study through its door, through the arcade's arch at x 2.81 (above the chairs and the
     sideboard) when it must pass the arcade, and into a study through its door. Each waypoint can do something as the
     camera sets off for it: open a door, dress the study, seat her in it. */
  const AZ = -2.45;   // the arcade, across the nave behind the table
  const atPress = p => p.x < -(NAVE - 1.4) && Math.abs(p.z - 1.25) < 1.5;   // looking at the press of bound weeks (left wall, z 1.25)
  const camAt = () => { const cp = Math.cos(C.pitch); return { x: C.x + C.r * Math.sin(C.yaw) * cp, y: C.y + C.r * Math.sin(C.pitch), z: C.z + C.r * Math.cos(C.yaw) * cp }; };
  const via = (x, y, z, yaw, r = 0.9, act = null) => ({ x: x - r * Math.sin(yaw), y, z: z - r * Math.cos(yaw), r, yaw, act });   // standing at (x, y, z), looking along yaw
  const zoneOf = p => (p.x > NAVE + 0.02 ? "room" : p.z < AZ ? "back" : "front");
  const nearYaw = y => y + Math.PI * 2 * Math.round((C.yaw - y) / (Math.PI * 2));
  const R = { steps: null, i: 0 };
  function gate(from, to) {
    if (from === to) return [];
    // over the end of the table (above the heads and under the lantern), then through the arch at x 2.81
    return from === "front" ? [via(2.81, 2.2, 1.6, 0), via(2.81, 2.2, -1.75, 0), via(2.81, 2.2, -3.3, 0)]
      : [via(2.81, 2.2, -3.3, Math.PI), via(2.81, 2.2, -1.75, Math.PI), via(2.81, 2.2, 1.6, Math.PI)];
  }
  function routeTo(place) {
    endTrip();   // a new place: whoever was on her way to her study sits back down at the long table
    const steps = [], k = place.startsWith("agent:") && STUDY ? place.slice(6) : null;
    let zone = zoneOf(camAt()), stand = null;   // where the camera stands at the end of the walk so far
    if (zone === "room" && STUDY && STUDY.k && STUDY.k !== k) {   // out through the door of the study she is in
      const j = STUDY.k, dz = DOOR_Z[j];
      steps.push(via(NAVE + 1.4, 1.45, dz, Math.PI / 2, 0.9, () => { doors.set(j, true); S.active = null; }),
        via(NAVE - 1.6, 1.45, dz, Math.PI / 2, 0.9, () => {}),
        { ...via(NAVE - 2.2, 1.45, dz, Math.PI / 2, 0.9), act: () => { doors.set(j, false); placeHer(j, false); } });
      zone = dz < AZ ? "back" : "front"; stand = { x: NAVE - 2.2, y: 1.45, z: dz };
    }
    if (k) {
      if (zone === "room") { R.steps = null; return; }   // already in her study: the place's pose takes over
      if (!still() && A[k]) {   // she gets up from the long table and walks there with the reader
        steps.push(...gate(zone, "front"));   // the camera comes round to the table's front first, to see her rise
        R.steps = steps.length ? steps : null; R.i = 0;
        if (R.steps && R.steps[0].act) R.steps[0].act();
        startTrip(k);
        return;
      }
      const dz = DOOR_Z[k];
      steps.push(...gate(zone, dz < AZ ? "back" : "front"),
        via(NAVE - 2.0, 1.45, dz, -Math.PI / 2, 1.2, () => { STUDY.dress(k, H.rooms[k]); placeHer(k, true); doors.set(k, true); }),
        via(NAVE + 1.25, 1.45, dz, -Math.PI / 2, 0.9, () => {}),
        { ...placePose(), act: () => { doors.set(k, false); focus(k); } });
    } else {
      const b = placePose(), yw = b.yaw || 0, cam = { x: b.x + b.r * Math.sin(yw), z: b.z + b.r * Math.cos(yw) }, zt = zoneOf(cam), g = gate(zone, zt);
      steps.push(...g);
      if (g.length) stand = { x: 2.81, y: 2.2, z: zt === "front" ? 1.6 : -3.3 };
      if (stand) steps.push(via(stand.x, stand.y, stand.z, 0));   // turn where it stands to face down the hall, then on to the place
    }
    R.steps = steps.length ? steps : null; R.i = 0;
    if (R.steps && R.steps[0].act) R.steps[0].act();
  }
  // the camera has reached the waypoint it was making for: on to the next, doing what that one asks
  function stepOn() {
    const s = R.steps[R.i], cp = Math.cos(C.pitch);
    const want = { x: s.x + s.r * Math.sin(s.yaw) * cp, y: s.y + s.r * Math.sin(C.pitch), z: s.z + s.r * Math.cos(s.yaw) * cp }, here = camAt();
    if (Math.hypot(want.x - here.x, want.y - here.y, want.z - here.z) > 0.3 || Math.abs(wrap(C.yaw - s.yaw)) > 0.3) return;
    R.i++;
    if (R.i >= R.steps.length) { R.steps = null; const b = placePose(); drag.yaw = nearYaw(b.yaw !== undefined ? b.yaw : 0); return; }   // face the place's own way
    if (R.steps[R.i].act) R.steps[R.i].act();
  }
  /* ---------- her walk to her study (Dec 2026, Adriana: "have them stand up ... and walk alongside to the room") ----------
     Going to an agent's page from anywhere in the hall, she gets up from the long table and walks the reader to her
     study: she pushes her chair back and rises (to STAND of her seated size), her chair is drawn back clear of her
     neighbours' and aside, she steps back into the aisle behind the chairs and walks along it, through the arcade's arch
     at x 2.81 and down the nave (Trota and Gilbreth, whose doors are in front of the arcade, round the table's right-hand
     end), and her door opens as she comes. In her study her chair slides back from her desk, she steps across in front
     of it and sits, and it comes in under her. The camera watches her rise from across the table, then follows her
     footsteps a little behind, and stops just inside her door as it closes. Her way keeps clear of everything: the
     neighbours' chairs, the arcade's columns, the pilasters, the table's end, her door and its leaf, her desk and chair. */
  let TRIP = null;
  const CHAIR = { back: 0.6, clear: 0.795, aside: 0.95 };   // pushed back before she rises (clear of her robe as it changes); back clear of her neighbours' chairs; then aside
  const ARCH = 2.81, ROUND = 4.05, PACE = 1.55, STRIDE = 0.7, UP_Z = FIG_Z - 0.12;   // UP_Z: where she stands, a step back from the table so she can turn   // the arch she goes through; her way round the table's end (between the table, to 3.6, and the pilaster's base, from 4.46); her pace and step
  const sm = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
  const span = (t, t0, t1) => sm((t - t0) / (t1 - t0));
  // a way across the floor: points [x, z, the camera's offset to her left, the corner's radius], each corner rounded,
  // then measured out in even steps, with her heading at each
  function way(pts) {
    const P = pts.map(([x, z]) => new THREE.Vector2(x, z)), fine = [{ p: P[0], lat: pts[0][2] }];
    for (let i = 1; i < P.length - 1; i++) {
      const u = P[i].clone().sub(P[i - 1]), v = P[i + 1].clone().sub(P[i]), lu = u.length(), lv = v.length();
      u.normalize(); v.normalize();
      const turn = Math.atan2(u.x * v.y - u.y * v.x, u.dot(v)), lat = pts[i][2];
      if (Math.abs(turn) < 0.02) { fine.push({ p: P[i], lat }); continue; }
      const tn = Math.tan(Math.abs(turn) / 2), d = Math.min((pts[i][3] || 0.6) * tn, 0.45 * Math.min(lu, lv)), r = d / tn, sg = Math.sign(turn);
      const s0 = P[i].clone().addScaledVector(u, -d), c = s0.clone().add(new THREE.Vector2(-u.y * sg * r, u.x * sg * r));
      const n = Math.max(3, Math.ceil(Math.abs(turn) * r / 0.03));
      for (let j = 0; j <= n; j++) fine.push({ p: s0.clone().rotateAround(c, turn * j / n), lat });
    }
    fine.push({ p: P[P.length - 1], lat: pts[pts.length - 1][2] });
    const cum = [0];
    for (let i = 1; i < fine.length; i++) cum.push(cum[i - 1] + fine[i].p.distanceTo(fine[i - 1].p));
    const L = cum[cum.length - 1], n = Math.ceil(L / 0.05), step = L / n, S = [];
    for (let i = 0, j = 0; i <= n; i++) {
      const s = i * step;
      while (j < fine.length - 2 && cum[j + 1] < s) j++;
      const f = cum[j + 1] > cum[j] ? THREE.MathUtils.clamp((s - cum[j]) / (cum[j + 1] - cum[j]), 0, 1) : 0, a = fine[j], b = fine[j + 1];
      S.push({ x: a.p.x + (b.p.x - a.p.x) * f, z: a.p.y + (b.p.y - a.p.y) * f, lat: a.lat + (b.lat - a.lat) * f });
    }
    S.forEach((q, i) => { const a = S[Math.max(0, i - 2)], b = S[Math.min(S.length - 1, i + 2)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1; q.hx = (b.x - a.x) / l; q.hz = (b.z - a.z) / l; });
    // the camera's offset, eased along the way so that it never jumps
    const lats = S.map(q => q.lat);
    S.forEach((q, i) => { let t = 0, w = 0; for (let j = Math.max(0, i - 20); j <= Math.min(S.length - 1, i + 20); j++) { t += lats[j]; w++; } q.lat = t / w; });
    const at = s => {
      const f = THREE.MathUtils.clamp(s, 0, L) / step, i = Math.min(S.length - 2, Math.floor(f)), t = f - i, a = S[i], b = S[i + 1];
      const hx = a.hx + (b.hx - a.hx) * t, hz = a.hz + (b.hz - a.hz) * t, l = Math.hypot(hx, hz) || 1;
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, lat: a.lat + (b.lat - a.lat) * t, hx: hx / l, hz: hz / l };
    };
    const sAt = test => { const i = S.findIndex(test); return i < 0 ? L : i * step; };
    return { at, L, sAt, S };
  }
  // her way from her place at the long table to the chair in her study
  function wayFor(k) {
    const x = SEAT[k], dz = DOOR_Z[k];
    const into = [[NAVE + 0.7, dz, 0], [NAVE + 2.6, dz + 0.32, 0, 0.4], [SEATED.x - 0.02, dz + 0.32, 0]];   // through her door, then past her desk on its near side
    if (dz > AZ) return way([[x, UP_Z, 0], [x, AISLE, 0], [ROUND, AISLE, 0, 0.45], ...(dz - AISLE > 4 ? [[ROUND, AISLE + 2.4, -0.5]] : []), [ROUND, dz, 0], ...into]);
    return way([[x, UP_Z, 0], ...(k === "wells" ? [] : [[x, AISLE, 0]]), [ARCH, AISLE, 0], ...(dz < -5 ? [[ARCH, -4.2, 0.55]] : []), [ARCH, dz, 0.3, 0.8], ...into]);
  }
  // her figure between seated (p 0) and standing (p 1): one robe changing shape, its hem on the floor all the way, her
  // shoes coming back under her; `a.step` sets one shoe forward of the other as she walks
  function stance(a, p) {
    const sc = 1 - (1 - STAND) * p, F = ROBE_FEET;
    a.robe.morphTargetInfluences[0] = 1 - p;
    a.fig.scale.setScalar(sc);
    a.fig.position.y = -sc * p * FOOT;
    a.body.scale.x = 1 - (1 - STAND_W) * p;
    a.robe.material.userData.u.sway.value.set(0, 0, 0);   // her skirt still (it sways only as she walks)
    a.feet.forEach((f, i) => { f.position.y = F.sit[0] + (F.stand[0] - F.sit[0]) * p; f.position.z = F.sit[1] + (F.stand[1] - F.sit[1]) * p + (i ? -a.step : a.step); });
  }
  // the window onto the hall: where her page leaves the room in view (beside the sheet on a wide screen, above it on a
  // phone), as how far to aim off her, per metre away, so that she walks in the middle of what can be seen
  function aimOff() {
    const W = innerWidth, Hh = innerHeight, tv = Math.tan(camera.fov * Math.PI / 360), th = tv * camera.aspect;
    let cx = W / 2, cy = Hh / 2;
    const win = document.querySelector(".study-window"), sheet = document.querySelector(".study-sheet");
    if (win && win.offsetHeight) cy = THREE.MathUtils.clamp(win.getBoundingClientRect().bottom, 120, Hh) / 2;
    else if (sheet) { const l = sheet.getBoundingClientRect().left; if (l > W * 0.3) cx = l / 2; }
    return { sx: (W / 2 - cx) / (W / 2) * th, sy: (Hh / 2 - cy) / (Hh / 2) * tv };
  }
  function startTrip(k) {
    placeHer(k, false);   // she starts from her place at the long table
    const a = A[k];
    TRIP = { k, a, phase: "wait", t: 0, s: 0, v: 0, way: wayFor(k), dir: k === "wells" ? -1 : 1, cam: null, ret: -1, open: false, shut: false, release: false, calm: false };
    TRIP.sDoor = TRIP.way.sAt(q => q.x > NAVE - 0.1);   // where she reaches her door
    TRIP.sCam = TRIP.way.sAt(q => q.x > NAVE + 1.5);    // the camera follows her no further than just inside it
    TRIP.sA = TRIP.way.sAt(q => q.z < AISLE + 0.15);    // where she reaches the aisle behind the chairs
  }
  // a new place before she got there: she is back in her chair at the long table, and everything is where it was
  function endTrip() {
    const T_ = TRIP;
    if (!T_) return;
    TRIP = null;
    const a = T_.a;
    a.walk = false; a.step = 0; stance(a, 0);
    a.fig.rotation.set(0, 0, 0);
    a.seat.position.set(a.x, 0, FIG_Z);
    if (STUDY) STUDY.slide(0);
    if (T_.open) doors.set(T_.k, false);
    a.away = true; placeHer(T_.k, false);
    if (shadows) renderer.shadowMap.needsUpdate = true;
  }
  function tripStep(dt) {
    const T_ = TRIP, a = T_.a, k = T_.k, w = T_.way;
    if (T_.phase === "wait") {   // the camera is still coming round to the table
      if (R.steps) return;
      T_.phase = "rise"; T_.t = 0;
      STUDY.dress(k, H.rooms[k]);
      a.away = true; a.walk = true; a.sayTo = 0; a.liftTo = 0;
      const cp = camAt();
      T_.camP = new THREE.Vector3(cp.x, cp.y, cp.z); T_.view = { yaw: C.yaw, pitch: C.pitch, r: C.r };
      T_.meet = new THREE.Vector3(a.x + 0.6 * T_.dir, narrow() ? 1.75 : 1.95, FIG_Z + 3.3);   // across the table, a little toward the way she will go
      S.active = k; S.pinned = true;   // she looks up at the reader, and smiles; the others turn to her
      a.due = []; setFace(a, "listen"); a.tiltTo = 0; at(a, 350, () => { if (TRIP && TRIP.a === a) setFace(a, "awake"); });
      ORDER.forEach(o => { if (o === k) return; const b = A[o], dir = Math.sign(a.x - b.x); b.due = []; setFace(b, "listen"); b.tiltTo = -rad(5) * dir; b.yawTo = 0.15 * dir; b.liftTo = 0; b.sayTo = 0; });
    }
    T_.t += dt;
    const t = T_.t;
    if (T_.phase === "rise") {
      // her chair goes back from under her (her robe resting on the seat lifts clear of it), then she stands, her robe
      // falling straight as her lap and knees go, and steps back from the table's edge to turn
      const p = span(t, 0.4, 1.2);
      stance(a, p);
      a.fig.position.x = a.x; a.fig.position.z = FIG_Z + (UP_Z - FIG_Z) * p;
      a.seat.position.set(a.x - T_.dir * CHAIR.aside * span(t, 1.6, 2.1), 0, FIG_Z - CHAIR.back * span(t, 0, 0.45) - (CHAIR.clear - CHAIR.back) * span(t, 1.2, 1.6));
      // then turns round, toward the way she will go, to face the aisle
      const h = w.at(0); let goal = Math.atan2(h.hx, h.hz);
      if (T_.dir > 0 && goal < 0) goal += Math.PI * 2;
      if (T_.dir < 0 && goal > 0) goal -= Math.PI * 2;
      a.fig.rotation.y = T_.yaw = goal * span(t, 1.45, 2.05);
      if (t > 1.45 && S.active === k) { S.active = null; a.yawTo = 0; a.nodTo = 0; setFace(a, "listen"); }
      a.pos = { x: a.x, z: a.fig.position.z };
      if (t >= 2.1) { T_.phase = "walk"; T_.t = 0; }
    } else if (T_.phase === "walk") {
      T_.v = Math.min(PACE, T_.v + 2.2 * dt, Math.sqrt(2 * 1.5 * Math.max(0, w.L - T_.s)) + 0.04);
      T_.s = Math.min(w.L, T_.s + T_.v * dt);
      const q = w.at(T_.s), ph = T_.s / STRIDE * Math.PI, amp = Math.min(1, T_.v / PACE);
      T_.yaw += wrap(Math.atan2(q.hx, q.hz) - T_.yaw) * Math.min(1, dt * 9);
      a.fig.position.set(q.x, LIFT + 0.014 * Math.abs(Math.sin(ph)) * amp, q.z);
      a.fig.rotation.y = T_.yaw + 0.03 * Math.sin(ph) * amp;   // a step, a sway
      a.fig.rotation.z = 0.016 * Math.sin(ph) * amp;
      a.step = 0.08 * Math.sin(ph) * amp; a.feet.forEach((f, i) => { f.position.z = ROBE_FEET.stand[1] + (i ? -a.step : a.step); });
      a.robe.material.userData.u.sway.value.set(0.03 * amp, 0.03 * amp, ph);   // her skirt swings behind each step, and trails
      a.pos = { x: q.x, z: q.z };
      if (!T_.open && T_.s > T_.sDoor - 2.6) {   // her door opens as she comes; her desk object is waiting on her desk
        T_.open = true; doors.set(k, true);
        const d = STUDY.deskSpot(); a.obj.position.set(d.x, TABLE_Y, d.z); a.obj.rotation.y = -Math.PI / 2 + 0.35;
      }
      if (!T_.calm && T_.s > 4.5) {   // the others settle again as she goes
        T_.calm = true;
        ORDER.forEach((o, i) => { if (o !== k) at(A[o], i * 40, () => { setFace(A[o], "rest"); A[o].tiltTo = 0; A[o].yawTo = 0; }); });
      }
      if (T_.s >= w.L - 0.002) { T_.phase = "sit"; T_.t = 0; a.fig.rotation.z = 0; a.step = 0; stance(a, 1); }
    } else if (T_.phase === "sit") {
      // at her desk: she turns to face her door (by way of her chair's side), her chair slides back, she steps across in
      // front of it and sits (her robe coming forward over her lap and knees, under the desk), and the chair comes in
      // under her
      const seat = STUDY.seat(), x0 = SEATED.x - 0.02, z0 = DOOR_Z[k] + 0.32;
      if (T_.from === undefined) { T_.from = T_.yaw; T_.by = ((-Math.PI / 2 - T_.yaw) % (Math.PI * 2) + Math.PI * 4) % (Math.PI * 2); }
      a.fig.rotation.y = T_.from + T_.by * span(t, 0, 0.55);
      STUDY.slide(0.6 * (span(t, 0.15, 0.6) - span(t, 2.1, 2.6)));
      const across = span(t, 0.6, 1.3);
      a.step = 0.05 * Math.sin(across * Math.PI * 3) * (across > 0 && across < 1 ? 1 : 0);   // small steps across
      stance(a, 1 - span(t, 1.3, 2.1));
      a.fig.position.x = x0 + (seat.x - x0) * span(t, 1.3, 2.1);
      a.fig.position.z = z0 + (seat.z - z0) * across;
      a.pos = { x: a.fig.position.x, z: a.fig.position.z };
      if (t >= 2.6) {
        TRIP = null;
        a.walk = false; a.step = 0; stance(a, 0); STUDY.slide(0);
        a.fig.position.set(seat.x, 0, seat.z); a.fig.rotation.set(0, -Math.PI / 2, 0);
        a.pos = { x: seat.x, z: seat.z }; a.base = -Math.PI / 2;
        a.seat.position.set(a.x, 0, FIG_Z);
        if (shadows) renderer.shadowMap.needsUpdate = true;
        if (!T_.shut) doors.set(k, false);
        focus(k);   // she looks up at the reader, and smiles
        return;
      }
    }
    // her chair goes back to its place at the table once she, and the camera behind her, are clear of it
    if (T_.ret < 0 && T_.phase !== "rise" && T_.camP && T_.s > 1.2 && (Math.abs(T_.camP.x - a.x) > 1.3 || T_.camP.z < AZ - 0.35)) T_.ret = 0;
    if (T_.ret >= 0 && T_.ret < 1.3) {
      T_.ret = Math.min(1.3, T_.ret + dt);
      a.seat.position.set(a.x - T_.dir * CHAIR.aside * (1 - span(T_.ret, 0, 0.6)), 0, FIG_Z - CHAIR.clear * (1 - span(T_.ret, 0.6, 1.3)));
    }
    if (shadows) renderer.shadowMap.needsUpdate = true;
    tripCam(dt);
  }
  // the camera: across the table while she rises, then on her footsteps, a little behind and to her left where the
  // hall is wide, until just inside her door; once the door has closed behind it, the study's own view
  function tripCam(dt) {
    const T_ = TRIP, a = T_.a, w = T_.way;
    if (T_.release || !T_.camP) { T_.cam = null; return; }
    const B = narrow() ? 3.8 : 3.6, HC = narrow() ? 2.05 : 2.15;   // how far behind her, and how high (under the arches' capitals and her door's arch)
    let want;
    if (T_.phase === "rise") want = T_.meet;
    else {
      // over the table and through her place (between her neighbours' chairs, where hers stood) into the aisle behind
      // her, then after her: it waits in the aisle until she is B ahead, so it never looks at her across the row of chairs
      const c = T_.phase === "walk" ? T_.s - B : w.L, qa = w.at(T_.sA), aisle = new THREE.Vector3(qa.x, HC, qa.z);
      if (T_.phase === "walk" && T_.s < 2.4) want = T_.meet.clone().lerp(aisle, sm(T_.s / 2.4));
      else if (c <= T_.sA) want = aisle;
      else { const q = w.at(Math.min(c, T_.sCam)); want = new THREE.Vector3(q.x + q.hz * q.lat, HC, q.z - q.hx * q.lat); }
      // Trota's and Gilbreth's doors are beside the table's end: once she is near hers, the camera goes over the table's
      // end to stand in front of her door, sees her come round and go in, and follows her in along its line (on her
      // footsteps it would look at her round the pilaster)
      const dz = DOOR_Z[T_.k];
      if (dz > AZ && T_.s > T_.sDoor - 4.2) want = new THREE.Vector3(THREE.MathUtils.clamp(a.fig.position.x - 2.9, NAVE - 3.4, NAVE + 1.5), HC, dz);
    }
    // looking at her (a little ahead of her while she walks), aimed off so that she is in the part of the screen the page leaves clear
    const h = T_.phase === "walk" ? w.at(T_.s) : { hx: 0, hz: 0 };
    const tgt = new THREE.Vector3(a.fig.position.x + h.hx * 0.4, a.fig.position.y + 0.95 * a.fig.scale.y, a.fig.position.z + h.hz * 0.4);
    const f = tgt.clone().sub(want), dist = f.length(), off = T_.off || (T_.off = aimOff());
    f.y = 0; f.normalize();
    tgt.x += -f.z * off.sx * dist; tgt.z += f.x * off.sx * dist; tgt.y -= off.sy * dist;
    T_.camP.lerp(want, 1 - Math.exp(-3.4 * dt));
    // the way the camera looks turns toward her (the short way round), so it never swings through itself
    const v = T_.camP.clone().sub(tgt), r = Math.max(0.5, v.length()), k = 1 - Math.exp(-5 * dt);
    const V = T_.view;
    V.yaw += wrap(Math.atan2(v.x, v.z) - V.yaw) * k;
    V.pitch += (Math.asin(THREE.MathUtils.clamp(v.y / r, -1, 1)) - V.pitch) * k;
    V.r += (r - V.r) * k;
    // her door closes once the camera is through it, clear of the leaf's swing, and she is well into the room; then the
    // study's own view takes over
    if (T_.open && !T_.shut && T_.camP.x > NAVE + 1.4 && a.fig.position.x > NAVE + 2.2) { T_.shut = true; doors.set(T_.k, false); }
    if (T_.shut && doors.angle(T_.k) < 0.12) { T_.release = true; T_.cam = null; return; }
    const V2 = T_.view, cp = Math.cos(V2.pitch);
    T_.cam = { x: T_.camP.x - V2.r * Math.sin(V2.yaw) * cp, y: T_.camP.y - V2.r * Math.sin(V2.pitch), z: T_.camP.z - V2.r * Math.cos(V2.yaw) * cp, r: V2.r, yaw: V2.yaw, p: V2.pitch };
  }
  const keyframes = () => {
    const names = H.beats || ["arrive", ...ORDER, "door"], out = [];
    names.forEach((b, i) => {
      if (A[b]) { out.push([i, POSE.agent(A[b].x)]); if (b === "wells") out.push([i + 0.5, POSE.over()]); }
      else if (b === "door") { out.push([i, POSE.door()], [i + 1, POSE.through()]); }
      else out.push([i, POSE.arrive()]);
    });
    return out.sort((a, b) => a[0] - b[0]);
  };
  const ease = t => t * t * (3 - 2 * t);
  function poseAt(p) {
    const K = keyframes();
    if (p <= K[0][0]) return K[0][1];
    for (let i = 0; i < K.length - 1; i++) {
      const [p0, a] = K[i], [p1, b] = K[i + 1];
      if (p <= p1) { const t = ease((p - p0) / (p1 - p0)), ta = a.t || 0, wa = a.w || 0; return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t, r: a.r + (b.r - a.r) * t, t: ta + ((b.t || 0) - ta) * t, w: wa + ((b.w || 0) - wa) * t }; }
    }
    return K[K.length - 1][1];
  }
  const doorAt = () => (H.beats || []).indexOf("door");
  // on a phone her card stands on the bar, as tall as its words (Dec 2026, Adriana: all of it shows, down to "Visit her
  // room"), so the view is shifted up, as a lens is shifted: the camera stays where it is, and she sits in the middle of
  // the room left above her card. In pixels; the card's own place, not where its turn-in animation has it
  // the page's phone layout: a card opens below what it is about; on its side (SHORT), the cards stand at the right
  // as on a wide screen, so the views are the wide screen's (Dec 2026)
  const BELOW = matchMedia("(max-width: 760px) and (min-height: 501px)");
  const READ_PITCH = 1.42;   // how far down the camera looks on the open sheet (readingPose)
  function cardShift(k) {
    const beat = document.getElementById(`walk-${k}`), card = beat && beat.querySelector(".beat-card");
    if (!card || !card.offsetHeight) return 0;
    const top = beat.getBoundingClientRect().top + card.offsetTop, Hh = innerHeight;
    return Math.max(0, Hh / 2 - Math.max(56, top * 0.5));
  }
  // exploring: each thing has its own view; the panel sits on the right (below, on a phone)
  const poseFor = b => {
    if (A[b]) return BELOW.matches ? { x: A[b].x, y: 1.2, z: FIG_Z + 0.02, r: 2.8, shift: cardShift(b) } : POSE.agent(A[b].x, SHORT.matches);
    if (b === "edition") return readingPose();   // looking down on the sheet as it lies open
    if (b === "door") return POSE.door();
    if (b === "how") return cardsBelow() ? { x: PLAQUE.x + 0.4, y: 1.0, z: PLAQUE.z, r: 3.2 } : { x: PLAQUE.x + 1.2, y: 1.5, z: PLAQUE.z - 0.3, r: 3.4 };
    // the case of editions, face on and close: its top shelf left of the card (above it, on a phone)
    if (b === "archive") return cardsBelow() ? { x: -(CASE_X + 0.11), y: 0.62, z: 1.54, r: 1.35 } : { x: -(CASE_X + 0.11), y: 0.9, z: 0.88, r: 1.7 };
    return POSE.arrive();
  };
  function walkTo(b) {
    if (!b || b === S.beat) return;
    const leaving = S.beat === "edition" && FREE();   // the print on the sheet fades before it rolls up
    S.beat = b;
    clearTimeout(S.timer);
    if (b === "archive") {   // the case opens and stays open, its volumes forward, until she chooses one or leaves
      menu.shelf.choose("archive", true);
      if (FREE()) { drag.yaw = Math.PI / 2 + Math.PI * 2 * Math.round((C.yaw - Math.PI / 2) / (Math.PI * 2)); drag.pitch = (cardsBelow() ? 0.02 : 0.1) - BASE.pitch; }
    } else if (!S.shelving) menu.shelf.reset();
    if (A[b]) {
      if (leaving) setTimeout(() => { if (S.beat !== "edition") { B.openTo = 0; B.liftTo = 0; wake(); } }, 260);
      S.pinned = true; focus(b);
      at(A[b], 420, () => { A[b].sayTo = 1; });   // she starts to speak once she has turned
    } else {
      relax();
      B.liftTo = b === "edition" ? 1 : 0; B.openTo = b === "edition" ? 1 : 0;   // the edition rolls out; anything else rolls it back up
      if (leaving) { B.openTo = 1; setTimeout(() => { if (S.beat !== "edition") B.openTo = 0; wake(); }, 260); }
      if (b === "edition" && FREE()) { drag.pitch = READ_PITCH - BASE.pitch; drag.yaw = Math.PI * 2 * Math.round(C.yaw / (Math.PI * 2)); }   // from above, square to the sheet
      if (b === "edition") ORDER.forEach((o, i) => at(A[o], Math.abs(i - 2.5) * 40, () => { setFace(A[o], "listen"); A[o].yawTo = (A[o].x < 0 ? 1 : -1) * 0.14; }));
      if (b === "door") {   // everyone turns toward the doorway, and every find in it lights up
        ORDER.forEach((o, i) => at(A[o], i * 40, () => { setFace(A[o], "listen"); A[o].yawTo = -0.1 * side(o); }));
        screen.lines.forEach(l => { l.material.opacity = 0.6; });
        ORDER.forEach(o => { A[o].thread.material.opacity = 0.95; });
      }
    }
    wake();
  }
  // the edition: lift, open the pages wide, walk the camera down to the book, then turn to the issue's page
  const B = center.book;
  /* exploring, the week's findings are read on the sheet itself (Dec 2026, Adriana: one piece of paper, rolled and unrolled
     on the table). Once the sheet lies open, the broadsheet (#latest: the same print, as live HTML with its links) is laid
     exactly over it: its four corners pinned to the sheet's four corners on the screen by a homography, written as a CSS
     matrix3d, every frame, so it follows the camera. Leaving, the print fades back into the sheet, which rolls up. */
  const SHEET = document.getElementById("latest");
  // almost straight down on the open sheet (straight down, the camera's up would be lost), near enough that it fills the
  // screen above the bar. Not quite straight down, the sheet's foot is nearer the eye and so a little wider on the screen;
  // on a phone, whose view is wide, it ran off both sides of the screen (Dec 2026), so the camera stands back by as much
  // as the foot is nearer, and the foot fits too
  function readingPose() {
    const t = Math.tan(camera.fov * Math.PI / 360), bar = Math.min(140, innerHeight * 0.16), room = (innerHeight - bar - 24) / innerHeight;
    const lean = B.size.L / 2 * Math.cos(READ_PITCH);   // how much nearer the eye the foot is than the middle
    const r = Math.max(B.size.L / (2 * t * room), B.size.W / (2 * t * camera.aspect * 0.92)) + lean;
    const mid = B.size.Z0 + B.size.L / 2 + (bar / 2) / innerHeight * 2 * r * t;   // centred in the space above the bar
    return { x: 0, y: TABLE_Y, z: mid, r };
  }
  function homography(w, h, q) {   // the matrix3d taking the box (0,0)-(w,h) onto the screen points q (clockwise from top left)
    const M = [], v = [];
    [[0, 0], [w, 0], [w, h], [0, h]].forEach(([x, y], i) => {
      const [X, Y] = q[i];
      M.push([x, y, 1, 0, 0, 0, -x * X, -y * X]); v.push(X);
      M.push([0, 0, 0, x, y, 1, -x * Y, -y * Y]); v.push(Y);
    });
    for (let c = 0; c < 8; c++) {
      let p = c;
      for (let r = c + 1; r < 8; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      [M[c], M[p]] = [M[p], M[c]]; [v[c], v[p]] = [v[p], v[c]];
      for (let r = 0; r < 8; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k < 8; k++) M[r][k] -= f * M[c][k]; v[r] -= f * v[c]; }
    }
    const [a, c, e, b, d, f, g, hh] = v.map((x, i) => x / M[i][i]);
    return `matrix3d(${[a, b, 0, g, c, d, 0, hh, 0, 0, 1, 0, e, f, 0, 1].map(n => +n.toFixed(8)).join(",")})`;
  }
  const corner = new THREE.Vector3(), eye = new THREE.Vector3();
  // how far along the open sheet (0 at the masthead, 1 at its foot) the rod's outline begins, seen from the camera: the
  // two lines from the eye that touch the rod (a cylinder along the sheet's width) meet the paper's plane, and the nearer
  // of the two, toward the masthead, is where the paper disappears under it
  function rodCut() {
    camera.getWorldPosition(eye); B.group.worldToLocal(eye);
    const { y: yc, z: zc } = B.rod.position, r = B.rodR, yp = B.corners[0].y, { L, Z0 } = B.size;
    const dy = eye.y - yc, dz = eye.z - zc, D = Math.hypot(dy, dz);
    if (D <= r * 1.01) return 1;
    const base = Math.atan2(dy, dz), a = Math.acos(r / D);
    let z = zc;
    for (const sd of [-1, 1]) {
      const th = base + sd * a, ty = yc + r * Math.sin(th), tz = zc + r * Math.cos(th);
      if (eye.y - ty <= 1e-6) continue;   // a line that rises past the rod never meets the paper
      const t = (eye.y - yp) / (eye.y - ty);
      z = Math.min(z, eye.z + (tz - eye.z) * t);
    }
    return THREE.MathUtils.clamp((z - Z0) / L, 0, 1);
  }
  function pinSheet(on) {   // returns true while the print is still settling, so the frame keeps drawing
    if (!SHEET) return false;
    if (!on) {
      if (SHEET.classList.contains("on-sheet")) { SHEET.classList.remove("on-sheet"); delete SHEET.dataset.w; delete SHEET.dataset.under; }
      return false;
    }
    camera.updateMatrixWorld();
    const box = canvas.getBoundingClientRect(), q = [];
    for (const c of B.corners) {
      corner.copy(c); B.group.localToWorld(corner);
      if (corner.clone().applyMatrix4(camera.matrixWorldInverse).z > -camera.near) { SHEET.classList.remove("on-sheet"); return false; }   // behind the eye
      corner.project(camera);
      q.push([box.left + (corner.x + 1) / 2 * box.width, box.top + (1 - corner.y) / 2 * box.height]);
    }
    if (!SHEET.dataset.w) {   // laid out once, at about the size it lies on the screen, so its lines do not rewrap as the view moves
      const w = Math.round(THREE.MathUtils.clamp(Math.hypot(q[2][0] - q[3][0], q[2][1] - q[3][1]), 280, 560));
      SHEET.dataset.w = w; SHEET.dataset.h = Math.round(w / B.aspect);
      SHEET.style.width = `${w}px`; SHEET.style.height = `${SHEET.dataset.h}px`;
    }
    SHEET.style.transform = homography(+SHEET.dataset.w, +SHEET.dataset.h, q);
    // the paper goes in under the rod at its foot, so the print stops where the rod's outline begins, seen from here (Dec
    // 2026, Adriana: the print lay over the rod). Its last lines scroll clear of it.
    const h = +SHEET.dataset.h, under = Math.max(0, Math.ceil(h * (1 - rodCut()) + 1));
    SHEET.style.clipPath = `inset(0 0 ${under}px 0)`;
    if (!SHEET.dataset.under || under > +SHEET.dataset.under + 2) { SHEET.dataset.under = under + 6; SHEET.style.setProperty("--under", `${under + 6}px`); }
    const fresh = !SHEET.classList.contains("on-sheet");
    SHEET.classList.add("on-sheet");
    return fresh;
  }
  function openEdition() {
    B.liftTo = 1; B.openTo = 1;   // it rolls out toward the reader, then the issue opens
    S.pinned = true; focus("table");
    Object.assign(to, { x: 0, y: 0.8, z: 0.1, r: 1.7 }); drag.pitch = 0.7 - BASE.pitch;
    S.opening = performance.now();
    wake();
    setTimeout(() => { location.href = (H.view().href) || "/femswarm/editions"; }, still() ? 0 : 1500);
  }
  const intend = (k, ms) => { clearTimeout(S.timer); S.timer = setTimeout(() => (k ? focus(k) : relax()), ms); };

  // left alone, they talk among themselves: one speaks, a neighbour turns to listen
  function chat() {
    if (S.active || still() || !running() || (WALK && S.beat === "door")) return;
    const i = Math.floor(Math.random() * ORDER.length);
    const j = i === 0 ? 1 : i === ORDER.length - 1 ? i - 1 : i + (Math.random() < 0.5 ? -1 : 1);
    const sp = A[ORDER[i]], li = A[ORDER[j]], dir = Math.sign(li.x - sp.x);
    if (sp.away || li.away) return;   // one of them is in her study
    setFace(sp, "awake"); sp.tiltTo = -rad(4) * dir; sp.yawTo = 0.12 * dir; sp.sayTo = 1;
    at(li, 260, () => { setFace(li, "listen"); li.tiltTo = rad(4) * dir; li.yawTo = -0.14 * dir; });
    setTimeout(() => {
      if (S.active) return;
      [sp, li].forEach((a, n) => at(a, n * 160, () => { setFace(a, "rest"); a.tiltTo = 0; a.yawTo = 0; a.sayTo = 0; }));
    }, 2900);
  }
  S.chat = setInterval(chat, 4300);

  /* pointer: hover with a little patience, drag to look around, tap or click to choose */
  const ray = new THREE.Raycaster();
  // an agent is picked by her figure, her chair, or the object on her desk, so from the side the one in front is the one named
  const pickables = [...hits, ...ORDER.flatMap(k => [A[k].fig, A[k].chair, A[k].panel, A[k].obj]), ...menu.shelf.vols.map(v => v.mesh)];
  const keyOf = o => { while (o && !o.userData.k) o = o.parent; return o ? o.userData.k : null; };
  const pick = () => {
    ray.setFromCamera(ptr.ndc, camera);
    const hit = ray.intersectObjects(pickables, true).find(h => !h.object.isSprite);
    const k = hit ? keyOf(hit.object) : null;
    if (k !== "archive") return k;
    const vol = ray.intersectObjects(menu.shelf.vols.map(v => v.mesh), false)[0];   // a volume behind the press's glass
    if (vol) return vol.object.userData.k;
    const near = menu.shelf.nearest(hit.point);   // anywhere along the top shelf is the volume nearest the pointer
    return near >= 0 ? `vol:${near}` : k;
  };
  const setPtr = e => {
    ptr.cx = e.clientX; ptr.cy = e.clientY;
    const r = canvas.getBoundingClientRect();
    ptr.x = ((e.clientX - r.left) / r.width) * 2 - 1; ptr.y = -(((e.clientY - r.top) / r.height) * 2 - 1);
    ptr.ndc.set(ptr.x, ptr.y); ptr.dirty = true; ptr.last = performance.now();
  };
  canvas.addEventListener("pointerenter", e => { ptr.inside = e.pointerType !== "touch"; });
  const fingers = new Map(), pinch = { d: 1, r: 1, mx: 0, my: 0 };
  const two = () => { const [p, q] = [...fingers.values()]; return { d: Math.hypot(p.x - q.x, p.y - q.y) || 1, mx: (p.x + q.x) / 2, my: (p.y + q.y) / 2 }; };
  canvas.addEventListener("pointermove", e => {
    setPtr(e);
    if (fingers.has(e.pointerId)) fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (FREE() && fingers.size >= 2) {   // two fingers: pinch to come closer, move together to slide
      const t = two();
      const nr = THREE.MathUtils.clamp(pinch.r * pinch.d / t.d, MINR, MAXR), p = nr < F.r ? aimAt(t.mx, t.my) : null;
      if (p) { const f = 1 - nr / F.r; F.x += (p.x - F.x) * f; F.y += (p.y - F.y) * f; F.z += (p.z - F.z) * f; keepIn(); }   // toward what the fingers hold
      F.r = nr;
      slide(t.mx - pinch.mx, t.my - pinch.my); pinch.mx = t.mx; pinch.my = t.my;
      return;
    }
    if (drag.on && e.pointerId === drag.id) {
      const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
      drag.moved = Math.max(drag.moved, Math.hypot(dx, dy));
      if (drag.slide) { slide(e.clientX - drag.lx, e.clientY - drag.ly); drag.lx = e.clientX; drag.ly = e.clientY; }
      else if (FREE()) {   // all the way round, and from the floor's eye to looking down on the table
        if (drag.moved > 6) enterFree();   // she is exploring now: the title card steps aside
        drag.yaw = drag.yaw0 - dx * 0.0055;
        drag.pitch = THREE.MathUtils.clamp(drag.pitch0 + dy * 0.004, -0.75, 1.25);
      } else {
        drag.yaw = THREE.MathUtils.clamp(drag.yaw0 - dx * 0.0035, -0.5, 0.5);
        drag.pitch = THREE.MathUtils.clamp(drag.pitch0 + dy * 0.002, -0.1, 0.16);
      }
      if (drag.moved > 6) art.classList.add("dragging");
    }
    wake();
  });
  canvas.addEventListener("pointerdown", e => {
    setPtr(e);
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (FREE() && fingers.size === 2) { enterFree(); Object.assign(pinch, two(), { r: F.r }); drag.moved = 99; return; }
    Object.assign(drag, { on: true, sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY, moved: 0, id: e.pointerId, yaw0: drag.yaw, pitch0: drag.pitch,
      slide: FREE() && (e.button === 2 || e.shiftKey) });
    if (e.pointerType !== "touch") canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("contextmenu", e => { if (FREE()) e.preventDefault(); });   // the right button slides
  canvas.addEventListener("wheel", e => {
    if (!FREE()) return;
    e.preventDefault();
    const d = (e.deltaMode === 1 ? 16 : 1) * e.deltaY * (e.ctrlKey ? 4 : 1);   // a trackpad pinch arrives as ctrl + wheel
    zoomBy(Math.exp(THREE.MathUtils.clamp(d, -150, 150) * 0.0016), d < 0 ? aimAt(e.clientX, e.clientY) : null);
  }, { passive: false });
  canvas.addEventListener("dblclick", e => { if (FREE()) goTo(e.clientX, e.clientY); });
  let lastTap = { t: 0, x: 0, y: 0 };
  const end = e => {
    if (!drag.on || e.pointerId !== drag.id) return;
    drag.on = false;
    art.classList.remove("dragging");
    if (drag.moved <= 6) {   // a tap or click, not a drag
      const k = pick();
      if (FREE() && H.select) {
        if (e.pointerType === "touch") {   // a second tap, quickly, in the same place: go there
          const now = performance.now(), near = Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30;
          if (now - lastTap.t < 330 && near) { lastTap.t = 0; goTo(e.clientX, e.clientY); return; }
          lastTap = { t: now, x: e.clientX, y: e.clientY };
        }
        if (STATION[k]) visit(k);
        else if (String(k).startsWith("vol:")) unshelve(k);
        else if (k) H.select({ table: "edition", plaque: "how" }[k] || k);
        else if (S.beat && S.beat !== "arrive") { enterFree(); S.keep = true; H.select(null); }   // close her card; stay where you are
        return;
      }
      if (k === "edition") { openEdition(); return; }
      if (STATION[k]) { visit(k); return; }
      if (String(k).startsWith("vol:")) { unshelve(k); return; }
      const beat = WALK && k && document.getElementById(`walk-${k === "table" ? "wells" : k}`);
      if (beat) beat.scrollIntoView({ behavior: still() ? "auto" : "smooth" });
      else if (PLACE && k) {   // walk to her: in place when the page can swap, else a normal page load
        const url = k === "door" ? "/femswarm/evidence" : k === "table" ? "/femswarm" : `/femswarm/agents/${k}`;
        if (H.navigate && k !== "door" && k !== "table") H.navigate(url); else location.href = url;
      }
      else if (k) { S.pinned = true; clearTimeout(S.timer); focus(k === "door" ? "table" : k); } else if (S.active) relax();
    }
  };
  canvas.addEventListener("pointerup", e => {
    fingers.delete(e.pointerId);
    if (FREE() && fingers.size === 1 && drag.moved >= 99) {   // one finger left after a pinch: carry on turning from here
      const [[id, p]] = [...fingers.entries()];
      Object.assign(drag, { on: true, id, sx: p.x, sy: p.y, lx: p.x, ly: p.y, yaw0: drag.yaw, pitch0: drag.pitch, slide: false });
      return;
    }
    end(e);
  });
  canvas.addEventListener("pointercancel", e => { fingers.delete(e.pointerId); drag.on = false; art.classList.remove("dragging"); });
  // the keyboard: arrows turn and walk, + and - come closer and step back
  if (WALK) addEventListener("keydown", e => {
    if (!FREE() || e.altKey || e.metaKey || e.ctrlKey || (e.target.closest && e.target.closest("input, textarea, select, main > section:not(.walk), .beat-card"))) return;
    const turn = { ArrowLeft: 0.2, ArrowRight: -0.2 }[e.key], step = { ArrowUp: 0.8, "+": 0.8, "=": 0.8, ArrowDown: 1.25, "-": 1.25 }[e.key];
    if (turn) { drag.yaw += turn; wake(); } else if (step) zoomBy(step); else return;
    e.preventDefault();
  });
  H.keepView = () => { enterFree(); S.keep = true; };   // closing a card leaves the reader where she is
  // the menu in the hall: walk up to the thing, then go where it leads (the register opens the newsletter in a new tab,
  // and the reader stays in the hall). `opened` says a link has already opened it.
  function visit(k, opened) {
    const s = STATION[k];
    if (!s) return;
    if (k === "archive" && FREE() && H.select) { H.select("archive"); return; }   // exploring: walk up to the open case
    if (s.away && !opened) window.open(s.url, "_blank", "noopener");
    if (!s.away && !document.querySelector(`link[rel=prefetch][href="${s.url}"]`)) {   // fetched while she walks, so it opens at once
      const l = document.createElement("link"); l.rel = "prefetch"; l.href = s.url; document.head.append(l);
    }
    const yaw = s.yaw + Math.PI * 2 * Math.round((C.yaw - s.yaw) / (Math.PI * 2));   // turn the short way
    if (FREE()) {
      if (S.beat && S.beat !== "arrive") { S.keep = true; H.select(null); }   // put away any open card first
      enterFree();
      Object.assign(F, { x: s.at[0], y: s.at[1], z: s.at[2], r: s.r });
    } else {
      S.opening = performance.now();
      Object.assign(to, { x: s.at[0], y: s.at[1], z: s.at[2], r: s.r });
    }
    drag.yaw = yaw; drag.pitch = s.pitch - BASE.pitch;
    if (k === "archive") menu.shelf.choose("archive");   // the doors swing open and the volumes come forward in a wave
    wake();
    if (s.away) return;
    setTimeout(() => {
      if (k === "archive" && PLACE && H.navigate) H.navigate(s.url); else location.href = s.url;
    }, still() ? 0 : k === "archive" ? 1150 : k === "door" ? 1300 : 950);
  }
  // one volume: off the shelf, lifted and turned to show its cover, then its issue opens
  const volTip = k => { const v = String(k).startsWith("vol:") && menu.shelf.vols[+k.slice(4)]; return v ? `Week ${v.n}${v.dates ? `: ${v.dates}` : ""}` : ""; };
  function unshelve(k) {
    const i = +k.slice(4), v = menu.shelf.vols[i];
    if (!v) return;
    S.held = v.n;   // its page opens with it still in hand (Dec 2026, Adriana: from the book straight to its week)
    // the press stands on the left-hand wall facing into the nave (+x), so the camera stands on the room's side of the
    // volume, looking toward the wall (Dec 2026, Adriana: it went round behind the press)
    // the camera goes straight to where the week's page keeps it (POSE.held), so nothing moves once the page is open
    const yaw = Math.PI / 2 + Math.PI * 2 * Math.round((C.yaw - Math.PI / 2) / (Math.PI * 2)), hp = POSE.held(v.n);
    if (FREE()) {
      if (S.beat && S.beat !== "arrive") { S.keep = true; S.shelving = true; H.select(null); S.shelving = false; }   // the card turns away; the case stays open
      enterFree(); Object.assign(F, { x: hp.x, y: hp.y, z: hp.z, r: hp.r });
    } else { S.opening = performance.now(); Object.assign(to, { x: hp.x, y: hp.y, z: hp.z, r: hp.r }); }
    menu.shelf.choose(k);
    drag.yaw = yaw; drag.pitch = 0.1 - BASE.pitch;
    wake();
    // its page opens once the volume is out and the camera has come to rest, so the page takes over a still picture
    // (Dec 2026, Adriana: a glitch each time, as the page opened on a volume still on its way); never later than 3.2 s
    const go = () => { if (PLACE && H.navigate) H.navigate(v.href); else location.href = v.href; };
    if (still()) { go(); return; }
    const t0 = performance.now(), wait = () => {
      const rest = v.show > 0.96 && Math.hypot(C.x - hp.x, C.y - hp.y, C.z - hp.z) < 0.04 && Math.abs(C.r - hp.r) < 0.04;   // (the view's own slight drift aside)
      if (rest || performance.now() - t0 > 3200) go(); else setTimeout(wait, 60);
    };
    setTimeout(wait, 900);
  }
  H.unshelveIssue = n => { const i = menu.shelf.vols.findIndex(v => v.n === n); if (i < 0) return false; unshelve(`vol:${i}`); return true; };
  H.visit = visit;
  H.faces = () => Object.fromEntries(ORDER.map(k => [k, A[k].face]));   // which face each shows, for tests
  // for tests: how far anything her head carries goes into what stays still (her bodice, her arms, the skirt's top:
  // `reach`), in each of the poses her head takes. In metres, the worst, for the poses where it is more than 2 mm
  H.headCheck = k => {
    const a = A[k], far = reach(k), v = new THREE.Vector3(), out = [];
    const keep = [a.neck.rotation.z, a.turn.rotation.x, a.turn.rotation.y];
    POSES.forEach(([t, n, yw]) => {
      a.neck.rotation.z = t; a.turn.rotation.x = n; a.turn.rotation.y = yw;
      a.fig.updateMatrixWorld(true);
      let worst = 0;
      a.neck.traverse(o => {
        if (!o.isMesh) return;
        const P = o.geometry.attributes.position;
        for (let i = 0; i < P.count; i += 2) {
          v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); a.fig.worldToLocal(v);
          const d = far(Math.atan2(v.x, v.z), v.y) - Math.hypot(v.x, v.z);
          if (v.y < 1.03 && d > worst) worst = d;
        }
      });
      out.push([t, n, yw, +worst.toFixed(4)]);
    });
    [a.neck.rotation.z, a.turn.rotation.x, a.turn.rotation.y] = keep;
    a.fig.updateMatrixWorld(true);
    return out.filter(r => r[3] > 0.002);
  };
  H.screenOf = k => {   // where her face is on the screen, in pixels, for tests (is she in view above her card?)
    const v = A[k].turn.localToWorld(new THREE.Vector3(0, HEAD.at, 0)).project(camera);
    return { x: Math.round((v.x + 1) / 2 * art.clientWidth), y: Math.round((1 - v.y) / 2 * art.clientHeight), shift: Math.round(C.shift || 0), to: Math.round(to.shift || 0) };
  };
  // for tests: her whole walk to her study, stepped at a steady rate without drawing, as where she and the camera are
  // for tests: points on her robe (its seated and standing shapes blended as they are now) and her bust, in the hall
  const figPoints = (a, every = 3) => {
    a.fig.updateMatrixWorld(true);
    const out = [], v = new THREE.Vector3(), add = () => out.push([+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)]);
    const P = a.robe.geometry.attributes.position, M = a.robe.geometry.morphAttributes.position[0], w = a.robe.morphTargetInfluences[0];
    for (let i = 0; i < P.count; i += every) { v.set(P.getX(i) + (M.getX(i) - P.getX(i)) * w, P.getY(i) + (M.getY(i) - P.getY(i)) * w, P.getZ(i) + (M.getZ(i) - P.getZ(i)) * w).applyMatrix4(a.robe.matrixWorld); add(); }
    const B = a.body.geometry.attributes.position;
    for (let i = 0; i < B.count; i += every * 2) { v.fromBufferAttribute(B, i).applyMatrix4(a.body.matrixWorld); add(); }
    a.fig.children.forEach(o => {   // her arms, and what she wears (not her head, which turns)
      if (!o.isMesh || o === a.body || o === a.robe || a.feet.includes(o) || (a.hang && o === a.hang.mesh) || o.userData.part === "neck") return;
      const Q = o.geometry.attributes.position;
      for (let i = 0; i < Q.count; i += every) { v.fromBufferAttribute(Q, i).applyMatrix4(o.matrixWorld); add(); }
    });
    if (a.hang) { const S_ = a.hang.mesh.geometry.attributes.position; for (let i = 0; i < S_.count; i += every) { v.fromBufferAttribute(S_, i).applyMatrix4(a.hang.mesh.matrixWorld); add(); } }
    return out;
  };
  H.figLocal = (k, up) => {   // for tests: her points in her own measure, standing (up) or seated, facing her own +z
    const a = A[k];
    if (!a) return null;
    const was = 1 - a.robe.morphTargetInfluences[0];
    stance(a, up ? 1 : 0); a.fig.updateMatrixWorld(true);
    const inv = a.fig.matrixWorld.clone().invert(), v = new THREE.Vector3();
    const out = figPoints(a, 2).map(([x, y, z]) => { v.set(x, y, z).applyMatrix4(inv); return [+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)]; });
    stance(a, was); a.fig.updateMatrixWorld(true);
    return out;
  };
  H.figPoints = (k, turn) => {   // with `turn`, as she is turned that far toward the visitor (seated, at most 0.15)
    const a = A[k];
    if (!a) return null;
    const ry = a.fig.rotation.y;
    if (turn !== undefined) a.fig.rotation.y = a.base + turn;
    const out = figPoints(a);
    a.fig.rotation.y = ry;
    return out;
  };
  H.simTrip = (k, dt = 1 / 60, until = Infinity) => {
    if (!STUDY || !A[k]) return null;
    R.steps = null; endTrip(); startTrip(k);
    Object.assign(C, { x: SEAT[k], y: 1.3, z: FIG_Z, r: 3.3, yaw: 0.15, pitch: 0.1 });   // as if the camera had come round to the table
    const out = [];
    for (let i = 0, t = 0; TRIP && i < 6000 && t < until; i++, t += dt) {
      const T_ = TRIP, a = A[k];
      tripStep(dt); doors.update(dt, false);
      if (TRIP && TRIP.cam) { const c = TRIP.cam; Object.assign(C, { x: c.x, y: c.y, z: c.z, r: c.r, yaw: c.yaw, pitch: c.p }); drag.yaw = c.yaw; }   // as the frame loop does
      const q = T_.cam || (T_.camP ? null : null), cp = T_.camP;
      out.push({ t: +t.toFixed(3), phase: T_.phase, x: a.fig.position.x, y: a.fig.position.y, z: a.fig.position.z, ry: a.fig.rotation.y, sc: a.fig.scale.x, p: 1 - a.robe.morphTargetInfluences[0], up: a.robe.morphTargetInfluences[0] < 0.5,
        bx: a.body.scale.x, pts: (T_.phase === "rise" && T_.t < 1.3) || T_.phase === "sit" ? (i % 3 ? undefined : figPoints(a, 5)) : undefined, seat: [a.seat.position.x, a.seat.position.z], slid: STUDY.slid(), door: doors.angle(k), cam: cp ? [cp.x, cp.y, cp.z] : null, follow: !!q, s: T_.s });
    }
    return out;
  };
  H.wayOf = k => wayFor(k).S.map(q => [+q.x.toFixed(3), +q.z.toFixed(3)]);
  H.tripState = () => (TRIP ? { k: TRIP.k, phase: TRIP.phase, s: +TRIP.s.toFixed(2), follow: !!TRIP.cam } : null);
  H.holdTrip = (on, cam) => {   // with `cam` ({x, y, z, r, yaw, p}), look at her from there while she is held
    S.holdTrip = !!on;
    if (on && cam && TRIP) TRIP.cam = cam;
    wake();
  };   // for tests: hold her where she is, to look at a moment of the walk
  H.unshelve = i => unshelve(`vol:${i}`);   // for links to one issue's volume, and for testing
  // a view by numbers (the point looked at, the distance, the turn and the tilt), for links to a view and for testing
  H.look = v => { if (!FREE()) return; enterFree(); Object.assign(F, { x: v.x, y: v.y, z: v.z, r: v.r }); keepIn(); drag.yaw = v.yaw || 0; drag.pitch = (v.pitch || 0) - BASE.pitch; wake(); };
  // coming back with the browser's back button restores this page as it was: let the camera go again
  addEventListener("pageshow", e => {
    if (!e.persisted) return;
    S.opening = 0; menu.shelf.reset();
    if (S.beat !== "edition") { B.openTo = 0; B.liftTo = 0; }   // the scroll rolls back up
    wake();
  });
  canvas.addEventListener("pointerleave", e => {
    ptr.inside = false; ptr.x = ptr.y = 0; if (S.beat !== "edition") B.liftTo = 0; if (H.tip) H.tip(""); menu.shelf.hover(null);
    if (e.pointerType !== "touch" && !S.pinned) intend(null, 280);
    canvas.classList.remove("pointing");
  });
  // keyboard and screen readers: one button per agent, offscreen, that does what a click does
  const keys = document.createElement("div");
  keys.className = "sr-only";
  keys.innerHTML = [...ORDER, "table"].map(k => `<button type="button" data-k="${k}">${k === "table" ? "The long table" : `${H.agents[k].name}, ${H.agents[k].role}`}</button>`).join("")
    + `<a href="${H.view().href || "/femswarm/editions"}">Open this week’s findings</a>`;
  if (WALK || PLACE) keys.hidden = true;   // in the walk, the beats themselves are the way through, for every reader
  keys.addEventListener("focusin", e => { const k = e.target.dataset.k; if (k) { clearTimeout(S.timer); focus(k); } });
  // choosing her with Enter moves on into her caption, so its buttons are the next stop for the keyboard
  keys.addEventListener("click", e => { const k = e.target.dataset.k; if (k) { S.pinned = true; focus(k); H.enterCaption(k); } });
  keys.addEventListener("focusout", () => { if (!S.pinned) intend(null, 200); });
  art.append(keys);

  /* the loop: runs only while the hall is on screen; with reduced motion it draws only when something changes */
  let visible = true, raf = 0, prev = performance.now(), awakeUntil = 0, drawn = 0, lively = true;
  // pace: at most 60 frames a second while anything moves (a 120 Hz screen would otherwise draw twice as often for
  // nothing), 30 while the hall only breathes and flickers, and 15 once the reader has scrolled down into a page
  const busy = now => lively || drag.on || fingers.size > 0 || now - ptr.last < 800 || now < awakeUntil;
  const budget = now => busy(now) ? 1000 / 60 : PLACE && scrollY > innerHeight * 0.8 ? 1000 / 15 : 1000 / 30;
  // quality: while the hall is busy it should keep 60 frames a second; if the last 45 such frames came slower than
  // about 40 a second, it draws at a lower resolution, one step at a time, and last of all without the glow
  const quality = { steps: [1.25, 1, "plain", 0.8].filter(v => typeof v !== "number" || v < dpr), gaps: [], since: Infinity };
  const judge = (now, gap) => {
    if (gap > 120 || now < quality.since || !quality.steps.length) return;   // a hiccup or a hidden tab says nothing
    quality.gaps.push(gap);
    if (quality.gaps.length < 45) return;
    const slow = quality.gaps.slice().sort((a, b) => a - b)[22] > 24;   // the median frame
    quality.gaps = [];
    if (!slow) return;
    const step = quality.steps.shift();
    if (step === "plain") { if (bloom) bloom.enabled = false; }
    else { renderer.setPixelRatio(step); resize(); }
    quality.since = now + 1500;   // let the new setting settle before judging it
  };
  const running = () => visible && !document.hidden && !art.closest("[hidden]");
  function wake() { awakeUntil = performance.now() + 2500; if (!raf && running()) raf = requestAnimationFrame(frame); }
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) wake(); }).observe(art);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) wake(); });

  function frame(now) {
    raf = 0;
    if (now - drawn < budget(now) - 2) { if (running()) raf = requestAnimationFrame(frame); return; }
    if (!drawn) quality.since = now + 2500;   // the first seconds upload textures and compile shaders: judge after them
    else if (!still() && busy(now) && lively) judge(now, now - drawn);
    drawn = now;
    // a frame's timestamp can be a little earlier than the clock read when the hall was built, so never let time run backwards
    const dt = Math.min(0.05, Math.max(0, now - prev) / 1000);
    prev = Math.max(prev, now);
    const time = Math.max(0, now - S.start) / 1000, calm = still();
    // hover, checked once a frame
    const hov = ptr.dirty && ptr.inside && !drag.on ? pick() : null;   // one ray a frame, shared by all that follows
    if (ptr.dirty && ptr.inside && !drag.on) {
      const h = hov;
      menu.shelf.hover(h);   // the press's doors set ajar, a volume drawn out a little
      if (!(WALK && EXPLORE() && S.beat === "edition")) B.liftTo = h === "edition" ? 1 : 0;
      if (h === "edition") wake();
      if (WALK && EXPLORE() && H.tip) {
        let name = h ? (A[h] ? `${H.agents[h].name}, ${H.agents[h].role}` : { edition: "This week’s findings: unroll them", table: "This week’s findings", door: "The doorway: the Evidence Map", plaque: "How it's made" }[h] || (STATION[h] && STATION[h].tip) || volTip(h)) : "";
        // pointing at the object on her desk names it, in her persona's words
        const o = h && A[h] && ray.intersectObjects(ORDER.map(k => A[k].obj), true)[0];
        let own = o && o.object;
        while (own && !own.userData.owner) own = own.parent;
        const desk = own && H.agents[own.userData.owner].desk;
        if (desk) name = `On ${H.agents[own.userData.owner].name}'s desk: ${desk.charAt(0).toLowerCase()}${desk.slice(1)}`;
        H.tip(name, ptr.cx, ptr.cy);
      }
    }
    if (ptr.dirty && ptr.inside && !drag.on && (WALK || PLACE)) { ptr.dirty = false; const h = hov; menu.shelf.hover(h); canvas.classList.toggle("pointing", !!h); }
    else if (ptr.dirty && ptr.inside && !drag.on) {
      ptr.dirty = false;
      const k = hov;
      canvas.classList.toggle("pointing", !!k);
      if (k !== S.hover) {
        S.hover = k;
        if (STATION[k]) clearTimeout(S.timer);   // the menu's things are chosen, not leaned toward
        else if (k && k !== S.active) { S.pinned = false; intend(k, S.active ? 70 : 120); }
        else if (!k && !S.pinned) intend(null, 280);
        else clearTimeout(S.timer);
      }
    }
    if (TRIP && !S.holdTrip) tripStep(dt);   // an agent on her way to her study
    // camera
    const onSheet = FREE() && S.beat === "edition";   // reading the sheet: the view holds still under the pointer
    const lookX = ptr.inside && !drag.on && !onSheet ? ptr.x : 0, lookY = ptr.inside && !drag.on && !onSheet ? ptr.y : 0;
    const lean = F.on ? 0.02 : 0.07;   // the view follows the pointer a little; less once the reader is steering
    const driftT = calm || F.on || onSheet ? 0 : Math.sin(time * 0.09) * 0.05 * Math.min(1, (now - ptr.last) / 6000);   // the sheet stays square
    const rate = calm ? 30 : FREE() ? 6 : 3.2;
    to.t = 0; to.w = 0; to.shift = 0;   // a view can carry its own tilt (t) and turn (w), added to the reader's, and a lens shift
    if (S.opening) { /* walking up to the edition */ }
    else if (FREE()) Object.assign(to, F.on ? { x: F.x, y: F.y, z: F.z, r: F.r } : poseFor(S.beat));
    else if (WALK) Object.assign(to, poseAt(S.p));
    else if (R.steps) { const s = R.steps[R.i]; Object.assign(to, { x: s.x, y: s.y, z: s.z, r: s.r }); drag.yaw = nearYaw(s.yaw); }   // walking through the doors
    else if (TRIP && TRIP.cam) { const q = TRIP.cam; Object.assign(to, { x: q.x, y: q.y, z: q.z, r: q.r, t: q.p - BASE.pitch - drag.pitch }); drag.yaw = nearYaw(q.yaw); }   // walking with her
    else if (PLACE) { const b = placePose(); Object.assign(to, b); if (b.yaw !== undefined) drag.yaw = nearYaw(b.yaw); }
    C.yaw = damp(C.yaw, (to.w || 0) + drag.yaw + lookX * lean + driftT, rate, dt);
    C.pitch = damp(C.pitch, BASE.pitch + (to.t || 0) + drag.pitch - lookY * 0.025, rate, dt);
    ["r", "x", "y", "z"].forEach(p => { C[p] = damp(C[p], to[p], calm ? 30 : WALK ? 5.5 : R.steps ? 2.6 : S.opening ? 3.4 : PLACE ? 1.9 : 2.4, dt); });   // walking up to a thing that opens its page: brisker
    if (R.steps) stepOn();
    else if (TRIP && TRIP.cam) { C.x = to.x; C.y = to.y; C.z = to.z; C.r = to.r; C.yaw = drag.yaw; C.pitch = TRIP.cam.p; }   // exactly where her walk puts it (already eased)
    {
      const cp = Math.cos(C.pitch), dx = Math.sin(C.yaw) * cp, dy = Math.sin(C.pitch), dz = Math.cos(C.yaw) * cp;
      const r = FREE() ? fit(C.x, C.y, C.z, dx, dy, dz, C.r) : C.r;   // exploring, the walls stop the camera
      camera.position.set(C.x + r * dx, C.y + r * dy, C.z + r * dz);
      if (FREE() && inTable(camera.position.x, camera.position.y, camera.position.z)) camera.position.y = TABLE_Y + 0.12;
    }
    camera.lookAt(C.x, C.y, C.z);
    C.shift = damp(C.shift || 0, to.shift || 0, rate, dt);   // the view shifted up, in pixels (cardShift)
    if (Math.abs(C.shift) > 0.5) camera.setViewOffset(art.clientWidth, art.clientHeight, 0, C.shift, art.clientWidth, art.clientHeight);
    else if (camera.view && camera.view.enabled) camera.clearViewOffset();
    // agents
    let moving = ["r", "x", "y", "z"].some(p => Math.abs(C[p] - to[p]) > 0.001) || Math.abs((C.shift || 0) - (to.shift || 0)) > 0.5 || Math.abs(C.yaw - (to.w || 0) - drag.yaw - lookX * lean - driftT) > 0.0005
      || Math.abs(C.pitch - BASE.pitch - (to.t || 0) - drag.pitch + lookY * 0.025) > 0.0005 || !!R.steps || !!TRIP;
    ORDER.forEach(k => {
      const a = A[k];
      if (a.due.length) {   // what is due runs now; anything it schedules joins the list for later frames
        const ready = a.due.filter(([t]) => t <= now);
        a.due = a.due.filter(([t]) => t > now);
        ready.forEach(([, fn]) => fn());
      }
      const fr = calm ? 40 : a.face === "awake" ? 2.6 : 7, tr = calm ? 40 : 5;   // the smile grows slowly; other changes are quick
      a.fade = Math.min(1, a.fade + dt * fr);
      a.headMat.uniforms.t.value = a.fade < 1 ? a.fade * a.fade * (3 - 2 * a.fade) : 1;
      if (S.active === k && a.face !== "rest") {   // her card is up: she turns her head to look the reader in the eye
        const dx = camera.position.x - a.pos.x, dz = camera.position.z - a.pos.z, dy = camera.position.y - Y(94);
        a.yawTo = THREE.MathUtils.clamp(wrap(Math.atan2(dx, dz) - a.fig.rotation.y), -0.75, 0.75);
        a.nodTo = THREE.MathUtils.clamp(-Math.atan2(dy, Math.hypot(dx, dz)), -0.32, 0.28);
      } else a.nodTo = 0;
      a.tilt = damp(a.tilt, a.tiltTo, tr, dt); a.yaw = damp(a.yaw, a.yawTo, tr * 0.9, dt); a.nod = damp(a.nod, a.nodTo, tr * 0.8, dt);
      a.lift = damp(a.lift, a.liftTo, calm ? 40 : 4, dt); a.say = damp(a.say, a.sayTo, calm ? 40 : 6, dt);
      a.neck.rotation.z = a.tilt + (calm ? 0 : Math.sin(time * 0.55 + a.seed) * 0.012);   // she is never quite still
      a.body.scale.y = calm ? 1 : 1 + Math.sin(time * 1.15 + a.seed) * 0.006;             // breathing
      if (!calm && a.face !== "rest" && a.fade >= 1) {                                    // blinking, now and then
        const u = a.headMat.uniforms;
        if (a.blink > 0) { a.blink -= dt; if (a.blink <= 0) { u.a.value = a.tex[a.face]; u.b.value = a.tex[a.face]; } }
        else if (time > a.nextBlink) { a.blink = 0.13; a.nextBlink = time + 2.5 + H.hash01(`${k}${Math.floor(time)}`) * 4; u.a.value = u.b.value = a.face === "awake" ? a.tex.blink : a.tex.rest; u.t.value = 1; }
      }
      a.turn.rotation.y = a.yaw; a.turn.rotation.x = a.nod;
      if (a.hang) a.hang.pose(a.neck.rotation.z, a.nod, a.yaw);   // her veil or her hair turns with her head
      // the paper figure leans a little toward the camera, like a cut-out turned to the audience
      if (!a.walk) a.fig.rotation.y = a.base + THREE.MathUtils.clamp(wrap(Math.atan2(camera.position.x - a.pos.x, camera.position.z - a.pos.z) - a.base) * 0.3, -0.15, 0.15);   // never so far that her shoulders reach the table   // a sculpture turned a little toward the visitor
      a.wine.pivot.position.y = a.lift * 0.09;
      a.wine.pivot.rotation.z = -side(k) * a.lift * 0.18;
      a.bubble.material.opacity = a.away ? 0 : a.say;
      if (a.due.length || a.fade < 1 || Math.abs(a.tilt - a.tiltTo) > 0.001 || Math.abs(a.yaw - a.yawTo) > 0.001 || Math.abs(a.nod - a.nodTo) > 0.001 || Math.abs(a.lift - a.liftTo) > 0.002) moving = true;
      if (!calm && a.obj.userData.tick) a.obj.userData.tick(time);
      a.motes.forEach(s => {
        if (calm) { s.material.opacity = 0; return; }
        const u = (time / 9 + s.userData.offset) % 1;   // both terms are positive, so 0 <= u < 1
        s.position.copy(a.curve.getPointAt(u));
        s.material.opacity = Math.min(1, u / 0.1, (1 - u) / 0.15) * (S.active && S.active !== k && S.active !== "table" ? 0.25 : 0.95);
      });
    });
    flames.forEach(f => {
      const n = calm ? 1 : 1 + Math.sin(time * 9 + f.seed) * 0.06 + Math.sin(time * 13.7 + f.seed * 2) * 0.05;
      f.f.scale.set(f.base.x * (2 - n), f.base.y * n, 1);
      f.halo.material.opacity = 0.38 + (n - 1) * 1.2;
    });
    screen.stars.uniforms.time.value = calm ? 0 : time;
    dustMat.uniforms.time.value = calm ? 0 : time;
    B.lift = damp(B.lift, B.liftTo, calm ? 40 : 7, dt);
    // the scroll rolls at an even pace (about 1.2 s end to end), eased at both ends by its own curve
    B.open = calm ? B.openTo : B.open + Math.sign(B.openTo - B.open) * Math.min(Math.abs(B.openTo - B.open), dt * 0.85);
    if (B.open !== B.shown) { B.set(B.open); B.shown = B.open; }
    B.group.position.y = B.lift * 0.02 * (1 - B.open);   // under the pointer the rolled scroll lifts a little
    // exploring, the sheet lying open on the table is the one the reader reads: the broadsheet is pinned onto it
    if (pinSheet(FREE() && S.beat === "edition" && B.open > 0.999)) moving = true;
    B.halo.material.opacity = B.lift * 0.5 * (1 - B.open);   // the glow says "choose me"; once open, the print must read
    if (Math.abs(B.lift - B.liftTo) > 0.002 || B.open !== B.openTo) moving = true;
    if (!calm) { furnished.tick(time); menu.tick(time); }
    if (menu.shelf.update(dt, calm)) moving = true;
    if (doors.update(dt, calm)) moving = true;
    hangings.forEach(m => { m.rotation.z = calm ? 0 : Math.sin(time * 0.4 + m.userData.seed) * 0.008; });
    if (composer) {
      const d = doorAt(), fade = WALK && d >= 0 ? THREE.MathUtils.clamp((S.p - d - 0.3) / 0.6, 0, 1) : 0;
      grade.uniforms.fade.value = fade * fade;
      grade.uniforms.time.value = calm ? 0 : time;
      if (bloom) bloom.strength = 0.22 + fade * 0.6;
      if (fade > 0) moving = true;
      composer.render(dt);
    } else renderer.render(scene, camera);
    if (!canvas.classList.contains("ready")) { canvas.classList.add("ready"); H.handOff(); }
    lively = moving || drag.on;
    // keep drawing while anything moves; candles, dust, and pages always move unless motion is reduced
    if (running() && (!calm || moving || drag.on || now < awakeUntil)) raf = requestAnimationFrame(frame);
  }
  if (WALK) {
    S.p = H.progress || 0;
    Object.assign(C, poseAt(S.p)); Object.assign(to, poseAt(S.p));
    // choosing a thing (or going back to the start) takes the camera to its view; closing a card keeps the reader's own
    H.onBeat = b => { if (FREE()) { if (!S.keep) unfree(); S.keep = false; } walkTo(b); };
    walkTo(H.beat || "arrive");
    H.onProgress = p => { S.p = p; wake(); };
  }
  // a new place without a page load: the camera walks from where it is, and the next agent turns to the visitor
  // an agent's page is her study (where the hall has studies): the camera walks there through her door
  const roomOf = p => (STUDY && p.startsWith("agent:") && A[p.slice(6)] ? p.slice(6) : null);
  H.goPlace = p => {
    endTrip();
    const [kind, n] = p.split(":");
    S.atShelf = kind === "shelf" || (kind === "wells" && atPress(C));   // a week chosen at the press opens there
    const keep = kind === "wells" && S.held === +n;   // the volume just taken out: it stays in hand, and nothing moves
    if (!keep) S.held = 0;
    PLACE = p; S.opening = 0; drag.yaw = 0; drag.pitch = 0; menu.shelf.reset(); B.openTo = 0; B.liftTo = 0;
    if (keep) menu.shelf.hold(+n); else if (S.atShelf) menu.shelf.open(+n || 0);
    C.yaw = wrap(C.yaw);   // after a visit to the menu's things, turn back the short way
    const k = p.startsWith("agent:") ? p.slice(6) : kind === "wells" && !S.atShelf ? "wells" : null;
    if (roomOf(p)) relax();   // she looks up as the reader comes in (the walk's last step)
    else if (k && A[k]) { S.pinned = true; focus(k); at(A[k], 700, () => { A[k].sayTo = 1; }); }
    else relax();
    routeTo(p);
    wake();
  };
  if (PLACE) {
    const [kind, n] = PLACE.split(":");
    S.atShelf = kind === "shelf";
    try {   // a week chosen at the press (the shelf in the hall, or the archive) opens there, with its volume out
      const last = JSON.parse(sessionStorage.getItem("femswarm-cam") || "null");
      if (kind === "wells" && last && Date.now() - last.t < 120000 && atPress(last)) S.atShelf = true;
      if (kind === "wells" && last && Date.now() - last.t < 120000 && last.held === +n) { S.atShelf = true; S.held = +n; }
    } catch (e) { /* private browsing */ }
    if (S.held) menu.shelf.hold(+n); else if (S.atShelf) menu.shelf.open(+n || 0);
    const room = roomOf(PLACE);
    if (room) { STUDY.dress(room, H.rooms[room]); placeHer(room, true); }
    const b = placePose();
    Object.assign(C, b); Object.assign(to, b); C.pitch = BASE.pitch + (b.t || 0);   // already looking the place's way
    if (b.yaw !== undefined) { C.yaw = b.yaw; drag.yaw = b.yaw; }
    const k = PLACE.startsWith("agent:") ? PLACE.slice(6) : kind === "wells" && !S.atShelf ? "wells" : null;
    if (room) { S.pinned = true; focus(room); }
    else if (k && A[k]) { S.pinned = true; focus(k); at(A[k], 900, () => { A[k].sayTo = 1; }); }
    else if (PLACE === "door") ORDER.forEach((o, i) => at(A[o], i * 40, () => { setFace(A[o], "listen"); A[o].yawTo = -0.1 * side(o); }));
    addEventListener("scroll", wake, { passive: true });
  }
  // one world across pages: the camera starts where the last page left it, and travels to this page's place, through
  // the doors when it must. From a study (a page loaded afresh), it starts outside the nearest door.
  try {
    const last = JSON.parse(sessionStorage.getItem("femswarm-cam") || "null");
    if (last && Date.now() - last.t < 120000 && !still()) {
      const yaw = last.yaw || 0, cam = { x: last.x + last.r * Math.sin(yaw), z: last.z + last.r * Math.cos(yaw) };
      if (zoneOf(cam) !== "room") {   // exactly as the last page left it, so its last frame and this page's first agree
        Object.assign(C, { x: last.x, y: last.y, z: last.z, r: last.r }, PLACE ? { yaw } : {});
        if (PLACE && last.pitch !== undefined) C.pitch = last.pitch;
        if (last.shift) C.shift = last.shift;
      }
      else if (!roomOf(PLACE)) {
        const dz = ORDER.map(k => DOOR_Z[k]).sort((a, b) => Math.abs(a - cam.z) - Math.abs(b - cam.z))[0];
        Object.assign(C, via(NAVE - 1.6, 1.45, dz, Math.PI / 2)); C.yaw = Math.PI / 2;
      }
      if (PLACE && !(zoneOf(cam) === "room" && roomOf(PLACE))) routeTo(PLACE);
    }
  } catch (e) { /* private browsing: start in place */ }
  // leaving: where the camera is, and the hall's last frame, which the next page shows while it lights its own hall
  // (html.carry, set by the page's head script), so the hall never goes away between pages (Dec 2026, Adriana: a
  // glitch every time a volume was taken out: the hall went, the page came up on plain stone, then the hall came back)
  const keepFrame = () => {
    if (!canvas.classList.contains("ready") || matchMedia("(prefers-reduced-motion: reduce)").matches || !canvas.clientWidth) return;
    if (composer) composer.render(0); else renderer.render(scene, camera);   // drawn and read in the same moment
    const w = Math.min(canvas.clientWidth, 1600), h = Math.round(w * canvas.clientHeight / canvas.clientWidth), c = document.createElement("canvas");
    c.width = w; c.height = h; c.getContext("2d").drawImage(canvas, 0, 0, w, h);
    sessionStorage.setItem("femswarm-frame", JSON.stringify({ t: Date.now(), w: canvas.clientWidth, h: canvas.clientHeight, src: c.toDataURL("image/jpeg", 0.74) }));
  };
  addEventListener("pagehide", () => {
    try { sessionStorage.setItem("femswarm-cam", JSON.stringify({ x: C.x, y: C.y, z: C.z, r: C.r, yaw: C.yaw, pitch: C.pitch, shift: C.shift || 0, held: S.held || 0, t: Date.now() })); } catch (e) { /* nothing to keep */ }
    try { keepFrame(); } catch (e) { /* too big to keep, or private browsing: the next page lights its hall on plain stone */ }
  });
  canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); clearInterval(S.chat); canvas.remove(); keys.remove(); document.documentElement.classList.remove("gl"); H.handBack(); });
  // before the first frame: merge the still things, and compile the shaders without freezing the page
  try {
    ORDER.forEach(k => { bakeLocal(A[k].fig, new Set([A[k].body, ...A[k].feet, ...(A[k].hang ? [A[k].hang.mesh] : [])])); bakeLocal(A[k].seat, new Set([A[k].chair, A[k].panel]));
      bakeLocal(A[k].obj, new Set(A[k].obj.userData.live)); });   // her desk object's still parts, merged among themselves
    bake(scene, [...pickables, ...ORDER.flatMap(k => [A[k].seat, A[k].wine.g, A[k].bubble, ...A[k].motes]), B.group, B.halo, ...hangings, ...menu.live, ...furnished.live, ...doors.live, ...(STUDY ? [STUDY.group] : [])]);
    if (STUDY) bakeLocal(STUDY.group.children[0], new Set());   // the study's own still parts, merged among themselves
  } catch (e) { console.warn("femswarm hall: not baked", e); }
  try {   // for the target the scene is really drawn into (the composer's, linear and not yet tone mapped), or the shaders would be compiled twice
    if (renderer.compileAsync) { renderer.setRenderTarget(composer ? composer.readBuffer : null); await renderer.compileAsync(scene, camera); }
  } catch (e) { /* compiled on the first frame instead */ }
  renderer.setRenderTarget(null);
  resize();
}

function bubbleTexture() {
  return canvasTexture(128, 74, (g, w) => {
    g.fillStyle = "#FBF8F3"; g.strokeStyle = "#B5A795"; g.lineWidth = 3;
    g.beginPath(); g.roundRect(4, 4, w - 8, 48, 14); g.moveTo(26, 50); g.lineTo(16, 70); g.lineTo(40, 51); g.fill(); g.stroke();
    g.fillStyle = "#8A7C6B";
    [44, 64, 84].forEach(x => { g.beginPath(); g.arc(x, 28, 5, 0, 6.29); g.fill(); });
  });
}
