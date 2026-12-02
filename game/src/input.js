// input.js — keyboard and mouse state. One job: turn raw device events
// into a clean "what is the player asking for right now" object.

export function createInput(canvas) {
  const keys = new Set();
  const state = {
    up: false, down: false, left: false, right: false,
    mouseX: 0, mouseY: 0, mouseDown: false, clicked: false,
    anyKey: false,
  };
  const codeMap = {
    ArrowUp: 'up', KeyW: 'up',
    ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
  };
  const pressed = new Set(); // edge-triggered keys, consumed by the game
  const onKeyDown = (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!e.repeat) pressed.add(e.code);
    keys.add(e.code);
    state.anyKey = true;
    refresh();
  };
  const onKeyUp = (e) => {
    keys.delete(e.code);
    refresh();
  };
  function refresh() {
    state.up = keys.has('ArrowUp') || keys.has('KeyW');
    state.down = keys.has('ArrowDown') || keys.has('KeyS');
    state.left = keys.has('ArrowLeft') || keys.has('KeyA');
    state.right = keys.has('ArrowRight') || keys.has('KeyD');
  }
  const rectOf = () => canvas.getBoundingClientRect();
  const onMouseMove = (e) => {
    const r = rectOf();
    state.mouseX = (e.clientX - r.left) * (canvas.width / r.width);
    state.mouseY = (e.clientY - r.top) * (canvas.height / r.height);
  };
  const onMouseDown = (e) => {
    onMouseMove(e);
    state.mouseDown = true;
    state.clicked = true;
  };
  const onMouseUp = () => { state.mouseDown = false; };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);

  /** Driving input for this frame: throttle / brake 0..1, steer -1..1. */
  state.drive = () => ({
    throttle: state.up ? 1 : 0,
    brake: state.down ? 1 : 0,
    steer: (state.left ? -1 : 0) + (state.right ? 1 : 0),
  });

  /** True once if the key was pressed since the last check. */
  state.wasPressed = (code) => {
    const hit = pressed.has(code);
    if (hit) pressed.delete(code);
    return hit;
  };
  /** True once if the mouse was clicked since the last check. */
  state.wasClicked = () => {
    const hit = state.clicked;
    state.clicked = false;
    return hit;
  };
  /** Mouse position in canvas pixels. */
  state.mouse = () => ({ x: state.mouseX, y: state.mouseY });
  /** Clear edge-triggered state (e.g. on a state change). */
  state.flush = () => { pressed.clear(); state.clicked = false; };
  return state;
}
