/** A hundredth of a second of silence. */
const SILENCE = 'data:audio/wav;base64,UklGRnQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YVAAAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICA';
const PATIENCE_MS = 1000;

/**
 * Whether this page may play sound before anyone touches it. Chrome allows it after a click on the
 * arcade page. Safari and Firefox do not, and neither does a page opened straight from an invite.
 */
export async function soundAllowed(): Promise<boolean> {
  try {
    const played = new Audio(SILENCE).play();
    const late = new Promise<boolean>((resolve) => setTimeout(() => resolve(false), PATIENCE_MS));
    return await Promise.race([played.then(() => true), late]);
  } catch {
    return false;
  }
}
