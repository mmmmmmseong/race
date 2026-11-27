import * as THREE from 'three';
import { AsciiEffect } from 'three/addons/effects/AsciiEffect.js';
import type { BoxObject, MapData, RoadGrid } from '../world/maps.ts';

const ASPHALT_COLOR = '#3b3e43';

export class Renderer {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(70, 1, 0.1, 2000);
  private readonly gl: THREE.WebGLRenderer;
  private readonly sun: THREE.DirectionalLight;
  private readonly ascii: AsciiEffect;
  private asciiOn = false;
  private readonly skyColor = new THREE.Color(0xbfd8ea);

  constructor(container: HTMLElement) {
    this.gl = new THREE.WebGLRenderer({ antialias: true });
    this.gl.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.gl.shadowMap.enabled = true;
    container.appendChild(this.gl.domElement);

    // resolution: 화면 픽셀 대비 글자 밀도(기본 0.15). 올리면 글자가 작고 촘촘해지지만 그리기 부담이 제곱으로 는다
    this.ascii = new AsciiEffect(this.gl, ' .:-=+*#%@', { invert: true, color: true, resolution: 0.18 });
    const el = this.ascii.domElement;
    el.style.cssText = 'display:none;color:#fff;background:#000';
    container.appendChild(el);

    this.scene.background = this.skyColor.clone();
    this.scene.fog = new THREE.Fog(this.skyColor, 300, 1400);
    // 위쪽 빛을 약하게, 해를 강하게 둬 건물의 면마다 밝기 차이가 나게 한다
    this.scene.add(new THREE.HemisphereLight(0xdfefff, 0x5a5040, 0.6));

    this.sun = new THREE.DirectionalLight(0xffffff, 2.8);
    this.sun.position.set(40, 80, 30);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -40;
    sc.right = sc.top = 40;
    this.scene.add(this.sun, this.sun.target);

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  addMap(map: MapData): void {
    const size = map.groundHalfSize * 2;
    const groundMat = new THREE.MeshStandardMaterial({ color: ASPHALT_COLOR, roughness: 0.95 });
    if (map.roads) {
      groundMat.color.set(0xffffff);
      groundMat.map = roadMarkingTexture(map.roads, map.groundHalfSize, this.gl.capabilities.getMaxAnisotropy());
    }
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(size, size), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    if (map.roads) {
      // 바닥 텍스처는 모든 칸에 같은 표시를 반복하므로, 광장은 무늬 없는 아스팔트 판으로 덮는다
      const p = map.roads.plazaHalfSize * 2;
      const plaza = new THREE.Mesh(
        new THREE.PlaneGeometry(p, p),
        new THREE.MeshStandardMaterial({
          color: ASPHALT_COLOR,
          roughness: 0.95,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        }),
      );
      plaza.rotation.x = -Math.PI / 2;
      plaza.receiveShadow = true;
      this.scene.add(plaza);
    }
    const decor = createBoxes(map.decor ?? [], false);
    // 장식은 지면 위 1cm라 멀리서 지면과 깊이가 겹쳐 깜빡이지 않게 앞으로 당겨 그린다
    Object.assign(decor.material, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.scene.add(createBoxes(map.obstacles, true), decor);
  }

  /** 그림자 범위가 대상 주변을 따라가게 한다 */
  followShadow(target: THREE.Vector3): void {
    this.sun.target.position.copy(target);
    this.sun.position.copy(target).add(new THREE.Vector3(40, 80, 30));
  }

  get isAscii(): boolean {
    return this.asciiOn;
  }

  toggleAscii(): void {
    this.asciiOn = !this.asciiOn;
    // 아스키 화면에서는 하늘과 안개를 검게(공백) 둬 건물 윤곽만 남긴다
    const sky = this.asciiOn ? new THREE.Color(0x000000) : this.skyColor;
    (this.scene.background as THREE.Color).copy(sky);
    this.scene.fog?.color.copy(sky);
    this.ascii.domElement.style.display = this.asciiOn ? '' : 'none';
    this.gl.domElement.style.display = this.asciiOn ? 'none' : '';
  }

  render(): void {
    if (this.asciiOn) this.ascii.render(this.scene, this.camera);
    else this.gl.render(this.scene, this.camera);
  }

  private resize(): void {
    // 아스키 효과의 setSize는 WebGL 렌더러 크기도 함께 맞춘다
    this.ascii.setSize(window.innerWidth, window.innerHeight);
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
  }
}

/** 상자가 많아도 그리기 호출이 한 번이 되도록 인스턴스로 그리고, 색은 인스턴스마다 준다 */
function createBoxes(boxes: BoxObject[], castShadow: boolean): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ roughness: 0.85 }),
    boxes.length,
  );
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const color = new THREE.Color();
  boxes.forEach((o, i) => {
    const h = o.halfExtents;
    const r = o.rotation ?? { x: 0, y: 0, z: 0, w: 1 };
    q.set(r.x, r.y, r.z, r.w);
    m.compose(
      new THREE.Vector3(o.position.x, o.position.y, o.position.z),
      q,
      new THREE.Vector3(h.x * 2, h.y * 2, h.z * 2),
    );
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, color.setHex(o.color ?? 0xc9ccd0));
  });
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * 도로 표시(노란 중앙 점선, 흰 가장자리 실선)를 교차로 하나를 가운데 둔 한 칸 텍스처로 그려 바닥 전체에 반복한다.
 * 얇은 상자로 그리면 멀리서 선이 화소 사이로 끊겨 점처럼 보이므로, 밉맵과 이방성 필터로 거리에 따라 부드럽게 흐려지게 한다.
 */
