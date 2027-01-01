import * as THREE from 'three';
import { AssetLibrary } from '../world/AssetLoader';
import { getTerrainHeight, getTerrainNormal, WATER_LEVEL } from '../world/Terrain';
import { BuiltWorld } from '../world/WorldBuilder';
import { GameState } from '../types';
import { SoundEngine } from '../audio/SoundEngine';

export interface PlayerActions {
  onSwordSwing: (origin: THREE.Vector3, forward: THREE.Vector3, combo: number) => void;
  onBowFire: (origin: THREE.Vector3, direction: THREE.Vector3) => void;
  onCastRune: (origin: THREE.Vector3, forward: THREE.Vector3) => void;
  onInteract: () => void;
}

export class PlayerController {
  public readonly group: THREE.Group;
  public readonly position = new THREE.Vector3(0, 23.0, 86);
  public readonly velocity = new THREE.Vector3();
  public readonly forward = new THREE.Vector3(0, 0, -1);

  public yaw = Math.PI; // Facing north (-Z) straight toward Temple of Time & valley panorama!
  public camYaw = 0;    // Camera behind Hero looking north (-Z)
  public camPitch = 0.20;
  public isGrounded = true;
  public isGliding = false;
  public isClimbing = false;
  public isAiming = false;
  public isGuarding = false;
  public isDodging = false;

  private readonly keys = new Set<string>();
  private readonly heroModel: THREE.Group;
  private readonly swordModel: THREE.Group;
  private readonly shieldModel: THREE.Group;
  private readonly gliderModel: THREE.Group;
  private readonly bowModel: THREE.Group;
  private readonly slashMesh: THREE.Mesh;

  // Named articulated rig nodes from Blender hero.glb
  private pelvis?: THREE.Object3D;
  private torso?: THREE.Object3D;
  private head?: THREE.Object3D;
  private armL?: THREE.Object3D;
  private armR?: THREE.Object3D;
  private legL?: THREE.Object3D;
  private legR?: THREE.Object3D;
  private cape?: THREE.Object3D;
  private handRightMount?: THREE.Object3D;
  private handLeftMount?: THREE.Object3D;
  private backSwordMount?: THREE.Object3D;
  private backShieldMount?: THREE.Object3D;
  private gliderMount?: THREE.Object3D;

  private animTime = 0;
  private footstepTimer = 0;
  private attackTimer = 0;
  private attackCombo = 0;
  private comboResetTimer = 0;
  private dodgeTimer = 0;
  private invincibleTimer = 0;
  private climbNormal = new THREE.Vector3();
  private mouseDragging = false;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private camCurrentPos = new THREE.Vector3(0, 27, 94);
  private camCurrentLook = new THREE.Vector3(0, 24, 80);

