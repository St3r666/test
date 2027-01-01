import * as THREE from 'three';

export type RuneType = 'bomb' | 'stasis' | 'gale';

export interface WorldLandmark {
  id: string;
  nameCn: string;
  nameEn: string;
  type: 'shrine' | 'tower' | 'temple' | 'camp' | 'grove' | 'bridge';
  x: number;
  z: number;
  y: number;
  activated?: boolean;
  object?: THREE.Object3D;
  glowMaterials?: THREE.MeshStandardMaterial[];
  beaconMesh?: THREE.Mesh;
}

export interface WorldInteractable {
  id: string;
  type: 'shrine' | 'tower' | 'goddess' | 'chest' | 'pot' | 'korok' | 'apple';
  label: string;
  position: THREE.Vector3;
  radius: number;
  used: boolean;
  object: THREE.Object3D;
  landmarkId?: string;
}

export interface ColliderCylinder {
  x: number;
  z: number;
  radius: number;
  minY: number;
  maxY: number;
  climbable?: boolean;
  topStandable?: boolean;
}

export interface GameState {
  started: boolean;
  mapOpen: boolean;
  hearts: number;
  maxHearts: number;
  stamina: number;
  maxStamina: number;
  staminaExhausted: boolean;
  rupees: number;
  apples: number;
  spiritOrbs: number;
  shrinesActivated: number;
  koroksFound: number;
  towerActivated: boolean;
  activeRune: RuneType;
  timeOfDay: number; // 0..24 hours
  currentRegionId: string;
  slowMoFactor: number;
}
