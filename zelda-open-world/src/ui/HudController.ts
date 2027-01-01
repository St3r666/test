import * as THREE from 'three';
import { GameState, RuneType, WorldInteractable, WorldLandmark } from '../types';
import { renderTerrainMapImage, WORLD_SIZE } from '../world/Terrain';

export class HudController {
  private readonly hudEl = document.getElementById('hud')!;
  private readonly heartsRow = document.getElementById('hearts-row')!;
  private readonly rupeeEl = document.getElementById('rupee-count')!;
  private readonly shrineEl = document.getElementById('shrine-count')!;
  private readonly korokEl = document.getElementById('korok-count')!;
  private readonly appleEl = document.getElementById('apple-count')!;
  private readonly timeIcon = document.getElementById('time-icon')!;
  private readonly timeLabel = document.getElementById('time-label')!;
  private readonly crosshair = document.getElementById('crosshair')!;
  private readonly staminaWrap = document.getElementById('stamina-wheel-wrap')!;
  private readonly staminaArc = document.getElementById('stamina-arc')!;
  private readonly slowmoBadge = document.getElementById('slowmo-badge')!;
  private readonly interactPrompt = document.getElementById('interact-prompt')!;
  private readonly interactText = document.getElementById('interact-text')!;
  private readonly toastEl = document.getElementById('toast-message')!;
  private readonly regionBanner = document.getElementById('region-banner')!;
  private readonly regionCn = document.getElementById('region-name-cn')!;
  private readonly regionEn = document.getElementById('region-name-en')!;
  private readonly coordsEl = document.getElementById('player-coords')!;
  private readonly mapModal = document.getElementById('map-modal')!;
  private readonly minimapCanvas = document.getElementById('minimap-canvas') as HTMLCanvasElement;
  private readonly worldmapCanvas = document.getElementById('worldmap-canvas') as HTMLCanvasElement;
  private readonly pointerHint = document.getElementById('pointer-hint')!;

  private readonly terrainMapImg: HTMLCanvasElement;
  private toastTimeout?: number;
  private bannerTimeout?: number;
  private lastHeartsKey = '';

  constructor(
    private readonly state: GameState,
    private readonly landmarks: WorldLandmark[],
    private readonly onFastTravel: (lm: WorldLandmark) => void
  ) {
    this.terrainMapImg = renderTerrainMapImage(512);

    document.getElementById('btn-close-map')?.addEventListener('click', () => {
      this.setMapOpen(false);
    });

    this.worldmapCanvas.addEventListener('click', (e) => {
      if (!this.state.mapOpen) return;
      const rect = this.worldmapCanvas.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / rect.width;
      const ny = (e.clientY - rect.top) / rect.height;
      const wx = (nx - 0.5) * WORLD_SIZE;
      const wz = (ny - 0.5) * WORLD_SIZE;

      let best: WorldLandmark | null = null;
      let bestD = 18;
      for (const lm of this.landmarks) {
        if ((lm.type === 'shrine' || lm.type === 'tower') && lm.activated) {
          const d = Math.hypot(lm.x - wx, lm.z - wz);
          if (d < bestD) {
            bestD = d;
            best = lm;
          }
        }
      }
      if (best) {
        this.setMapOpen(false);
        this.onFastTravel(best);
      }
    });
  }

  public showHud(): void {
    this.hudEl.classList.remove('hidden');
    this.pointerHint.classList.remove('hidden');
  }

