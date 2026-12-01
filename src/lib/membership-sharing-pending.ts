// Only a random request identity is retained; no member details or share token.
export function pendingP3(key: string) {
  return sessionStorage.getItem(key);
}
export function beginP3(key: string) {
  if (pendingP3(key))
    throw Error("A previous change needs confirmation. Check current records before continuing.");
  const id = crypto.randomUUID();
  sessionStorage.setItem(key, id);
  if (pendingP3(key) !== id) throw Error("This browser could not track the change safely.");
  return id;
}
export function confirmP3(key: string, id: string | null, confirmed: string | null | undefined) {
  if (id && id === confirmed && pendingP3(key) === id) sessionStorage.removeItem(key);
}
