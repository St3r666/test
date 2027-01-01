import * as THREE from 'three';
import { AssetLibrary } from '../world/AssetLoader';
import { getTerrainHeight } from '../world/Terrain';
import { SoundEngine } from '../audio/SoundEngine';

interface EnemyEntity {
  id: string;
  kind: 'raider' | 'sentinel';
  mesh: THREE.Group;
  homePos: THREE.Vector3;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  hp: number;
  maxHp: number;
  yaw: number;
  attackCooldown: number;
  staggerTimer: number;
  stasisTimer: number;
  laserCharge: number;
  laserLine?: THREE.Line;
  stasisRing?: THREE.Mesh;
  alive: boolean;
  respawnTimer: number;
  armR?: THREE.Object3D;
  legL?: THREE.Object3D;
  legR?: THREE.Object3D;
  sentinelBody?: THREE.Object3D;
}

interface ArrowProj {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  fromEnemy: boolean;
}

interface BombEntity {
  mesh: THREE.Mesh;
  light: THREE.PointLight;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  fuse: number;
}

interface ShockwaveVfx {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
  maxScale: number;
}

export class EnemyAndCombatSystem {
  private readonly enemies: EnemyEntity[] = [];
  private readonly arrows: ArrowProj[] = [];
  private readonly bombs: BombEntity[] = [];
  private readonly shockwaves: ShockwaveVfx[] = [];
  private animTime = 0;

  constructor(
    private readonly scene: THREE.Scene,
    assets: AssetLibrary,
    private readonly sound: SoundEngine,
    private readonly onRewardRupees: (amount: number, msg: string) => void
  ) {
    // Spawn Woodland Raiders guarding the Raider Camp, Valley Trail & Bridge Approach
    const raiderSpawns: Array<[number, number]> = [
      [-45, -14],
      [-51, -11],
      [-41, -19],
      [-26, 36],
      [14, 18],
      [58, 42],
    ];

    raiderSpawns.forEach(([x, z], idx) => {
      const mesh = assets.clone('enemy_raider');
      const y = getTerrainHeight(x, z);
      mesh.position.set(x, y, z);
      scene.add(mesh);

      const stasisRing = this.createStasisRing();
      stasisRing.visible = false;
      mesh.add(stasisRing);

      this.enemies.push({
        id: `raider_${idx}`,
        kind: 'raider',
        mesh,
        homePos: new THREE.Vector3(x, y, z),
        pos: new THREE.Vector3(x, y, z),
        vel: new THREE.Vector3(),
        hp: 60,
        maxHp: 60,
        yaw: idx * 1.1,
        attackCooldown: 0,
        staggerTimer: 0,
        stasisTimer: 0,
        laserCharge: 0,
        stasisRing,
        alive: true,
        respawnTimer: 0,
        armR: mesh.getObjectByName('ArmR'),
        legL: mesh.getObjectByName('LegL'),
        legR: mesh.getObjectByName('LegR'),
      });
    });

    // Spawn 2 Ancient Hovering Sentinels guarding the Northern Ruins & Ancient Highland!
    const sentinelSpawns: Array<[number, number]> = [
      [-14, -34],
      [26, -48],
    ];

    sentinelSpawns.forEach(([x, z], idx) => {
      const mesh = assets.clone('enemy_sentinel');
      const y = getTerrainHeight(x, z) + 1.2;
      mesh.position.set(x, y, z);
      scene.add(mesh);

      const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
      const lineMat = new THREE.LineBasicMaterial({ color: 0xff2244, transparent: true, opacity: 0.85 });
      const laserLine = new THREE.Line(lineGeo, lineMat);
      laserLine.visible = false;
      laserLine.frustumCulled = false;
      scene.add(laserLine);

      const stasisRing = this.createStasisRing();
      stasisRing.visible = false;
      mesh.add(stasisRing);

      this.enemies.push({
        id: `sentinel_${idx}`,
        kind: 'sentinel',
        mesh,
        homePos: new THREE.Vector3(x, y, z),
        pos: new THREE.Vector3(x, y, z),
        vel: new THREE.Vector3(),
        hp: 100,
        maxHp: 100,
        yaw: 0,
        attackCooldown: 1.5,
        staggerTimer: 0,
        stasisTimer: 0,
        laserCharge: 0,
        laserLine,
        stasisRing,
        alive: true,
        respawnTimer: 0,
        sentinelBody: mesh.getObjectByName('SentinelBody'),
      });
    });
  }

