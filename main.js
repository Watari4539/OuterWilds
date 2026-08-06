import * as THREE from "https://unpkg.com/three@0.165.0/build/three.module.js";

const canvas = document.querySelector("#world");
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: "high-performance",
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x02030a);
scene.fog = new THREE.FogExp2(0x75bbff, 0.00004); // Reducido para adaptarse a la nueva escala

const camera = new THREE.PerspectiveCamera(
  64,
  window.innerWidth / window.innerHeight,
  0.1,
  60000, // Aumentado el plano far para ver la Luna a la nueva distancia
);

const clock = new THREE.Clock();
const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const tmpC = new THREE.Vector3();
const tmpQuat = new THREE.Quaternion();
const worldUp = new THREE.Vector3(0, 1, 0);

const hud = {
  speed: document.querySelector("#speed"),
  altitude: document.querySelector("#altitude"),
  gravity: document.querySelector("#gravity"),
  nearest: document.querySelector("#nearest"),
  throttle: document.querySelector("#throttle"),
  status: document.querySelector("#status"),
  burnLeft: document.querySelector(".burn--left"),
  burnRight: document.querySelector(".burn--right"),
};

const keys = new Set();
const pointer = {
  active: false,
  x: 0,
  y: 0,
};

const settings = {
  thrust: 29,
  reverseThrust: 13,
  lateralThrust: 12,
  rotationalSpeed: 1.55,
  damping: 0.996,
  landingGearHeight: 2.4,
  landingAssist: true,
};

// Escala multiplicada por 5 para radio de Tierra, radio de Luna y radio de órbita
const scale = {
  earthRadius: 410 * 5,          // 2050
  earthMu: 44750 * 5,            // Ajustado para mantener la coherencia gravitatoria básica
  earthAtmosphere: 420,          // Atmósfera optimizada y reducida para salir rápido de ella
  moonRadius: 145 * 5,           // 725
  moonMu: 5300 * 5,
  moonOrbitRadius: 2800 * 5,     // 14000
};

const ship = {
  mesh: createShip(),
  position: new THREE.Vector3(0, scale.earthRadius + settings.landingGearHeight + 10, 0),
  velocity: new THREE.Vector3(),
  acceleration: new THREE.Vector3(),
  quaternion: new THREE.Quaternion(),
  exploded: false,
  explosionTimer: 0,
  status: "En superficie",
};
ship.quaternion.setFromUnitVectors(
  new THREE.Vector3(0, 0, -1),
  new THREE.Vector3(0, 1, 0),
);
ship.mesh.position.copy(ship.position);
ship.mesh.quaternion.copy(ship.quaternion);
scene.add(ship.mesh);

const bodies = [
  {
    name: "Tierra",
    radius: scale.earthRadius,
    mu: scale.earthMu,
    atmosphere: scale.earthAtmosphere,
    landingLimit: 24,
    rotationSpeed: 0.007, // Reducida para que una esfera gigante no rote visualmente de forma frenética
    position: new THREE.Vector3(0, 0, 0),
    velocity: new THREE.Vector3(),
    mesh: null,
    atmosphereMesh: null,
    cloudMesh: null,
  },
  {
    name: "Luna",
    radius: scale.moonRadius,
    mu: scale.moonMu,
    atmosphere: 0,
    landingLimit: 19,
    rotationSpeed: 0.002,
    orbitRadius: scale.moonOrbitRadius,
    orbitAngle: 1.05,
    orbitSpeed: 0,
    position: new THREE.Vector3(),
    velocity: new THREE.Vector3(),
    mesh: null,
  },
];

bodies[1].orbitSpeed = Math.sqrt(bodies[0].mu / bodies[1].orbitRadius ** 3);

const sunGeometry = new THREE.PlaneGeometry(350, 350); // Escala del sol aumentada
const sunMaterial = new THREE.MeshBasicMaterial({
  color: 0xfff3e0,
  transparent: true,
  opacity: 0.9,
  side: THREE.DoubleSide,
  depthWrite: false,
});

const sunBillboard = new THREE.Mesh(sunGeometry, sunMaterial);
scene.add(sunBillboard);

const earth = createPlanet({
  radius: bodies[0].radius,
  texture: createEarthTexture(),
  roughness: 0.82,
  metalness: 0.02,
});
bodies[0].mesh = earth;
scene.add(earth);

const atmosphere = new THREE.Mesh(
  new THREE.SphereGeometry(bodies[0].radius + bodies[0].atmosphere, 96, 64),
  new THREE.MeshBasicMaterial({
    color: 0x79c7ff,
    transparent: true,
    opacity: 0.16,
    side: THREE.BackSide,
    depthWrite: false,
  }),
);
bodies[0].atmosphereMesh = atmosphere;
scene.add(atmosphere);

const cloudGroup = new THREE.Group();
const earthCloudLayers = [
  createCloudLayer(bodies[0].radius + 44, 0.28, 1.0),
  createCloudLayer(bodies[0].radius + 68, 0.21, 1.35),
  createCloudLayer(bodies[0].radius + 96, 0.15, 1.8),
];
for (const layer of earthCloudLayers) {
  cloudGroup.add(layer);
}
cloudGroup.rotation.z = Math.PI / 2.35;
bodies[0].cloudMesh = earthCloudLayers[0];
bodies[0].cloudMeshes = earthCloudLayers;
scene.add(cloudGroup);

