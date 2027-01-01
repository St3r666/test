import * as THREE from 'three';
import { AssetLibrary } from './AssetLoader';
import { getTerrainHeight, getTerrainNormal, getPathMask, WATER_LEVEL } from './Terrain';
import { ColliderCylinder, WorldInteractable, WorldLandmark } from '../types';

export interface RegionDef {
  id: string;
  nameCn: string;
  nameEn: string;
  x: number;
  z: number;
  radius: number;
}

export const WORLD_REGIONS: RegionDef[] = [
  { id: 'overlook', nameCn: '复苏之崖', nameEn: 'RESURRECTION OVERLOOK', x: 0, z: 86, radius: 26 },
  { id: 'temple', nameCn: '时光神殿遗迹', nameEn: 'TEMPLE OF TIME RUINS', x: -10, z: 10, radius: 30 },
  { id: 'lake', nameCn: '圣镜湖与绝壁瀑布', nameEn: 'MIRROR LAKE & FALLS', x: 44, z: 14, radius: 34 },
  { id: 'tower', nameCn: '希卡高塔之丘', nameEn: 'SHEIKAH TOWER RIDGE', x: -68, z: -14, radius: 28 },
  { id: 'blossom', nameCn: '樱花圣树林', nameEn: 'SATORI BLOSSOM GROVE', x: 82, z: 46, radius: 28 },
  { id: 'highland', nameCn: '北部古代高地', nameEn: 'NORTHERN ANCIENT HIGHLANDS', x: 18, z: -68, radius: 32 },
  { id: 'valley', nameCn: '海拉鲁翡翠谷', nameEn: 'HYRULE EMERALD VALLEY', x: 0, z: 0, radius: 200 },
];

export interface BuiltWorld {
  landmarks: WorldLandmark[];
  interactables: WorldInteractable[];
  colliders: ColliderCylinder[];
  campfireLights: THREE.PointLight[];
  korokSpinners: THREE.Object3D[];
  beaconMeshes: THREE.Mesh[];
  bridgeDeckBounds: { x: number; z: number; rotY: number; halfLen: number; halfW: number; baseY: number };
}

