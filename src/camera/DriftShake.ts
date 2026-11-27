import * as THREE from 'three';
import type { DriftShakeConfig } from '../vehicle/config.ts';

/**
 * 드리프트 화면 흔들림. 진입 순간 가장 세고 이즈아웃으로 유지 세기까지 약해지며,
 * 끝나면 그 세기에서 이즈아웃으로 사라진다. 전체 세기는 속도에 비례한다.
 * 카메라 자세를 정한 뒤 apply로 카메라 기준 흔들림을 더한다.
 */
export class DriftShake {
  private readonly config: DriftShakeConfig;
  private readonly offset = new THREE.Vector3();
  private readonly worldOffset = new THREE.Vector3();
  private readonly rotation = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();
  /** 드리프트 시작 또는 종료 뒤 지난 시간(s) */
  private elapsed = Infinity;
  /** 드리프트가 끝난 순간의 세기. 여기서부터 사라진다 */
  private releaseFrom = 0;
  private wasDrifting = false;
  private time = 0;

  constructor(config: DriftShakeConfig) {
    this.config = config;
  }

  reset(): void {
    this.elapsed = Infinity;
    this.releaseFrom = 0;
    this.wasDrifting = false;
  }

  /** @param speed 차량 속력(m/s) */
  update(drifting: boolean, speed: number, dt: number): void {
    const c = this.config;
    if (drifting !== this.wasDrifting) {
      if (!drifting) this.releaseFrom = this.envelope(true);
      this.elapsed = 0;
      this.wasDrifting = drifting;
    }
    this.elapsed += dt;
    this.time += dt;

    const strength = this.envelope(drifting) * Math.min(speed / c.fullSpeed, 1);
    const t = this.time;
    const n1 = noise(t, 31, 0);
    const n2 = noise(t, 23, 1.7);
    const n3 = noise(t, 37, 3.1);
    // 카메라 기준: 좌우·위아래로 흔들리고, 위아래로 끄덕이며 좌우로 기운다
    this.offset.set(n2 * strength * c.offset, n1 * strength * c.offset, 0);
    this.rotation.setFromEuler(this.euler.set(n2 * strength * c.angle, 0, n3 * strength * c.angle));
  }

  apply(camera: THREE.Camera): void {
    camera.position.add(this.worldOffset.copy(this.offset).applyQuaternion(camera.quaternion));
    camera.quaternion.multiply(this.rotation);
  }

  /** 속도 배율을 뺀 세기(0 ~ 1) */
  private envelope(drifting: boolean): number {
    const c = this.config;
    if (drifting) {
      const fade = 1 - easeOutCubic(this.elapsed / c.entryTime);
      return c.sustain + (1 - c.sustain) * fade;
    }
    return this.releaseFrom * (1 - easeOutCubic(this.elapsed / c.releaseTime));
  }
}

/** 0 ~ 1 구간에서 처음에 빠르고 끝에서 느려지는 보간 */
function easeOutCubic(x: number): number {
  const t = Math.min(Math.max(x, 0), 1);
  return 1 - (1 - t) ** 3;
}

/** -1 ~ 1 사이의 불규칙한 진동. 서로 다른 주파수의 사인파를 겹친다 */
function noise(t: number, freq: number, phase: number): number {
  return (Math.sin(t * freq + phase) + 0.6 * Math.sin(t * freq * 1.73 + phase * 2.1) + 0.3 * Math.sin(t * freq * 2.91 + phase * 0.7)) / 1.9;
}
