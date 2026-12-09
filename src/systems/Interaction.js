import * as THREE from 'three';

export function createInteraction({ canvas, camera, pivot, targets, onShake }) {
  const pointers = new Map();
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const globeBounds = new THREE.Sphere(new THREE.Vector3(0, 2.62, 0), 2.14);
  const cameraTarget = new THREE.Vector3(0, 2.10, 0);
  const minElevation = THREE.MathUtils.degToRad(1);
  const maxElevation = THREE.MathUtils.degToRad(54);
  const closestZoom = .72, farthestZoom = 1.34;
  let radius = 1, frontElevation = 0;
  let orbit = 0, lift = 0, viewOrbit = 0, viewLift = 0;
  const listeners = [];
  let yaw = 0, spinGlobe = false;
  let returningHome = false, twoFingerTap = false, tapStarted = 0;
  // Angular velocity is radians per second, independent of pointer polling rate.
  let vy = 0, vx = 0;
  let pinching = false, lastDistance = 0;
  let zoom = 1, targetZoom = 1, shake = 0;
  let lastTap = -Infinity, lastTouchTime = -Infinity;
  let lastTapPoint = { x: 0, y: 0 };

  // Picking must not traverse tens of thousands of needle instances on hover.
  // These hidden meshes inherit each model's position, scale and rotation.
  const pickMaterial = new THREE.MeshBasicMaterial();
  const pickProxies = targets.map(target => {
    const isTree = target.group.userData.interactive === 'tree';
    const geometry = isTree
      ? new THREE.ConeGeometry(1.02, 3, 16)
      : new THREE.BoxGeometry(1.45, 1.5, 1.5);
    const proxy = new THREE.Mesh(geometry, pickMaterial);
    proxy.name = isTree ? 'Tree picking volume' : 'Cottage picking volume';
    proxy.position.y = isTree ? 1.5 : 0.75;
    proxy.visible = false;
    target.group.add(proxy);
    return proxy;
  });

  function listen(name, fn, options) {
    canvas.addEventListener(name, fn, options);
    listeners.push([name, fn, options]);
  }

  function setRay(x, y) {
    const bounds = canvas.getBoundingClientRect();
    ndc.set((x - bounds.left) / bounds.width * 2 - 1, -(y - bounds.top) / bounds.height * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
  }

  function hit(x, y) {
    setRay(x, y);
    for (const proxy of pickProxies) proxy.updateWorldMatrix(true, false);
    const first = raycaster.intersectObjects(pickProxies, false)[0];
    if (!first) return null;
    return targets.find(target => target.group === first.object.parent);
  }

  function inGlobe(x, y) {
    setRay(x, y);
    return raycaster.ray.intersectsSphere(globeBounds);
  }

  function triggerShake() { shake = 1; onShake(); }

  function turn(horizontal, vertical, onGlobe) {
    // Dragging the scenery moves only the camera. Grabbing the glass shares
    // the same apparent turn between the camera and the miniature. Keep the
    // angles continuous across the back so damping can cross ±π naturally.
    orbit -= horizontal * (onGlobe ? .48 : 1);
    if (onGlobe) yaw += horizontal * .52;
    lift = THREE.MathUtils.clamp(lift + vertical, minElevation - frontElevation, maxElevation - frontElevation);
  }

  function placeCamera() {
    camera.position.setFromSphericalCoords(radius * zoom, Math.PI / 2 - frontElevation - viewLift, viewOrbit);
    camera.position.add(cameraTarget);
    camera.lookAt(cameraTarget);
    camera.updateMatrixWorld();
  }

  function restoreFront() {
    // Return by the short arc even after several complete turns.
    viewOrbit = Math.atan2(Math.sin(viewOrbit), Math.cos(viewOrbit));
    yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
    orbit = lift = vy = vx = 0;
    lastTap = -Infinity;
    targetZoom = 1;
    returningHome = true;
  }

  listen('pointerdown', e => {
    if (e.button !== 0) return;
    const now = performance.now();
    returningHome = false;
    if (e.pointerType === 'touch') lastTouchTime = now;
    canvas.focus({ preventScroll: true });
    const bounds = canvas.getBoundingClientRect();
    const active = inGlobe(e.clientX, e.clientY);
    pointers.set(e.pointerId, {
      x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY,
      moved: false, time: now, lastMove: now, lastMotion: now,
      active, touch: e.pointerType === 'touch',
      sensitivity: 4.7 / THREE.MathUtils.clamp(Math.min(bounds.width, bounds.height), 520, 900),
    });
    spinGlobe = active;
    canvas.setPointerCapture(e.pointerId);
    if (pointers.size > 1) {
      pinching = true;
      const [a, b] = pointers.values();
      twoFingerTap = pointers.size === 2 && a.touch && b.touch && !a.moved && now - a.time < 220;
      tapStarted = a.time;
      for (const pointer of pointers.values()) pointer.moved = true;
      lastDistance = Math.hypot(a.x - b.x, a.y - b.y);
    }
    vy = vx = 0;
  });

  listen('pointermove', e => {
    const pointer = pointers.get(e.pointerId);
    if (!pointer) {
      canvas.style.cursor = hit(e.clientX, e.clientY) ? 'pointer' : 'grab';
      return;
    }
    const now = performance.now();
    const elapsed = Math.max((now - pointer.lastMove) / 1000, 0.001);
    const dx = e.clientX - pointer.x, dy = e.clientY - pointer.y;
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.lastMove = now;
    if (dx || dy) pointer.lastMotion = now;
    const wasMoving = pointer.moved;
    if (Math.hypot(pointer.x - pointer.startX, pointer.y - pointer.startY) > 5) {
      pointer.moved = true;
      twoFingerTap = false;
    }
    if (pointers.size === 2) {
      const [a, b] = pointers.values();
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      if (lastDistance > 1 && distance > 1) {
        targetZoom = THREE.MathUtils.clamp(targetZoom * lastDistance / distance, closestZoom, farthestZoom);
      }
      lastDistance = distance;
    } else if (pointer.moved && !pinching) {
      const horizontal = (wasMoving ? dx : pointer.x - pointer.startX) * pointer.sensitivity;
      const vertical = (wasMoving ? dy : pointer.y - pointer.startY) * pointer.sensitivity * .58;
      turn(horizontal, vertical, pointer.active);
      const blend = 1 - Math.exp(-elapsed * 28);
      vy = THREE.MathUtils.lerp(vy, THREE.MathUtils.clamp(horizontal / elapsed, -6, 6), blend);
      vx = THREE.MathUtils.lerp(vx, THREE.MathUtils.clamp(vertical / elapsed, -1.5, 1.5), blend);
    }
  });

  listen('pointerup', e => {
    const pointer = pointers.get(e.pointerId);
    if (!pointer) return;
    const now = performance.now();
    if (e.pointerType === 'touch') lastTouchTime = now;
    if (now - pointer.lastMotion > 160) vy = vx = 0;
    if (!pinching && !pointer.moved && pointer.active && now - pointer.time < 500) {
      const isTouch = e.pointerType === 'touch';
      if (isTouch && now - lastTap < 330 && Math.hypot(pointer.x - lastTapPoint.x, pointer.y - lastTapPoint.y) < 32) {
        triggerShake();
        lastTap = -Infinity;
      } else {
        hit(e.clientX, e.clientY)?.activate();
        if (isTouch) {
          lastTap = now;
          lastTapPoint = { x: pointer.x, y: pointer.y };
        }
      }
    }
    pointers.delete(e.pointerId);
    // Keep the pinch lock until all fingers lift, including cancelled fingers.
    if (!pointers.size) {
      if (twoFingerTap && now - tapStarted < 380) restoreFront();
      pinching = twoFingerTap = false;
    }
  });

  function cancelPointer(e) {
    if (!pointers.has(e.pointerId)) return;
    twoFingerTap = false;
    pointers.delete(e.pointerId);
    for (const pointer of pointers.values()) pointer.moved = true;
    if (!pointers.size) pinching = false;
    vy = vx = 0;
  }
  listen('pointercancel', cancelPointer);
  listen('lostpointercapture', cancelPointer);

  listen('dblclick', e => {
    // Touch already has a double-tap handler; mute its compatibility dblclick.
    if (performance.now() - lastTouchTime < 700 || e.sourceCapabilities?.firesTouchEvents) {
      e.preventDefault();
      return;
    }
    if (inGlobe(e.clientX, e.clientY)) {
      e.preventDefault();
      triggerShake();
    }
  });

  listen('wheel', e => {
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientHeight : 1;
    targetZoom = THREE.MathUtils.clamp(targetZoom * Math.exp(e.deltaY * unit * 0.00055), closestZoom, farthestZoom);
  }, { passive: false });

  listen('keydown', e => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', '+', '=', '-', 't', 'T', 'h', 'H', 'Home'].includes(e.key)) e.preventDefault();
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      returningHome = false;
      spinGlobe = true;
      vy = e.key === 'ArrowLeft' ? -2.1 : 2.1;
    }
    if (e.key === 'ArrowUp') turn(0, .055, false);
    if (e.key === 'ArrowDown') turn(0, -.055, false);
    if (e.key === ' ') triggerShake();
    if (e.key === '+' || e.key === '=') targetZoom = Math.max(closestZoom, targetZoom - 0.06);
    if (e.key === '-') targetZoom = Math.min(farthestZoom, targetZoom + 0.06);
    if (e.key.toLowerCase() === 't') targets[0].activate();
    if (e.key.toLowerCase() === 'h') targets[1].activate();
    if (e.key === 'Home') restoreFront();
  });

  return {
    shake: triggerShake,
    update(time, dt) {
      if (!pointers.size) {
        const yawDamping = Math.exp(-dt * 4.8), pitchDamping = Math.exp(-dt * 7);
        turn(vy * (1 - yawDamping) / 4.8, vx * (1 - pitchDamping) / 7, spinGlobe);
        vy *= yawDamping;
        vx *= pitchDamping;
      }
      shake *= Math.exp(-dt * 3.2);
      if (returningHome) {
        yaw = THREE.MathUtils.damp(yaw, 0, 11, dt);
        if (Math.abs(yaw) < .0001) { yaw = 0; returningHome = false; }
      }
      pivot.rotation.y = yaw + Math.sin(time * 42) * shake * 0.019;
      pivot.rotation.x = Math.sin(time * 36) * shake * 0.012;
      zoom = THREE.MathUtils.damp(zoom, targetZoom, 9, dt);
      viewOrbit = THREE.MathUtils.damp(viewOrbit, orbit, 17, dt);
      viewLift = THREE.MathUtils.damp(viewLift, lift, 17, dt);
      placeCamera();
    },
    resize(offset) {
      radius = offset.length();
      frontElevation = Math.asin(offset.y / radius);
      lift = THREE.MathUtils.clamp(lift, minElevation - frontElevation, maxElevation - frontElevation);
      viewLift = THREE.MathUtils.clamp(viewLift, minElevation - frontElevation, maxElevation - frontElevation);
      placeCamera();
    },
    resetView() {
      for (const id of pointers.keys()) {
        if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
      }
      pointers.clear();
      restoreFront();
      viewOrbit = viewLift = yaw = shake = 0;
      pinching = twoFingerTap = spinGlobe = returningHome = false;
      zoom = targetZoom;
      pivot.rotation.x = pivot.rotation.y = 0;
      placeCamera();
    },
    dispose() {
      for (const [name, fn, options] of listeners) canvas.removeEventListener(name, fn, options);
      pointers.clear();
      // Proxies stay attached for main.js's shared scene resource disposal.
    },
    get state() { return { yaw, pitch: viewLift, azimuth: viewOrbit, elevation: frontElevation + viewLift, zoom, targetZoom }; },
  };
}