export function buildOpenWorld(scene: THREE.Scene, assets: AssetLibrary): BuiltWorld {
  const landmarks: WorldLandmark[] = [];
  const interactables: WorldInteractable[] = [];
  const colliders: ColliderCylinder[] = [];
  const campfireLights: THREE.PointLight[] = [];
  const korokSpinners: THREE.Object3D[] = [];
  const beaconMeshes: THREE.Mesh[] = [];

  const placeAtGround = (obj: THREE.Object3D, x: number, z: number, yOffset = 0, rotY = 0, scale = 1) => {
    const y = getTerrainHeight(x, z);
    obj.position.set(x, y + yOffset, z);
    obj.rotation.y = rotY;
    obj.scale.setScalar(scale);
    scene.add(obj);
    return y;
  };

  // =========================================================================
  // 1. TEMPLE OF TIME RUINS (-10, 10) — Majestic focal landmark of the valley
  // =========================================================================
  const temple = assets.clone('temple_of_time');
  const templeY = placeAtGround(temple, -10, 10, -0.15, 0.08, 1.15);
  landmarks.push({
    id: 'temple_of_time',
    nameCn: '时光神殿遗迹',
    nameEn: 'TEMPLE OF TIME',
    type: 'temple',
    x: -10,
    z: 10,
    y: templeY,
    object: temple,
  });

  // Goddess Statue warm sanctuary light & prayer interactable inside apse
  const goddessWorldPos = new THREE.Vector3(-10 + Math.sin(0.08) * 9.0, templeY + 3.0, 10 - Math.cos(0.08) * 9.0);
  const goddessLight = new THREE.PointLight(0xffe6a6, 3.2, 22, 1.6);
  goddessLight.position.copy(goddessWorldPos).add(new THREE.Vector3(0, 2.2, 0));
  scene.add(goddessLight);

  interactables.push({
    id: 'goddess_statue',
    type: 'goddess',
    label: '向女神像祈祷 (兑换心之容器)',
    position: goddessWorldPos,
    radius: 5.5,
    used: false,
    object: temple,
  });

  // =========================================================================
  // 2. SHEIKAH OBSERVATION TOWER (-68, -14) — Soaring climbable 34m spire
  // =========================================================================
  const tower = assets.clone('sheikah_tower', true);
  const towerY = placeAtGround(tower, -68, -14, -0.35, 0.4, 1.0);
  const towerGlowMats: THREE.MeshStandardMaterial[] = [];
  tower.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.material && (m.material as THREE.MeshStandardMaterial).name?.includes('RuneGlow')) {
      towerGlowMats.push(m.material as THREE.MeshStandardMaterial);
    }
  });
  const towerLight = new THREE.PointLight(0xff8e2b, 5.0, 38, 1.5);
  towerLight.position.set(-68, towerY + 31.5, -14);
  scene.add(towerLight);

  // Climbable tower shaft collider + top standable observation deck!
  colliders.push({
    x: -68,
    z: -14,
    radius: 2.85,
    minY: towerY,
    maxY: towerY + 27.6,
    climbable: true,
    topStandable: true,
  });

  landmarks.push({
    id: 'sheikah_tower',
    nameCn: '复苏高地希卡塔',
    nameEn: 'GREAT PLATEAU TOWER',
    type: 'tower',
    x: -68,
    z: -14,
    y: towerY,
    activated: false,
    object: tower,
    glowMaterials: towerGlowMats,
  });

  interactables.push({
    id: 'tower_terminal',
    type: 'tower',
    label: '启动希卡之塔终端',
    position: new THREE.Vector3(-68, towerY + 28.0, -14),
    radius: 5.5,
    used: false,
    object: tower,
    landmarkId: 'sheikah_tower',
  });

  // =========================================================================
  // 3. THREE ANCIENT SHEIKAH SHRINES across the Plateau
  // =========================================================================
  const shrineSpecs = [
    { id: 'shrine_overlook', nameCn: '玛·奥努神庙', nameEn: 'OMAN AU SHRINE', x: -34, z: 54, rotY: 0.65 },
    { id: 'shrine_blossom', nameCn: '花影试炼神庙', nameEn: 'SAHARA BLOSSOM SHRINE', x: 84, z: 42, rotY: -1.1 },
    { id: 'shrine_highland', nameCn: '苍穹遗迹神庙', nameEn: 'HIGHLAND CREST SHRINE', x: 18, z: -68, rotY: 0.1 },
  ];

  for (const spec of shrineSpecs) {
    const shrine = assets.clone('sheikah_shrine', true);
    const sy = placeAtGround(shrine, spec.x, spec.z, -0.2, spec.rotY, 1.0);
    const glowMats: THREE.MeshStandardMaterial[] = [];
    shrine.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.material) {
        const mt = m.material as THREE.MeshStandardMaterial;
        if (mt.name?.includes('ShrineRuneGlow') || mt.name?.includes('ShrinePortalCore')) {
          glowMats.push(mt);
        }
      }
    });

    // Subtle vertical light spire above shrine (switches from faint amber to radiant cyan on activation!)
    const beaconGeo = new THREE.CylinderGeometry(0.18, 0.95, 52, 12, 1, true);
    const beaconMat = new THREE.MeshBasicMaterial({
      color: 0xff8c2a,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const beacon = new THREE.Mesh(beaconGeo, beaconMat);
    beacon.position.set(spec.x, sy + 32, spec.z);
    scene.add(beacon);
    beaconMeshes.push(beacon);

    const sLight = new THREE.PointLight(0xff8c2a, 3.4, 24, 1.6);
    sLight.position.set(spec.x, sy + 3.2, spec.z);
    scene.add(sLight);
    beacon.userData.pointLight = sLight;

    colliders.push({ x: spec.x, z: spec.z, radius: 3.4, minY: sy, maxY: sy + 10.5, climbable: true });

    landmarks.push({
      id: spec.id,
      nameCn: spec.nameCn,
      nameEn: spec.nameEn,
      type: 'shrine',
      x: spec.x,
      z: spec.z,
      y: sy,
      activated: false,
      object: shrine,
      glowMaterials: glowMats,
      beaconMesh: beacon,
    });

    // Terminal sits slightly in front of shrine doorway (+Z in glTF local space after Blender -Y export)
    const termX = spec.x + Math.sin(spec.rotY) * 4.8;
    const termZ = spec.z + Math.cos(spec.rotY) * 4.8;
    interactables.push({
      id: `interact_${spec.id}`,
      type: 'shrine',
      label: `激活 ${spec.nameCn}`,
      position: new THREE.Vector3(termX, sy + 1.2, termZ),
      radius: 4.5,
      used: false,
      object: shrine,
      landmarkId: spec.id,
    });
  }

  // =========================================================================
  // 4. ARCHED STONE BRIDGE spanning Mirror Lake River Outlet (22, 34)
  // =========================================================================
  const bridge = assets.clone('stone_bridge');
  const bridgeBaseY = WATER_LEVEL - 0.15;
  bridge.position.set(22, bridgeBaseY, 34);
  bridge.rotation.y = -0.34;
  bridge.scale.setScalar(1.08);
  scene.add(bridge);

  landmarks.push({
    id: 'stone_bridge',
    nameCn: '圣镜古石桥',
    nameEn: 'MIRROR STONE BRIDGE',
    type: 'bridge',
    x: 22,
    z: 34,
    y: bridgeBaseY + 2.4,
    object: bridge,
  });

  const bridgeDeckBounds = {
    x: 22,
    z: 34,
    rotY: -0.34,
    halfLen: 9.8,
    halfW: 2.8,
    baseY: bridgeBaseY,
  };

  // =========================================================================
  // 5. ICONIC OVERLOOK CAMPFIRE + COOKING POTS & RAIDER WATCHTOWER CAMP
  // =========================================================================
  const campLocations = [
    { id: 'camp_overlook', x: -5.5, z: 81.5, nameCn: '复苏之崖营火', nameEn: 'OVERLOOK CAMP' },
    { id: 'camp_lakeside', x: 35.0, z: 46.5, nameCn: '湖畔旅人营火', nameEn: 'LAKESIDE HEARTH' },
    { id: 'camp_raider', x: -46.0, z: -12.0, nameCn: '哥布林哨塔营地', nameEn: 'RAIDER OUTPOST' },
  ];

  for (const camp of campLocations) {
    const pot = assets.clone('cooking_pot');
    const py = placeAtGround(pot, camp.x, camp.z, -0.05, Math.random() * Math.PI * 2, 1.0);
    const fireLight = new THREE.PointLight(0xff842b, 3.6, 18, 1.8);
    fireLight.position.set(camp.x, py + 1.15, camp.z);
    scene.add(fireLight);
    campfireLights.push(fireLight);

    landmarks.push({
      id: camp.id,
      nameCn: camp.nameCn,
      nameEn: camp.nameEn,
      type: 'camp',
      x: camp.x,
      z: camp.z,
      y: py,
      object: pot,
    });

    interactables.push({
      id: `cook_${camp.id}`,
      type: 'pot',
      label: '生火烹饪野生苹果 (恢复全部红心)',
      position: new THREE.Vector3(camp.x, py + 0.8, camp.z),
      radius: 3.4,
      used: false,
      object: pot,
    });
  }

  // Raider Watchtower at the Raider Outpost (-49, -18)
  const watchtower = assets.clone('bokoblin_camp');
  const wtY = placeAtGround(watchtower, -49, -18, -0.1, 0.55, 1.05);
  colliders.push({ x: -49, z: -18, radius: 2.3, minY: wtY, maxY: wtY + 4.4, climbable: true, topStandable: true });

  // =========================================================================
  // 6. TREASURE CHESTS (3 hidden across landmarks!)
  // =========================================================================
  const chestSpots = [
    { id: 'chest_temple', x: -16.5, z: 4.5, rotY: 1.4, reward: 50 },
    { id: 'chest_raider', x: -45.5, z: -18.5, rotY: 0.4, reward: 100 },
    { id: 'chest_waterfall', x: 56.0, z: 6.5, rotY: -1.2, reward: 100 },
  ];
  for (const ch of chestSpots) {
    const chest = assets.clone('treasure_chest');
    const cy = placeAtGround(chest, ch.x, ch.z, -0.02, ch.rotY, 1.15);
    chest.userData.reward = ch.reward;
    interactables.push({
      id: ch.id,
      type: 'chest',
      label: '开启古代宝箱',
      position: new THREE.Vector3(ch.x, cy + 0.6, ch.z),
      radius: 3.0,
      used: false,
      object: chest,
    });
  }

  // =========================================================================
  // 7. DORMANT MOSSY GUARDIAN RUINS (unforgettable atmospheric storytelling!)
  // =========================================================================
  const guardianSpots: Array<[number, number, number, number]> = [
    [-25, 28, 0.8, 1.15],
    [8, -14, -1.3, 1.05],
    [-46, 22, 2.2, 1.1],
    [48, -28, -0.4, 1.2],
  ];
  for (const [gx, gz, rot, sc] of guardianSpots) {
    const g = assets.clone('guardian_ruin');
    const gy = placeAtGround(g, gx, gz, -0.18, rot, sc);
    colliders.push({ x: gx, z: gz, radius: 2.1 * sc, minY: gy, maxY: gy + 2.8 * sc, climbable: true });
  }

  // =========================================================================
  // 8. ROADSIDE RUIN ARCHWAYS & GLOWING STONE LANTERNS along the winding road
  // =========================================================================
  const archSpots: Array<[number, number, number]> = [
    [-12.5, 48, 0.25],
    [4.5, 29, 1.32],
    [48, 45, 1.52],
    [-26, -26, -0.6],
  ];
  for (const [ax, az, rot] of archSpots) {
    const arch = assets.clone('ruin_arch');
    placeAtGround(arch, ax, az, -0.18, rot, 1.15);
  }

  const lanternSpots: Array<[number, number]> = [
    [-4, 72], [-15, 56], [-14, 34], [-2, 26], [11, 31],
    [32, 41], [56, 46], [73, 45], [-56, -8],
  ];
  for (const [lx, lz] of lanternSpots) {
    const lantern = assets.clone('stone_lantern');
    const ly = placeAtGround(lantern, lx, lz, -0.05, Math.random() * Math.PI * 2, 1.05);
    const lLight = new THREE.PointLight(0xffb552, 1.8, 12, 1.8);
    lLight.position.set(lx, ly + 2.5, lz);
    scene.add(lLight);
    campfireLights.push(lLight);
  }

  // =========================================================================
  // 9. KOROK FOREST SPIRIT PINWHEELS (5 whimsical hidden discoveries!)
  // =========================================================================
  const korokSpots: Array<[number, number]> = [
    [9, 82],       // Edge of Resurrection Overlook!
    [76, 54],      // Blossom Spirit Grove
    [-22, -4],     // Behind Temple of Time
    [36, -12],     // Northern Mirror Lake rocky point
    [-58, 36],     // Western meadow knoll
  ];
  korokSpots.forEach(([kx, kz], idx) => {
    const kp = assets.clone('korok_pinwheel');
    const ky = placeAtGround(kp, kx, kz, -0.04, idx * 1.1, 1.1);
    const spinner = kp.getObjectByName('PinwheelSpinner');
    if (spinner) korokSpinners.push(spinner);
    interactables.push({
      id: `korok_${idx}`,
      type: 'korok',
      label: '调查旋转风车 (呀哈哈!)',
      position: new THREE.Vector3(kx, ky + 1.0, kz),
      radius: 3.2,
      used: false,
      object: kp,
    });
  });

  // =========================================================================
  // 10. LUSH HAND-COMPOSED FORESTS, BLOSSOM GROVE, MOSSY BOULDERS & APPLES
  // =========================================================================
  let seed = 90210;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Sacred Satori Blossom Grove trees around (82, 46)
  const blossomCoords: Array<[number, number, number]> = [
    [82, 48, 1.45], // Grand central Spirit Cherry Tree!
    [74, 40, 1.1],
    [90, 42, 1.18],
    [78, 56, 1.05],
    [89, 53, 1.12],
    [71, 51, 0.98],
  ];
  for (const [bx, bz, sc] of blossomCoords) {
    const bt = assets.clone('tree_blossom');
    const by = placeAtGround(bt, bx, bz, -0.25, rand() * Math.PI * 2, sc);
    colliders.push({ x: bx, z: bz, radius: 0.72 * sc, minY: by, maxY: by + 5.5 });
  }
  landmarks.push({
    id: 'blossom_grove',
    nameCn: '樱花圣树林',
    nameEn: 'SATORI BLOSSOM GROVE',
    type: 'grove',
    x: 82,
    z: 48,
    y: getTerrainHeight(82, 48),
  });

  // Heroic Framing Oaks near Overlook, Temple, and Meadow (carefully keeping sightlines open!)
  const heroOaks: Array<[number, number, number]> = [
    [-12, 86, 1.25], [13, 84, 1.15], [-24, 70, 1.3], [16, 66, 1.1],
    [-28, 12, 1.35], [10, 14, 1.2], [-22, -16, 1.25], [28, 50, 1.2],
    [52, 34, 1.3], [-42, 36, 1.2], [-54, 8, 1.15], [32, -26, 1.25],
  ];
  for (const [ox, oz, sc] of heroOaks) {
    const oak = assets.clone('tree_oak');
    const oy = placeAtGround(oak, ox, oz, -0.2, rand() * Math.PI * 2, sc);
    colliders.push({ x: ox, z: oz, radius: 0.7 * sc, minY: oy, maxY: oy + 5.0 });
  }

  // Natural procedural Oak & Alpine Pine groves filling the valley & cliff ridges
  const isClearOfLandmarks = (x: number, z: number): boolean => {
    if (Math.hypot(x - 0, z - 86) < 11) return false;       // Spawn Overlook sightline
    if (Math.hypot(x - (-10), z - 10) < 20) return false;   // Temple of Time courtyard
    if (Math.hypot(x - (-68), z - (-14)) < 11) return false;// Sheikah Tower base
    if (Math.hypot(x - 82, z - 46) < 18) return false;      // Blossom Grove
    if (Math.hypot(x - 22, z - 34) < 11) return false;      // Stone Bridge
    if (Math.hypot(x - (-49), z - (-18)) < 11) return false;// Raider camp
    if (Math.hypot(x - (-34), z - 54) < 9) return false;    // Overlook Shrine
    if (Math.hypot(x - 18, z - (-68)) < 10) return false;   // Highland Shrine
    // Keep panoramic sightline corridor from Overlook (0,86) toward Temple (-10,10) clear!
    if (z > 24 && z < 84 && Math.abs(x + 4) < 11) return false;
    if (getPathMask(x, z) > 0.25) return false;
    return true;
  };

  let oakCount = 0;
  let pineCount = 0;
  for (let i = 0; i < 420; i++) {
    const x = (rand() - 0.5) * 260;
    const z = (rand() - 0.5) * 260;
    const dist = Math.hypot(x, z);
    if (dist > 134 || !isClearOfLandmarks(x, z)) continue;

    const y = getTerrainHeight(x, z);
    if (y < WATER_LEVEL + 1.2 || y > 38) continue;
    const n = getTerrainNormal(x, z);
    if (n.y < 0.76) continue;

    const highAltitude = y > 17.5 || dist > 86;
    if (highAltitude && pineCount < 85) {
      const pine = assets.clone('tree_pine');
      const sc = 0.85 + rand() * 0.75;
      const py = placeAtGround(pine, x, z, -0.25, rand() * Math.PI * 2, sc);
      colliders.push({ x, z, radius: 0.52 * sc, minY: py, maxY: py + 6.0 });
      pineCount++;
    } else if (!highAltitude && oakCount < 68) {
      const oak = assets.clone('tree_oak');
      const sc = 0.8 + rand() * 0.65;
      const oy = placeAtGround(oak, x, z, -0.25, rand() * Math.PI * 2, sc);
      colliders.push({ x, z, radius: 0.65 * sc, minY: oy, maxY: oy + 5.0 });
      oakCount++;
    }
  }

  // Hand-placed dramatic Mossy Limestone Cliff Boulders framing the Cliff Waterfall cleft & splash pool!
  const waterfallRocks: Array<[number, number, number, number]> = [
    [54.5, -15.5, 3.2, 0.5],
    [64.5, -11.5, 3.4, 1.2],
    [59.0, -17.5, 2.9, 2.1],
    [66.2, -16.2, 3.6, 0.8],
    [50.8, -8.8, 2.2, 1.7],
    [60.8, -4.5, 2.4, 2.6],
    [53.0, -11.8, 2.5, 0.3],
    [63.2, -8.2, 2.7, 1.9],
  ];
  for (const [rx, rz, sc, rot] of waterfallRocks) {
    const wb = assets.clone('boulder_mossy');
    placeAtGround(wb, rx, rz, -0.45 * sc, rot, sc);
  }

  // Mossy Limestone Boulders along shorelines, waterfall cliff base, and rocky ridges
  for (let i = 0; i < 72; i++) {
    const x = (rand() - 0.5) * 230;
    const z = (rand() - 0.5) * 230;
    if (!isClearOfLandmarks(x, z)) continue;
    const y = getTerrainHeight(x, z);
    if (y < WATER_LEVEL - 0.6 || y > 34) continue;
    const boulder = assets.clone('boulder_mossy');
    const sc = 0.65 + rand() * 1.45;
    const by = placeAtGround(boulder, x, z, -0.35 * sc, rand() * Math.PI * 2, sc);
    boulder.rotation.x = (rand() - 0.5) * 0.3;
    boulder.rotation.z = (rand() - 0.5) * 0.3;
    if (sc > 0.9) {
      colliders.push({ x, z, radius: 1.3 * sc, minY: by, maxY: by + 1.4 * sc, climbable: true });
    }
  }

  // Lush Bushes & glowing Silent Princess Wildflowers dotting meadows and lakeshores
  for (let i = 0; i < 95; i++) {
    const x = (rand() - 0.5) * 210;
    const z = (rand() - 0.5) * 210;
    if (Math.hypot(x - (-10), z - 10) < 14 || getPathMask(x, z) > 0.35) continue;
    const y = getTerrainHeight(x, z);
    if (y < WATER_LEVEL + 0.5 || y > 26) continue;
    if (getTerrainNormal(x, z).y < 0.82) continue;
    const bush = assets.clone('bush_flowers');
    const sc = 0.75 + rand() * 0.75;
    placeAtGround(bush, x, z, -0.06, rand() * Math.PI * 2, sc);
  }

  // Gatherable Crisp Red Wild Apples near campfires & oak trees!
  const appleSpots: Array<[number, number]> = [
    [-7.5, 84.5], [-10.5, 84.8], [11.5, 83.0],
    [-25.5, 13.0], [9.5, 15.5], [32.5, 48.0],
    [36.5, 45.0], [75.5, 42.5], [84.0, 50.0],
    [-19.0, 44.0],
  ];
  appleSpots.forEach(([ax, az], idx) => {
    const apple = assets.clone('apple_item');
    const ay = placeAtGround(apple, ax, az, 0.02, rand() * Math.PI * 2, 1.15);
    interactables.push({
      id: `apple_${idx}`,
      type: 'apple',
      label: '拾取 野生苹果',
      position: new THREE.Vector3(ax, ay + 0.25, az),
      radius: 2.3,
      used: false,
      object: apple,
    });
  });

  return {
    landmarks,
    interactables,
    colliders,
    campfireLights,
    korokSpinners,
    beaconMeshes,
    bridgeDeckBounds,
  };
}