  private createStasisRing(): THREE.Mesh {
    const geo = new THREE.TorusGeometry(1.1, 0.06, 8, 24);
    geo.rotateX(Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffd23a,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.y = 1.1;
    return m;
  }

  public spawnShockwave(pos: THREE.Vector3, color: number, maxScale = 7.5, maxAge = 0.55): void {
    const geo = new THREE.SphereGeometry(0.6, 16, 12);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      wireframe: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(pos);
    this.scene.add(mesh);
    this.shockwaves.push({ mesh, age: 0, maxAge, maxScale });
  }

  public handlePlayerSwordSwing(origin: THREE.Vector3, forward: THREE.Vector3, combo: number): void {
    const dmg = combo === 3 ? 34 : 22;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const d = e.pos.distanceTo(origin);
      if (d < 3.4) {
        this.damageEnemy(e, dmg, forward.clone().multiplyScalar(combo === 3 ? 12 : 6.5));
      }
    }
  }

  public spawnArrow(origin: THREE.Vector3, dir: THREE.Vector3, fromEnemy = false): void {
    const geo = new THREE.CylinderGeometry(0.035, 0.035, 1.05, 6);
    geo.rotateX(Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: fromEnemy ? 0xff2855 : 0x56f0ff,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(origin);
    mesh.lookAt(origin.clone().add(dir));
    this.scene.add(mesh);

    const speed = fromEnemy ? 34 : 56;
    this.arrows.push({
      mesh,
      vel: dir.clone().multiplyScalar(speed),
      life: 3.5,
      fromEnemy,
    });
  }

  public spawnOrDetonateBomb(origin: THREE.Vector3, forward: THREE.Vector3): string {
    if (this.bombs.length > 0) {
      // Detonate active Sheikah Remote Bomb!
      for (const b of this.bombs) {
        this.detonateBomb(b);
      }
      this.bombs.length = 0;
      return '遥控炸弹引爆！';
    }

    const geo = new THREE.IcosahedronGeometry(0.36, 1);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x26e8ff,
      emissive: 0x16bfff,
      emissiveIntensity: 3.2,
      roughness: 0.2,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(origin).addScaledVector(forward, 1.1);
    this.scene.add(mesh);

    const light = new THREE.PointLight(0x38e4ff, 4.0, 14);
    light.position.copy(mesh.position);
    this.scene.add(light);

    this.bombs.push({
      mesh,
      light,
      pos: mesh.position.clone(),
      vel: forward.clone().multiplyScalar(13).add(new THREE.Vector3(0, 6.2, 0)),
      fuse: 8.0,
    });
    this.sound.playDiscoveryFanfare();
    return '已投掷希卡遥控炸弹 (再按 R 引爆)';
  }

  private detonateBomb(b: BombEntity): void {
    this.scene.remove(b.mesh);
    this.scene.remove(b.light);
    this.spawnShockwave(b.pos, 0x3ae8ff, 9.5, 0.55);
    this.sound.playExplosion();

    for (const e of this.enemies) {
      if (!e.alive) continue;
      const dist = e.pos.distanceTo(b.pos);
      if (dist < 10.5) {
        const knock = e.pos.clone().sub(b.pos).setY(0.5).normalize().multiplyScalar(15);
        this.damageEnemy(e, 55, knock);
      }
    }
  }

  public castStasis(playerPos: THREE.Vector3): string {
    let froze = 0;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      if (e.pos.distanceTo(playerPos) < 22) {
        e.stasisTimer = 5.5;
        if (e.stasisRing) e.stasisRing.visible = true;
        this.spawnShockwave(e.pos.clone().add(new THREE.Vector3(0, 1, 0)), 0xffd23a, 3.8, 0.45);
        froze++;
      }
    }
    this.sound.playDiscoveryFanfare();
    return froze > 0 ? `静止器锁定了 ${froze} 个敌人！` : '静止器释放 (附近暂无敌人)';
  }

