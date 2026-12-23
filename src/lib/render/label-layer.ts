/** The DOM node body labels are drawn into; set by the page, used by the scene. */

let layer: HTMLDivElement | null = null;

export function setLabelLayer(element: HTMLDivElement | null): void {
  layer = element;
}

export function getLabelLayer(): HTMLDivElement | null {
  return layer;
}
