import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export type AssetKey =
  | 'hero'
  | 'master_sword'
  | 'hylian_shield'
  | 'paraglider'
  | 'traveler_bow'
  | 'temple_of_time'
  | 'sheikah_shrine'
  | 'sheikah_tower'
  | 'stone_bridge'
  | 'ruin_arch'
  | 'stone_lantern'
  | 'tree_oak'
  | 'tree_blossom'
  | 'tree_pine'
  | 'boulder_mossy'
  | 'bush_flowers'
  | 'guardian_ruin'
  | 'cooking_pot'
  | 'bokoblin_camp'
  | 'treasure_chest'
  | 'enemy_raider'
  | 'enemy_sentinel'
  | 'korok_pinwheel'
  | 'apple_item';

const ASSET_FILES: Record<AssetKey, string> = {
  hero: './models/hero.glb',
  master_sword: './models/master_sword.glb',
  hylian_shield: './models/hylian_shield.glb',
  paraglider: './models/paraglider.glb',
  traveler_bow: './models/traveler_bow.glb',
  temple_of_time: './models/temple_of_time.glb',
  sheikah_shrine: './models/sheikah_shrine.glb',
  sheikah_tower: './models/sheikah_tower.glb',
  stone_bridge: './models/stone_bridge.glb',
  ruin_arch: './models/ruin_arch.glb',
  stone_lantern: './models/stone_lantern.glb',
  tree_oak: './models/tree_oak.glb',
  tree_blossom: './models/tree_blossom.glb',
  tree_pine: './models/tree_pine.glb',
  boulder_mossy: './models/boulder_mossy.glb',
  bush_flowers: './models/bush_flowers.glb',
  guardian_ruin: './models/guardian_ruin.glb',
  cooking_pot: './models/cooking_pot.glb',
  bokoblin_camp: './models/bokoblin_camp.glb',
  treasure_chest: './models/treasure_chest.glb',
  enemy_raider: './models/enemy_raider.glb',
  enemy_sentinel: './models/enemy_sentinel.glb',
  korok_pinwheel: './models/korok_pinwheel.glb',
  apple_item: './models/apple_item.glb',
};

export class AssetLibrary {
  private readonly templates = new Map<AssetKey, THREE.Group>();

  public async loadAll(onProgress?: (loaded: number, total: number) => void): Promise<void> {
    const loader = new GLTFLoader();
    const entries = Object.entries(ASSET_FILES) as Array<[AssetKey, string]>;
    let done = 0;

    await Promise.all(
      entries.map(
        ([key, url]) =>
          new Promise<void>((resolve, reject) => {
            loader.load(
              url,
              (gltf) => {
                const root = gltf.scene;
                root.traverse((obj) => {
                  if ((obj as THREE.Mesh).isMesh) {
                    const m = obj as THREE.Mesh;
                    m.castShadow = true;
                    m.receiveShadow = true;
                    // Enhance material vibrancy slightly for ACES Filmic look
                    const mat = m.material as THREE.MeshStandardMaterial;
                    if (mat && mat.isMeshStandardMaterial) {
                      mat.envMapIntensity = 0.8;
                    }
                  }
                });
                this.templates.set(key, root);
                done++;
                onProgress?.(done, entries.length);
                resolve();
              },
              undefined,
              (err) => {
                console.error(`Failed to load ${url}`, err);
                reject(err);
              }
            );
          })
      )
    );
  }

  public clone(key: AssetKey, cloneMaterials = false): THREE.Group {
    const tpl = this.templates.get(key);
    if (!tpl) {
      throw new Error(`Asset not loaded: ${key}`);
    }
    const copy = tpl.clone(true);
    if (cloneMaterials) {
      copy.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          if (Array.isArray(m.material)) {
            m.material = m.material.map((mt) => mt.clone());
          } else if (m.material) {
            m.material = m.material.clone();
          }
        }
      });
    }
    return copy;
  }
}
