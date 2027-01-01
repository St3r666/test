import * as THREE from 'three';

export const WORLD_SIZE = 340;
export const WATER_LEVEL = 4.6;

// Deterministic 2D value/gradient noise for fast, consistent terrain height queries
function hash2(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

export function noise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm2D(x: number, z: number, octaves = 4): number {
  let v = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    v += amp * (noise2D(x * freq, z * freq) * 2 - 1);
    freq *= 2.04;
    amp *= 0.5;
  }
  return v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function gaussian(dx: number, dz: number, radius: number): number {
  const d2 = dx * dx + dz * dz;
  return Math.exp(-d2 / (2 * radius * radius));
}

// Footpath control waypoints winding across the Plateau
const ROAD_POINTS: Array<[number, number]> = [
  [0, 86],    // Resurrection Overlook
  [-8, 66],   // Winding down the cliff slope
  [-14, 44],  // Valley approach
  [-10, 26],  // Temple of Time steps
  [6, 30],    // Toward Stone Bridge
  [22, 34],   // Arched Stone Bridge
  [44, 44],   // Lakeside meadow trail
  [66, 46],   // Ascending to Blossom Grove
  [80, 44],   // Blossom Spirit Grove
];

function distToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax;
  const vz = bz - az;
  const wx = px - ax;
  const wz = pz - az;
  const len2 = vx * vx + vz * vz;
  const t = len2 > 0 ? Math.max(0, Math.min(1, (wx * vx + wz * vz) / len2)) : 0;
  const cx = ax + t * vx;
  const cz = az + t * vz;
  return Math.hypot(px - cx, pz - cz);
}

export function getPathMask(x: number, z: number): number {
  let minD = 999;
  for (let i = 0; i < ROAD_POINTS.length - 1; i++) {
    const [ax, az] = ROAD_POINTS[i];
    const [bx, bz] = ROAD_POINTS[i + 1];
    const d = distToSegment(x, z, ax, az, bx, bz);
    if (d < minD) minD = d;
  }
  // Organic edge wobble
  const wobble = (noise2D(x * 0.18, z * 0.18) - 0.5) * 1.1;
  return 1 - smoothstep(1.9, 4.2, minD + wobble);
}

export function getLakeDepthFactor(x: number, z: number): number {
  // Mirror Lake main basin around (44, 12) + narrow scenic stream passing cleanly under the Stone Bridge at (22, 34)
  const mainLake = gaussian(x - 45, z - 10, 21.0);
  const northCove = gaussian(x - 53, z - (-4), 11.5) * 0.85;
  // Stream channel passing directly under bridge center (22, 34) perpendicular to bridge axis (-0.34 rad)
  const streamChannel = gaussian(x - 24, z - 31, 6.2) * 0.72 + gaussian(x - 20, z - 38, 5.5) * 0.65;
  // Raise the two bridge abutments cleanly above water level so the bridge connects shore-to-shore!
  const leftBank = gaussian(x - 12.5, z - 31, 5.2);
  const rightBank = gaussian(x - 31.5, z - 37.5, 5.4);
  return Math.max(0, Math.min(1.0, mainLake + northCove + streamChannel - (leftBank + rightBank) * 0.85));
}

