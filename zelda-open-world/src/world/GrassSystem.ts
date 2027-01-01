import * as THREE from 'three';
import { getTerrainHeight, getTerrainNormal, getPathMask, WATER_LEVEL, WORLD_SIZE } from './Terrain';

export interface GrassSystem {
  mesh: THREE.InstancedMesh;
  uniforms: {
    uTime: { value: number };
    uPlayerPos: { value: THREE.Vector3 };
    uSunDir: { value: THREE.Vector3 };
    uFogColor: { value: THREE.Color };
  };
}

export function createGrassSystem(bladeCount = 58000): GrassSystem {
  // Single graceful arched 3-segment grass tuft geometry (2 crossed blades per instance for lush volume!)
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const addBlade = (rotY: number, offsetX: number, offsetZ: number, heightScale: number) => {
    const baseIdx = positions.length / 3;
    const c = Math.cos(rotY);
    const s = Math.sin(rotY);
    const segs = 3;
    const halfW = 0.068;
    const h = 0.88 * heightScale;

    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const w = halfW * (1 - t * 0.88);
      const y = t * h;
      const bend = t * t * 0.24;

      const lx = -w;
      const rx = w;
      const bz = bend;

      const p1x = lx * c - bz * s + offsetX;
      const p1z = lx * s + bz * c + offsetZ;
      const p2x = rx * c - bz * s + offsetX;
      const p2z = rx * s + bz * c + offsetZ;

      positions.push(p1x, y, p1z, p2x, y, p2z);
      uvs.push(0, t, 1, t);
    }
    for (let i = 0; i < segs; i++) {
      const r0 = baseIdx + i * 2;
      const r1 = r0 + 2;
      indices.push(r0, r0 + 1, r1, r0 + 1, r1 + 1, r1);
    }
  };

  addBlade(0.0, -0.05, 0.0, 1.0);
  addBlade(1.18, 0.06, 0.04, 0.84);
  addBlade(2.35, -0.02, -0.06, 0.72);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const uniforms = {
    uTime: { value: 0 },
    uPlayerPos: { value: new THREE.Vector3(0, 22, 88) },
    uSunDir: { value: new THREE.Vector3(0.5, 0.7, -0.5).normalize() },
    uFogColor: { value: new THREE.Color(0x98c4d8) },
  };

  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms,
    vertexShader: `
      uniform float uTime;
      uniform vec3 uPlayerPos;
      varying float vH;
      varying vec3 vWorldPos;
      varying float vSeed;

      void main() {
        vH = uv.y;
        vec4 worldBase = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        vSeed = fract(sin(dot(worldBase.xz, vec2(12.9898, 78.233))) * 43758.5453);

        vec3 local = position;
        vec4 worldPos = instanceMatrix * vec4(local, 1.0);

        // Rolling Breath-of-the-Wild diagonal wind waves sweeping across the meadow
        float gust = sin(worldBase.x * 0.095 + worldBase.z * 0.065 + uTime * 2.15) * 0.55
                   + sin(worldBase.x * 0.24 - worldBase.z * 0.19 + uTime * 3.4 + vSeed * 6.28) * 0.25;
        float sway = (vH * vH) * (0.28 + 0.34 * gust);
        worldPos.x += sway;
        worldPos.z += sway * 0.52;
        worldPos.y -= abs(sway) * 0.14 * vH;

        // Interactive parting around the Hero's feet!
        vec2 toBlade = worldBase.xz - uPlayerPos.xz;
        float dPlayer = length(toBlade);
        float push = smoothstep(2.1, 0.25, dPlayer) * vH;
        if (dPlayer > 0.001 && push > 0.001) {
          vec2 dir = toBlade / dPlayer;
          worldPos.xz += dir * push * 0.65;
          worldPos.y -= push * 0.22;
        }

        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uFogColor;
      varying float vH;
      varying vec3 vWorldPos;
      varying float vSeed;

      float gHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float gNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(gHash(i), gHash(i + vec2(1.0, 0.0)), u.x),
          mix(gHash(i + vec2(0.0, 1.0)), gHash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        float dist = length(cameraPosition - vWorldPos);
        if (dist > 118.0) discard;

        // Lush BotW emerald -> warm sunlit olive-gold gradient (rich natural chroma, never frosty!)
        vec3 rootCol = vec3(0.06, 0.19, 0.06);
        vec3 midCol  = mix(vec3(0.15, 0.40, 0.11), vec3(0.24, 0.47, 0.12), vSeed);
        vec3 tipCol  = mix(vec3(0.38, 0.59, 0.15), vec3(0.54, 0.66, 0.19), vSeed);

        vec3 col = mix(rootCol, midCol, smoothstep(0.0, 0.45, vH));
        col = mix(col, tipCol, smoothstep(0.45, 1.0, vH));

        // Occasional delicate meadow golden buttercup tips
        if (vSeed > 0.972 && vH > 0.80) {
          col = mix(col, vec3(0.95, 0.86, 0.36), 0.72);
        }

        // Sun illumination matching day/night cycle
        float sunElev = clamp(uSunDir.y * 1.45 + 0.38, 0.18, 1.08);
        col *= sunElev;

        // Matching drifting cloud shadow waves
        float cShadow = mix(1.0, 0.74, smoothstep(0.45, 0.72, gNoise(vWorldPos.xz * 0.012 + vec2(uTime * 0.014, uTime * 0.006))));
        col *= cShadow;

        // Smooth atmospheric horizon blend only far away (> 70m) so mid-distance meadows stay lush emerald
        float fogT = smoothstep(72.0, 118.0, dist);
        col = mix(col, uFogColor, fogT * 0.42);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  // Deterministic placement across lush playable meadows (radius ~122m)
  const dummy = new THREE.Object3D();
  const matrices: THREE.Matrix4[] = [];
  let rngState = 133791;
  const rand = () => {
    rngState = (rngState * 1664525 + 1013904223) >>> 0;
    return rngState / 4294967296;
  };

  let attempts = 0;
  const maxAttempts = bladeCount * 3;
  const spread = WORLD_SIZE * 0.36;

  while (matrices.length < bladeCount && attempts < maxAttempts) {
    attempts++;
    // Bias slightly denser around central valley, Temple, Overlook, and Lake banks
    const rx = (rand() - 0.5) * 2 * spread;
    const rz = (rand() - 0.5) * 2 * spread;
    if (Math.hypot(rx, rz) > 125) continue;

    // Keep Temple of Time interior stone nave free of tall grass
    if (Math.abs(rx - (-10)) < 8.6 && Math.abs(rz - 10) < 13.0) continue;

    const y = getTerrainHeight(rx, rz);
    if (y < WATER_LEVEL + 0.55 || y > 31.0) continue;

    const n = getTerrainNormal(rx, rz, 0.8);
    if (n.y < 0.80) continue; // No grass on sheer rocky cliffs

    const pathM = getPathMask(rx, rz);
    if (pathM > 0.32 && rand() > 0.12) continue;

    dummy.position.set(rx, y - 0.06, rz);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    const s = 0.65 + rand() * 0.85;
    dummy.scale.set(s, s * (0.85 + rand() * 0.5), s);
    dummy.updateMatrix();
    matrices.push(dummy.matrix.clone());
  }

  const mesh = new THREE.InstancedMesh(geo, mat, matrices.length);
  for (let i = 0; i < matrices.length; i++) {
    mesh.setMatrixAt(i, matrices[i]);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;
  mesh.name = 'MeadowGrassField';

  return { mesh, uniforms };
}
