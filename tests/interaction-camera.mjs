import assert from 'node:assert/strict';
import { Group, PerspectiveCamera, Vector3 } from 'three';
import { createInteraction } from '../src/systems/Interaction.js';

class Canvas extends EventTarget {
  clientWidth = 1280;
  clientHeight = 720;
  style = {};
  getBoundingClientRect() {
    return { left: 0, top: 0, width: this.clientWidth, height: this.clientHeight };
  }
  focus() {}
  setPointerCapture() {}
  send(type, fields) {
    this.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), fields));
  }
  pointer(type, x, y, id = 1, pointerType = 'mouse') {
    this.send(type, { clientX: x, clientY: y, pointerId: id, pointerType, button: 0 });
  }
}

const canvas = new Canvas();
const camera = new PerspectiveCamera(36, canvas.clientWidth / canvas.clientHeight, .1, 90);
const pivot = new Group();
const center = new Vector3(0, 2.1, 0);
const targets = ['tree', 'house'].map(name => ({
  group: new Group(), count: 0, activate() { this.count++; },
}));
targets[0].group.userData.interactive = 'tree';
targets[0].group.position.set(-1, 1, -.2);
targets[1].group.position.set(1, 1.2, .35);
pivot.add(...targets.map(target => target.group));
let shakes = 0;
const interaction = createInteraction({ canvas, camera, pivot, targets, onShake: () => shakes++ });
const offset = new Vector3(0, 1, 9.55);
const initialPosition = center.clone().add(offset);
const step = 1 / 60;
let time = 0;
function settle() {
  for (let i = 0; i < 180; i++) {
    time += step;
    interaction.update(time, step);
  }
  camera.updateMatrixWorld();
}
function drag(x, y, dx, dy) {
  canvas.pointer('pointerdown', x, y);
  canvas.pointer('pointermove', x + dx, y + dy);
  canvas.pointer('pointerup', x + dx, y + dy);
  settle();
}
function checkFraming() {
  const projectedCenter = center.clone().project(camera);
  assert.ok(Math.hypot(projectedCenter.x, projectedCenter.y) < .02, 'globe stays in frame at the optical center');
  assert.ok(Math.abs(pivot.rotation.x) < .001 && Math.abs(pivot.rotation.z) < .001, 'pedestal stays level on the snow');
}
function restoreFront() {
  canvas.send('keydown', { key: 'Home' });
  settle();
  assert.ok(camera.position.distanceTo(initialPosition) < .01, 'Home restores framing and zoom');
  assert.ok(Math.abs(pivot.rotation.y) < .001, 'Home restores the miniature orientation');
}

interaction.resize(offset);
settle();
assert.ok(camera.position.distanceTo(initialPosition) < .001, 'default product view is preserved');
const foreground = new Vector3(0, 1.5, 3);
const initialForegroundX = foreground.clone().project(camera).x;
drag(40, 80, 105, 55);
assert.ok(Math.abs(camera.position.x) > .5, 'a drag on the sky orbits the camera');
assert.ok(camera.position.y > initialPosition.y + .15, 'vertical drag raises the viewpoint');
assert.ok(Math.abs(pivot.rotation.y) < .001, 'dragging the surroundings leaves the object anchored');
assert.ok(Math.abs(foreground.clone().project(camera).x - initialForegroundX) > .04, 'near snow shifts against the centered globe');
checkFraming();

// Use coordinates projected through the new camera. A stale ray would miss
// this window, or select the tree instead as the viewpoint changes.
const windowPoint = targets[1].group.localToWorld(new Vector3(0, .75, 0)).project(camera);
const windowX = (windowPoint.x + 1) * canvas.clientWidth / 2;
const windowY = (1 - windowPoint.y) * canvas.clientHeight / 2;
canvas.pointer('pointerdown', windowX, windowY);
canvas.pointer('pointerup', windowX, windowY);
assert.deepEqual(targets.map(target => target.count), [0, 1], 'picking follows the moving camera');
canvas.send('dblclick', { clientX: windowX, clientY: windowY });
assert.equal(shakes, 1, 'double-click still shakes the globe from an angled view');
restoreFront();

