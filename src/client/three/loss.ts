/**
 * A phone short of memory can take the graphics away from a 3D board, which then stays black. Once the browser gives them back, or after a
 * few seconds, `again` is called: the board is built anew.
 */
export function onLoss(canvas: HTMLCanvasElement, again: () => void): () => void {
  let id = 0;
  const lost = (e: Event) => {
    e.preventDefault(); // asks to have them back
    clearTimeout(id);
    id = window.setTimeout(again, 4000);
  };
  const back = () => {
    clearTimeout(id);
    again();
  };
  canvas.addEventListener('webglcontextlost', lost);
  canvas.addEventListener('webglcontextrestored', back);
  return () => {
    clearTimeout(id);
    canvas.removeEventListener('webglcontextlost', lost);
    canvas.removeEventListener('webglcontextrestored', back);
  };
}
