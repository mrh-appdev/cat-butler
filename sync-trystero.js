/**
 * CatButler Trystero P2P Sync Module
 * Peer sync via Trystero (MIT, Dan Motzenbecker).
 *
 * Tries Nostr first (more public relays, usually faster discovery),
 * then BitTorrent trackers as fallback.
 *
 * Usage:
 *   await window.CatButlerSync.join(roomCode, getDataFn, onDataFn)
 *   await window.CatButlerSync.leave()
 *   window.CatButlerSync.isConnected()
 *   window.CatButlerSync.getStatus()
 *   window.CatButlerSync.onStatus(fn)
 *   window.CatButlerSync.push(getDataFn)
 */
const APP_ID = "mrh-appdev.github.io/CatButler";

let room = null;
let sendSyncFn = null;
let peerCount = 0;
let peerIds = new Set();
let lastError = null;
let strategyUsed = null;
let joinedAt = null;
let statusListeners = new Set();
let peerPollTimer = null;

function emitStatus(extra) {
  const st = { ...getStatus(), ...(extra || {}) };
  statusListeners.forEach((fn) => {
    try {
      fn(st);
    } catch (_) {}
  });
  try {
    window.dispatchEvent(new CustomEvent("catbutler-sync-status", { detail: st }));
  } catch (_) {}
}

export function getStatus() {
  return {
    connected: !!room,
    peers: peerCount,
    peerIds: Array.from(peerIds),
    error: lastError,
    strategy: strategyUsed,
    joinedAt,
    waitingMs: joinedAt && peerCount === 0 ? Date.now() - joinedAt : 0
  };
}

export function onStatus(fn) {
  if (typeof fn === "function") statusListeners.add(fn);
  return () => statusListeners.delete(fn);
}

/**
 * Load Trystero. Prefer Nostr (default entry, many relays), then torrent.
 * Multiple CDNs for resilience.
 */