function roadMarkingTexture(grid: RoadGrid, groundHalfSize: number, anisotropy: number): THREE.CanvasTexture {
  const SIZE = 2048;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = ASPHALT_COLOR;
  ctx.fillRect(0, 0, SIZE, SIZE);
  // 이후 좌표는 m 단위, 원점은 칸 가운데(교차로 중심). 캔버스 x·y가 월드 x·z와 같은 방향이 된다
  ctx.setTransform(SIZE / grid.pitch, 0, 0, SIZE / grid.pitch, SIZE / 2, SIZE / 2);

  const half = grid.pitch / 2;
  const w = grid.width;
  const rect = (alongX: boolean, along: number, across: number, halfLen: number, halfWidth: number, color: string): void => {
    ctx.fillStyle = color;
    if (alongX) ctx.fillRect(along - halfLen, across - halfWidth, halfLen * 2, halfWidth * 2);
    else ctx.fillRect(across - halfWidth, along - halfLen, halfWidth * 2, halfLen * 2);
  };
  for (const alongX of [true, false]) {
    // 6m 선, 6m 간격. 주기 12m가 칸 크기를 나누어 이웃 칸과 끊김 없이 이어진다
    for (let d = -half + 6; d < half; d += 12) rect(alongX, d, 0, 3, 0.5, '#f2c14e');
    // 가장자리 실선은 교차로 밖에만 긋는다
    const segHalf = (half - w / 2) / 2;
    for (const side of [1, -1]) {
      rect(alongX, side * (w / 2 + segHalf), w / 2 - 1.5, segHalf, 0.2, '#f0f0e8');
      rect(alongX, side * (w / 2 + segHalf), -(w / 2 - 1.5), segHalf, 0.2, '#f0f0e8');
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = anisotropy;
  const repeat = (groundHalfSize * 2) / grid.pitch;
  tex.repeat.set(repeat, repeat);
  // 월드 원점(교차로)이 칸 가운데에 오도록 맞춘다
  const shift = 0.5 - ((groundHalfSize / grid.pitch) % 1);
  tex.offset.set(shift, shift);
  return tex;
}
