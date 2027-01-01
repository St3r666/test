import * as THREE from 'three';
import { getTerrainHeight, WATER_LEVEL } from './Terrain';

export interface WaterSystem {
  lakeMesh: THREE.Mesh;
  waterfallMesh: THREE.Mesh;
  mistParticles: THREE.Points;
  uniforms: {
    uTime: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uSkyColor: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
  };
}

export function createWaterSystem(): WaterSystem {
  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(0.5, 0.6, -0.5).normalize() },
    uSkyColor: { value: new THREE.Color(0x88ccee) },
    uSunColor: { value: new THREE.Color(0xfff0c4) },
  };

  // High-detail Mirror Lake & Mountain Stream water plane covering lake + river gorge
  const lakeGeo = new THREE.PlaneGeometry(118, 118, 96, 96);
  lakeGeo.rotateX(-Math.PI / 2);
  lakeGeo.translate(38, WATER_LEVEL, 18);

  // Store exact water depth at every vertex for realistic crystal-turquoise shallows & shoreline foam!
  const pos = lakeGeo.attributes.position as THREE.BufferAttribute;
  const depthAttr = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const bed = getTerrainHeight(x, z);
    depthAttr[i] = Math.max(0, WATER_LEVEL - bed);
  }
  lakeGeo.setAttribute('aDepth', new THREE.BufferAttribute(depthAttr, 1));

  const lakeMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms,
    vertexShader: `
      attribute float aDepth;
      uniform float uTime;
      varying float vDepth;
      varying vec3 vWorldPos;

      void main() {
        vDepth = aDepth;
        vec3 p = position;
        // Subtle animated ripples on open water
        float w1 = sin(p.x * 0.42 + uTime * 1.6) * cos(p.z * 0.36 + uTime * 1.3) * 0.06;
        float w2 = sin((p.x - p.z) * 0.78 - uTime * 2.1) * 0.035;
        p.y += (w1 + w2) * smoothstep(0.0, 0.8, aDepth);

        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform vec3 uSkyColor;
      uniform vec3 uSunColor;
      varying float vDepth;
      varying vec3 vWorldPos;

      float wHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float wNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(wHash(i), wHash(i + vec2(1.0, 0.0)), u.x),
          mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        if (vDepth <= 0.01) discard;

        vec2 uv1 = vWorldPos.xz * 0.24 + vec2(uTime * 0.16, uTime * 0.11);
        vec2 uv2 = vWorldPos.xz * 0.44 - vec2(uTime * 0.12, uTime * 0.19);
        float n1 = wNoise(uv1);
        float n2 = wNoise(uv2);
        float wave = (n1 + n2) * 0.5;

        // Perturbed specular ripple normal
        vec3 N = normalize(vec3((n1 - 0.5) * 0.32, 1.0, (n2 - 0.5) * 0.32));
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);

        // Fresnel sky mirror reflection
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.6);

        // Turquoise crystal shallows fading to rich alpine sapphire
        vec3 shallowCol = vec3(0.16, 0.68, 0.72);
        vec3 deepCol    = vec3(0.05, 0.24, 0.42);
        vec3 waterCol = mix(shallowCol, deepCol, smoothstep(0.25, 3.6, vDepth));

        // Stylized shimmering caustic bands in shallow water
        float caustic = smoothstep(0.58, 0.78, wave) * (1.0 - smoothstep(0.2, 2.8, vDepth));
        waterCol += vec3(0.22, 0.45, 0.48) * caustic * 0.6;

        // Blend sky reflection
        waterCol = mix(waterCol, uSkyColor * 0.92, clamp(fresnel * 0.85 + 0.12, 0.0, 0.88));

        // Crisp sparkling sun glitter path
        vec3 H = normalize(L + V);
        float spec = pow(max(dot(N, H), 0.0), 160.0) * 2.2 + pow(max(dot(N, H), 0.0), 28.0) * 0.28;
        waterCol += uSunColor * spec * max(0.0, uSunDir.y * 1.4);

        // Animated lacy shoreline foam hugging the banks!
        float foamWave = sin(vDepth * 14.0 - uTime * 3.2 + wave * 6.0) * 0.5 + 0.5;
        float shoreFoam = (1.0 - smoothstep(0.04, 0.62, vDepth)) * (0.45 + 0.55 * foamWave);
        waterCol = mix(waterCol, vec3(0.94, 0.98, 1.0), clamp(shoreFoam * 0.85, 0.0, 1.0));

        float alpha = clamp(smoothstep(0.01, 0.35, vDepth) * 0.88 + shoreFoam * 0.4 + fresnel * 0.2, 0.0, 0.96);
        gl_FragColor = vec4(waterCol, alpha);
      }
    `,
  });

  const lakeMesh = new THREE.Mesh(lakeGeo, lakeMat);
  lakeMesh.name = 'MirrorLakeWater';

  // Cascading Dramatic Cliff Waterfall arching organically out of the rocky crag right into Mirror Lake!
  const wfGeo = new THREE.PlaneGeometry(7.2, 23.0, 18, 32);
  const wfPos = wfGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < wfPos.count; i++) {
    const x = wfPos.getX(i);
    const y = wfPos.getY(i); // -11.5 to +11.5
    const t = (11.5 - y) / 23.0; // 0 top lip -> 1 splash into lake
    // Parabolic ballistic water trajectory arching out from cliff lip down into Mirror Lake
    const forwardZ = Math.pow(t, 0.72) * 8.6;
    const widenX = x * (0.68 + 0.58 * t);
    wfPos.setX(i, widenX);
    wfPos.setZ(i, forwardZ);
  }
  wfGeo.computeVertexNormals();

  const wfMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uSunColor;
      varying vec2 vUv;

      float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n2(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p); vec2 u = f*f*(3.0-2.0*f);
        return mix(mix(h2(i), h2(i+vec2(1,0)), u.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), u.x), u.y);
      }

      void main() {
        vec2 uv = vUv;
        float flow1 = n2(vec2(uv.x * 8.0, uv.y * 5.0 + uTime * 3.1));
        float flow2 = n2(vec2(uv.x * 16.0 + 3.0, uv.y * 9.5 + uTime * 4.6));
        float streak = flow1 * 0.58 + flow2 * 0.42;

        float edgeFade = smoothstep(0.0, 0.22, uv.x) * smoothstep(1.0, 0.78, uv.x);
        float topLip = smoothstep(1.0, 0.84, uv.y);
        float splashFoam = smoothstep(0.32, 0.0, uv.y);

        vec3 baseWater = mix(vec3(0.28, 0.72, 0.86), vec3(0.95, 0.99, 1.0), smoothstep(0.36, 0.74, streak) + splashFoam * 0.72);
        baseWater *= mix(vec3(0.86, 0.93, 1.0), uSunColor, 0.28);

        float alpha = edgeFade * (0.45 + 0.48 * streak + splashFoam * 0.4) * (0.45 + 0.55 * topLip);
        gl_FragColor = vec4(baseWater, clamp(alpha, 0.0, 0.94));
      }
    `,
  });

  const waterfallMesh = new THREE.Mesh(wfGeo, wfMat);
  waterfallMesh.position.set(60.5, 14.8, -14.2);
  waterfallMesh.rotation.y = -0.62;
  waterfallMesh.name = 'CliffWaterfall';

  // Rising misty waterfall spray cloud right where the waterfall crashes into Mirror Lake!
  const mCount = 140;
  const mPos = new Float32Array(mCount * 3);
  const mPhase = new Float32Array(mCount);
  for (let i = 0; i < mCount; i++) {
    mPos[i * 3] = 55.2 + (Math.random() - 0.5) * 10.5;
    mPos[i * 3 + 1] = WATER_LEVEL + Math.random() * 5.8;
    mPos[i * 3 + 2] = -7.2 + (Math.random() - 0.5) * 10.5;
    mPhase[i] = Math.random() * Math.PI * 2;
  }
  const mGeo = new THREE.BufferGeometry();
  mGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
  mGeo.setAttribute('aPhase', new THREE.BufferAttribute(mPhase, 1));
  const mMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: uniforms.uTime },
    vertexShader: `
      attribute float aPhase;
      uniform float uTime;
      varying float vAlpha;
      void main() {
        vec3 p = position;
        float cycle = mod(uTime * 0.85 + aPhase, 3.0) / 3.0;
        p.y = ${WATER_LEVEL.toFixed(1)} + cycle * 6.8;
        p.x += sin(uTime + aPhase) * 1.4 * cycle;
        p.z += cos(uTime * 0.9 + aPhase) * 1.4 * cycle;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp((24.0 + cycle * 32.0) * (90.0 / max(10.0, -mv.z)), 8.0, 64.0);
        vAlpha = sin(cycle * 3.14159) * 0.38;
      }
    `,
    fragmentShader: `
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float s = pow(1.0 - d * 2.0, 1.8);
        gl_FragColor = vec4(0.92, 0.97, 1.0, s * vAlpha);
      }
    `,
  });
  const mistParticles = new THREE.Points(mGeo, mMat);

  return { lakeMesh, waterfallMesh, mistParticles, uniforms };
}