  constructor(
    scene: THREE.Scene,
    assets: AssetLibrary,
    private readonly world: BuiltWorld,
    private readonly state: GameState,
    private readonly sound: SoundEngine,
    private readonly actions: PlayerActions
  ) {
    this.group = new THREE.Group();
    this.group.name = 'PlayerGroup';

    this.heroModel = assets.clone('hero');
    this.group.add(this.heroModel);

    // Grab Blender articulated nodes
    this.pelvis = this.heroModel.getObjectByName('Pelvis');
    this.torso = this.heroModel.getObjectByName('Torso');
    this.head = this.heroModel.getObjectByName('Head');
    this.armL = this.heroModel.getObjectByName('ArmL');
    this.armR = this.heroModel.getObjectByName('ArmR');
    this.legL = this.heroModel.getObjectByName('LegL');
    this.legR = this.heroModel.getObjectByName('LegR');
    this.cape = this.heroModel.getObjectByName('Cape');
    this.handRightMount = this.heroModel.getObjectByName('HandRightMount');
    this.handLeftMount = this.heroModel.getObjectByName('HandLeftMount');
    this.backSwordMount = this.heroModel.getObjectByName('BackSwordMount');
    this.backShieldMount = this.heroModel.getObjectByName('BackShieldMount');
    this.gliderMount = this.heroModel.getObjectByName('GliderMount');

    // Attach Master Sword, Hylian Shield, Paraglider & Traveler's Bow
    this.swordModel = assets.clone('master_sword');
    this.shieldModel = assets.clone('hylian_shield');
    this.gliderModel = assets.clone('paraglider');
    this.bowModel = assets.clone('traveler_bow');

    this.mountGearCombat(false);

    if (this.gliderMount) {
      this.gliderModel.position.set(0, -0.02, 0.06);
      this.gliderModel.rotation.set(0.28, 0, 0);
      this.gliderModel.scale.setScalar(1.38);
      this.gliderModel.visible = false;
      this.gliderMount.add(this.gliderModel);
    }

    if (this.handLeftMount) {
      this.bowModel.rotation.set(0, Math.PI * 0.5, 0);
      this.bowModel.visible = false;
      this.handLeftMount.add(this.bowModel);
    }

    // Luminous Master Sword crescent slash trail VFX
    const slashGeo = new THREE.RingGeometry(0.95, 1.85, 22, 1, -Math.PI * 0.45, Math.PI * 0.9);
    slashGeo.rotateX(Math.PI / 2);
    const slashMat = new THREE.MeshBasicMaterial({
      color: 0x58eeff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.slashMesh = new THREE.Mesh(slashGeo, slashMat);
    this.slashMesh.position.set(0, 1.15, 0.55);
    this.group.add(this.slashMesh);

    const startY = this.getGroundHeight(this.position.x, this.position.z);
    this.position.y = startY;
    this.group.position.copy(this.position);
    this.group.rotation.y = this.yaw;
    scene.add(this.group);

    this.bindInputs();
  }

  private mountGearCombat(inHand: boolean): void {
    if (inHand && this.handRightMount && this.handLeftMount) {
      this.handRightMount.add(this.swordModel);
      this.swordModel.position.set(0, -0.02, 0.04);
      this.swordModel.rotation.set(Math.PI * 0.46, 0, 0);

      this.handLeftMount.add(this.shieldModel);
      this.shieldModel.position.set(-0.08, 0.06, 0.08);
      this.shieldModel.rotation.set(0, -Math.PI * 0.45, 0);
    } else if (this.backSwordMount && this.backShieldMount) {
      this.backSwordMount.add(this.swordModel);
      this.swordModel.position.set(0.08, 0.08, -0.06);
      this.swordModel.rotation.set(0.18, 0, -0.58);

      this.backShieldMount.add(this.shieldModel);
      this.shieldModel.position.set(-0.02, 0.02, -0.10);
      this.shieldModel.rotation.set(0, Math.PI, 0);
    }
  }

  private bindInputs(): void {
    window.addEventListener('keydown', (e) => {
      if (!this.state.started || this.state.mapOpen) return;
      const code = e.code;
      this.keys.add(code);

      if (code === 'Space') {
        e.preventDefault();
        this.handleJumpOrGlide();
      } else if (code === 'KeyE') {
        this.actions.onInteract();
      } else if (code === 'KeyR') {
        this.actions.onCastRune(this.position.clone().add(new THREE.Vector3(0, 1.3, 0)), this.forward.clone());
      } else if (code === 'KeyC' || code === 'ControlLeft') {
        this.triggerDodge();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('mousedown', (e) => {
      if (!this.state.started || this.state.mapOpen) return;
      const target = e.target as HTMLElement;
      if (target.closest('button') || target.closest('.map-panel')) return;

      this.sound.init();

      if (e.button === 0) {
        if (this.isAiming) {
          this.fireBow();
        } else {
          this.triggerSwordAttack();
        }
        this.mouseDragging = true;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
      } else if (e.button === 2) {
        this.isAiming = true;
        this.bowModel.visible = true;
        this.swordModel.visible = false;
        this.shieldModel.visible = false;
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) {
        this.mouseDragging = false;
      } else if (e.button === 2) {
        this.isAiming = false;
        this.bowModel.visible = false;
        this.swordModel.visible = true;
        this.shieldModel.visible = true;
      }
    });

    window.addEventListener('contextmenu', (e) => {
      if (this.state.started) e.preventDefault();
    });

    window.addEventListener('mousemove', (e) => {
      if (!this.state.started || this.state.mapOpen) return;
      if (document.pointerLockElement) {
        this.camYaw -= e.movementX * 0.0028;
        this.camPitch = THREE.MathUtils.clamp(this.camPitch + e.movementY * 0.0024, -0.35, 1.05);
      } else if (this.mouseDragging) {
        const dx = e.clientX - this.lastMouseX;
        const dy = e.clientY - this.lastMouseY;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        this.camYaw -= dx * 0.0045;
        this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.0038, -0.35, 1.05);
      }
    });
  }

  public requestPointerLock(canvas: HTMLElement): void {
    canvas.addEventListener('dblclick', () => {
      if (this.state.started && !this.state.mapOpen && !document.pointerLockElement) {
        canvas.requestPointerLock?.();
      }
    });
  }

  private handleJumpOrGlide(): void {
    if (this.isClimbing) {
      // Leap upward on climbable wall / Sheikah Tower!
      if (this.state.stamina > 12) {
        this.position.y += 1.65;
        this.state.stamina = Math.max(0, this.state.stamina - 15);
        this.sound.playFootstep('stone');
      }
      return;
    }

    if (this.isGrounded) {
      this.velocity.y = 9.4;
      this.isGrounded = false;
      this.sound.playFootstep('grass');
    } else if (!this.isGliding && this.velocity.y < 3.5 && !this.state.staminaExhausted && this.state.stamina > 6) {
      this.isGliding = true;
      this.velocity.y = Math.max(this.velocity.y, -1.8);
      this.sound.playGale();
    } else if (this.isGliding) {
      this.isGliding = false;
    }
  }

  private triggerSwordAttack(): void {
    if (this.attackTimer > 0.1 || this.isGliding || this.isClimbing) return;
    this.mountGearCombat(true);
    this.attackCombo = (this.attackCombo % 3) + 1;
    this.attackTimer = 0.36;
    this.comboResetTimer = 1.1;
    this.sound.playSwordSlash(this.attackCombo);

    // Small heroic lunge forward
    this.velocity.x += this.forward.x * 5.2;
    this.velocity.z += this.forward.z * 5.2;

    const hitOrigin = this.position.clone().add(new THREE.Vector3(0, 1.1, 0)).addScaledVector(this.forward, 1.4);
    this.actions.onSwordSwing(hitOrigin, this.forward.clone(), this.attackCombo);
  }

  private fireBow(): void {
    this.sound.playBowShoot();
    // Shoot straight down the camera's crosshair direction!
    const aimDir = new THREE.Vector3(
      -Math.sin(this.camYaw) * Math.cos(this.camPitch),
      -Math.sin(this.camPitch) + 0.06,
      -Math.cos(this.camYaw) * Math.cos(this.camPitch)
    ).normalize();
    const origin = this.position.clone().add(new THREE.Vector3(0, 1.45, 0)).addScaledVector(aimDir, 0.7);
    this.actions.onBowFire(origin, aimDir);
  }

  private triggerDodge(): void {
    if (!this.isGrounded || this.dodgeTimer > 0 || this.state.stamina < 12) return;
    this.dodgeTimer = 0.42;
    this.invincibleTimer = 0.48;
    this.isDodging = true;
    this.state.stamina = Math.max(0, this.state.stamina - 14);
    this.velocity.x = this.forward.x * 13.5;
    this.velocity.z = this.forward.z * 13.5;
    this.sound.playFootstep('grass');
  }

  public launchGaleUpdraft(): void {
    this.isGrounded = false;
    this.isClimbing = false;
    this.velocity.y = 19.5;
    this.isGliding = true;
    this.sound.playGale();
  }

  public takeDamage(hearts: number, knockDir: THREE.Vector3): void {
    if (this.invincibleTimer > 0) return;
    if (this.isGuarding) {
      this.sound.playHit(false);
      this.velocity.addScaledVector(knockDir, 4.0);
      this.invincibleTimer = 0.35;
      return;
    }
    this.state.hearts = Math.max(0, this.state.hearts - hearts);
    this.invincibleTimer = 1.1;
    this.velocity.addScaledVector(knockDir, 8.5);
    this.velocity.y = 4.5;
    this.isGrounded = false;
    this.sound.playHit(true);

    if (this.state.hearts <= 0) {
      // Respawn peacefully at Resurrection Overlook with full hearts
      this.state.hearts = this.state.maxHearts;
      this.teleportTo(0, 86);
    }
  }

  public teleportTo(x: number, z: number, extraY = 0.2, snapCamYaw?: number, snapCamPitch?: number): void {
    const y = this.getGroundHeight(x, z) + extraY;
    this.position.set(x, y, z);
    this.velocity.set(0, 0, 0);
    this.isGliding = false;
    this.isClimbing = false;
    this.isGrounded = true;
    if (snapCamYaw !== undefined) this.camYaw = snapCamYaw;
    if (snapCamPitch !== undefined) this.camPitch = snapCamPitch;
    // Snap camera immediately so there's no jarring lag on fast travel
    const sinY = Math.sin(this.camYaw);
    const cosY = Math.cos(this.camYaw);
    const cosP = Math.cos(this.camPitch);
    const sinP = Math.sin(this.camPitch);
    this.camCurrentPos.set(
      this.position.x + sinY * cosP * 6.4,
      Math.max(getTerrainHeight(this.position.x + sinY * cosP * 6.4, this.position.z + cosY * cosP * 6.4) + 1.2, this.position.y + 2.15 + sinP * 6.4),
      this.position.z + cosY * cosP * 6.4
    );
    this.camCurrentLook.set(
      this.position.x - sinY * 3.5,
      this.position.y + 1.6,
      this.position.z - cosY * 3.5
    );
  }

  public getGroundHeight(x: number, z: number): number {
    let h = getTerrainHeight(x, z);

    // Check Temple of Time elevated stone podium floor (-10, 10)
    const dxT = x - (-10);
    const dzT = z - 10;
    if (Math.abs(dxT) < 8.4 && Math.abs(dzT) < 12.6) {
      h = Math.max(h, 11.4 + 2.05);
    }

    // Check Arched Stone Bridge deck height at (22, 34)
    const b = this.world.bridgeDeckBounds;
    const bx = x - b.x;
    const bz = z - b.z;
    const cosR = Math.cos(-b.rotY);
    const sinR = Math.sin(-b.rotY);
    const lx = bx * cosR - bz * sinR;
    const lz = bx * sinR + bz * cosR;
    if (Math.abs(lx) < b.halfLen && Math.abs(lz) < b.halfW) {
      const t = lx / b.halfLen;
      const deckY = b.baseY + (2.6 * (1 - t * t) + 0.55) * 1.08;
      h = Math.max(h, deckY);
    }

    // Check standable tower/watchtower top decks
    for (const c of this.world.colliders) {
      if (c.topStandable) {
        const d = Math.hypot(x - c.x, z - c.z);
        if (d < c.radius + 2.6 && this.position.y >= c.maxY - 1.2) {
          h = Math.max(h, c.maxY);
        }
      }
    }

    return h;
  }

  public update(dt: number, realDt: number, camera: THREE.PerspectiveCamera): void {
    this.animTime += dt;
    if (this.invincibleTimer > 0) this.invincibleTimer -= realDt;
    if (this.attackTimer > 0) this.attackTimer -= dt;
    if (this.comboResetTimer > 0) {
      this.comboResetTimer -= dt;
      if (this.comboResetTimer <= 0) {
        this.attackCombo = 0;
        this.mountGearCombat(false);
      }
    }
    if (this.dodgeTimer > 0) {
      this.dodgeTimer -= dt;
      if (this.dodgeTimer <= 0) this.isDodging = false;
    }

    // Keyboard camera rotation fallback (Q / E or Left / Right Arrows)
    if (this.keys.has('KeyQ') || this.keys.has('ArrowLeft')) this.camYaw += 1.9 * realDt;
    if (this.keys.has('KeyE') === false && this.keys.has('ArrowRight')) this.camYaw -= 1.9 * realDt;
    if (this.keys.has('ArrowUp')) this.camPitch = THREE.MathUtils.clamp(this.camPitch - 1.2 * realDt, -0.35, 1.05);
    if (this.keys.has('ArrowDown')) this.camPitch = THREE.MathUtils.clamp(this.camPitch + 1.2 * realDt, -0.35, 1.05);

    this.isGuarding = this.keys.has('KeyF') && !this.isAiming && !this.isGliding;
    if (this.isGuarding) this.mountGearCombat(true);

    // Mid-Air Bullet-Time Focus when aiming bow in the air!
    if (this.isAiming && !this.isGrounded && !this.state.staminaExhausted && this.state.stamina > 3) {
      this.state.slowMoFactor = 0.25;
      this.state.stamina = Math.max(0, this.state.stamina - 22 * realDt);
      if (this.state.stamina <= 0) this.state.staminaExhausted = true;
    } else {
      this.state.slowMoFactor = THREE.MathUtils.lerp(this.state.slowMoFactor, 1.0, Math.min(1, realDt * 10));
    }

    // Compute camera-aligned movement intent
    let ix = 0;
    let iz = 0;
    if (this.keys.has('KeyW')) iz -= 1;
    if (this.keys.has('KeyS')) iz += 1;
    if (this.keys.has('KeyA')) ix -= 1;
    if (this.keys.has('KeyD')) ix += 1;

    const hasInput = ix !== 0 || iz !== 0;
    const camFwd = new THREE.Vector3(-Math.sin(this.camYaw), 0, -Math.cos(this.camYaw));
    const camRight = new THREE.Vector3(Math.cos(this.camYaw), 0, -Math.sin(this.camYaw));
    const moveDir = new THREE.Vector3().addScaledVector(camFwd, -iz).addScaledVector(camRight, ix);
    if (moveDir.lengthSq() > 0.001) moveDir.normalize();

    const sprinting = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && hasInput && !this.isAiming && !this.state.staminaExhausted;

    // Stamina management
    if (this.isClimbing) {
      if (hasInput) this.state.stamina = Math.max(0, this.state.stamina - 13 * dt);
      if (this.state.stamina <= 0) {
        this.state.staminaExhausted = true;
        this.isClimbing = false;
      }
    } else if (this.isGliding) {
      this.state.stamina = Math.max(0, this.state.stamina - 7.5 * dt);
      if (this.state.stamina <= 0) {
        this.state.staminaExhausted = true;
        this.isGliding = false;
      }
    } else if (sprinting && this.isGrounded) {
      this.state.stamina = Math.max(0, this.state.stamina - 19 * dt);
      if (this.state.stamina <= 0) this.state.staminaExhausted = true;
    } else if (this.isGrounded) {
      this.state.stamina = Math.min(this.state.maxStamina, this.state.stamina + 34 * dt);
      if (this.state.staminaExhausted && this.state.stamina >= this.state.maxStamina * 0.98) {
        this.state.staminaExhausted = false;
      }
    }

    // Horizontal & Vertical Physics
    const baseSpeed = this.isAiming ? 3.5 : sprinting ? 11.8 : this.isGliding ? 11.5 : 6.8;

    if (this.isClimbing) {
      const climbUp = this.keys.has('KeyW') ? 1 : this.keys.has('KeyS') ? -1 : 0;
      const climbSide = this.keys.has('KeyD') ? 1 : this.keys.has('KeyA') ? -1 : 0;
      const rightTangent = new THREE.Vector3(0, 1, 0).cross(this.climbNormal).normalize();
      this.position.y += climbUp * 4.6 * dt;
      this.position.addScaledVector(rightTangent, climbSide * 3.0 * dt);
      this.velocity.set(0, 0, 0);

      // Check if we reached top of climbable tower or steep slope!
      let stillOnClimbable = false;
      for (const c of this.world.colliders) {
        if (!c.climbable) continue;
        const d = Math.hypot(this.position.x - c.x, this.position.z - c.z);
        if (d < c.radius + 1.1 && this.position.y < c.maxY - 0.1) {
          stillOnClimbable = true;
          this.climbNormal.set(this.position.x - c.x, 0, this.position.z - c.z).normalize();
          this.position.x = c.x + this.climbNormal.x * (c.radius + 0.42);
          this.position.z = c.z + this.climbNormal.z * (c.radius + 0.42);
          break;
        } else if (d < c.radius + 1.4 && this.position.y >= c.maxY - 0.1 && c.topStandable) {
          // Mantle cleanly onto the top platform of the Sheikah Tower!!
          this.isClimbing = false;
          this.position.y = c.maxY + 0.15;
          this.position.x = c.x + this.climbNormal.x * Math.max(0.8, c.radius - 0.4);
          this.position.z = c.z + this.climbNormal.z * Math.max(0.8, c.radius - 0.4);
          this.isGrounded = true;
          stillOnClimbable = false;
          break;
        }
      }
      if (!stillOnClimbable) {
        const slopeN = getTerrainNormal(this.position.x, this.position.z);
        const gh = this.getGroundHeight(this.position.x, this.position.z);
        if (slopeN.y >= 0.72 || this.position.y <= gh + 0.1) {
          this.isClimbing = false;
        }
      }
    } else {
      if (!this.isDodging) {
        const targetVx = hasInput ? moveDir.x * baseSpeed : 0;
        const targetVz = hasInput ? moveDir.z * baseSpeed : 0;
        const accel = this.isGrounded ? 14 : 5.5;
        this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, targetVx, Math.min(1, accel * dt));
        this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, targetVz, Math.min(1, accel * dt));
      }

      // Gravity & Paraglider gentle floating descent
      const grav = this.isGliding ? -4.2 : -25.0;
      this.velocity.y += grav * dt;
      if (this.isGliding && this.velocity.y < -2.4) {
        this.velocity.y = -2.4;
      }

      this.position.addScaledVector(this.velocity, dt);

      // Keep inside playable valley boundary (r < 146m)
      const radial = Math.hypot(this.position.x, this.position.z);
      if (radial > 146) {
        this.position.x = (this.position.x / radial) * 146;
        this.position.z = (this.position.z / radial) * 146;
      }

      // Cylinder collision & automatic Tower/Wall climbing latch!
      for (const c of this.world.colliders) {
        if (this.position.y >= c.maxY - 0.3 || this.position.y + 1.6 < c.minY) continue;
        const dx = this.position.x - c.x;
        const dz = this.position.z - c.z;
        const dist = Math.hypot(dx, dz);
        const minR = c.radius + 0.45;
        if (dist < minR && dist > 0.001) {
          const nx = dx / dist;
          const nz = dz / dist;
          this.position.x = c.x + nx * minR;
          this.position.z = c.z + nz * minR;

          if (c.climbable && this.keys.has('KeyW') && !this.state.staminaExhausted && this.state.stamina > 8) {
            this.isClimbing = true;
            this.isGliding = false;
            this.isGrounded = false;
            this.climbNormal.set(nx, 0, nz);
            this.yaw = Math.atan2(-nx, -nz);
          }
        }
      }

      // Ground / Water surface resolution
      const groundH = this.getGroundHeight(this.position.x, this.position.z);
      const swimH = WATER_LEVEL - 0.65;
      const floorH = Math.max(groundH, swimH);

      if (this.position.y <= floorH) {
        this.position.y = floorH;
        this.velocity.y = 0;
        this.isGrounded = true;
        this.isGliding = false;
      } else if (this.position.y > floorH + 0.35) {
        this.isGrounded = false;
      }
    }

    // Hero facing rotation
    if (this.isAiming) {
      this.yaw = this.camYaw + Math.PI;
    } else if (hasInput && !this.isClimbing) {
      const targetYaw = Math.atan2(moveDir.x, moveDir.z);
      let diff = targetYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.yaw += diff * Math.min(1, dt * 12);
    }

    this.forward.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)).normalize();
    this.group.position.copy(this.position);
    this.group.rotation.y = this.yaw;

    // Footstep Audio
    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (this.isGrounded && horizSpeed > 1.2) {
      this.footstepTimer -= dt * (sprinting ? 1.55 : 1.0);
      if (this.footstepTimer <= 0) {
        const surf = this.position.y <= WATER_LEVEL + 0.1 ? 'water' : Math.hypot(this.position.x - (-10), this.position.z - 10) < 12 ? 'stone' : 'grass';
        this.sound.playFootstep(surf);
        this.footstepTimer = 0.36;
      }
    }

    this.sound.update(realDt, this.position.y, horizSpeed, this.isGliding);
    this.animateHero(horizSpeed, sprinting);
    this.updateCamera(realDt, camera, sprinting);
  }

