import maplibregl from "maplibre-gl";

/**
 * Round 4 grain fix: MapLibre Marker elements live inside #map's DOM
 * subtree, which is capped below the paper-grain overlay no matter
 * what z-index you give a descendant (nested stacking contexts can't
 * escape their ancestor's paint order). Anything that needs to track a
 * map coordinate but render ABOVE the grain — tell/thought cards, scene
 * bubbles, rumor marks-in-flight — goes through here instead: a plain
 * DOM element in #map-cards (a sibling of #map, z-index above grain),
 * with its screen position maintained by hand via `map.project()`.
 */

export function getCardLayer(): HTMLElement {
  const el = document.getElementById("map-cards");
  if (!el) throw new Error("#map-cards layer missing from index.html");
  return el;
}

export interface TrackedCard {
  el: HTMLElement;
  setLngLat(lngLat: [number, number]): void;
  destroy(): void;
}

/**
 * Creates a DOM element in the card layer whose screen position tracks
 * a given (mutable) lng/lat as the map moves/zooms. `anchor` mirrors
 * maplibregl.Marker's anchor semantics via a CSS transform.
 */
export function createTrackedCard(
  map: maplibregl.Map,
  initialLngLat: [number, number],
  options: { className?: string; anchor?: "top" | "bottom" | "center" } = {}
): TrackedCard {
  const layer = getCardLayer();
  const el = document.createElement("div");
  el.style.position = "absolute";
  el.style.left = "0";
  el.style.top = "0";
  if (options.className) el.className = options.className;
  layer.appendChild(el);

  let lngLat = initialLngLat;

  const anchorTransform = (): string => {
    switch (options.anchor) {
      case "bottom":
        return "translate(-50%, -100%)";
      case "center":
        return "translate(-50%, -50%)";
      case "top":
      default:
        return "translate(-50%, 0)";
    }
  };

  const update = () => {
    const point = map.project(lngLat);
    el.style.transform = `translate(${point.x}px, ${point.y}px) ${anchorTransform()}`;
  };

  // "move" already fires for every camera change (pan AND zoom) — a
  // separate "zoom" listener on the same handler double-invokes this
  // per animation frame during a zoom gesture. With a scene bubble or
  // callout per agent (20+), that doubling was a real source of the
  // scroll/zoom jank: coalesce to one rAF-scheduled update per frame.
  let rafHandle: number | null = null;
  const scheduleUpdate = () => {
    if (rafHandle !== null) return;
    rafHandle = requestAnimationFrame(() => {
      rafHandle = null;
      update();
    });
  };

  update();
  map.on("move", scheduleUpdate);

  return {
    el,
    setLngLat(next: [number, number]) {
      lngLat = next;
      scheduleUpdate();
    },
    destroy() {
      map.off("move", scheduleUpdate);
      if (rafHandle !== null) cancelAnimationFrame(rafHandle);
      el.remove();
    }
  };
}
