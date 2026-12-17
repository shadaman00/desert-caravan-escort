import { ARENA_CANVAS_H, ARENA_CANVAS_W } from '@/data/arenaMapData';
import { INPUT_BUFFER_DODGE_SEC, INPUT_BUFFER_STANDARD_SEC } from '@/data/masterData';

export type BufferedActionKind =
  | 'TURRET_CYCLE'
  | 'TURRET_0'
  | 'TURRET_1'
  | 'TURRET_2'
  | 'WAGON_DASH'
  | 'CAPTAIN_ULTIMATE';

export interface BufferedTap {
  x: number;
  y: number;
  remainingSec: number;
}

export interface CanvasTouchPoint {
  readonly x: number;
  readonly y: number;
  readonly clientX: number;
  readonly clientY: number;
}

export interface InputCallbacks {
  onPauseToggle?: () => void;
  onFullscreenToggle?: () => void;
  onCanvasTouch?: (pt: CanvasTouchPoint) => boolean | void;
}

/**
 * Handles 360-degree WASD/Arrow + virtual joystick steering and buffered action triggers
 * over the 960 x 396 Zone 2 arena canvas.
 */
export class InputManager {
  private readonly canvas: HTMLCanvasElement;
  private readonly callbacks: InputCallbacks;
  private readonly actionBuffers = new Map<BufferedActionKind, number>();
  private readonly pressedKeys = new Set<string>();
  private readonly cleanups: Array<() => void> = [];
  private readonly moveVecOut = { x: 0, y: 0 };
  private pendingTap: BufferedTap | null = null;

  private joyVecX = 0;
  private joyVecY = 0;
  private activeJoyPointerId: number | null = null;
  private lastDownTargetLocked = false;
  private logicalW = ARENA_CANVAS_W;
  private logicalH = ARENA_CANVAS_H;

  public pointerX = ARENA_CANVAS_W * 0.5;
  public pointerY = ARENA_CANVAS_H * 0.5;
  public isPointerDown = false;

