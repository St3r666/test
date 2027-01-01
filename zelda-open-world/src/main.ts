import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

import { GameState, WorldInteractable, WorldLandmark } from './types';
import { createTerrain } from './world/Terrain';
import { SkySystem } from './world/SkySystem';
import { createGrassSystem } from './world/GrassSystem';
import { createWaterSystem } from './world/WaterSystem';
import { AssetLibrary } from './world/AssetLoader';
import { buildOpenWorld, WORLD_REGIONS } from './world/WorldBuilder';
import { SoundEngine } from './audio/SoundEngine';
import { PlayerController } from './gameplay/PlayerController';
import { EnemyAndCombatSystem } from './gameplay/EnemyAndCombat';
import { HudController } from './ui/HudController';

async function bootstrap() {
  const container = document.getElementById('game-container')!;
  const btnStart = document.getElementById('btn-start') as HTMLButtonElement;
  const titleScreen = document.getElementById('title-screen')!;
  const loadingStatus = document.getElementById('loading-status')!;

  btnStart.disabled = true;

  // 1. Renderer with AAA ACES Filmic Tone Mapping & Crisp Soft Shadows
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.25, 900);

  // Post-Processing Composer (subtle cinematic UnrealBloom on glowing Sheikah runes, sun, fireflies, sword slashes!)
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.34, // strength — tasteful, never blown out
    0.55, // radius
    0.84  // threshold — only bright emissives & sunlight highlights bloom
  );
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  // 2. Build Atmospheric Sky, Sculpted Terrain, Wind Grass Field & Mirror Lake Water
  const sky = new SkySystem(scene);
  const terrain = createTerrain();
  scene.add(terrain.mesh);
  scene.add(terrain.distantRing);

  const water = createWaterSystem();
  scene.add(water.lakeMesh);
  scene.add(water.waterfallMesh);
  scene.add(water.mistParticles);

  const grass = createGrassSystem(58000);
  scene.add(grass.mesh);

  // 3. Load all 23 custom Blender-modeled 3D GLB assets
  const assets = new AssetLibrary();
  await assets.loadAll((loaded, total) => {
    loadingStatus.textContent = `正在载入 Blender 3D 世界模型 (${loaded}/${total})...`;
  });

  const world = buildOpenWorld(scene, assets);
  loadingStatus.textContent = '复苏高地已准备就绪 · 点击开始探索';
  btnStart.disabled = false;

  // 4. Game State, Audio, Combat, Player & HUD
  const state: GameState = {
    started: false,
    mapOpen: false,
    hearts: 5,
    maxHearts: 5,
    stamina: 100,
    maxStamina: 100,
    staminaExhausted: false,
    rupees: 20,
    apples: 3,
    spiritOrbs: 0,
    shrinesActivated: 0,
    koroksFound: 0,
    towerActivated: false,
    activeRune: 'bomb',
    timeOfDay: 9.25, // Radiant Golden Morning!
    currentRegionId: '',
    slowMoFactor: 1.0,
  };

  const sound = new SoundEngine();

  let hud!: HudController;
  let player!: PlayerController;

  const combat = new EnemyAndCombatSystem(scene, assets, sound, (rupees, msg) => {
    state.rupees += rupees;
    hud.showToast(msg);
  });

  const findNearestInteractable = (): WorldInteractable | null => {
    let best: WorldInteractable | null = null;
    let bestDist = Infinity;
    for (const it of world.interactables) {
      if (it.used && it.type !== 'pot' && it.type !== 'goddess') continue;
      const d = player.position.distanceTo(it.position);
      if (d < it.radius && d < bestDist) {
        bestDist = d;
        best = it;
      }
    }
    return best;
  };

  const activateLandmarkGlow = (lm: WorldLandmark) => {
    lm.activated = true;
    const cyan = new THREE.Color(0x28ecff);
    if (lm.glowMaterials) {
      for (const mat of lm.glowMaterials) {
        mat.color.copy(cyan);
        mat.emissive.copy(cyan);
        mat.emissiveIntensity = 4.2;
      }
    }
    if (lm.beaconMesh) {
      (lm.beaconMesh.material as THREE.MeshBasicMaterial).color.copy(cyan);
      (lm.beaconMesh.material as THREE.MeshBasicMaterial).opacity = 0.28;
      const pl = lm.beaconMesh.userData.pointLight as THREE.PointLight | undefined;
      if (pl) pl.color.copy(cyan);
    }
  };

  const handleInteract = () => {
    const it = findNearestInteractable();
    if (!it) return;

    if (it.type === 'shrine') {
      it.used = true;
      const lm = world.landmarks.find((l) => l.id === it.landmarkId);
      if (lm) activateLandmarkGlow(lm);
      state.shrinesActivated++;
      state.spiritOrbs++;
      state.rupees += 50;
      sound.playShrineActivate();
      combat.spawnShockwave(it.position.clone(), 0x38ecff, 14, 1.0);
      hud.showRegionBanner(lm?.nameCn ?? '试炼神庙', 'SHRINE ACTIVATED · FAST TRAVEL UNLOCKED');
      hud.showToast(`试炼神庙已激活！获得 1 枚克服之证 (+50 卢比)，可在地图 [M] 传送！`);
    } else if (it.type === 'tower') {
      it.used = true;
      const lm = world.landmarks.find((l) => l.id === it.landmarkId);
      if (lm) activateLandmarkGlow(lm);
      state.towerActivated = true;
      state.rupees += 100;
      sound.playShrineActivate();
      combat.spawnShockwave(it.position.clone(), 0x38ecff, 22, 1.2);
      hud.showRegionBanner('复苏高地希卡塔', 'TOWER SYNCHRONIZED · MAP COMPLETE');
      hud.showToast('希卡之塔已同步！解锁高塔传送点 (+100 卢比)，可纵身滑翔俯瞰全景！');
    } else if (it.type === 'goddess') {
      if (state.spiritOrbs > 0) {
        state.spiritOrbs--;
        state.maxHearts++;
        state.hearts = state.maxHearts;
        state.maxStamina += 25;
        state.stamina = state.maxStamina;
        sound.playShrineActivate();
        combat.spawnShockwave(it.position.clone(), 0xffe484, 10, 0.9);
        hud.showToast('女神的祝福降临！心之容器 +1，精力上限大幅提升！');
      } else {
        state.hearts = state.maxHearts;
        sound.playDiscoveryFanfare();
        hud.showToast('女神治愈了你的伤痛（激活试炼神庙获取克服之证可兑换心之容器）');
      }
    } else if (it.type === 'chest') {
      it.used = true;
      const lid = it.object.getObjectByName('ChestLid');
      if (lid) lid.rotation.x = -1.65;
      const reward = (it.object.userData.reward as number) || 50;
      state.rupees += reward;
      sound.playDiscoveryFanfare();
      combat.spawnShockwave(it.position.clone(), 0xf6d868, 5, 0.6);
      hud.showToast(`开启古代宝箱！获得了 ${reward} 卢比！`);
    } else if (it.type === 'pot') {
      if (state.apples > 0) {
        state.apples--;
        state.hearts = state.maxHearts;
        state.stamina = state.maxStamina;
        sound.playCookingJingle();
        combat.spawnShockwave(it.position.clone(), 0xff9d42, 4.5, 0.6);
        hud.showToast('烹饪成功：香甜炖苹果！红心与精力已全部恢复！');
      } else {
        state.hearts = state.maxHearts;
        sound.playCookingJingle();
        hud.showToast('在温暖营火旁小憩片刻，红心已全部恢复！');
      }
    } else if (it.type === 'korok') {
      it.used = true;
      state.koroksFound++;
      state.rupees += 25;
      sound.playKorokChime();
      combat.spawnShockwave(it.position.clone(), 0xf0e860, 5.5, 0.7);
      hud.showToast(`呀哈哈！你发现我啦！(克洛格种子 ${state.koroksFound} / 5，+25 卢比)`);
    } else if (it.type === 'apple') {
      it.used = true;
      it.object.visible = false;
      state.apples++;
      sound.playKorokChime();
      hud.showToast(`拾取 野生苹果 (当前拥有 ${state.apples} 个，按 H 食用或前往营火烹饪)`);
    }
  };

  player = new PlayerController(scene, assets, world, state, sound, {
    onSwordSwing: (origin, fwd, combo) => combat.handlePlayerSwordSwing(origin, fwd, combo),
    onBowFire: (origin, dir) => combat.spawnArrow(origin, dir, false),
    onCastRune: (origin, fwd) => {
      if (state.activeRune === 'bomb') {
        hud.showToast(combat.spawnOrDetonateBomb(origin, fwd));
      } else if (state.activeRune === 'stasis') {
        hud.showToast(combat.castStasis(player.position));
      } else if (state.activeRune === 'gale') {
        combat.spawnShockwave(player.position.clone(), 0x4ef596, 8.5, 0.75);
        player.launchGaleUpdraft();
        hud.showToast('英杰的勇猛疾风！展开滑翔伞御风翱翔！');
      }
    },
    onInteract: handleInteract,
  });

  player.requestPointerLock(renderer.domElement);

  hud = new HudController(state, world.landmarks, (lm) => {
    const offset = lm.type === 'tower' ? 0 : 5.5;
    const extraY = lm.type === 'tower' ? 28.2 : 0.4;
    player.teleportTo(lm.x, lm.z + offset, extraY);
    combat.spawnShockwave(player.position.clone(), 0x3cecff, 9, 0.8);
    sound.playShrineActivate();
    hud.showToast(`已传送至 ${lm.nameCn}`);
  });

  // Global hotkeys (Runes, Map, Time of Day, Quick Eat)
  window.addEventListener('keydown', (e) => {
    if (!state.started) return;
    if (e.code === 'Digit1') hud.setActiveRune('bomb');
    else if (e.code === 'Digit2') hud.setActiveRune('stasis');
    else if (e.code === 'Digit3') hud.setActiveRune('gale');
    else if (e.code === 'KeyM') hud.setMapOpen(!state.mapOpen, player.position, player.yaw);
    else if (e.code === 'Escape' && state.mapOpen) hud.setMapOpen(false);
    else if (e.code === 'KeyT') {
      // Smoothly cycle iconic atmospheric lighting periods: Morning -> Noon -> Golden Sunset -> Starlit Night -> Rose Dawn
      const presets = [9.25, 13.0, 17.55, 22.5, 6.45];
      const next = presets.find((p) => p > state.timeOfDay + 0.5) ?? presets[0];
      state.timeOfDay = next;
      const names: Record<number, string> = {
        9.25: '晨曦微光 · 09:15',
        13.0: '晴空正午 · 13:00',
        17.55: '黄金日落 · 17:33',
        22.5: '星海之夜 · 22:30',
        6.45: '薄雾拂晓 · 06:27',
      };
      hud.showToast(`时间流转：${names[next]}`);
    } else if (e.code === 'KeyH') {
      if (state.apples > 0 && state.hearts < state.maxHearts) {
        state.apples--;
        state.hearts = Math.min(state.maxHearts, state.hearts + 2);
        sound.playDiscoveryFanfare();
        hud.showToast('食用了脆甜野生苹果，恢复 2 颗红心！');
      } else if (state.apples <= 0) {
        hud.showToast('背包里没有苹果了，可在橡树下采摘野生苹果！');
      }
    }
  });

  // Start Adventure button
  const startAdventure = () => {
    if (state.started) return;
    sound.init();
    sound.playShrineActivate();
    state.started = true;
    titleScreen.classList.add('fade-out');
    window.setTimeout(() => titleScreen.classList.add('hidden'), 950);
    hud.showHud();
    hud.showRegionBanner('复苏之崖', 'RESURRECTION OVERLOOK');
    hud.showToast('欢迎来到海拉鲁复苏高地！尝试向前冲刺跃下悬崖并按 Space 展开滑翔伞！');
  };

  btnStart.addEventListener('click', startAdventure);

  // Resize handler
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);
  });

  // Expose debug helper for visual verification & scene sightseeing
  (window as unknown as Record<string, unknown>).__hyruleDebug = {
    startAdventure,
    setTimeOfDay: (h: number) => {
      state.timeOfDay = h;
    },
    teleport: (x: number, z: number, camYaw = 0, camPitch = 0.2, extraY = 0.2) => {
      player.teleportTo(x, z, extraY, camYaw, camPitch);
      player.yaw = camYaw + Math.PI;
    },
    glideDemo: () => {
      player.teleportTo(0, 68, 16, 0.08, 0.24);
      player.yaw = Math.PI + 0.08;
      player.isGrounded = false;
      player.isGliding = true;
      player.velocity.set(0, -0.6, -7.5);
    },
    toggleMap: (open: boolean) => hud.setMapOpen(open, player.position, player.yaw),
    getState: () => state,
  };

  // 5. Main Render Loop
  const clock = new THREE.Clock();
  let elapsed = 0;

  const animate = () => {
    requestAnimationFrame(animate);
    const realDt = Math.min(0.05, clock.getDelta());
    const simDt = realDt * state.slowMoFactor;
    elapsed += realDt;

    // Very gentle natural passage of time (1 full day ~ 24 real minutes)
    if (state.started && !state.mapOpen) {
      state.timeOfDay = (state.timeOfDay + realDt * 0.016) % 24;
    }

    // Update shaders & atmosphere
    const focus = state.started ? player.position : new THREE.Vector3(-4, 15, 22);
    sky.update(elapsed, state.timeOfDay, focus);
    terrain.uniforms.uTime.value = elapsed;
    terrain.uniforms.uSunDir.value.copy(sky.sunDir);
    grass.uniforms.uTime.value = elapsed;
    grass.uniforms.uPlayerPos.value.copy(player.position);
    grass.uniforms.uSunDir.value.copy(sky.sunDir);
    if (scene.fog) {
      grass.uniforms.uFogColor.value.copy((scene.fog as THREE.FogExp2).color);
    }
    water.uniforms.uTime.value = elapsed;
    water.uniforms.uSunDir.value.copy(sky.sunDir);
    water.uniforms.uSkyColor.value.copy(sky.hemiLight.color);
    water.uniforms.uSunColor.value.copy(sky.sunLight.color);

    // Subtle campfire flicker & wind-spinning Korok pinwheels
    for (let i = 0; i < world.campfireLights.length; i++) {
      const l = world.campfireLights[i];
      l.intensity = (i < 3 ? 3.5 : 1.7) + Math.sin(elapsed * 9.5 + i * 2.1) * 0.45;
    }
    for (const sp of world.korokSpinners) {
      sp.rotation.y += realDt * 3.2;
    }

    if (!state.started) {
      // Sweeping AAA cinematic title vista orbiting high over the Valley, Temple of Time & Mirror Lake!
      const angle = elapsed * 0.085 + 0.42;
      camera.position.set(
        Math.sin(angle) * 62 + 12,
        34 + Math.sin(elapsed * 0.25) * 3.2,
        Math.cos(angle) * 66 + 24
      );
      camera.lookAt(-2, 13, 12);
    } else if (!state.mapOpen) {
      player.update(simDt, realDt, camera);
      combat.update(simDt, player.position, (hearts, knock) => {
        player.takeDamage(hearts, knock);
      });

      // Region banner trigger when discovering a new area
      let matched = WORLD_REGIONS[WORLD_REGIONS.length - 1];
      for (const reg of WORLD_REGIONS) {
        if (Math.hypot(player.position.x - reg.x, player.position.z - reg.z) < reg.radius) {
          matched = reg;
          break;
        }
      }
      if (matched.id !== state.currentRegionId) {
        const prev = state.currentRegionId;
        state.currentRegionId = matched.id;
        if (prev !== '') {
          hud.showRegionBanner(matched.nameCn, matched.nameEn);
        }
      }

      hud.update(player.position, player.yaw, camera, player.isAiming, findNearestInteractable());
    } else if (state.mapOpen) {
      hud.update(player.position, player.yaw, camera, false, null);
    }

    composer.render();
  };

  animate();
}

bootstrap().catch((err) => {
  console.error('Fatal game boot error:', err);
  const el = document.getElementById('loading-status');
  if (el) el.textContent = `启动出错：${String(err)}`;
});