const moon = createPlanet({
  radius: bodies[1].radius,
  texture: createMoonTexture(),
  roughness: 0.94,
  metalness: 0,
});
bodies[1].mesh = moon;
scene.add(moon);

const starField = createStars();
scene.add(starField);

const orbitLine = createOrbitLine(bodies[1].orbitRadius);
scene.add(orbitLine);

const explosion = createExplosion();
scene.add(explosion);

const flame = createShipFlame();
ship.mesh.add(flame);

const ambient = new THREE.HemisphereLight(0x9dccff, 0x151414, 0.4);
scene.add(ambient);

const sun = new THREE.DirectionalLight(0xfff0d1, 4.2);
sun.position.set(-1300, 1050, 900); // Distancia del foco de luz adaptada a la escala global
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 4500;
sun.shadow.camera.left = -900;
sun.shadow.camera.right = 900;
sun.shadow.camera.top = 900;
sun.shadow.camera.bottom = -900;
scene.add(sun);

let cameraYaw = 0;
let cameraPitch = 0;
let cameraDistance = 42;
const cameraHeight = 6;
const cameraCollisionPadding = 7;
const cameraVelocity = new THREE.Vector3();

window.addEventListener("keydown", (event) => {
  keys.add(event.code);
  if (event.code === "KeyL") settings.landingAssist = !settings.landingAssist;
  if (event.code === "KeyH") resetShip();
});

window.addEventListener("keyup", (event) => keys.delete(event.code));

window.addEventListener("contextmenu", (event) => event.preventDefault());

canvas.addEventListener("pointerdown", (event) => {
  if (event.button !== 0) return;
  pointer.active = true;
  pointer.x = event.clientX;
  pointer.y = event.clientY;
  canvas.setPointerCapture(event.pointerId);
});

canvas.addEventListener("pointermove", (event) => {
  if (!pointer.active) return;
  const dx = event.clientX - pointer.x;
  const dy = event.clientY - pointer.y;
  pointer.x = event.clientX;
  pointer.y = event.clientY;
  cameraYaw -= dx * 0.006;
  cameraPitch = THREE.MathUtils.clamp(cameraPitch + dy * 0.0045, -Math.PI / 2 + 0.1, Math.PI / 2 - 0.1);
});

canvas.addEventListener("pointerup", (event) => {
  pointer.active = false;
  canvas.releasePointerCapture(event.pointerId);
});

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

animate();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.033);
  updateBodies(dt);
  updateShip(dt);
  updateCamera(dt);
  updateEnvironment();
  updateHud();

  sunBillboard.position.copy(sun.position).setLength(45000);
  sunBillboard.lookAt(camera.position); 
  
  renderer.render(scene, camera);
}

function updateBodies(dt) {
  const earthBody = bodies[0];
  const moonBody = bodies[1];

  earthBody.mesh.rotation.y += earthBody.rotationSpeed * dt;
  earthBody.atmosphereMesh.rotation.y += earthBody.rotationSpeed * dt * 0.35;
  cloudGroup.rotation.y += earthBody.rotationSpeed * dt * 0.5;
  for (const [index, cloudLayer] of earthBody.cloudMeshes.entries()) {
    cloudLayer.rotation.y += earthBody.rotationSpeed * dt * (0.08 + index * 0.035);
    cloudLayer.rotation.x = Math.sin(clock.elapsedTime * (0.045 + index * 0.012)) * (0.012 + index * 0.006);
    cloudLayer.rotation.z = Math.cos(clock.elapsedTime * (0.032 + index * 0.01)) * (0.006 + index * 0.004);
  }

  moonBody.orbitAngle += moonBody.orbitSpeed * dt;
  const angle = moonBody.orbitAngle;
  moonBody.position.set(
    Math.cos(angle) * moonBody.orbitRadius,
    0,
    Math.sin(angle) * moonBody.orbitRadius,
  );
  moonBody.velocity.set(
    -Math.sin(angle) * moonBody.orbitRadius * moonBody.orbitSpeed,
    0,
    Math.cos(angle) * moonBody.orbitRadius * moonBody.orbitSpeed,
  );
  moonBody.mesh.position.copy(moonBody.position);
  moonBody.mesh.rotation.y += moonBody.rotationSpeed * dt;
}