  constructor(canvas: HTMLCanvasElement, callbacks: InputCallbacks = {}) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.bindEvents();
  }

  public setLogicalSize(width: number, height: number): void {
    if (width > 0 && height > 0) {
      this.logicalW = width;
      this.logicalH = height;
    }
  }

  private clientToBattlefield(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return { x: 0, y: 0 };
    }
    const nx = ((clientX - rect.left) / rect.width) * this.logicalW;
    const ny = ((clientY - rect.top) / rect.height) * this.logicalH;
    return {
      x: Math.max(0, Math.min(this.logicalW, nx)),
      y: Math.max(0, Math.min(this.logicalH, ny)),
    };
  }

  private bindEvents(): void {
    const onPointerDown = (e: PointerEvent) => {
      if (e.button === 2) {
        this.bufferAction('WAGON_DASH', INPUT_BUFFER_DODGE_SEC);
        return;
      }
      const pt = this.clientToBattlefield(e.clientX, e.clientY);
      this.pointerX = pt.x;
      this.pointerY = pt.y;
      this.isPointerDown = true;
      if (this.callbacks.onCanvasTouch) {
        const res = this.callbacks.onCanvasTouch({
          x: pt.x,
          y: pt.y,
          clientX: e.clientX,
          clientY: e.clientY,
        });
        this.lastDownTargetLocked = res === false;
        this.pendingTap = null;
      } else {
        this.lastDownTargetLocked = false;
        this.pendingTap = {
          x: pt.x,
          y: pt.y,
          remainingSec: INPUT_BUFFER_STANDARD_SEC,
        };
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const pt = this.clientToBattlefield(e.clientX, e.clientY);
      this.pointerX = pt.x;
      this.pointerY = pt.y;
    };

    const onPointerUp = () => {
      this.isPointerDown = false;
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    this.canvas.addEventListener('pointerdown', onPointerDown);
    this.canvas.addEventListener('pointermove', onPointerMove);
    this.canvas.addEventListener('pointerup', onPointerUp);
    this.canvas.addEventListener('pointercancel', onPointerUp);
    this.canvas.addEventListener('contextmenu', onContextMenu);
    this.cleanups.push(() => {
      this.canvas.removeEventListener('pointerdown', onPointerDown);
      this.canvas.removeEventListener('pointermove', onPointerMove);
      this.canvas.removeEventListener('pointerup', onPointerUp);
      this.canvas.removeEventListener('pointercancel', onPointerUp);
      this.canvas.removeEventListener('contextmenu', onContextMenu);
    });

    if (typeof window !== 'undefined') {
      const onKeyDown = (e: KeyboardEvent) => {
        const target = e.target as HTMLElement | null;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

        const keyLower = e.key.toLowerCase();
        if (
          keyLower === 'w' ||
          keyLower === 'a' ||
          keyLower === 's' ||
          keyLower === 'd' ||
          e.key === 'ArrowUp' ||
          e.key === 'ArrowDown' ||
          e.key === 'ArrowLeft' ||
          e.key === 'ArrowRight'
        ) {
          if (e.key.startsWith('Arrow')) {
            e.preventDefault();
          }
          this.pressedKeys.add(e.key.startsWith('Arrow') ? e.key : keyLower);
          return;
        }

        switch (e.key) {
          case '1':
            this.bufferAction('TURRET_0', INPUT_BUFFER_STANDARD_SEC);
            break;
          case '2':
            this.bufferAction('TURRET_1', INPUT_BUFFER_STANDARD_SEC);
            break;
          case '3':
            this.bufferAction('TURRET_2', INPUT_BUFFER_STANDARD_SEC);
            break;
          case 'q':
          case 'Q':
            this.bufferAction('TURRET_CYCLE', INPUT_BUFFER_STANDARD_SEC);
            break;
          case ' ':
            e.preventDefault();
            this.bufferAction('WAGON_DASH', INPUT_BUFFER_DODGE_SEC);
            break;
          case 'e':
          case 'E':
          case 'r':
          case 'R':
            this.bufferAction('CAPTAIN_ULTIMATE', INPUT_BUFFER_STANDARD_SEC);
            break;
          case 'v':
          case 'V':
            this.callbacks.onFullscreenToggle?.();
            break;
          case 'p':
          case 'P':
          case 'Escape':
            this.callbacks.onPauseToggle?.();
            break;
        }
      };

      const onKeyUp = (e: KeyboardEvent) => {
        const keyLower = e.key.toLowerCase();
        this.pressedKeys.delete(e.key);
        this.pressedKeys.delete(keyLower);
      };

      const onBlur = () => {
        this.pressedKeys.clear();
        this.joyVecX = 0;
        this.joyVecY = 0;
        this.activeJoyPointerId = null;
      };

      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      window.addEventListener('blur', onBlur);
      this.cleanups.push(() => {
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
        window.removeEventListener('blur', onBlur);
      });
    }
  }

  public bindJoystick(baseEl: HTMLElement, knobEl: HTMLElement, maxRadiusPx = 24): () => void {
    const resetKnob = () => {
      this.activeJoyPointerId = null;
      this.joyVecX = 0;
      this.joyVecY = 0;
      knobEl.style.transform = 'translate(0px, 0px)';
    };

    const updateFromClient = (clientX: number, clientY: number) => {
      const rect = baseEl.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxRadiusPx && dist > 0) {
        const ratio = maxRadiusPx / dist;
        dx *= ratio;
        dy *= ratio;
      }
      this.joyVecX = dx / maxRadiusPx;
      this.joyVecY = dy / maxRadiusPx;
      knobEl.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    };

    const onDown = (e: PointerEvent) => {
      e.preventDefault();
      this.activeJoyPointerId = e.pointerId;
      try {
        baseEl.setPointerCapture(e.pointerId);
      } catch {
        // Ignore in headless environments without pointer capture support
      }
      updateFromClient(e.clientX, e.clientY);
    };

    const onMove = (e: PointerEvent) => {
      if (this.activeJoyPointerId !== e.pointerId) return;
      updateFromClient(e.clientX, e.clientY);
    };

    const onUp = (e: PointerEvent) => {
      if (this.activeJoyPointerId !== e.pointerId) return;
      resetKnob();
    };

    baseEl.addEventListener('pointerdown', onDown);
    baseEl.addEventListener('pointermove', onMove);
    baseEl.addEventListener('pointerup', onUp);
    baseEl.addEventListener('pointercancel', onUp);

    const cleanup = () => {
      baseEl.removeEventListener('pointerdown', onDown);
      baseEl.removeEventListener('pointermove', onMove);
      baseEl.removeEventListener('pointerup', onUp);
      baseEl.removeEventListener('pointercancel', onUp);
      resetKnob();
    };
    this.cleanups.push(cleanup);
    return cleanup;
  }

  /**
   * Diegetic floating joystick: hidden by default, appears at touch origin only when
   * dragging >= 8px inside the left 45% area of the battlefield canvas.
   */
  public bindFloatingJoystick(
    zoneEl: HTMLElement,
    baseEl: HTMLElement,
    knobEl: HTMLElement,
    maxRadiusPx = 28
  ): () => void {
    let startX = 0;
    let startY = 0;
    let isDragging = false;

    const resetFloating = () => {
      this.activeJoyPointerId = null;
      this.joyVecX = 0;
      this.joyVecY = 0;
      isDragging = false;
      if (!baseEl.classList.contains('is-manual-pinned')) {
        baseEl.classList.remove('is-visible');
      }
      knobEl.style.transform = 'translate(0px, 0px)';
    };

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      const touchedBase = e.currentTarget === baseEl || Boolean(target?.closest?.('[data-testid="virtual-joystick-base"]'));
      if (e.currentTarget === baseEl) {
        e.stopPropagation();
      }
      if (!touchedBase && this.lastDownTargetLocked) return;
      if (!touchedBase && target?.closest?.('.layer-1-hud, .layer-3-controls, button')) return;
      const rect = zoneEl.getBoundingClientRect();
      if (!touchedBase && rect.width <= 0) return;

      this.activeJoyPointerId = e.pointerId;
      if (touchedBase && baseEl.classList.contains('is-manual-pinned')) {
        const joyRect = baseEl.getBoundingClientRect();
        startX = joyRect.width > 0 ? joyRect.left + joyRect.width * 0.5 : e.clientX;
        startY = joyRect.height > 0 ? joyRect.top + joyRect.height * 0.5 : e.clientY;
        isDragging = true;
        onMove(e);
        return;
      }
      startX = e.clientX;
      startY = e.clientY;
      isDragging = false;
    };

    const onMove = (e: PointerEvent) => {
      if (this.activeJoyPointerId !== e.pointerId) return;
      let dx = e.clientX - startX;
      let dy = e.clientY - startY;
      const dist = Math.hypot(dx, dy);

      if (!isDragging) {
        if (dist < 6) return;
        isDragging = true;
        this.pendingTap = null;
        if (!baseEl.classList.contains('is-manual-pinned')) {
          baseEl.style.left = `${startX}px`;
          baseEl.style.top = `${startY}px`;
        }
        baseEl.classList.add('is-visible');
      }

      if (dist > maxRadiusPx && dist > 0) {
        const ratio = maxRadiusPx / dist;
        dx *= ratio;
        dy *= ratio;
      }
      this.joyVecX = dx / maxRadiusPx;
      this.joyVecY = dy / maxRadiusPx;
      knobEl.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    };

    const onUp = (e: PointerEvent) => {
      if (this.activeJoyPointerId !== e.pointerId) return;
      resetFloating();
    };

    zoneEl.addEventListener('pointerdown', onDown);
    baseEl.addEventListener('pointerdown', onDown);
    if (typeof window !== 'undefined') {
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    }

    const cleanup = () => {
      zoneEl.removeEventListener('pointerdown', onDown);
      baseEl.removeEventListener('pointerdown', onDown);
      if (typeof window !== 'undefined') {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
      }
      resetFloating();
    };
    this.cleanups.push(cleanup);
    return cleanup;
  }

  public getMoveVector(): { readonly x: number; readonly y: number } {
    let kx = 0;
    let ky = 0;
    if (this.pressedKeys.has('d') || this.pressedKeys.has('ArrowRight')) kx += 1;
    if (this.pressedKeys.has('a') || this.pressedKeys.has('ArrowLeft')) kx -= 1;
    if (this.pressedKeys.has('s') || this.pressedKeys.has('ArrowDown')) ky += 1;
    if (this.pressedKeys.has('w') || this.pressedKeys.has('ArrowUp')) ky -= 1;

    let x = kx + this.joyVecX;
    let y = ky + this.joyVecY;
    const mag = Math.hypot(x, y);
    if (mag > 1) {
      x /= mag;
      y /= mag;
    }
    this.moveVecOut.x = x;
    this.moveVecOut.y = y;
    return this.moveVecOut;
  }

  public clearMovement(): void {
    this.pressedKeys.clear();
    this.joyVecX = 0;
    this.joyVecY = 0;
    this.activeJoyPointerId = null;
  }

  public bufferAction(action: BufferedActionKind, durationSec = INPUT_BUFFER_STANDARD_SEC): void {
    const existing = this.actionBuffers.get(action) ?? 0;
    this.actionBuffers.set(action, Math.max(existing, durationSec));
  }

  public consumeAction(action: BufferedActionKind): boolean {
    const rem = this.actionBuffers.get(action) ?? 0;
    if (rem > 0) {
      this.actionBuffers.delete(action);
      return true;
    }
    return false;
  }

  public consumeTap(): { x: number; y: number } | null {
    if (!this.pendingTap || this.pendingTap.remainingSec <= 0) {
      this.pendingTap = null;
      return null;
    }
    const res = { x: this.pendingTap.x, y: this.pendingTap.y };
    this.pendingTap = null;
    return res;
  }

  public tick(dt: number): void {
    this.actionBuffers.forEach((rem, key) => {
      const next = rem - dt;
      if (next <= 0) {
        this.actionBuffers.delete(key);
      } else {
        this.actionBuffers.set(key, next);
      }
    });
    if (this.pendingTap) {
      this.pendingTap.remainingSec -= dt;
      if (this.pendingTap.remainingSec <= 0) {
        this.pendingTap = null;
      }
    }
  }

  public destroy(): void {
    while (this.cleanups.length > 0) {
      const fn = this.cleanups.pop();
      fn?.();
    }
    this.actionBuffers.clear();
    this.pressedKeys.clear();
    this.pendingTap = null;
  }
}