// Follow the actual camera matrix throughout one uninterrupted background drag.
// Measuring signed travel detects a direction reversal at the ±π seam, even
// when both the initial and final screenshots appear to face forward.
canvas.pointer('pointerdown', 30, 20);
let previousBearing = 0, totalTravel = 0, sawRear = false;
for (let x = 36; x < canvas.clientWidth - 20; x += 6) {
  const y = Math.min(500, 20 + x - 30);
  canvas.pointer('pointermove', x, y);
  time += step;
  interaction.update(time, step);
  const bearing = Math.atan2(camera.position.x, camera.position.z);
  const difference = previousBearing - bearing;
  const travel = Math.atan2(Math.sin(difference), Math.cos(difference));
  assert.ok(travel >= -1e-6 && travel < .12, 'orbit advances smoothly through the rear seam');
  totalTravel += travel;
  previousBearing = bearing;
  if (camera.position.z < -5 && Math.abs(camera.position.x) < .4) sawRear = true;
  checkFraming();
}
canvas.pointer('pointerup', canvas.clientWidth - 22, 500);
settle();
const elevatedOffset = camera.position.clone().sub(center);
const elevation = Math.asin(elevatedOffset.y / elevatedOffset.length()) * 180 / Math.PI;
assert.ok(sawRear && totalTravel > Math.PI * 2, 'scenery drag passes the rear and completes a full camera orbit');
assert.ok(Math.abs(elevation - 54) < .05, 'upper view settles at 54 degrees');
assert.ok(Math.abs(pivot.rotation.y) < .001, 'a full camera orbit leaves the miniature anchored');
restoreFront();

drag(640, 360, 130, 40);
assert.ok(Math.abs(camera.position.x) > .3, 'dragging the globe also moves the scenery in perspective');
assert.ok(Math.abs(pivot.rotation.y) > .02, 'the miniature still turns in hand');
checkFraming();
const beforeWheel = camera.position.distanceTo(center);
canvas.send('wheel', { deltaMode: 0, deltaY: -150 });
settle();
assert.ok(camera.position.distanceTo(center) < beforeWheel - .05, 'wheel changes camera distance');

const beforePinch = camera.position.distanceTo(center);
const beforePinchBearing = camera.position.clone().sub(center).normalize();
canvas.pointer('pointerdown', 575, 350, 2, 'touch');
canvas.pointer('pointerdown', 675, 350, 3, 'touch');
canvas.pointer('pointermove', 730, 350, 3, 'touch');
canvas.pointer('pointerup', 730, 350, 3, 'touch');
canvas.pointer('pointermove', 600, 345, 2, 'touch');
canvas.pointer('pointerup', 600, 345, 2, 'touch');
settle();
assert.ok(camera.position.distanceTo(center) < beforePinch - .05, 'spreading two fingers zooms in');
assert.ok(beforePinchBearing.angleTo(camera.position.clone().sub(center)) < .001, 'pinching and lifting fingers does not orbit');

const beforeTap = targets.map(target => target.count);
const shakesBeforeTap = shakes;
canvas.pointer('pointerdown', 570, 350, 4, 'touch');
canvas.pointer('pointerdown', 660, 357, 5, 'touch');
// Browsers release each pointer's capture after its normal pointerup.
for (const [x, y, id] of [[570, 350, 4], [660, 357, 5]]) {
  canvas.pointer('pointerup', x, y, id, 'touch');
  canvas.send('lostpointercapture', { pointerId: id });
}
settle();
assert.ok(camera.position.distanceTo(initialPosition) < .01 && Math.abs(pivot.rotation.y) < .001,
  'a two-finger tap restores camera pose, zoom and miniature orientation');
assert.deepEqual(targets.map(target => target.count), beforeTap, 'reset does not activate the miniature');
assert.equal(shakes, shakesBeforeTap, 'two-finger tap does not trigger a storm');
interaction.dispose();
console.log('PASS: full camera orbit, rear seam, 54° elevation, parallax, picking, shake, wheel, pinch, Home and two-finger reset');