function updateShip(dt) {
  if (ship.exploded) {
    ship.explosionTimer -= dt;
    explosion.material.opacity = Math.max(ship.explosionTimer / 1.5, 0);
    explosion.scale.multiplyScalar(1 + dt * 2.8);
    if (ship.explosionTimer <= 0) resetShip();
    return;
  }

  applyShipRotation(dt);

  ship.acceleration.set(0, 0, 0);
  let totalGravity = 0;
  let nearest = null;
  let nearestAltitude = Infinity;

  for (const body of bodies) {
    tmpA.copy(body.position).sub(ship.position);
    const distanceSq = Math.max(tmpA.lengthSq(), 1);
    const distance = Math.sqrt(distanceSq);
    const altitude = distance - body.radius;

    if (altitude < nearestAltitude) {
      nearestAltitude = altitude;
      nearest = body;
    }

    if (body.name === "Tierra") {
      // Umbral adaptado proporcionalmente a la nueva atmósfera reducida
      const umbralGravedad = body.atmosphere + 200; 
      if (altitude < umbralGravedad) {
        const factorProgresivo = 1 - THREE.MathUtils.smoothstep(altitude, 0, umbralGravedad);
        const gravedadRealistica = 9.81 * factorProgresivo;
        ship.acceleration.add(tmpA.normalize().multiplyScalar(gravedadRealistica));
        totalGravity += gravedadRealistica;
      }
    } else {
      const gravityStrength = body.mu / distanceSq;
      ship.acceleration.add(tmpA.normalize().multiplyScalar(gravityStrength));
      totalGravity += gravityStrength;
    }
  }

  const thrustAmount = getThrustAmount();
  applyShipThrust(thrustAmount, dt);
  applyAtmosphere(nearest, nearestAltitude, dt);
  applyLandingAssist(nearest, nearestAltitude, dt);

  ship.velocity.addScaledVector(ship.acceleration, dt);
  ship.velocity.multiplyScalar(settings.damping);
  ship.position.addScaledVector(ship.velocity, dt);

  for (const body of bodies) {
    resolveCollision(body);
  }

  ship.mesh.position.copy(ship.position);
  ship.mesh.quaternion.copy(ship.quaternion);
  ship.gravity = totalGravity;
  ship.nearest = nearest;
  ship.altitude = nearestAltitude;
  ship.throttle = thrustAmount;
}

function applyShipRotation(dt) {
  let pitch = 0;
  let yaw = 0;
  let roll = 0;

  if (keys.has("ArrowUp")) pitch += 1;
  if (keys.has("ArrowDown")) pitch -= 1;
  if (keys.has("ArrowLeft")) yaw += 1;
  if (keys.has("ArrowRight")) yaw -= 1;
  if (keys.has("KeyQ")) roll += 1;
  if (keys.has("KeyE")) roll -= 1;

  const rotSpeed = settings.rotationalSpeed * dt;
  const upRef = getStableUpReference();
  const forward = getShipForward();
  const rightAxis = getStableRightAxis(forward, upRef);

  if (pitch) {
    tmpQuat.setFromAxisAngle(rightAxis, -pitch * rotSpeed);
    ship.quaternion.premultiply(tmpQuat);
  }
  if (yaw) {
    tmpQuat.setFromAxisAngle(upRef, yaw * rotSpeed);
    ship.quaternion.premultiply(tmpQuat);
  }
  if (roll) {
    tmpQuat.setFromAxisAngle(new THREE.Vector3(0, 0, -1), roll * rotSpeed);
    ship.quaternion.multiply(tmpQuat);
  }

  applyAutoLevel(upRef, dt, roll !== 0);
  ship.quaternion.normalize();
}

function applyShipThrust(thrustAmount, dt) {
  const forward = getShipForward();
  const up = getStableUpReference();
  const right = getStableRightAxis(forward, up);

  if (thrustAmount > 0) {
    ship.acceleration.addScaledVector(forward, thrustAmount);
  }
  if (keys.has("KeyS")) {
    ship.acceleration.addScaledVector(forward, -settings.reverseThrust);
  }
  if (keys.has("KeyA")) {
    ship.acceleration.addScaledVector(right, -settings.lateralThrust);
  }
  if (keys.has("KeyD")) {
    ship.acceleration.addScaledVector(right, settings.lateralThrust);
  }
  if (keys.has("Space")) {
    ship.acceleration.addScaledVector(up, settings.lateralThrust);
  }
  if (keys.has("ControlLeft") || keys.has("ControlRight")) {
    ship.acceleration.addScaledVector(up, -settings.lateralThrust);
  }

  const engineGlow = THREE.MathUtils.clamp(thrustAmount / settings.thrust, 0, 1);
  flame.visible = engineGlow > 0.05;
  flame.scale.setScalar(0.7 + engineGlow * 0.85 + Math.sin(performance.now() * 0.035) * 0.05);
}

function applyAutoLevel(upRef, dt, isRolling) {
  const forward = getShipForward();
  const right = tmpA.crossVectors(forward, upRef);
  if (right.lengthSq() < 0.0001) return;

  right.normalize();
  const desiredUp = tmpB.crossVectors(right, forward).normalize();
  const currentUp = getShipUp();
  const signedAngle = Math.atan2(
    tmpC.crossVectors(currentUp, desiredUp).dot(forward),
    THREE.MathUtils.clamp(currentUp.dot(desiredUp), -1, 1),
  );
  const strength = isRolling ? 0.55 : 2.25;
  tmpQuat.setFromAxisAngle(forward, signedAngle * (1 - Math.exp(-dt * strength)));
  ship.quaternion.premultiply(tmpQuat);
}