  private animateHero(speed: number, sprinting: boolean): void {
    const t = this.animTime;
    const runRatio = Math.min(1, speed / 9.5);
    const freq = sprinting ? 12.5 : 8.5;

    // Paraglider visibility
    this.gliderModel.visible = this.isGliding;
    if (this.isGliding) {
      this.gliderModel.rotation.z = Math.sin(t * 2.2) * 0.05;
    }

    // Sword slash crescent glow fade
    const slashMat = this.slashMesh.material as THREE.MeshBasicMaterial;
    if (this.attackTimer > 0.05) {
      const p = 1 - this.attackTimer / 0.36;
      slashMat.opacity = Math.sin(p * Math.PI) * 0.85;
      this.slashMesh.rotation.y = (this.attackCombo === 2 ? -1 : 1) * (-1.4 + p * 3.0);
      this.slashMesh.rotation.z = this.attackCombo === 3 ? 0.35 : -0.18;
    } else {
      slashMat.opacity = 0;
    }

    if (this.pelvis) {
      this.pelvis.position.y = 0.92 + (this.isGrounded ? Math.abs(Math.sin(t * freq)) * 0.05 * runRatio : 0);
    }

    if (this.torso) {
      this.torso.rotation.x = this.isGliding ? 0.25 : this.isClimbing ? 0.1 : runRatio * (sprinting ? 0.26 : 0.14);
      this.torso.rotation.y = this.attackTimer > 0 ? Math.sin((1 - this.attackTimer / 0.36) * Math.PI) * (this.attackCombo === 2 ? -0.9 : 0.9) : 0;
    }

    if (this.cape) {
      // Wind-fluttering traveler scarf!
      this.cape.rotation.x = 0.18 + runRatio * 0.55 + (this.isGliding ? 0.72 : 0) + Math.sin(t * 6.5) * 0.12;
    }

    if (this.legL && this.legR) {
      if (this.isGliding) {
        this.legL.rotation.x = 0.35 + Math.sin(t * 3) * 0.08;
        this.legR.rotation.x = 0.18 - Math.sin(t * 3) * 0.08;
      } else if (this.isClimbing) {
        this.legL.rotation.x = -0.45 + Math.sin(t * 8) * 0.35;
        this.legR.rotation.x = -0.45 - Math.sin(t * 8) * 0.35;
      } else if (!this.isGrounded) {
        this.legL.rotation.x = -0.4;
        this.legR.rotation.x = 0.25;
      } else {
        this.legL.rotation.x = Math.sin(t * freq) * 0.72 * runRatio;
        this.legR.rotation.x = -Math.sin(t * freq) * 0.72 * runRatio;
      }
    }

    if (this.armL && this.armR) {
      if (this.isGliding) {
        this.armL.rotation.set(-2.65, 0, -0.35);
        this.armR.rotation.set(-2.65, 0, 0.35);
      } else if (this.isAiming) {
        this.armL.rotation.set(-1.45, 0.2, 0.15);
        this.armR.rotation.set(-1.45, -0.35, -0.2);
      } else if (this.isClimbing) {
        this.armL.rotation.set(-2.1 + Math.sin(t * 8) * 0.5, 0, -0.15);
        this.armR.rotation.set(-2.1 - Math.sin(t * 8) * 0.5, 0, 0.15);
      } else if (this.attackTimer > 0) {
        const p = 1 - this.attackTimer / 0.36;
        const swing = -2.2 + p * 3.4;
        this.armR.rotation.set(swing, 0.3, this.attackCombo === 2 ? -0.8 : 0.7);
        this.armL.rotation.set(-0.7, 0.3, -0.2);
      } else if (this.isGuarding) {
        this.armL.rotation.set(-1.25, 0.65, 0.25);
        this.armR.rotation.set(-0.4, 0, 0.2);
      } else {
        this.armL.rotation.set(-Math.sin(t * freq) * 0.6 * runRatio, 0, -0.08);
        this.armR.rotation.set(Math.sin(t * freq) * 0.6 * runRatio, 0, 0.08);
      }
    }
  }

