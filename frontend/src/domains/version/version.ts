declare const __APP_VERSION__: string;

/** The version this page was built from; Vite fills it in from package.json. */
export const APP_VERSION = __APP_VERSION__;

/** Whether `a` is a later release than `b`. Anything that is not x.y.z is never newer. */
export function isNewer(a: string, b: string): boolean {
  const [left, right] = [a, b].map((version) => /^(\d+)\.(\d+)\.(\d+)$/.exec(version)?.slice(1).map(Number));
  if (!left || !right) return false;
  const at = left.findIndex((part, index) => part !== right[index]);
  return at >= 0 && left[at] > right[at];
}
