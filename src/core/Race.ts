import type { Gate } from '../world/route.ts';

export type RacePhase = 'ready' | 'running' | 'finished';

const BEST_KEY = 'escape.bestTime';

/** 고리를 순서대로 통과하는 기록 경기. 출발 고리를 지나면 시간이 흐르고 결승 고리에서 멈춘다 */
export class Race {
  readonly gates: Gate[];
  phase: RacePhase = 'ready';
  /** 다음에 통과할 고리 번호. 0이 출발 고리 */
  next = 0;
  /** 출발 고리를 지난 뒤 흐른 시간(s) */
  elapsed = 0;
  private readonly radius: number;
  private prevX = NaN;
  private prevZ = NaN;

  constructor(gates: Gate[], radius: number) {
    this.gates = gates;
    this.radius = radius;
  }

  reset(): void {
    this.phase = 'ready';
    this.next = 0;
    this.elapsed = 0;
    this.prevX = this.prevZ = NaN;
  }

  /** 물리 스텝마다 호출한다. 이번 스텝에 고리를 통과했으면 true */
  update(x: number, z: number, dt: number): boolean {
    if (this.phase === 'running') this.elapsed += dt;
    const gate = this.gates[this.next];
    const passed = this.phase !== 'finished' && !Number.isNaN(this.prevX) && this.crosses(gate, x, z);
    if (passed) {
      this.next++;
      if (this.next === 1) {
        this.phase = 'running';
        this.elapsed = 0;
      } else if (this.next === this.gates.length) {
        this.phase = 'finished';
      }
    }
    this.prevX = x;
    this.prevZ = z;
    return passed;
  }

  /** 이전 위치에서 지금 위치로 가는 선분이 고리 면을 진행 방향으로, 고리 안쪽에서 넘었는지 본다 */
  private crosses(g: Gate, x: number, z: number): boolean {
    const d0 = (this.prevX - g.x) * g.dirX + (this.prevZ - g.z) * g.dirZ;
    const d1 = (x - g.x) * g.dirX + (z - g.z) * g.dirZ;
    if (!(d0 < 0 && d1 >= 0)) return false;
    const t = d0 / (d0 - d1);
    const px = this.prevX + (x - this.prevX) * t - g.x;
    const pz = this.prevZ + (z - this.prevZ) * t - g.z;
    return Math.abs(px * -g.dirZ + pz * g.dirX) < this.radius;
  }
}

/** 브라우저 저장소를 쓸 수 없으면 기록 없이 진행한다 */
export function loadBestTime(): number | null {
  try {
    const v = Number(localStorage.getItem(BEST_KEY));
    return v > 0 ? v : null;
  } catch {
    return null;
  }
}

export function saveBestTime(time: number): void {
  try {
    localStorage.setItem(BEST_KEY, String(time));
  } catch {
    // 저장하지 못해도 이번 접속 동안은 화면에 남는다
  }
}