  private updateCamera(realDt: number, camera: THREE.PerspectiveCamera, sprinting: boolean): void {
    const dist = this.isAiming ? 3.0 : this.isGliding ? 8.2 : 6.4;
    const heightOff = this.isAiming ? 1.65 : 2.15;
    const sideOff = this.isAiming ? 0.85 : 0.0;

    const sinY = Math.sin(this.camYaw);
    const cosY = Math.cos(this.camYaw);
    const cosP = Math.cos(this.camPitch);
    const sinP = Math.sin(this.camPitch);

    const desiredPos = new THREE.Vector3(
      this.position.x + sinY * cosP * dist + cosY * sideOff,
      this.position.y + heightOff + sinP * dist,
      this.position.z + cosY * cosP * dist - sinY * sideOff
    );

    // Keep camera smoothly above terrain so it never clips into hillsides
    const camGround = getTerrainHeight(desiredPos.x, desiredPos.z) + 1.1;
    if (desiredPos.y < camGround) desiredPos.y = camGround;

    const desiredLook = new THREE.Vector3(
      this.position.x - sinY * (this.isAiming ? 16 : 3.5) + cosY * sideOff * 0.5,
      this.position.y + (this.isAiming ? 1.55 - sinP * 8 : 1.6),
      this.position.z - cosY * (this.isAiming ? 16 : 3.5) - sinY * sideOff * 0.5
    );

    const smooth = 1 - Math.exp(-realDt * (this.isAiming ? 16 : 9.5));
    this.camCurrentPos.lerp(desiredPos, smooth);
    this.camCurrentLook.lerp(desiredLook, smooth);

    camera.position.copy(this.camCurrentPos);
    camera.lookAt(this.camCurrentLook);

    const targetFov = this.isAiming ? 42 : this.isGliding ? 66 : sprinting ? 62 : 56;
    if (Math.abs(camera.fov - targetFov) > 0.1) {
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, realDt * 7));
      camera.updateProjectionMatrix();
    }
  }
}
