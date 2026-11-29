const paths = {
  projection:
    '<circle cx="12" cy="12" r="3"/><path d="M12 2v4m0 12v4M2 12h4m12 0h4M5 5l3 3m8 8 3 3M5 19l3-3m8-8 3-3"/>',
  pattern: '<path d="m12 3 9 9-9 9-9-9z"/><path d="m12 7 5 5-5 5-5-5z"/>',
  model: '<path d="m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10"/>',
  manufacturing: '<path d="M3 21v-9l6 3v-6l6 4V4h4l2 17z"/>',
  sliders:
    '<path d="M3 6h5m4 0h9M3 12h10m4 0h4M3 18h2m4 0h12"/><circle cx="10" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="7" cy="18" r="2"/>',
  library:
    '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  export: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  folder: '<path d="M3 6h7l2 2h9v12H3z"/>',
  down: '<path d="m7 10 5 5 5-5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/>',
  undo: '<path d="M8 4 3 9l5 5M4 9h10a6 6 0 0 1 6 6v4"/>',
  redo: '<path d="m16 4 5 5-5 5m4-5H10a6 6 0 0 0-6 6v4"/>',
  expand: '<path d="M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6"/>',
  orbit:
    '<circle cx="12" cy="12" r="7"/><ellipse cx="12" cy="12" rx="11" ry="4" transform="rotate(-30 12 12)"/>',
  minus: '<path d="M5 12h14"/>',
  plus: '<path d="M5 12h14m-7-7v14"/>',
  frame:
    '<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/><circle cx="12" cy="12" r="2"/>',
  ruler: '<path d="m3 16 13-13 5 5L8 21zM8 12l3 3m1-7 3 3"/>',
  arrow: '<path d="M3 12h17m-6-6 6 6-6 6"/>',
  collapse: '<path d="m7 14 5-5 5 5"/>',
  close: '<path d="m5 5 14 14M19 5 5 19"/>',
  shuffle:
    '<path d="M3 6h3c5 0 7 12 12 12h3m-4-4 4 4-4 4M3 18h3c2 0 3-2 4-4m4-5c1-2 3-3 5-3h2m-4-4 4 4-4 4"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  chevron: '<path d="m9 5 7 7-7 7"/>',
  power: '<path d="M12 2v10M7 5a8 8 0 1 0 10 0"/>',
  bolt: '<path d="m14 2-9 12h6l-1 8 9-13h-6z"/>',
  layers: '<path d="m12 3 10 5-10 5L2 8zm-9 10 9 5 9-5m-18 5 9 5 9-5"/>',
  edit: '<path d="m5 15 11-11 4 4L9 19l-5 1z"/>',
  tool: '<path d="M4 20 16 8m-2-5a5 5 0 0 0 7 7"/>',
};
export function icon(name) {
  return (
    '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">' +
    (paths[name] || "") +
    "</svg>"
  );
}
export function icons(root = document) {
  root.querySelectorAll("[data-icon]").forEach((e) => {
    e.innerHTML = icon(e.dataset.icon);
  });
}