function getThrustAmount() {
  if (!keys.has("KeyW")) return 0;
  return keys.has("ShiftLeft") || keys.has("ShiftRight")
    ? settings.thrust * 1.55
    : settings.thrust;
}

function applyAtmosphere(body, altitude, dt) {
  const fireGroup = [hud.burnLeft, hud.burnRight];
  let burn = 0;

  if (body?.name === "Tierra" && altitude < body.atmosphere) {
    const density = THREE.MathUtils.clamp(1 - altitude / body.atmosphere, 0, 1);
    const drag = density * 0.018 * ship.velocity.length();
    ship.velocity.multiplyScalar(Math.exp(-drag * dt));

    tmpA.copy(ship.position).sub(body.position).normalize();
    const radialSpeed = ship.velocity.dot(tmpA);
    burn =
      density *
      THREE.MathUtils.clamp((-radialSpeed - 5) / 38, 0, 1) *
      THREE.MathUtils.clamp((ship.velocity.length() - 15) / 35, 0, 1);
  }

  for (const layer of fireGroup) {
    layer.classList.toggle("is-active", burn > 0.025);
    layer.style.setProperty("--burn", burn.toFixed(3));
  }
}

function applyLandingAssist(body, altitude, dt) {
  if (!settings.landingAssist || !body || altitude > 20) return;

  tmpA.copy(ship.position).sub(body.position).normalize();
  const relativeVelocity = tmpB.copy(ship.velocity).sub(body.velocity);
  const radialSpeed = relativeVelocity.dot(tmpA);
  const tangentVelocity = tmpC.copy(relativeVelocity).addScaledVector(tmpA, -radialSpeed);
  const closeness = THREE.MathUtils.clamp((20 - altitude) / 20, 0, 1);

  if (radialSpeed < 0) {
    ship.velocity.addScaledVector(tmpA, -radialSpeed * closeness * dt * 1.5);
  }
  ship.velocity.addScaledVector(tangentVelocity, -closeness * dt * 0.45);
}

function resolveCollision(body) {
  const surfaceDistance = body.radius + settings.landingGearHeight;
  tmpA.copy(ship.position).sub(body.position);
  const distance = tmpA.length();
  if (distance > surfaceDistance) return;

  const normal = tmpA.normalize();
  const relativeVelocity = tmpB.copy(ship.velocity).sub(body.velocity);
  const radialSpeed = relativeVelocity.dot(normal);
  const impactSpeed = relativeVelocity.length();
  const hardImpact = impactSpeed > body.landingLimit && radialSpeed < -4;
  const scrapingImpact = impactSpeed > body.landingLimit * 1.35;

  if (hardImpact || scrapingImpact) {
    explodeShip(body.name);
    return;
  }

  ship.position.copy(body.position).addScaledVector(normal, surfaceDistance + 0.02);
  if (radialSpeed < 0) {
    ship.velocity.addScaledVector(normal, -radialSpeed);
  }
  tmpC.copy(ship.velocity).sub(body.velocity);
  const tangent = tmpC.addScaledVector(normal, -tmpC.dot(normal));
  ship.velocity.addScaledVector(tangent, -0.18);
  ship.status = `Contacto suave: ${body.name}`;
}

function updateCamera(dt) {
  const forward = getShipForward();
  const shipUp = getShipUp();
  const shipRight = getShipRight();
  const focus = getCameraFocus(forward);

  const baseOffset = forward.clone().multiplyScalar(-cameraDistance).addScaledVector(shipUp, cameraHeight);
  baseOffset.applyAxisAngle(shipUp, cameraYaw);

  let orbitRight = tmpC.crossVectors(shipUp, baseOffset);
  if (orbitRight.lengthSq() < 0.001) {
    orbitRight = shipRight.clone();
  } else {
    orbitRight.normalize();
  }

  baseOffset.applyAxisAngle(orbitRight, cameraPitch);

  const desired = tmpB.copy(ship.position).add(baseOffset);
  const adjusted = avoidCameraOcclusion(focus, desired, baseOffset, shipUp, shipRight);
  const smooth = 1 - Math.exp(-dt * 8.5);

  camera.position.lerp(adjusted, smooth);
  cameraVelocity.lerp(ship.velocity, 1 - Math.exp(-dt * 3));
  camera.position.addScaledVector(cameraVelocity, dt * 0.02);
  camera.position.copy(keepPointOutsideBodies(camera.position, cameraCollisionPadding));
  camera.up.lerp(shipUp, 1 - Math.exp(-dt * 7)).normalize();
  camera.lookAt(tmpC.copy(focus).addScaledVector(forward, 10));

  if (!pointer.active) {
    cameraYaw = THREE.MathUtils.lerp(cameraYaw, 0, 1 - Math.exp(-dt * 2.8));
    cameraPitch = THREE.MathUtils.lerp(cameraPitch, 0, 1 - Math.exp(-dt * 2.8));
  }
}

function getStableUpReference() {
  const body = ship.nearest;
  if (body && ship.altitude < body.radius * 3.5 + body.atmosphere) {
    return ship.position.clone().sub(body.position).normalize();
  }
  return worldUp.clone();
}