export function getTerrainHeight(x: number, z: number): number {
  // Gentle rolling emerald Hyrule valley base
  const macro = fbm2D(x * 0.0085 + 3.1, z * 0.0085 - 1.7, 4) * 9.5;
  const detail = fbm2D(x * 0.032 - 5.2, z * 0.032 + 2.4, 3) * 1.7;
  let h = 9.5 + macro + detail;

  // 1. Resurrection Overlook (dramatic southern starting promontory facing the whole valley!)
  const overlook = gaussian(x - 0, z - 90, 22);
  h += overlook * 14.5;
  // Flatten the spawn overlook summit cleanly around (0, 88)
  const spawnFlat = smoothstep(16, 6, Math.hypot(x - 0, z - 88));
  h = h * (1 - spawnFlat) + 22.8 * spawnFlat;

  // 2. Temple of Time Sacred Plateau around (-10, 10) — flat majestic stone sanctuary terrace
  const templeMound = gaussian(x - (-10), z - 10, 26);
  h += templeMound * 3.8;
  const templeFlat = smoothstep(23, 14, Math.hypot(x - (-10), z - 10));
  h = h * (1 - templeFlat) + 11.4 * templeFlat;

  // 3. Sheikah Tower Western Ridge around (-68, -14)
  const towerHill = gaussian(x - (-68), z - (-14), 24);
  h += towerHill * 11.5;
  const towerFlat = smoothstep(12, 6, Math.hypot(x - (-68), z - (-14)));
  h = h * (1 - towerFlat) + 19.2 * towerFlat;

  // 4. Mirror Lake & Mountain Stream Basin (carved smoothly below WATER_LEVEL = 4.6)
  const lake = getLakeDepthFactor(x, z);
  if (lake > 0.02) {
    const carve = smoothstep(0.05, 0.65, lake);
    const bed = 0.6 + noise2D(x * 0.08, z * 0.08) * 1.1;
    h = h * (1 - carve) + bed * carve;
  }

  // 5. Northeastern Waterfall Crag cliff behind Mirror Lake plunging right into the north cove!
  const waterfallCrag = gaussian(x - 66, z - (-19), 18);
  h += waterfallCrag * 28.5;
  // Carve a crisp rocky waterfall alcove lip at (58, -11)
  const alcove = gaussian(x - 56, z - (-8), 5.8);
  h -= alcove * 3.8;

  // 6. Blossom Spirit Grove serene eastern hill around (82, 46)
  const blossomHill = gaussian(x - 82, z - 46, 22);
  h += blossomHill * 9.5;
  const blossomFlat = smoothstep(14, 7, Math.hypot(x - 82, z - 46));
  h = h * (1 - blossomFlat) + 17.5 * blossomFlat;

  // 7. Northern Highland Shrine overlook around (18, -68)
  const northShrineHill = gaussian(x - 18, z - (-68), 22);
  h += northShrineHill * 11.0;
  const northFlat = smoothstep(11, 5.5, Math.hypot(x - 18, z - (-68)));
  h = h * (1 - northFlat) + 19.0 * northFlat;

  // 8. Dramatic Alpine Mountain Perimeter Ring so the valley feels nestled inside vast Hyrule peaks
  const dist = Math.hypot(x, z);
  if (dist > 118) {
    const edgeT = smoothstep(118, 172, dist);
    const ridgeNoise = 0.55 + 0.45 * Math.abs(fbm2D(x * 0.018 + 7.4, z * 0.018 - 4.1, 4));
    // Higher snow-capped northern peaks!
    const northBoost = z < 0 ? 1.0 + smoothstep(0, -140, z) * 0.65 : 1.0;
    h += edgeT * edgeT * 46.0 * ridgeNoise * northBoost;
  }

  return h;
}

export function getTerrainNormal(x: number, z: number, eps = 0.65): THREE.Vector3 {
  const hL = getTerrainHeight(x - eps, z);
  const hR = getTerrainHeight(x + eps, z);
  const hD = getTerrainHeight(x, z - eps);
  const hU = getTerrainHeight(x, z + eps);
  return new THREE.Vector3(hL - hR, 2 * eps, hD - hU).normalize();
}

export interface TerrainBundle {
  mesh: THREE.Mesh;
  distantRing: THREE.Mesh;
  uniforms: {
    uTime: { value: number };
    uSunDir: { value: THREE.Vector3 };
  };
}

