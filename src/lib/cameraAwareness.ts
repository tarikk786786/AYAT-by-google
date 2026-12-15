export function measureCameraFrame(current: Uint8ClampedArray, previous?: Uint8ClampedArray) {
  const pixels = current.length / 4;
  let brightness = 0;
  let changed = 0;
  let globalShift = 0;
  const comparable = previous?.length === current.length;
  const luminance = (rgba: Uint8ClampedArray, i: number) =>
    0.213 * rgba[i] + 0.715 * rgba[i + 1] + 0.072 * rgba[i + 2];

  for (let i = 0; i < current.length; i += 4) {
    const light = luminance(current, i);
    brightness += light;
    if (comparable) globalShift += light - luminance(previous, i);
  }
  if (comparable) {
    const offset = globalShift / pixels;
    for (let i = 0; i < current.length; i += 4) {
      if (Math.abs(luminance(current, i) - luminance(previous, i) - offset) > 22) changed += 1;
    }
  }
  const mean = brightness / pixels;
  return {
    lighting: mean < 45 ? 'Low light' : mean > 185 ? 'Bright scene' : 'Moderate light',
    motion: !comparable ? undefined : changed / pixels > 0.08 ? 'Scene change detected' : 'Scene steady',
  };
}
