/** 시뮬레이션 프레임 지연이 길어질 때 한 프레임에 따라잡을 최대 시간(s) */
const MAX_FRAME_TIME = 0.25;

/**
 * 고정 시간 간격으로 step을 호출하고, 남은 시간 비율(alpha)로 render를 호출한다.
 */
export function startLoop(dt: number, step: () => void, render: (alpha: number) => void): void {
  let accumulator = 0;
  let last = performance.now();

  const frame = (now: number) => {
    accumulator += Math.min((now - last) / 1000, MAX_FRAME_TIME);
    last = now;
    while (accumulator >= dt) {
      step();
      accumulator -= dt;
    }
    render(accumulator / dt);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