  private damageEnemy(e: EnemyEntity, dmg: number, knock: THREE.Vector3): void {
    e.hp -= dmg;
    e.staggerTimer = 0.35;
    e.vel.add(knock);
    this.sound.playHit(dmg >= 32);
    this.spawnShockwave(e.pos.clone().add(new THREE.Vector3(0, 1.1, 0)), 0x62f0ff, 2.5, 0.25);

    if (e.hp <= 0) {
      e.alive = false;
      e.mesh.visible = false;
      if (e.laserLine) e.laserLine.visible = false;
      e.respawnTimer = 35;
      this.spawnShockwave(e.pos.clone().add(new THREE.Vector3(0, 1.0, 0)), 0xff7838, 4.8, 0.5);
      const reward = e.kind === 'sentinel' ? 40 : 15;
      const label = e.kind === 'sentinel' ? '古代守护哨兵' : '波克布林掠夺者';
      this.onRewardRupees(reward, `击败 ${label}！获得 +${reward} 卢比`);
    }
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    onPlayerHit: (hearts: number, knockDir: THREE.Vector3) => void
  ): void {
    this.animTime += dt;

    // Update shockwave VFX
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.age += dt;
      const p = s.age / s.maxAge;
      if (p >= 1) {
        this.scene.remove(s.mesh);
        this.shockwaves.splice(i, 1);
      } else {
        const sc = 0.5 + p * s.maxScale;
        s.mesh.scale.setScalar(sc);
        (s.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.65;
      }
    }

    // Update active Remote Bombs
    for (let i = this.bombs.length - 1; i >= 0; i--) {
      const b = this.bombs[i];
      b.fuse -= dt;
      b.vel.y -= 20 * dt;
      b.pos.addScaledVector(b.vel, dt);
      const gh = getTerrainHeight(b.pos.x, b.pos.z) + 0.36;
      if (b.pos.y <= gh) {
        b.pos.y = gh;
        b.vel.y = Math.abs(b.vel.y) * 0.3;
        b.vel.x *= 0.72;
        b.vel.z *= 0.72;
      }
      b.mesh.position.copy(b.pos);
      b.mesh.rotation.y += dt * 3;
      b.light.position.copy(b.pos);
      if (b.fuse <= 0) {
        this.detonateBomb(b);
        this.bombs.splice(i, 1);
      }
    }

    // Update Arrows & Sentinel Plasma Bolts
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i];
      a.life -= dt;
      if (!a.fromEnemy) a.vel.y -= 13.5 * dt;
      const prev = a.mesh.position.clone();
      a.mesh.position.addScaledVector(a.vel, dt);
      a.mesh.lookAt(a.mesh.position.clone().add(a.vel));

      let remove = a.life <= 0 || a.mesh.position.y < getTerrainHeight(a.mesh.position.x, a.mesh.position.z);

      if (!remove && !a.fromEnemy) {
        for (const e of this.enemies) {
          if (!e.alive) continue;
          if (a.mesh.position.distanceTo(e.pos.clone().add(new THREE.Vector3(0, 1.1, 0))) < 1.35) {
            this.damageEnemy(e, 34, a.vel.clone().normalize().multiplyScalar(8));
            remove = true;
            break;
          }
        }
      } else if (!remove && a.fromEnemy) {
        if (a.mesh.position.distanceTo(playerPos.clone().add(new THREE.Vector3(0, 1.0, 0))) < 1.2) {
          onPlayerHit(1, a.vel.clone().setY(0).normalize());
          this.spawnShockwave(prev, 0xff2244, 3.2, 0.35);
          remove = true;
        }
      }