function getStableRightAxis(forward, upRef) {
  const right = new THREE.Vector3().crossVectors(forward, upRef);
  if (right.lengthSq() > 0.0001) return right.normalize();

  right.copy(getShipRight()).addScaledVector(upRef, -getShipRight().dot(upRef));
  if (right.lengthSq() > 0.001) return right.normalize();

  return new THREE.Vector3(1, 0, 0);
}

function getCameraFocus(forward) {
  return keepPointOutsideBodies(ship.position.clone().addScaledVector(forward, 8), 3);
}

function avoidCameraOcclusion(focus, desired, preferredOffset, shipUp, shipRight) {
  if (isPointOutsideBodies(desired, cameraCollisionPadding) && isCameraViewClear(focus, desired)) {
    return desired;
  }

  const pitchAngles = [
    0.22,
    -0.22,
    0.45,
    -0.45,
    0.72,
    -0.72,
    1.0,
    -1.0,
    1.25,
    -1.25,
    1.45,
    -1.45,
    1.62,
    -1.62,
    1.82,
    -1.82,
  ];
  const yawAngles = [0, 0.35, -0.35, 0.7, -0.7];

  for (const pitch of pitchAngles) {
    for (const yaw of yawAngles) {
      const offset = preferredOffset.clone().applyAxisAngle(shipRight, pitch).applyAxisAngle(shipUp, yaw);
      const candidate = ship.position.clone().add(offset);
      if (isPointOutsideBodies(candidate, cameraCollisionPadding) && isCameraViewClear(focus, candidate)) {
        return candidate;
      }
    }
  }

  const firstChoice = keepPointOutsideBodies(desired, cameraCollisionPadding);
  if (isCameraViewClear(focus, firstChoice)) return firstChoice;

  return pullCameraBeforeOccluder(focus, firstChoice);
}

function isPointOutsideBodies(point, margin) {
  for (const body of bodies) {
    const minDistance = body.radius + margin;
    if (point.distanceToSquared(body.position) < minDistance * minDistance) return false;
  }
  return true;
}

function keepPointOutsideBodies(point, margin) {
  const adjusted = point.clone();

  for (const body of bodies) {
    const fromCenter = adjusted.clone().sub(body.position);
    const minDistance = body.radius + margin;

    if (fromCenter.lengthSq() >= minDistance * minDistance) continue;

    if (fromCenter.lengthSq() < 0.0001) {
      fromCenter.copy(ship.position).sub(body.position);
      if (fromCenter.lengthSq() < 0.0001) fromCenter.copy(worldUp);
    }

    adjusted.copy(body.position).addScaledVector(fromCenter.normalize(), minDistance);
  }

  return adjusted;
}

function isCameraViewClear(focus, candidate) {
  for (const body of bodies) {
    if (segmentIntersectsBody(focus, candidate, body, 1.5)) return false;
  }
  return true;
}

function segmentIntersectsBody(start, end, body, margin) {
  const segment = end.clone().sub(start);
  const lengthSq = segment.lengthSq();
  if (lengthSq <= 0.0001) return false;

  const radius = body.radius + margin;
  const toCenter = body.position.clone().sub(start);
  const t = THREE.MathUtils.clamp(toCenter.dot(segment) / lengthSq, 0, 1);
  const closest = start.clone().addScaledVector(segment, t);

  return closest.distanceToSquared(body.position) < radius * radius;
}

function pullCameraBeforeOccluder(focus, desired) {
  const direction = desired.clone().sub(focus);
  const distance = direction.length();
  if (distance <= 0.1) return desired;

  direction.normalize();

  let nearestHit = Infinity;
  for (const body of bodies) {
    const hit = getRayBodyIntersectionDistance(focus, direction, distance, body);
    if (hit !== null) nearestHit = Math.min(nearestHit, hit);
  }

  if (!Number.isFinite(nearestHit)) return keepPointOutsideBodies(desired, cameraCollisionPadding);

  const safeDistance = THREE.MathUtils.clamp(nearestHit - cameraCollisionPadding, 3, distance);
  return keepPointOutsideBodies(focus.clone().addScaledVector(direction, safeDistance), cameraCollisionPadding);
}

function getRayBodyIntersectionDistance(origin, direction, maxDistance, body) {
  const radius = body.radius + 1.5;
  const oc = origin.clone().sub(body.position);
  const b = oc.dot(direction);
  const c = oc.lengthSq() - radius * radius;
  const discriminant = b * b - c;

  if (discriminant < 0) return null;

  const t = -b - Math.sqrt(discriminant);
  return t >= 0 && t <= maxDistance ? t : null;
}

