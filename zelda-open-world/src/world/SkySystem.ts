import * as THREE from 'three';

export class SkySystem {
  public readonly sunLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly ambientLight: THREE.AmbientLight;
  public readonly skyMesh: THREE.Mesh;
  public readonly sunDir = new THREE.Vector3();
  public readonly particles: THREE.Points;
  public readonly blossomPetals: THREE.Points;

  private readonly skyUniforms: {
    uSunDir: { value: THREE.Vector3 };
    uTime: { value: number };
    uZenithColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uNightFactor: { value: number };
  };

  private readonly particleUniforms: {
    uTime: { value: number };
    uColor: { value: THREE.Color };
    uSize: { value: number };
  };

  private readonly fog: THREE.FogExp2;

  constructor(scene: THREE.Scene) {
    // Atmospheric aerial perspective fog (matched live to horizon color!)
    this.fog = new THREE.FogExp2(0x9ec8dc, 0.0024);
    scene.fog = this.fog;

    // Key Sun / Moon Directional Light with soft shadows
    this.sunLight = new THREE.DirectionalLight(0xfff1d2, 2.75);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 230;
    const d = 68;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.00045;
    this.sunLight.shadow.normalBias = 0.03;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight(0x8fd0ff, 0x3b582c, 0.95);
    scene.add(this.hemiLight);

    this.ambientLight = new THREE.AmbientLight(0xd9e8ff, 0.24);
    scene.add(this.ambientLight);

    // Custom Atmospheric Rayleigh + Mie + Volumetric Painterly Clouds Sky Dome
    this.skyUniforms = {
      uSunDir: { value: new THREE.Vector3(0.5, 0.55, -0.6).normalize() },
      uTime: { value: 0 },
      uZenithColor: { value: new THREE.Color(0x2d77c8) },
      uHorizonColor: { value: new THREE.Color(0xbce0f0) },
      uSunColor: { value: new THREE.Color(0xfff0c2) },
      uNightFactor: { value: 0 },
    };

    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: this.skyUniforms,
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uSunDir;
        uniform float uTime;
        uniform vec3 uZenithColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunColor;
        uniform float uNightFactor;
        varying vec3 vDir;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 5; i++) {
            v += a * noise(p);
            p = p * 2.06 + vec2(7.3, -4.1);
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vDir);
          float h = clamp(dir.y, 0.0, 1.0);

          // Rayleigh vertical atmospheric gradient
          vec3 sky = mix(uHorizonColor, uZenithColor, pow(h, 0.52));

          // Mie forward scattering & radiant sun halo
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          float mieGlow = pow(sunDot, 7.0) * 0.42 + pow(sunDot, 48.0) * 0.65;
          float sunDisc = smoothstep(0.9986, 0.9995, sunDot);
          sky += uSunColor * mieGlow * (1.0 - uNightFactor * 0.85);
          sky += uSunColor * sunDisc * 3.2 * (1.0 - uNightFactor * 0.7);

          // Twinkling night starfield + crescent moon glow
          if (uNightFactor > 0.05 && dir.y > 0.04) {
            vec2 starUv = floor(dir.xz / max(0.15, dir.y) * 140.0);
            float starVal = hash(starUv);
            if (starVal > 0.993) {
              float twinkle = 0.65 + 0.35 * sin(uTime * 2.5 + starVal * 600.0);
              sky += vec3(0.85, 0.93, 1.0) * twinkle * uNightFactor * smoothstep(0.04, 0.28, dir.y);
            }
          }

          // Painterly sunlit cumulus clouds projected onto upper sky dome
          if (dir.y > 0.03) {
            vec2 cloudUv = dir.xz / (dir.y + 0.16) * 1.45;
            cloudUv += vec2(uTime * 0.012, uTime * 0.005);
            float c1 = fbm(cloudUv);
            float c2 = fbm(cloudUv * 2.1 - vec2(uTime * 0.008, 0.0));
            float density = smoothstep(0.47, 0.76, c1 * 0.72 + c2 * 0.34);
            density *= smoothstep(0.03, 0.24, dir.y);

            vec3 cloudLit = mix(vec3(1.0, 0.98, 0.93), uSunColor * 1.15, 0.35 + pow(sunDot, 4.0) * 0.5);
            vec3 cloudShadow = mix(uHorizonColor * 0.75, uZenithColor * 0.7, 0.45);
            vec3 cloudCol = mix(cloudShadow, cloudLit, smoothstep(0.38, 0.80, c2 + pow(sunDot, 3.0) * 0.3));
            cloudCol *= mix(1.0, 0.25, uNightFactor);

            sky = mix(sky, cloudCol, density * 0.86);
          }

