// Keep the original job board database name across the move from /webtest to /.
let connection;
export function deviceStore() {
  if (!connection) connection = new Promise((resolve, reject) => {
    const request = indexedDB.open("justhireme.webtest", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("notebook");
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = db.onclose = () => {
        connection = undefined;
        db.close();
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  }).catch(() => {
    connection = undefined;
    return null;
  });
  return connection;
}

// Send invalidations only. Each tab reads the committed record for itself.
let channel;
export function watchNotebook(change) {
  if (!window.BroadcastChannel) return;
  channel = new BroadcastChannel("justhireme.webtest");
  channel.onmessage = event => change(event.data);
  return () => {
    channel.close();
    channel = undefined;
  };
}

export function notifyNotebook(erased) {
  channel?.postMessage(erased ? "erased" : "changed");
}

// Lines someone has typed on their profile that aren't in the notebook yet. This tab alone holds them.
const waiting = "jhm-unsaved";
export function setAside(fields) {
  try { fields ? sessionStorage.setItem(waiting, JSON.stringify(fields)) : sessionStorage.removeItem(waiting); } catch { /* A private window may refuse. The save itself still runs. */ }
}
export function unkept() {
  try { return JSON.parse(sessionStorage.getItem(waiting)); } catch { return null; }
}
