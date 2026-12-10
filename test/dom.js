// A browser-like page for the DOM tests: happy-dom, plus a stand-in 2D canvas (happy-dom has
// none), so the element and the React component can be mounted, changed and removed in Node.
import { after } from "node:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";

GlobalRegistrator.register({ url: "https://site.example/" });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
after(async () => {
  document.body.innerHTML = ""; // whatever a failed test left mounted is removed while the page still exists
  await GlobalRegistrator.unregister();
});

const image = (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(Math.max(1, w * h * 4)) });
const real = HTMLCanvasElement.prototype.getContext;

/** Every canvas gets a 2D context that takes any drawing call and does nothing. */
export function fakeCanvas() {
  HTMLCanvasElement.prototype.getContext = function (type) {
    if (type !== "2d") return null;
    this._ctx ??= new Proxy(
      { canvas: this },
      {
        get(t, k) {
          if (k in t) return t[k];
          if (k === "createImageData") return (w, h) => (typeof w === "object" ? image(w.width, w.height) : image(w, h));
          if (k === "getImageData") return (x, y, w, h) => image(w, h);
          if (k === "measureText") return () => ({ width: 0 });
          return () => {};
        },
        set(t, k, v) {
          t[k] = v;
          return true;
        },
      },
    );
    return this._ctx;
  };
}

/** Canvases have no 2D context, as with some privacy settings. */
export function noCanvas() {
  HTMLCanvasElement.prototype.getContext = () => null;
}

export function restoreCanvas() {
  HTMLCanvasElement.prototype.getContext = real;
}

export const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