          // Soft atmospheric horizon mist veil
          float horizonMist = pow(1.0 - h, 6.0);
          sky = mix(sky, uHorizonColor, horizonMist * 0.55);

          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    });

    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(540, 36, 24), skyMat);
    this.skyMesh.frustumCulled = false;
    scene.add(this.skyMesh);

    // Floating ambient sunlit pollen / nighttime fireflies across the valley
    const pCount = 520;
    const pPos = new Float32Array(pCount * 3);
    const pPhase = new Float32Array(pCount);
    for (let i = 0; i < pCount; i++) {
      pPos[i * 3] = (Math.random() - 0.5) * 200;
      pPos[i * 3 + 1] = 6 + Math.random() * 26;
      pPos[i * 3 + 2] = (Math.random() - 0.5) * 200;
      pPhase[i] = Math.random() * Math.PI * 2;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    pGeo.setAttribute('aPhase', new THREE.BufferAttribute(pPhase, 1));

    this.particleUniforms = {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0xfff4c2) },
      uSize: { value: 5.5 },
    };

    const pMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: this.particleUniforms,
      vertexShader: `
        attribute float aPhase;
        uniform float uTime;
        uniform float uSize;
        varying float vAlpha;
        void main() {
          vec3 p = position;
          p.x += sin(uTime * 0.45 + aPhase) * 2.6;
          p.y += cos(uTime * 0.62 + aPhase * 1.7) * 1.4;
          p.z += cos(uTime * 0.38 + aPhase * 0.9) * 2.6;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float dist = max(6.0, -mv.z);
          gl_PointSize = clamp(uSize * (160.0 / dist), 1.5, 11.0);
          vAlpha = (0.45 + 0.55 * sin(uTime * 1.8 + aPhase * 3.0)) * smoothstep(130.0, 28.0, dist);
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float soft = pow(1.0 - d * 2.0, 2.0);
          gl_FragColor = vec4(uColor, soft * vAlpha * 0.85);
        }
      `,
    });
    this.particles = new THREE.Points(pGeo, pMat);
    scene.add(this.particles);

    // Drifting Sakura petals in Blossom Spirit Grove around (82, 20, 46)
    const bCount = 160;
    const bPos = new Float32Array(bCount * 3);
    const bPhase = new Float32Array(bCount);
    for (let i = 0; i < bCount; i++) {
      bPos[i * 3] = 82 + (Math.random() - 0.5) * 42;
      bPos[i * 3 + 1] = 17 + Math.random() * 14;
      bPos[i * 3 + 2] = 46 + (Math.random() - 0.5) * 42;
      bPhase[i] = Math.random() * Math.PI * 2;
    }
    const bGeo = new THREE.BufferGeometry();
    bGeo.setAttribute('position', new THREE.BufferAttribute(bPos, 3));
    bGeo.setAttribute('aPhase', new THREE.BufferAttribute(bPhase, 1));
    const bMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: this.particleUniforms.uTime },
      vertexShader: `
        attribute float aPhase;
        uniform float uTime;
        varying float vAlpha;
        void main() {
          vec3 p = position;
          float fall = mod(uTime * 0.9 + aPhase * 2.0, 12.0);
          p.y = 29.0 - fall;
          p.x += sin(uTime * 1.1 + aPhase) * 2.4;
          p.z += cos(uTime * 0.85 + aPhase) * 2.4;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(6.0 * (140.0 / max(8.0, -mv.z)), 2.0, 9.0);
          vAlpha = smoothstep(0.0, 2.0, fall) * smoothstep(12.0, 10.0, fall);
        }
      `,
      fragmentShader: `
        varying float vAlpha;
        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          uv.x *= 1.4;
          if (length(uv) > 0.45) discard;
          gl_FragColor = vec4(1.0, 0.78, 0.87, vAlpha * 0.9);
        }
      `,
    });
    this.blossomPetals = new THREE.Points(bGeo, bMat);
    scene.add(this.blossomPetals);
  }

  public update(elapsed: number, timeOfDay: number, focusPos: THREE.Vector3): void {
    this.skyUniforms.uTime.value = elapsed;
    this.particleUniforms.uTime.value = elapsed;
    this.skyMesh.position.copy(focusPos);

    // Map 0..24h to solar elevation (sunrise 6:00, noon 12:00, sunset 18:00)
    const sunAngle = ((timeOfDay - 6) / 24) * Math.PI * 2;
    const elev = Math.sin(sunAngle);
    const azim = Math.cos(sunAngle);
    this.sunDir.set(azim * 0.86, elev, -0.52).normalize();
    this.skyUniforms.uSunDir.value.copy(this.sunDir);

    const dayFactor = THREE.MathUtils.clamp((elev + 0.14) / 0.42, 0, 1);
    const nightFactor = 1 - dayFactor;
    const goldenFactor = Math.exp(-Math.pow((elev - 0.18) / 0.24, 2));
    this.skyUniforms.uNightFactor.value = nightFactor;

    // Sky palette blending: Radiant Hyrule Morning/Noon <-> Burnt-Gold Sunset <-> Indigo Starlit Night
    const zenithDay = new THREE.Color(0x2878cc);
    const zenithGolden = new THREE.Color(0x3a5d9a);
    const zenithNight = new THREE.Color(0x0a1326);

    const horizonDay = new THREE.Color(0xb8e0ee);
    const horizonGolden = new THREE.Color(0xf6aa68);
    const horizonNight = new THREE.Color(0x16243d);

    const sunDay = new THREE.Color(0xfff4d6);
    const sunGolden = new THREE.Color(0xff9b48);
    const moonCol = new THREE.Color(0x9bc4ff);

    const zCol = zenithNight.clone().lerp(zenithDay, dayFactor).lerp(zenithGolden, goldenFactor * 0.65);
    const hCol = horizonNight.clone().lerp(horizonDay, dayFactor).lerp(horizonGolden, goldenFactor * 0.82);
    const sCol = moonCol.clone().lerp(sunDay, dayFactor).lerp(sunGolden, goldenFactor * 0.78);

    this.skyUniforms.uZenithColor.value.copy(zCol);
    this.skyUniforms.uHorizonColor.value.copy(hCol);
    this.skyUniforms.uSunColor.value.copy(sCol);

    // Match aerial fog seamlessly to horizon
    this.fog.color.copy(hCol);
    this.fog.density = THREE.MathUtils.lerp(0.0021, 0.0033, goldenFactor * 0.6 + nightFactor * 0.5);

    // Position light for shadows around player/camera focus
    const activeDir = elev >= -0.05 ? this.sunDir : this.sunDir.clone().negate().setY(Math.max(0.35, -elev));
    this.sunLight.position.copy(focusPos).addScaledVector(activeDir, 105);
    this.sunLight.target.position.copy(focusPos);
    this.sunLight.target.updateMatrixWorld();

    this.sunLight.color.copy(sCol);
    this.sunLight.intensity = THREE.MathUtils.lerp(0.75, 2.85, dayFactor);
    this.hemiLight.color.copy(zCol).lerp(new THREE.Color(0x9ad8ff), 0.35);
    this.hemiLight.groundColor.setHex(nightFactor > 0.5 ? 0x162028 : 0x425b31);
    this.hemiLight.intensity = THREE.MathUtils.lerp(0.45, 1.05, dayFactor);

    // Shift floating pollen (warm sunlit gold) into luminous cyan-emerald fireflies at night!
    this.particleUniforms.uColor.value
      .setHex(0xfff1ba)
      .lerp(new THREE.Color(0x66ffaa), nightFactor);
    this.particleUniforms.uSize.value = THREE.MathUtils.lerp(5.2, 8.2, nightFactor);
  }
}