export function createTerrain(): TerrainBundle {
  const segs = 220;
  const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const pathAttr = new Float32Array(pos.count);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getTerrainHeight(x, z);
    pos.setY(i, y);

    const pathM = getPathMask(x, z);
    pathAttr[i] = pathM;

    // Pre-compute rich painterly base vertex tint (enhanced further in fragment shader)
    const n1 = noise2D(x * 0.045, z * 0.045);
    const n2 = noise2D(x * 0.14 + 12.0, z * 0.14 - 8.0);
    // Warm sunlit chartreuse-emerald meadow variation
    const r = 0.25 + 0.14 * n1 + 0.05 * n2;
    const g = 0.48 + 0.16 * n1 - 0.04 * n2;
    const b = 0.16 + 0.05 * n2;
    colors[i * 3] = r;
    colors[i * 3 + 1] = g;
    colors[i * 3 + 2] = b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aPath', new THREE.BufferAttribute(pathAttr, 1));
  geo.computeVertexNormals();

  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.5, 0.7, 0.4).normalize() },
  };

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uSunDir = uniforms.uSunDir;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aPath;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying float vPath;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vPath = aPath;
        vec4 wp = modelMatrix * vec4(transformed, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform vec3 uSunDir;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        varying float vPath;

        float tHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float tNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(tHash(i), tHash(i + vec2(1.0, 0.0)), u.x),
            mix(tHash(i + vec2(0.0, 1.0)), tHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        float tFbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            v += a * tNoise(p);
            p = p * 2.03 + vec2(13.7, -9.2);
            a *= 0.5;
          }
          return v;
        }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 wp2 = vWorldPos.xz;
        float nMacro = tFbm(wp2 * 0.035);
        float nMicro = tFbm(wp2 * 0.28);
        float nFine  = tNoise(wp2 * 1.4);

        // Rich BotW sunlit emerald + golden meadow hues
        vec3 grassLush   = vec3(0.20, 0.45, 0.14);
        vec3 grassSun    = vec3(0.42, 0.58, 0.17);
        vec3 grassDeep   = vec3(0.11, 0.29, 0.11);
        vec3 col = mix(grassDeep, grassLush, smoothstep(0.22, 0.68, nMacro));
        col = mix(col, grassSun, smoothstep(0.48, 0.85, nMacro * 0.7 + nMicro * 0.3));
        col *= (0.88 + 0.24 * nFine);

        // Warm ochre cobblestone & trodden dirt footpath
        vec3 dirtPath = mix(vec3(0.56, 0.46, 0.31), vec3(0.44, 0.36, 0.24), nMicro);
        float pathBlend = clamp(vPath * (0.78 + 0.35 * nMicro), 0.0, 1.0);
        col = mix(col, dirtPath, pathBlend);

        // Sandy pebbly shoreline & riverbed near Mirror Lake
        float shore = 1.0 - smoothstep(4.2, 6.2, vWorldPos.y);
        vec3 sandCol = mix(vec3(0.54, 0.49, 0.36), vec3(0.30, 0.33, 0.28), nMicro);
        col = mix(col, sandCol, shore * 0.88);

        // Wet darkened lakebed below water line
        float wet = 1.0 - smoothstep(3.9, 4.9, vWorldPos.y);
        col *= mix(1.0, 0.58, wet);

        // Realistic weathered alpine limestone & granite cliff rock on steep slopes (organic crags, no zebra banding)
        float slope = 1.0 - clamp(vWorldNormal.y, 0.0, 1.0);
        float crag1 = tFbm(vec2(wp2.x * 0.065 + vWorldPos.y * 0.08, wp2.y * 0.065 - vWorldPos.y * 0.05));
        float crag2 = tFbm(wp2 * 0.19 + vec2(vWorldPos.y * 0.11));
        vec3 rockLight = vec3(0.47, 0.45, 0.42);
        vec3 rockDark  = vec3(0.23, 0.24, 0.26);
        vec3 rockCol = mix(rockDark, rockLight, smoothstep(0.22, 0.78, crag1 * 0.65 + crag2 * 0.35));
        float rockMask = smoothstep(0.18, 0.44, slope + (nMicro - 0.5) * 0.14);
        col = mix(col, rockCol, rockMask);

        // High altitude alpine snow caps on distant mountain summits
        float snowMask = smoothstep(32.0, 46.0, vWorldPos.y + nMacro * 6.0) * smoothstep(0.52, 0.25, slope);
        col = mix(col, vec3(0.88, 0.91, 0.95), snowMask);

        // Iconic BotW drifting cloud shadows gliding slowly across the valley!
        vec2 cloudUv = wp2 * 0.0085 + vec2(uTime * 0.014, uTime * 0.006);
        float cloudN = tFbm(cloudUv);
        float cloudShadow = mix(1.0, 0.76, smoothstep(0.46, 0.72, cloudN));
        col *= cloudShadow;

        diffuseColor.rgb = col;`
      );
  };

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.name = 'HyruleTerrain';

  // Distant painterly Alpine Mountain Range (sculpted jagged peaks — zero concentric ring banding!)
  const ringGeo = new THREE.RingGeometry(155, 470, 160, 28);
  ringGeo.rotateX(-Math.PI / 2);
  const rPos = ringGeo.attributes.position as THREE.BufferAttribute;
  const rCol = new Float32Array(rPos.count * 3);
  for (let i = 0; i < rPos.count; i++) {
    const x = rPos.getX(i);
    const z = rPos.getZ(i);
    const d = Math.hypot(x, z);
    const ang = Math.atan2(z, x);
    // Smooth radial bell curve peaking around d = 290m so no step edges appear
    const u = Math.max(0, Math.min(1, (d - 155) / 315));
    const envelope = Math.sin(u * Math.PI);
    // Multi-octave ridged alpine noise (abs-inverted fBM creates sharp natural mountain crags!)
    const r1 = 1.0 - Math.abs(fbm2D(x * 0.0065 + 2.1, z * 0.0065 - 1.3, 4));
    const r2 = 1.0 - Math.abs(fbm2D(x * 0.015 - 5.7, z * 0.015 + 3.4, 3));
    const ridge = Math.pow(r1, 1.8) * 95 + Math.pow(r2, 2.0) * 34;
    // Iconic distant Volcanic Peak silhouette in the northeast
    const volcano = Math.exp(-Math.pow((ang - (-0.68)) / 0.18, 2)) * 72 * envelope;
    const h = 10 + envelope * (14 + ridge) + volcano;
    rPos.setY(i, h);

    // Painterly atmospheric slate-blue lower slopes transitioning cleanly to sunlit alpine snowcaps
    const snow = smoothstep(66, 98, h + (r2 - 0.5) * 14);
    const rockTone = 0.78 + 0.34 * r2;
    rCol[i * 3] = (0.24 * rockTone) * (1 - snow) + 0.90 * snow;
    rCol[i * 3 + 1] = (0.31 * rockTone) * (1 - snow) + 0.92 * snow;
    rCol[i * 3 + 2] = (0.39 * rockTone) * (1 - snow) + 0.96 * snow;
  }
  ringGeo.setAttribute('color', new THREE.BufferAttribute(rCol, 3));
  ringGeo.computeVertexNormals();
  const distantRing = new THREE.Mesh(
    ringGeo,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.96,
      metalness: 0.0,
      flatShading: false,
    })
  );
  distantRing.name = 'DistantAlpineHorizon';

  return { mesh, distantRing, uniforms };
}

export function renderTerrainMapImage(size = 512): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const wx = ((px / size) - 0.5) * WORLD_SIZE;
      const wz = ((py / size) - 0.5) * WORLD_SIZE;
      const h = getTerrainHeight(wx, wz);
      const n = getTerrainNormal(wx, wz, 1.4);
      const shade = Math.max(0.45, Math.min(1.22, n.x * 0.45 + n.y * 0.72 - n.z * 0.35));
      const pathM = getPathMask(wx, wz);

      let r = 52;
      let g = 96;
      let b = 54;

      if (h < WATER_LEVEL) {
        const depth = Math.min(1, (WATER_LEVEL - h) / 4.2);
        r = 34 * (1 - depth) + 18 * depth;
        g = 128 * (1 - depth) + 74 * depth;
        b = 158 * (1 - depth) + 122 * depth;
      } else {
        const elev = Math.min(1, (h - WATER_LEVEL) / 36);
        r = (52 + elev * 58) * shade;
        g = (104 + elev * 44) * shade;
        b = (56 + elev * 38) * shade;

        // Topographical contour lines every 4m (authentic Sheikah Slate look!)
        const contour = Math.abs((h % 4.0) - 2.0);
        if (contour > 1.84) {
          r *= 0.84;
          g *= 0.88;
          b *= 0.86;
        }
        if (pathM > 0.35) {
          r = r * (1 - pathM) + 184 * pathM;
          g = g * (1 - pathM) + 158 * pathM;
          b = b * (1 - pathM) + 104 * pathM;
        }
        if (h > 36) {
          const s = Math.min(1, (h - 36) / 14);
          r = r * (1 - s) + 215 * s;
          g = g * (1 - s) + 224 * s;
          b = b * (1 - s) + 235 * s;
        }
      }

      const idx = (py * size + px) * 4;
      data[idx] = Math.max(0, Math.min(255, r));
      data[idx + 1] = Math.max(0, Math.min(255, g));
      data[idx + 2] = Math.max(0, Math.min(255, b));
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}