async function loadTrystero() {
  if (window.__CatButlerTrysteroMod) return window.__CatButlerTrysteroMod;

  // [url, strategyLabel]
  const candidates = [
    ["https://esm.sh/trystero@0.20.0", "nostr"],
    ["https://cdn.jsdelivr.net/npm/trystero@0.20.0/+esm", "nostr"],
    ["https://esm.sh/trystero@0.20.0/torrent", "torrent"],
    ["https://cdn.jsdelivr.net/npm/trystero@0.20.0/torrent/+esm", "torrent"],
    ["https://esm.sh/trystero@0.22.0", "nostr"],
    ["https://esm.sh/trystero@0.22.0/torrent", "torrent"]
  ];

  let lastErr = null;
  for (const [url, strategy] of candidates) {
    try {
      const mod = await import(/* @vite-ignore */ url);
      const resolved = mod && (mod.joinRoom ? mod : mod.default);
      if (resolved && typeof (resolved.joinRoom || resolved) === "function") {
        window.__CatButlerTrysteroMod = { mod: resolved, strategy, url };
        return window.__CatButlerTrysteroMod;
      }
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error("Could not load Trystero library (network blocked?)");
}

function registerPeerHook(roomInstance, name, handler) {
  if (!roomInstance) return;
  try {
    const prop = roomInstance[name];
    // Function-style registration: room.onPeerJoin(cb)
    if (typeof prop === "function") {
      prop.call(roomInstance, handler);
      return;
    }
  } catch (_) {}
  try {
    // Property-style: room.onPeerJoin = cb
    roomInstance[name] = handler;
  } catch (_) {}
}

function notePeer(peerId) {
  const id = peerId == null ? null : String(peerId);
  if (id && peerIds.has(id)) return false;
  if (id) peerIds.add(id);
  peerCount = peerIds.size || peerCount + (id ? 0 : 1);
  if (!id) peerCount = Math.max(peerCount, 1);
  emitStatus();
  return true;
}

function dropPeer(peerId) {
  const id = peerId == null ? null : String(peerId);
  if (id && peerIds.has(id)) peerIds.delete(id);
  peerCount = Math.max(0, peerIds.size);
  emitStatus();
}

function wireAction(roomInstance, getData, onRemoteData) {
  const action = roomInstance.makeAction("sync");

  let send;
  if (Array.isArray(action)) {
    const [sendFn, onReceive] = action;
    send = (data, peerId) => {
      try {
        if (peerId) return sendFn(data, peerId);
        return sendFn(data);
      } catch (e) {
        lastError = String((e && e.message) || e);
        emitStatus();
      }
    };
    if (typeof onReceive === "function") {
      onReceive((data, peerIdOrCtx) => {
        handleIncoming(data, peerIdOrCtx, onRemoteData);
      });
    }
  } else if (action && typeof action === "object") {
    send = (data, peerId) => {
      try {
        if (typeof action.send === "function") {
          const opts = peerId ? { target: peerId } : undefined;
          return action.send(data, opts);
        }
      } catch (e) {
        lastError = String((e && e.message) || e);
        emitStatus();
      }
    };
    const handler = (data, ctx) => handleIncoming(data, ctx, onRemoteData);
    if (typeof action.onMessage === "function") action.onMessage(handler);
    else if (typeof action.onReceive === "function") action.onReceive(handler);
  } else {
    throw new Error("Unsupported Trystero makeAction() shape");
  }

  sendSyncFn = send;

  const onJoin = (peerIdOrCtx) => {
    const peerId =
      typeof peerIdOrCtx === "string"
        ? peerIdOrCtx
        : (peerIdOrCtx && (peerIdOrCtx.peerId || peerIdOrCtx.userId)) || null;
    notePeer(peerId);
    try {
      const local = typeof getData === "function" ? getData() : null;
      if (local && send) send(local, peerId);
    } catch (e) {
      lastError = String((e && e.message) || e);
      emitStatus();
    }
  };

  const onLeave = (peerIdOrCtx) => {
    const peerId =
      typeof peerIdOrCtx === "string"
        ? peerIdOrCtx
        : (peerIdOrCtx && (peerIdOrCtx.peerId || peerIdOrCtx.userId)) || null;
    dropPeer(peerId);
  };

  registerPeerHook(roomInstance, "onPeerJoin", onJoin);
  registerPeerHook(roomInstance, "onUserJoin", onJoin);
  registerPeerHook(roomInstance, "onPeerLeave", onLeave);
  registerPeerHook(roomInstance, "onUserLeave", onLeave);

  if (typeof roomInstance.onError === "function") {
    try {
      roomInstance.onError((err) => {
        lastError = String((err && (err.message || err.code)) || err);
        emitStatus();
      });
    } catch (_) {}
  }

  // Broadcast snapshot for peers already present
  try {
    const local = typeof getData === "function" ? getData() : null;
    if (local && send) send(local);
  } catch (e) {
    lastError = String((e && e.message) || e);
  }

  // Fallback: some builds expose getPeers(); poll briefly while waiting
  stopPeerPoll();
  peerPollTimer = setInterval(() => {
    if (!room) {
      stopPeerPoll();
      return;
    }
    try {
      if (typeof room.getPeers === "function") {
        const peers = room.getPeers();
        const ids = peers
          ? Array.isArray(peers)
            ? peers
            : typeof peers === "object"
              ? Object.keys(peers)
              : []
          : [];
        let changed = false;
        ids.forEach((id) => {
          if (id && !peerIds.has(String(id))) {
            peerIds.add(String(id));
            changed = true;
          }
        });
        if (changed) {
          peerCount = peerIds.size;
          emitStatus();
          try {
            const local = typeof getData === "function" ? getData() : null;
            if (local && send) send(local);
          } catch (_) {}
        }
      }
    } catch (_) {}
    // Keep emitting waitingMs updates so UI can show elapsed time
    if (peerCount === 0 && room) emitStatus();
  }, 2000);

  return send;
}

function stopPeerPoll() {
  if (peerPollTimer) {
    clearInterval(peerPollTimer);
    peerPollTimer = null;
  }
}

function handleIncoming(data, peerIdOrCtx, onRemoteData) {
  if (!data) return;
  // Receiving data proves a live peer even if onPeerJoin was missed
  const peerId =
    typeof peerIdOrCtx === "string"
      ? peerIdOrCtx
      : (peerIdOrCtx && (peerIdOrCtx.peerId || peerIdOrCtx.userId)) || null;
  notePeer(peerId || "remote");
  try {
    window.dispatchEvent(new CustomEvent("catbutler-sync-data", { detail: data }));
  } catch (_) {}
  if (typeof onRemoteData === "function") {
    try {
      onRemoteData(data, peerId);
    } catch (_) {}
  }
}

export async function join(roomCode, getData, onRemoteData) {
  if (room) await leave();
  lastError = null;
  peerCount = 0;
  peerIds = new Set();
  strategyUsed = null;
  joinedAt = Date.now();

  const code = String(roomCode || "")
    .trim()
    .toUpperCase();
  if (!code || code.length < 4) {
    throw new Error("Room code must be at least 4 characters");
  }

  const loaded = await loadTrystero();
  const mod = loaded.mod;
  const joinRoom = mod.joinRoom || mod;
  if (typeof joinRoom !== "function") {
    throw new Error("Trystero joinRoom() not available");
  }

  strategyUsed = loaded.strategy || "unknown";

  // password ties encryption to the room code so only matching codes can decrypt signaling
  const config = {
    appId: APP_ID,
    password: "catbutler:" + code
  };

  room = joinRoom(config, code);
  wireAction(room, getData, onRemoteData);
  emitStatus();
  return room;
}

export async function leave() {
  stopPeerPoll();
  try {
    if (room && typeof room.leave === "function") {
      await Promise.resolve(room.leave());
    }
  } catch (_) {}
  room = null;
  sendSyncFn = null;
  peerCount = 0;
  peerIds = new Set();
  lastError = null;
  strategyUsed = null;
  joinedAt = null;
  emitStatus();
}

export function isConnected() {
  return !!room;
}

/** Push current snapshot to all connected peers (if joined). */
export function push(getData) {
  if (!sendSyncFn) return false;
  try {
    const local = typeof getData === "function" ? getData() : getData;
    if (local) {
      sendSyncFn(local);
      return true;
    }
  } catch (e) {
    lastError = String((e && e.message) || e);
    emitStatus();
  }
  return false;
}

if (typeof window !== "undefined") {
  window.CatButlerSync = {
    join,
    leave,
    isConnected,
    getStatus,
    onStatus,
    push
  };
}