function updateEnvironment() {
  const earthBody = bodies[0];
  const sunDir = sun.position.clone().normalize();
  const shipPos = ship.position.clone().normalize();
  
  const distToCenter = ship.position.length();
  const altitude = distToCenter - earthBody.radius;
  
  // Rangos de transición atmosférica ajustados a la escala reducida para salir rápido
  const minAtm = scale.earthAtmosphere * 0.2;
  const maxAtm = scale.earthAtmosphere * 0.9;
  
  const atmFactor = 1 - THREE.MathUtils.smoothstep(altitude, minAtm, maxAtm);
  const dayNightFactor = sunDir.dot(shipPos);
  
  const nightColor = new THREE.Color(0x02030a);
  const dayColor = new THREE.Color(0x78c5ff);
  
  const surfaceColor = nightColor.clone().lerp(dayColor, THREE.MathUtils.smoothstep(dayNightFactor, -0.2, 0.5));
  const targetColor = new THREE.Color(0x02030a).lerp(surfaceColor, atmFactor);
  
  scene.background = targetColor;
  scene.fog.color.copy(targetColor);
  scene.fog.density = 0.00004 * atmFactor;
  
  for (const cloudLayer of earthCloudLayers) {
    const baseOpacity = cloudLayer.userData.baseOpacity;
    cloudLayer.material.opacity =
      baseOpacity * atmFactor * THREE.MathUtils.clamp(dayNightFactor * 2.1 + 0.18, 0.18, 1);
  }
  starField.material.opacity = 1 - (atmFactor * THREE.MathUtils.clamp(dayNightFactor * 2, 0, 0.6));
}

function updateHud() {
  const speed = ship.velocity.length() * 34;
  const altitude = Math.max(ship.altitude ?? 0, 0) * 120;
  const gravity = (ship.gravity ?? 0);
  hud.speed.textContent = `${Math.round(speed)} m/s`;
  hud.altitude.textContent =
    altitude >= 1000 ? `${(altitude / 1000).toFixed(1)} km` : `${Math.round(altitude)} m`;
  hud.gravity.textContent = `${gravity.toFixed(2)} m/s²`;
  hud.nearest.textContent = ship.nearest?.name ?? "Espacio";
  hud.throttle.textContent = `${Math.round((ship.throttle / (settings.thrust * 1.55)) * 100)}%`;
  hud.status.textContent = ship.exploded
    ? "Explosion"
    : settings.landingAssist
      ? ship.status || "Orbita libre"
      : "Estabilizador apagado";
  ship.status = "Orbita libre";
}

function explodeShip(bodyName) {
  ship.exploded = true;
  ship.explosionTimer = 1.55;
  ship.mesh.visible = false;
  explosion.visible = true;
  explosion.position.copy(ship.position);
  explosion.scale.setScalar(1);
  explosion.material.opacity = 1;
  ship.status = `Impacto en ${bodyName}`;
}

function resetShip() {
  const normal = new THREE.Vector3(0, 1, 0);
  ship.position.copy(normal).multiplyScalar(bodies[0].radius + settings.landingGearHeight + 0.4);
  ship.velocity.set(0, 0, 0);
  ship.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), normal);
  ship.exploded = false;
  ship.explosionTimer = 0;
  ship.mesh.visible = true;
  ship.mesh.position.copy(ship.position);
  ship.mesh.quaternion.copy(ship.quaternion);
  explosion.visible = false;
  ship.status = "Reinicio";
}

function getShipForward() {
  return new THREE.Vector3(0, 0, -1).applyQuaternion(ship.quaternion).normalize();
}

function getShipRight() {
  return new THREE.Vector3(1, 0, 0).applyQuaternion(ship.quaternion).normalize();
}

function getShipUp() {
  return new THREE.Vector3(0, 1, 0).applyQuaternion(ship.quaternion).normalize();
}

