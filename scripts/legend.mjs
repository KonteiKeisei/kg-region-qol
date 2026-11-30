/**
 * Region Legend placement (Foundry v13). The legend opens beside the scene controls instead of wherever core puts it
 * (sometimes over the chat), and it remembers where you last dragged it, per user.
 * Hooks only: on Foundry versions without a Region Legend this does nothing.
 */
import { MODULE_ID } from "./util.mjs";

const SETTING = "legendPosition";
const GAP = 8;

/** The spot as of the last drag, ahead of the (debounced) setting write. */
let latest = null;

function saved() {
  if ( latest ) return latest;
  try {
    const pos = game.settings.get(MODULE_ID, SETTING);
    return (Number.isFinite(pos?.left) && Number.isFinite(pos?.top)) ? pos : null;
  } catch(err) { return null; }
}

function rectOf(app) {
  const el = app?.element;
  const node = el?.[0] ?? el;
  return node?.getBoundingClientRect?.() ?? null;
}

/** Beside the scene controls, below the scene navigation, measured from the live page. */
function defaultPosition() {
  const controls = rectOf(ui.controls) ?? document.getElementById("scene-controls")?.getBoundingClientRect();
  const nav = rectOf(ui.nav) ?? document.getElementById("navigation")?.getBoundingClientRect();
  const left = (controls?.width ? controls.right : 120) + GAP;
  let top = controls?.width ? controls.top : 70;
  // Clear the scene navigation if it sits above the spot
  // (only when it's a strip along the top, as in v13)
  if ( nav?.width && (nav.height < 150) && (nav.left < left + 300) && (nav.bottom > top) ) top = nav.bottom + GAP;
  return {left: Math.round(left), top: Math.round(top)};
}

let applying = false;

function apply(app) {
  const pos = saved() ?? defaultPosition();
  const cur = app.position ?? {};
  if ( (Math.round(cur.left) === pos.left) && (Math.round(cur.top) === pos.top) ) return;
  applying = true;
  try { app.setPosition({left: pos.left, top: pos.top}); } finally { applying = false; }
}

/**
 * Record the spot whenever the user moves or resizes the legend. A pointer press on the window opens a short
 * window in which position changes count as the user's; each change extends it. Position changes that core makes
 * by itself (outside a drag) are not recorded. Doesn't depend on pointerup, which doesn't always arrive.
 */
const userUntil = new WeakMap();

function trackUserMoves(app, node) {
  // Once per window element (a reopened legend gets a new one)
  if ( !node.dataset.kgRqolLegend ) {
    node.dataset.kgRqolLegend = "1";
    node.addEventListener("pointerdown", () => userUntil.set(app, performance.now() + 1500), {capture: true});
  }
  // Once per legend instance
  if ( Object.hasOwn(app, "setPosition") ) return;
  const setPosition = app.setPosition;
  app.setPosition = function(position) {
    const result = setPosition.call(this, position);
    if ( !applying && (performance.now() < (userUntil.get(this) ?? 0)) ) {
      userUntil.set(this, performance.now() + 1500);
      save(this);
    }
    return result;
  };
}

let timer = null;
function save(app) {
  const {left, top} = app.position ?? {};
  if ( !Number.isFinite(left) || !Number.isFinite(top) ) return;
  const next = {left: Math.round(left), top: Math.round(top)};
  const prev = saved();
  if ( prev && (prev.left === next.left) && (prev.top === next.top) ) return;
  latest = next;
  clearTimeout(timer);
  timer = setTimeout(() => game.settings.set(MODULE_ID, SETTING, latest), 300);
}

export function registerLegendSetting() {
  game.settings.register(MODULE_ID, SETTING, {scope: "client", config: false, type: Object, default: {}});
}

export function installLegend() {
  Hooks.on("renderRegionLegend", (app, element) => {
    apply(app);
    const node = element?.[0] ?? element ?? app.element;
    if ( node?.dataset ) trackUserMoves(app, node);
  });
  Hooks.on("getHeaderControlsRegionLegend", (app, controls) => {
    controls.push({
      icon: "fa-solid fa-arrows-to-dot",
      label: "Move back beside the controls",
      onClick: () => resetLegendPosition(app)
    });
  });
}

/** Forget the saved spot: the legend goes back beside the scene controls. */
export async function resetLegendPosition(app) {
  latest = null;
  clearTimeout(timer);
  await game.settings.set(MODULE_ID, SETTING, {});
  app ??= canvas?.regions?.legend;
  if ( app?.rendered ) apply(app);
}
