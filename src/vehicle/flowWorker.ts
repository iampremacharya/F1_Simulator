import { FlowSolver } from './flowSolver.ts';
const solver = new FlowSolver();
self.onmessage = (event: MessageEvent<number>) => {
  solver.step(event.data, 8);
  const pixels = solver.pressurePixels();
  self.postMessage(pixels, { transfer: [pixels.buffer] });
};
