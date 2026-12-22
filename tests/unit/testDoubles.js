export function createCanvasContextStub() {
  const gradient = { addColorStop() {} };
  const ctx = {
    fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: 'left', textBaseline: 'alphabetic',
    shadowColor: '', shadowBlur: 0, shadowOffsetY: 0, lineCap: 'butt', lineJoin: 'miter', globalAlpha: 1,
    save() {}, restore() {}, setTransform() {}, translate() {}, rotate() {}, scale() {},
    clearRect() {}, fillRect() {}, strokeRect() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {},
    quadraticCurveTo() {}, bezierCurveTo() {}, ellipse() {}, drawImage() {},
    arc() {}, rect() {}, roundRect() {}, fill() {}, stroke() {}, fillText() {}, setLineDash() {},
    createRadialGradient() { return gradient; },
    createLinearGradient() { return gradient; },
    measureText(text) { return { width: String(text).length * 6 }; },
    getImageData() { return { data: new Uint8ClampedArray(4) }; },
  };
  return ctx;
}

export function createFakeCanvas(width = 256, height = 128) {
  const ctx = createCanvasContextStub();
  return {
    width, height, style: {},
    getContext() { return ctx; },
    getBoundingClientRect() { return { left: 0, top: 0, width, height }; },
    addEventListener() {}, removeEventListener() {},
    setPointerCapture() {}, releasePointerCapture() {},
    parentElement: null,
  };
}

export function installFakeDocument() {
  const previous = globalThis.document;
  globalThis.document = { createElement() { return createFakeCanvas(); } };
  return () => { globalThis.document = previous; };
}
