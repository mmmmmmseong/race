import type { VehicleInput } from '../vehicle/VehicleController.ts';

const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'KeyV', 'KeyT', 'KeyR']);

export class Keyboard {
  private readonly down = new Set<string>();
  private readonly pressHandlers = new Map<string, () => void>();

  constructor(target: Window) {
    target.addEventListener('keydown', (e) => {
      if (GAME_KEYS.has(e.code)) e.preventDefault();
      this.down.add(e.code);
      if (!e.repeat) this.pressHandlers.get(e.code)?.();
    });
    target.addEventListener('keyup', (e) => this.down.delete(e.code));
    target.addEventListener('blur', () => this.down.clear());
  }

  /** 키를 누른 순간 한 번 호출한다. 누르고 있는 동안의 반복 입력은 무시한다 */
  onPress(code: string, handler: () => void): void {
    this.pressHandlers.set(code, handler);
  }

  vehicleInput(): VehicleInput {
    const d = this.down;
    return {
      accelerate: d.has('KeyW'),
      reverse: d.has('KeyS'),
      steer: (d.has('KeyD') ? 1 : 0) - (d.has('KeyA') ? 1 : 0),
      brake: d.has('Space'),
    };
  }
}