      if (remove) {
        this.scene.remove(a.mesh);
        this.arrows.splice(i, 1);
      }
    }

    // Update Enemies AI & Animations
    for (const e of this.enemies) {
      if (!e.alive) {
        e.respawnTimer -= dt;
        if (e.respawnTimer <= 0) {
          e.alive = true;
          e.hp = e.maxHp;
          e.pos.copy(e.homePos);
          e.vel.set(0, 0, 0);
          e.mesh.visible = true;
        }
        continue;
      }

      if (e.stasisTimer > 0) {
        e.stasisTimer -= dt;
        if (e.stasisRing) {
          e.stasisRing.rotation.z += dt * 4;
          if (e.stasisTimer <= 0) e.stasisRing.visible = false;
        }
        continue;
      }

      if (e.staggerTimer > 0) e.staggerTimer -= dt;
      if (e.attackCooldown > 0) e.attackCooldown -= dt;

      const toPlayer = playerPos.clone().sub(e.pos);
      const distPlayer = toPlayer.length();

      if (e.kind === 'raider') {
        if (distPlayer < 22 && e.staggerTimer <= 0) {
          const dir = toPlayer.clone().setY(0).normalize();
          e.yaw = Math.atan2(dir.x, dir.z);
          if (distPlayer > 2.4) {
            e.vel.x = THREE.MathUtils.lerp(e.vel.x, dir.x * 5.0, Math.min(1, dt * 6));
            e.vel.z = THREE.MathUtils.lerp(e.vel.z, dir.z * 5.0, Math.min(1, dt * 6));
          } else {
            e.vel.x *= 0.8;
            e.vel.z *= 0.8;
            if (e.attackCooldown <= 0) {
              e.attackCooldown = 1.65;
              onPlayerHit(1, dir);
            }
          }
        } else {
          // Gentle patrol circle near camp
          const patrolTarget = e.homePos.clone().add(
            new THREE.Vector3(Math.cos(this.animTime * 0.45 + e.homePos.x) * 4.5, 0, Math.sin(this.animTime * 0.45 + e.homePos.z) * 4.5)
          );
          const toP = patrolTarget.sub(e.pos).setY(0);
          if (toP.length() > 0.5) {
            toP.normalize();
            e.yaw = Math.atan2(toP.x, toP.z);
            e.vel.x = THREE.MathUtils.lerp(e.vel.x, toP.x * 2.1, Math.min(1, dt * 4));
            e.vel.z = THREE.MathUtils.lerp(e.vel.z, toP.z * 2.1, Math.min(1, dt * 4));
          }
        }

        e.pos.x += e.vel.x * dt;
        e.pos.z += e.vel.z * dt;
        e.vel.x *= Math.pow(0.15, dt);
        e.vel.z *= Math.pow(0.15, dt);
        e.pos.y = getTerrainHeight(e.pos.x, e.pos.z);

        e.mesh.position.copy(e.pos);
        e.mesh.rotation.y = e.yaw;

        const spd = Math.hypot(e.vel.x, e.vel.z);
        if (e.legL && e.legR) {
          e.legL.rotation.x = Math.sin(this.animTime * 8) * Math.min(0.6, spd * 0.14);
          e.legR.rotation.x = -Math.sin(this.animTime * 8) * Math.min(0.6, spd * 0.14);
        }
        if (e.armR) {
          e.armR.rotation.x = e.attackCooldown > 1.25 ? -1.8 + (1.65 - e.attackCooldown) * 4.5 : -0.35 + Math.sin(this.animTime * 5) * 0.2;
        }
      } else {
        // Hovering Ancient Sentinel with Guardian targeting laser!
        const hoverY = getTerrainHeight(e.pos.x, e.pos.z) + 2.0 + Math.sin(this.animTime * 2.6 + e.homePos.x) * 0.35;
        e.pos.y = hoverY;
        e.mesh.position.copy(e.pos);

        if (distPlayer < 30) {
          const dir = toPlayer.clone().setY(0).normalize();
          e.yaw = Math.atan2(dir.x, dir.z);
          e.mesh.rotation.y = e.yaw;

          e.laserCharge += dt;
          if (e.laserLine) {
            e.laserLine.visible = true;
            const eyePos = e.pos.clone().add(new THREE.Vector3(0, 1.35, 0));
            const targetPos = playerPos.clone().add(new THREE.Vector3(0, 1.05, 0));
            e.laserLine.geometry.setFromPoints([eyePos, targetPos]);
          }
          if (e.laserCharge >= 2.6) {
            e.laserCharge = 0;
            const eyePos = e.pos.clone().add(new THREE.Vector3(0, 1.35, 0));
            const shotDir = playerPos.clone().add(new THREE.Vector3(0, 1.0, 0)).sub(eyePos).normalize();
            this.spawnArrow(eyePos, shotDir, true);
            this.sound.playBowShoot();
          }
        } else {
          e.laserCharge = 0;
          if (e.laserLine) e.laserLine.visible = false;
          e.mesh.rotation.y += dt * 0.55;
        }
      }
    }
  }
}
