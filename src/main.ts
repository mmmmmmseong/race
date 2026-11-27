import { ChaseCamera } from './camera/ChaseCamera.ts';
import { DriftShake } from './camera/DriftShake.ts';
import { FirstPersonCamera } from './camera/FirstPersonCamera.ts';
import { Keyboard } from './core/input.ts';
import { loadBestTime, Race, saveBestTime } from './core/Race.ts';
import { SkidMarks } from './effects/SkidMarks.ts';
import { startLoop } from './core/loop.ts';
import { PhysicsWorld } from './physics/PhysicsWorld.ts';
import { RaceView } from './render/RaceView.ts';
import { Renderer } from './render/Renderer.ts';
import { Dashboard } from './ui/Dashboard.ts';
import { RaceHud } from './ui/RaceHud.ts';
import { VehicleView } from './render/VehicleView.ts';
import { defaultCar } from './vehicle/config.ts';
import { VehicleController } from './vehicle/VehicleController.ts';
import { buildMapPhysics } from './world/buildPhysics.ts';
import { cityMap } from './world/maps.ts';
import { routeGates } from './world/route.ts';

const PHYSICS_DT = 1 / 60;

async function main(): Promise<void> {
  const map = cityMap;
  const physics = await PhysicsWorld.create(PHYSICS_DT);
  buildMapPhysics(physics, map);

  const spawnRotation = { x: 0, y: Math.sin(map.spawnYaw / 2), z: 0, w: Math.cos(map.spawnYaw / 2) };
  const vehicle = physics.createVehicle(defaultCar, map.spawn, spawnRotation);
  const controller = new VehicleController(vehicle, defaultCar);
  const keyboard = new Keyboard(window);

  const renderer = new Renderer(document.body);
  renderer.addMap(map);
  const view = new VehicleView(defaultCar);
  renderer.scene.add(view.root);
  const skidMarks = new SkidMarks(defaultCar);
  renderer.scene.add(skidMarks.mesh);
  const driftShake = new DriftShake(defaultCar.driftShake);
  const chase = new ChaseCamera(renderer.camera, driftShake);
  const firstPerson = new FirstPersonCamera(renderer.camera, defaultCar.cockpit, driftShake);
  let isFirstPerson = false;
  keyboard.onPress('KeyV', () => {
    isFirstPerson = !isFirstPerson;
    view.setCockpitVisible(isFirstPerson);
    if (isFirstPerson) firstPerson.reset();
    else chase.reset();
  });
  keyboard.onPress('KeyT', () => {
    renderer.toggleAscii();
    view.setHighlight(renderer.isAscii);
    skidMarks.setHighlight(renderer.isAscii);
  });
  const dashboard = new Dashboard(document.body, defaultCar.maxSpeed);

  if (!map.route) throw new Error('맵에 경주 경로가 없습니다');
  const race = new Race(routeGates(map.route), map.route.gateRadius);
  const raceView = new RaceView(map.route);
  renderer.scene.add(raceView.root);
  const raceHud = new RaceHud(document.body);
  let best = loadBestTime();
  let newBest = false;

  let state = vehicle.readState();
  view.pushState(state);

  keyboard.onPress('KeyR', () => {
    vehicle.reset(map.spawn, spawnRotation);
    state = vehicle.readState();
    // 두 번 넣어 이전 위치와의 보간 없이 바로 옮긴다
    view.pushState(state);
    view.pushState(state);
    chase.reset();
    firstPerson.reset();
    race.reset();
    raceView.setProgress(0);
    newBest = false;
  });
  let lastRender = performance.now();

  startLoop(
    PHYSICS_DT,
    () => {
      const input = keyboard.vehicleInput();
      controller.update(input, PHYSICS_DT);
      physics.step();
      state = vehicle.readState();
      view.pushState(state);
      skidMarks.update(state, input.brake);
      if (race.update(state.position.x, state.position.z, PHYSICS_DT)) {
        raceView.setProgress(race.next);
        if (race.phase === 'finished' && (best === null || race.elapsed < best)) {
          best = race.elapsed;
          newBest = true;
          saveBestTime(best);
        }
      }
    },
    (alpha) => {
      const now = performance.now();
      const dt = Math.min((now - lastRender) / 1000, 0.1);
      lastRender = now;
      view.update(alpha);
      view.updateCockpit(controller.steerAmount, state.forwardSpeed, dt);
      const accel = controller.bodyAccel;
      view.setBodyTilt(accel.forward, accel.left);
      const v = state.linearVelocity;
      driftShake.update(controller.isDrifting, Math.hypot(v.x, v.y, v.z), dt);
      if (isFirstPerson) firstPerson.update(view.root, v, state.angularVelocity, dt);
      else chase.update(view.root, state.linearVelocity, dt);
      dashboard.update(state.forwardSpeed);
      raceHud.update(race.phase, race.elapsed, Math.max(race.next - 1, 0), race.gates.length - 1, best, newBest);
      skidMarks.flush();
      renderer.followShadow(view.root.position);
      renderer.render();
    },
  );
}

main().catch((err) => {
  console.error(err);
  document.body.textContent = `초기화 실패: ${err instanceof Error ? err.message : String(err)}`;
});