function createPlanet({ radius, texture, roughness, metalness }) {
  const geometry = new THREE.SphereGeometry(radius, 128, 72);
  const material = new THREE.MeshStandardMaterial({
    map: texture,
    roughness,
    metalness,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  return mesh;
}

function createShip() {
  const group = new THREE.Group();

  const hull = new THREE.Mesh(
    new THREE.CapsuleGeometry(1.15, 3.5, 8, 20),
    new THREE.MeshStandardMaterial({
      color: 0xf4f7fb,
      roughness: 0.42,
      metalness: 0.3,
    }),
  );
  hull.rotation.x = Math.PI / 2;
  hull.castShadow = true;
  group.add(hull);

  const nose = new THREE.Mesh(
    new THREE.ConeGeometry(1.1, 2.2, 24),
    new THREE.MeshStandardMaterial({
      color: 0xf15d43,
      roughness: 0.48,
      metalness: 0.2,
    }),
  );
  nose.rotation.x = -Math.PI / 2;
  nose.position.z = -2.85;
  nose.castShadow = true;
  group.add(nose);

  const engine = new THREE.Mesh(
    new THREE.CylinderGeometry(0.82, 0.98, 0.9, 24),
    new THREE.MeshStandardMaterial({
      color: 0x2a3444,
      roughness: 0.34,
      metalness: 0.72,
    }),
  );
  engine.rotation.x = Math.PI / 2;
  engine.position.z = 2.45;
  engine.castShadow = true;
  group.add(engine);

  const wingMaterial = new THREE.MeshStandardMaterial({
    color: 0x263d6f,
    roughness: 0.5,
    metalness: 0.22,
  });
  const wingGeometry = new THREE.BoxGeometry(3.8, 0.16, 1.15);
  const wing = new THREE.Mesh(wingGeometry, wingMaterial);
  wing.position.z = 0.8;
  wing.castShadow = true;
  group.add(wing);

  const cockpit = new THREE.Mesh(
    new THREE.SphereGeometry(0.62, 24, 12),
    new THREE.MeshStandardMaterial({
      color: 0x89dfff,
      emissive: 0x1c7fa4,
      emissiveIntensity: 0.25,
      roughness: 0.16,
      metalness: 0.08,
    }),
  );
  cockpit.scale.set(1, 0.52, 0.72);
  cockpit.position.set(0, 0.72, -1.35);
  group.add(cockpit);

  return group;
}

function createShipFlame() {
  const flameGroup = new THREE.Group();
  const flameMaterial = new THREE.MeshBasicMaterial({
    color: 0xff9f25,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
  });
  const coreMaterial = new THREE.MeshBasicMaterial({
    color: 0xffffcf,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });

  const flameCone = new THREE.Mesh(new THREE.ConeGeometry(0.66, 3.6, 24), flameMaterial);
  flameCone.rotation.x = Math.PI / 2;
  flameCone.position.z = 4.1;
  flameGroup.add(flameCone);

  const core = new THREE.Mesh(new THREE.ConeGeometry(0.32, 2.3, 18), coreMaterial);
  core.rotation.x = Math.PI / 2;
  core.position.z = 3.55;
  flameGroup.add(core);

  flameGroup.visible = false;
  return flameGroup;
}

function createExplosion() {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(1, 32, 16),
    new THREE.MeshBasicMaterial({
      color: 0xff7b25,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }),
  );
  mesh.visible = false;
  return mesh;
}

function createStars() {
  const count = 1800;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const color = new THREE.Color();

  for (let i = 0; i < count; i++) {
    const r = THREE.MathUtils.randFloat(15000, 25000); // Rango ampliado para que las estrellas rodeen el nuevo espacio
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(THREE.MathUtils.randFloatSpread(2));
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.cos(phi);
    positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    color.setHSL(THREE.MathUtils.randFloat(0.54, 0.66), 0.55, THREE.MathUtils.randFloat(0.72, 1));
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const material = new THREE.PointsMaterial({
    size: 2.2, // Ligeramente más grandes para mantener la visibilidad a larga distancia
    vertexColors: true,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    fog: false,
  });
  return new THREE.Points(geometry, material);
}

function createOrbitLine(radius) {
  const points = [];
  for (let i = 0; i <= 240; i++) { // Más puntos para suavizar el círculo gigante
    const angle = (i / 240) * Math.PI * 2;
    points.push(new THREE.Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius));
  }
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  const material = new THREE.LineBasicMaterial({
    color: 0x8db9ff,
    transparent: true,
    opacity: 0.18,
  });
  return new THREE.Line(geometry, material);
}

function createEarthTexture() {
  return createCanvasTexture(1024, (ctx, size) => {
    const ocean = ctx.createLinearGradient(0, 0, 0, size);
    ocean.addColorStop(0, "#1b75bc");
    ocean.addColorStop(0.45, "#155aa0");
    ocean.addColorStop(1, "#0b356f");
    ctx.fillStyle = ocean;
    ctx.fillRect(0, 0, size, size);

    ctx.globalAlpha = 0.95;
    for (let i = 0; i < 17; i++) {
      const cx = Math.random() * size;
      const cy = Math.random() * size;
      const radius = THREE.MathUtils.randFloat(size * 0.055, size * 0.16);
      drawContinent(ctx, cx, cy, radius, size);
    }

    ctx.globalAlpha = 0.18;
    ctx.fillStyle = "#ffffff";
    for (let i = 0; i < 145; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const w = THREE.MathUtils.randFloat(18, 90);
      const h = THREE.MathUtils.randFloat(4, 14);
      ctx.beginPath();
      ctx.ellipse(x, y, w, h, Math.random() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }

    const polar = ctx.createLinearGradient(0, 0, 0, size);
    polar.addColorStop(0, "rgba(255,255,255,0.72)");
    polar.addColorStop(0.13, "rgba(255,255,255,0)");
    polar.addColorStop(0.87, "rgba(255,255,255,0)");
    polar.addColorStop(1, "rgba(255,255,255,0.72)");
    ctx.fillStyle = polar;
    ctx.fillRect(0, 0, size, size);
  });
}

function createCloudLayer(radius, opacity, textureScale) {
  const cloudTexture = createCloudTexture(textureScale);
  const material = new THREE.MeshPhongMaterial({
    map: cloudTexture,
    color: 0xf4fbff,
    emissive: 0x355a75,
    emissiveIntensity: 0.06,
    shininess: 18,
    transparent: true,
    opacity,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 128, 72), material);
  mesh.userData.baseOpacity = opacity;
  return mesh;
}

function createCloudTexture(textureScale = 1) {
  return createCanvasTexture(1024, (ctx, size) => {
    ctx.clearRect(0, 0, size, size);

    for (let band = 0; band < 11; band++) {
      const y = size * (0.1 + band * 0.082 + THREE.MathUtils.randFloatSpread(0.032));
      const height = THREE.MathUtils.randFloat(28, 72) / textureScale;
      const alpha = THREE.MathUtils.randFloat(0.045, 0.13);
      ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
      ctx.beginPath();
      for (let x = -90; x <= size + 90; x += 24) {
        const wave =
          Math.sin(x * 0.013 * textureScale + band * 1.7) * height * 0.72 +
          Math.sin(x * 0.031 * textureScale + band) * height * 0.28;
        const px = x;
        const py = y + wave;
        if (x === -90) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      for (let x = size + 90; x >= -90; x -= 24) {
        const wave =
          Math.sin(x * 0.013 * textureScale + band * 1.7) * height * 0.72 +
          Math.sin(x * 0.031 * textureScale + band) * height * 0.28;
        ctx.lineTo(x, y + wave + height * THREE.MathUtils.randFloat(0.75, 1.25));
      }
      ctx.closePath();
      ctx.fill();
    }

    for (let i = 0; i < 360; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const w = THREE.MathUtils.randFloat(28, 145) / textureScale;
      const h = THREE.MathUtils.randFloat(12, 42) / textureScale;
      const alpha = THREE.MathUtils.randFloat(0.075, 0.26);
      const angle = Math.random() * Math.PI;
      const shade = ctx.createRadialGradient(x - w * 0.22, y - h * 0.28, 1, x, y, Math.max(w, h));
      shade.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
      shade.addColorStop(0.52, `rgba(235, 247, 255, ${alpha * 0.58})`);
      shade.addColorStop(1, "rgba(108, 143, 172, 0)");
      ctx.fillStyle = shade;
      ctx.beginPath();
      ctx.ellipse(x, y, w, h, angle, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = `rgba(255, 255, 255, ${alpha * 0.24})`;
      for (let puff = 0; puff < 3; puff++) {
        ctx.beginPath();
        ctx.ellipse(
          x + THREE.MathUtils.randFloatSpread(w * 0.75),
          y + THREE.MathUtils.randFloatSpread(h * 0.65),
          w * THREE.MathUtils.randFloat(0.22, 0.46),
          h * THREE.MathUtils.randFloat(0.3, 0.62),
          angle + THREE.MathUtils.randFloatSpread(0.5),
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }

      if (x - w < 0 || x + w > size) {
        ctx.beginPath();
        ctx.ellipse(
          x + (x < size / 2 ? size : -size),
          y,
          w,
          h,
          Math.random() * Math.PI,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    }

    ctx.globalCompositeOperation = "source-atop";
    const verticalVolume = ctx.createLinearGradient(0, 0, 0, size);
    verticalVolume.addColorStop(0, "rgba(255,255,255,0.22)");
    verticalVolume.addColorStop(0.48, "rgba(255,255,255,0)");
    verticalVolume.addColorStop(1, "rgba(70,94,118,0.18)");
    ctx.fillStyle = verticalVolume;
    ctx.fillRect(0, 0, size, size);
    ctx.globalCompositeOperation = "source-over";
  });
}

function drawContinent(ctx, cx, cy, radius, size) {
  const points = 28;
  const green = Math.random() > 0.28 ? "#2d8d53" : "#b79f56";
  ctx.fillStyle = green;
  ctx.beginPath();
  for (let j = 0; j < points; j++) {
    const angle = (j / points) * Math.PI * 2;
    const wobble = THREE.MathUtils.randFloat(0.46, 1.18);
    const x = cx + Math.cos(angle) * radius * wobble;
    const y = cy + Math.sin(angle) * radius * THREE.MathUtils.randFloat(0.35, 0.78);
    if (j === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();

  if (cx - radius < 0) {
    ctx.save();
    ctx.translate(size, 0);
    ctx.fill();
    ctx.restore();
  }
  if (cx + radius > size) {
    ctx.save();
    ctx.translate(-size, 0);
    ctx.fill();
    ctx.restore();
  }
}

function createMoonTexture() {
  return createCanvasTexture(1024, (ctx, size) => {
    const base = ctx.createLinearGradient(0, 0, size, size);
    base.addColorStop(0, "#c9c9c1");
    base.addColorStop(0.5, "#8f918c");
    base.addColorStop(1, "#575c5f");
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 260; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const r = THREE.MathUtils.randFloat(4, 34);
      ctx.beginPath();
      ctx.fillStyle = "rgba(35, 37, 40, 0.26)";
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
      ctx.lineWidth = Math.max(1, r * 0.1);
      ctx.arc(x - r * 0.16, y - r * 0.18, r * 0.86, 0, Math.PI * 2);
      ctx.stroke();
    }

    const noise = ctx.getImageData(0, 0, size, size);
    for (let i = 0; i < noise.data.length; i += 4) {
      const grain = THREE.MathUtils.randInt(-16, 16);
      noise.data[i] += grain;
      noise.data[i + 1] += grain;
      noise.data[i + 2] += grain;
    }
    ctx.putImageData(noise, 0, 0);
  });
}

function createCanvasTexture(size, draw) {
  const textureCanvas = document.createElement("canvas");
  textureCanvas.width = size;
  textureCanvas.height = size;
  const ctx = textureCanvas.getContext("2d");
  draw(ctx, size);
  const texture = new THREE.CanvasTexture(textureCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return texture;
}
