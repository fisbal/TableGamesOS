/**
 * For live checks that are not about the winners' show (that one is check-podium.mjs): the browser refuses the
 * show its 3D canvas, so the plain results come up at once (and the androids show off as a picture). Test machines draw 3D without a graphics chip,
 * and three shows side by side would take them minutes. The same goes for the player leaving the table in Trento. The chess and checkers boards keep their canvas.
 */
export const skipShow = (ctx) =>
  ctx.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
      if (/webgl/.test(kind) && document.querySelector('.pod-stage, .tr-exit, .brag-stage')) return null;
      return real.call(this, kind, ...rest);
    };
  });
