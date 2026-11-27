import type { RacePhase } from '../core/Race.ts';

const STYLE = `
.race {
  position: fixed; left: 50%; top: 14px; transform: translateX(-50%);
  width: min(320px, calc(100vw - 32px));
  display: flex; flex-direction: column; align-items: center; gap: 4px;
  color: #fff; font: 600 11px/1.2 system-ui, sans-serif;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.6);
  pointer-events: none; user-select: none; text-align: center;
}
.race-time { font-size: 28px; font-variant-numeric: tabular-nums; }
.race-info { opacity: 0.75; font-variant-numeric: tabular-nums; }
.race-msg { color: #39ff6a; }
.race-msg[data-best] { color: #ffd84a; }
`;

/** 1:23.45 꼴로 바꾼다 */
export function formatTime(seconds: number): string {
  const cs = Math.floor(seconds * 100);
  const m = Math.floor(cs / 6000);
  const s = Math.floor(cs / 100) % 60;
  return `${m}:${String(s).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`;
}

/** 화면 상단 기록 표시. 경기 상태 값만 받는다. */
export class RaceHud {
  private readonly time: HTMLElement;
  private readonly info: HTMLElement;
  private readonly msg: HTMLElement;

  constructor(container: HTMLElement) {
    const style = document.createElement('style');
    style.textContent = STYLE;
    document.head.appendChild(style);

    const root = document.createElement('div');
    root.className = 'race';
    root.innerHTML = '<div class="race-time"></div><div class="race-info"></div><div class="race-msg"></div>';
    container.appendChild(root);
    this.time = root.querySelector('.race-time')!;
    this.info = root.querySelector('.race-info')!;
    this.msg = root.querySelector('.race-msg')!;
  }

  /**
   * @param passed 출발 고리 뒤로 지난 고리 수
   * @param total 출발 고리를 뺀 고리 수(결승 포함)
   * @param newBest 이번 완주가 최고 기록인지
   */
  update(phase: RacePhase, elapsed: number, passed: number, total: number, best: number | null, newBest: boolean): void {
    setText(this.time, formatTime(elapsed));
    setText(this.info, `고리 ${passed} / ${total} · 최고 ${best === null ? '-' : formatTime(best)}`);
    const msg =
      phase === 'ready' ? '초록 고리를 지나면 출발' : phase === 'finished' ? (newBest ? '최고 기록! R 다시하기' : '완주! R 다시하기') : '';
    setText(this.msg, msg);
    this.msg.toggleAttribute('data-best', phase === 'finished' && newBest);
  }
}

/** 같은 내용이면 DOM을 건드리지 않는다 */
function setText(el: HTMLElement, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}