  public setMapOpen(open: boolean, playerPos?: THREE.Vector3, playerYaw?: number): void {
    this.state.mapOpen = open;
    this.mapModal.classList.toggle('hidden', !open);
    if (open && document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    if (open && playerPos && playerYaw !== undefined) {
      this.drawWorldMap(playerPos, playerYaw);
    }
  }

  public showRegionBanner(cn: string, en: string): void {
    this.regionCn.textContent = cn;
    this.regionEn.textContent = en;
    this.regionBanner.classList.remove('hidden');
    // Restart animation cleanly
    this.regionBanner.style.animation = 'none';
    void this.regionBanner.offsetWidth;
    this.regionBanner.style.animation = '';
    if (this.bannerTimeout) window.clearTimeout(this.bannerTimeout);
    this.bannerTimeout = window.setTimeout(() => {
      this.regionBanner.classList.add('hidden');
    }, 4300);
  }

  public showToast(msg: string): void {
    this.toastEl.textContent = msg;
    this.toastEl.classList.remove('hidden');
    if (this.toastTimeout) window.clearTimeout(this.toastTimeout);
    this.toastTimeout = window.setTimeout(() => {
      this.toastEl.classList.add('hidden');
    }, 3400);
  }

  public setActiveRune(rune: RuneType): void {
    this.state.activeRune = rune;
    const idxMap: Record<RuneType, string> = { bomb: '0', stasis: '1', gale: '2' };
    document.querySelectorAll('.rune-slot').forEach((el) => {
      const slot = el as HTMLElement;
      if (slot.dataset.rune === 'eat') return;
      slot.classList.toggle('active', slot.dataset.rune === idxMap[rune]);
    });
  }

  public update(
    playerPos: THREE.Vector3,
    playerYaw: number,
    camera: THREE.PerspectiveCamera,
    isAiming: boolean,
    nearestInteractable: WorldInteractable | null
  ): void {
    // Hearts rendering (only rebuild DOM when values change)
    const hKey = `${this.state.hearts}/${this.state.maxHearts}`;
    if (hKey !== this.lastHeartsKey) {
      this.lastHeartsKey = hKey;
      this.heartsRow.innerHTML = '';
      for (let i = 0; i < this.state.maxHearts; i++) {
        const full = i < this.state.hearts;
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '0 0 24 22');
        svg.setAttribute('class', `heart-icon ${full ? 'full' : 'empty'}`);
        svg.innerHTML =
          '<path d="M12 20.5L3.6 12.2C1.2 9.8 1.2 5.9 3.6 3.5C5.9 1.2 9.6 1.2 12 3.8C14.4 1.2 18.1 1.2 20.4 3.5C22.8 5.9 22.8 9.8 20.4 12.2L12 20.5Z" stroke-width="1.6"/>';
        this.heartsRow.appendChild(svg);
      }
    }

    this.rupeeEl.textContent = String(this.state.rupees);
    this.shrineEl.textContent = `${this.state.shrinesActivated} / 3`;
    this.korokEl.textContent = `${this.state.koroksFound} / 5`;
    this.appleEl.textContent = String(this.state.apples);

    // Time of Day clock
    const hrs = Math.floor(this.state.timeOfDay) % 24;
    const mins = Math.floor((this.state.timeOfDay % 1) * 60);
    this.timeLabel.textContent = `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
    this.timeIcon.textContent = hrs >= 6 && hrs < 17 ? '☀' : hrs >= 17 && hrs < 20 ? '🌇' : '☾';

    // Aiming & Bullet-Time Focus
    this.crosshair.classList.toggle('hidden', !isAiming);
    this.slowmoBadge.classList.toggle('hidden', this.state.slowMoFactor > 0.65);

    // World-projected circular green Stamina Wheel beside Hero when < 99%
    if (this.state.stamina < this.state.maxStamina * 0.995) {
      const proj = playerPos.clone().add(new THREE.Vector3(0, 1.85, 0)).project(camera);
      const sx = (proj.x * 0.5 + 0.5) * window.innerWidth + 52;
      const sy = (-proj.y * 0.5 + 0.5) * window.innerHeight - 16;
      this.staminaWrap.style.left = `${Math.max(44, Math.min(window.innerWidth - 44, sx))}px`;
      this.staminaWrap.style.top = `${Math.max(44, Math.min(window.innerHeight - 44, sy))}px`;
      this.staminaWrap.classList.remove('hidden');

      const ratio = Math.max(0, this.state.stamina / this.state.maxStamina);
      const circ = 150.8;
      this.staminaArc.style.strokeDashoffset = String(circ * (1 - ratio));
      this.staminaArc.classList.toggle('low', this.state.staminaExhausted || ratio < 0.25);
    } else {
      this.staminaWrap.classList.add('hidden');
    }

    // Interactable prompt
    if (nearestInteractable) {
      this.interactText.textContent = nearestInteractable.label;
      this.interactPrompt.classList.remove('hidden');
    } else {
      this.interactPrompt.classList.add('hidden');
    }

    this.coordsEl.textContent = `${Math.round(playerPos.x)}, ${Math.round(-playerPos.z)} · ${Math.round(playerPos.y)}m`;

    // Render Mini-Map & Full World Map (if open)
    this.drawMiniMap(playerPos, playerYaw);
    if (this.state.mapOpen) {
      this.drawWorldMap(playerPos, playerYaw);
    }
  }

  private drawMiniMap(playerPos: THREE.Vector3, playerYaw: number): void {
    const ctx = this.minimapCanvas.getContext('2d');
    if (!ctx) return;
    const w = this.minimapCanvas.width;
    const h = this.minimapCanvas.height;
    ctx.clearRect(0, 0, w, h);

    // Map player position onto terrainMapImg (512x512)
    const imgSize = this.terrainMapImg.width;
    const px = ((playerPos.x / WORLD_SIZE) + 0.5) * imgSize;
    const pz = ((playerPos.z / WORLD_SIZE) + 0.5) * imgSize;
    const viewSpan = 165; // local zoom radius in image pixels

    ctx.save();
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w / 2, 0, Math.PI * 2);
    ctx.clip();

    ctx.drawImage(
      this.terrainMapImg,
      px - viewSpan / 2,
      pz - viewSpan / 2,
      viewSpan,
      viewSpan,
      0,
      0,
      w,
      h
    );

    // Draw landmark pins relative to player
    const scale = w / ((viewSpan / imgSize) * WORLD_SIZE);
    for (const lm of this.landmarks) {
      const mx = w / 2 + (lm.x - playerPos.x) * scale;
      const my = h / 2 + (lm.z - playerPos.z) * scale;
      if (mx < -10 || mx > w + 10 || my < -10 || my > h + 10) continue;
      this.drawLandmarkIcon(ctx, lm, mx, my, 4.5);
    }

    // Player heading chevron at center
    ctx.translate(w / 2, h / 2);
    ctx.rotate(-playerYaw + Math.PI);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0c1824';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5.5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5.5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  private drawWorldMap(playerPos: THREE.Vector3, playerYaw: number): void {
    const ctx = this.worldmapCanvas.getContext('2d');
    if (!ctx) return;
    const w = this.worldmapCanvas.width;
    const h = this.worldmapCanvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(this.terrainMapImg, 0, 0, w, h);

    // Subtle Sheikah Slate cyan grid overlay
    ctx.strokeStyle = 'rgba(66, 232, 255, 0.14)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 8; i++) {
      const p = (w / 8) * i;
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(w, p); ctx.stroke();
    }

    // Landmarks + Labels
    for (const lm of this.landmarks) {
      const mx = ((lm.x / WORLD_SIZE) + 0.5) * w;
      const my = ((lm.z / WORLD_SIZE) + 0.5) * h;
      this.drawLandmarkIcon(ctx, lm, mx, my, 7);

      ctx.font = '600 12px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      const labelY = lm.type === 'camp' ? my - 11 : lm.type === 'grove' ? my + 34 : my + 20;
      ctx.fillStyle = 'rgba(8, 14, 22, 0.85)';
      ctx.fillText(lm.nameCn, mx + 1, labelY + 1);
      ctx.fillStyle = lm.activated ? '#5ef2ff' : '#f7f1de';
      ctx.fillText(lm.nameCn, mx, labelY);
    }

    // Player marker
    const px = ((playerPos.x / WORLD_SIZE) + 0.5) * w;
    const py = ((playerPos.z / WORLD_SIZE) + 0.5) * h;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-playerYaw + Math.PI);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#091420';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(7, 8);
    ctx.lineTo(0, 4);
    ctx.lineTo(-7, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawLandmarkIcon(ctx: CanvasRenderingContext2D, lm: WorldLandmark, x: number, y: number, r: number): void {
    ctx.save();
    if (lm.type === 'shrine') {
      ctx.fillStyle = lm.activated ? '#3ae8ff' : '#ff9830';
      ctx.strokeStyle = '#0b141e';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x, y - r * 1.3);
      ctx.lineTo(x + r, y);
      ctx.lineTo(x, y + r * 1.3);
      ctx.lineTo(x - r, y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (lm.type === 'tower') {
      ctx.fillStyle = lm.activated ? '#3ae8ff' : '#f0d27a';
      ctx.strokeStyle = '#0b141e';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(x, y, r * 1.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (lm.type === 'temple') {
      ctx.fillStyle = '#f2ead4';
      ctx.strokeStyle = '#2d2618';
      ctx.lineWidth = 1.5;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
      ctx.strokeRect(x - r, y - r, r * 2, r * 2);
    } else if (lm.type === 'camp') {
      ctx.fillStyle = '#ff6b2b';
      ctx.beginPath();
      ctx.arc(x, y, r * 0.85, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = lm.type === 'grove' ? '#ff9ec2' : '#d2c8aa';
      ctx.beginPath();
      ctx.arc(x, y, r * 0.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
