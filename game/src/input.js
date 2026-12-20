// Keyboard and mouse controls for Emberline Courier.
// Arrows / WASD fly, R/F (or Shift/Ctrl) work the throttle, B brakes,
// C swaps chase/cockpit, P pauses, M mutes. Holding the mouse button and
// moving steers toward the pointer like a yoke.

export class Controls {
  constructor(canvas, hooks) {
    this.keys = new Set();
    this.mouseSteer = null;
    this.hooks = hooks;
    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (!e.repeat) {
        if (k === 'c') hooks.onCamera();
        if (k === 'p' || k === 'escape') hooks.onPause();
        if (k === 'm') hooks.onMute();
        if (k === 'enter' || k === ' ') hooks.onConfirm();
        if (k === '1' || k === '2' || k === '3') hooks.onMission(Number(k));
        if (k === 'r' && hooks.onRestart) hooks.onRestartKey?.();
      }
      this.keys.add(k);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    canvas.addEventListener('mousedown', (e) => {
      hooks.onConfirm();
      this.mouseSteer = { x: e.clientX, y: e.clientY };
    });
    window.addEventListener('mousemove', (e) => {
      if (this.mouseSteer) this.mouseSteer = { x: e.clientX, y: e.clientY };
    });
    window.addEventListener('mouseup', () => { this.mouseSteer = null; });
  }

  read(width, height) {
    const k = this.keys;
    let pitch = 0;
    let roll = 0;
    if (k.has('arrowup') || k.has('w')) pitch += 1;
    if (k.has('arrowdown') || k.has('s')) pitch -= 1;
    if (k.has('arrowleft') || k.has('a')) roll -= 1;
    if (k.has('arrowright') || k.has('d')) roll += 1;
    if (this.mouseSteer) {
      roll += clampUnit((this.mouseSteer.x - width / 2) / (width * 0.32));
      pitch += clampUnit((height / 2 - this.mouseSteer.y) / (height * 0.32));
    }
    let throttleDelta = 0;
    if (k.has('shift') || k.has('r')) throttleDelta += 0.65;
    if (k.has('control') || k.has('f')) throttleDelta -= 0.65;
    return {
      pitch: clampUnit(pitch),
      roll: clampUnit(roll),
      throttleDelta,
      brake: k.has('b') || k.has(' '),
    };
  }
}

function clampUnit(v) {
  return Math.max(-1, Math.min(1, v));
}
