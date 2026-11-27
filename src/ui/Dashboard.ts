/** 이 속도(m/s) 이하이면 정지(N)로 표시한다 */
const STOP_SPEED = 0.5;
const MS_TO_KMH = 3.6;

const STYLE = `
.dash {
  position: fixed; left: 50%; bottom: 14px; transform: translateX(-50%);
  width: min(280px, calc(100vw - 32px));
  display: flex; align-items: center; gap: 8px;
  color: #fff; font: 600 11px/1 system-ui, sans-serif;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.6);
  pointer-events: none; user-select: none;
}
.dash-gear { width: 10px; opacity: 0.8; }
.dash-gear[data-gear="R"] { color: #ffb347; opacity: 1; }
.dash-bar { flex: 1; height: 2px; background: rgba(255, 255, 255, 0.25); }
.dash-fill { height: 100%; transform-origin: left; background: #fff; }
.dash-speed { min-width: 52px; text-align: right; font-variant-numeric: tabular-nums; }
.dash-unit { font-weight: 400; opacity: 0.6; margin-left: 2px; }
`;

/** 화면 하단 바 형태의 계기판. 물리 상태가 아니라 표시할 값만 받는다. */
export class Dashboard {
  private readonly gear: HTMLElement;
  private readonly fill: HTMLElement;
  private readonly speed: HTMLElement;
  private readonly maxSpeed: number;
  private shownKmh = -1;
  private shownGear = '';

  /** @param maxSpeed 바가 가득 차는 속도(m/s) */
  constructor(container: HTMLElement, maxSpeed: number) {
    this.maxSpeed = maxSpeed;
    const style = document.createElement('style');
    style.textContent = STYLE;
    document.head.appendChild(style);

    const root = document.createElement('div');
    root.className = 'dash';
    root.innerHTML =
      '<div class="dash-gear"></div>' +
      '<div class="dash-bar"><div class="dash-fill"></div></div>' +
      '<div class="dash-speed"><span></span><span class="dash-unit">km/h</span></div>';
    container.appendChild(root);
    this.gear = root.querySelector('.dash-gear')!;
    this.fill = root.querySelector('.dash-fill')!;
    this.speed = root.querySelector('.dash-speed span')!;
  }

  /** @param forwardSpeed 전진 방향 속도(m/s), 후진이면 음수 */
  update(forwardSpeed: number): void {
    const gear = forwardSpeed > STOP_SPEED ? 'D' : forwardSpeed < -STOP_SPEED ? 'R' : 'N';
    if (gear !== this.shownGear) {
      this.gear.textContent = gear;
      this.gear.dataset.gear = gear;
      this.shownGear = gear;
    }

    const abs = Math.abs(forwardSpeed);
    const kmh = Math.round(abs * MS_TO_KMH);
    if (kmh !== this.shownKmh) {
      this.speed.textContent = String(kmh);
      this.shownKmh = kmh;
    }
    this.fill.style.transform = `scaleX(${Math.min(abs / this.maxSpeed, 1)})`;
  }
}
