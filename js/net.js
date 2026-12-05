/* PeerJS wrapper. Host id = "gts-" + 4-letter room code; phones connect straight to it. */
(function () {
  var G = window.G = window.G || {};
  var PREFIX = 'gts-';
  var LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

  function newCode() {
    var s = '';
    for (var i = 0; i < 4; i++) s += LETTERS.charAt(Math.floor(Math.random() * LETTERS.length));
    return s;
  }

  /* handlers: onJoin(name, send) -> player index or -1; onBuzz(idx); onLeave(idx). */
  G.hostNet = function (handlers, onReady, onError) {
    var conns = {}; // player index -> connection
    var code = newCode();
    var peer = new window.Peer(PREFIX + code);
    peer.on('open', function () { onReady(code); });
    peer.on('error', function (e) {
      if (e && e.type === 'unavailable-id') { peer.destroy(); G.hostNet(handlers, onReady, onError); return; }
      onError(e);
    });
    peer.on('connection', function (conn) {
      conn.pid = -1; // player index; kept in sync when earlier players are removed
      conn.on('data', function (m) {
        if (!m) return;
        if (m.t === 'join' && conn.pid < 0) {
          var idx = handlers.onJoin(String(m.name || '').slice(0, 14), m.rejoin);
          if (idx < 0) { conn.send({ t: 'reject', reason: 'Game is full or already started.' }); return; }
          var old = conns[idx];
          if (old && old !== conn) { old.pid = -2; setTimeout(function () { old.close(); }, 100); } // replaced by a rejoin
          conn.pid = idx;
          conns[idx] = conn;
          conn.send({ t: 'joined', idx: idx, color: G.COLORS[idx] });
          if (handlers.onJoined) handlers.onJoined(idx); // conn is registered now, so the state reaches this phone
        } else if (m.t === 'buzz' && conn.pid >= 0) {
          handlers.onBuzz(conn.pid);
        }
      });
      conn.on('close', function () {
        if (conn.pid >= 0 && conns[conn.pid] === conn) { var i = conn.pid; delete conns[i]; handlers.onLeave(i); }
      });
    });
    return {
      code: code,
      send: function (idx, msg) { if (conns[idx] && conns[idx].open) conns[idx].send(msg); },
      /* Kicks player idx and shifts the later players down one index. */
      remove: function (idx) {
        var c = conns[idx];
        if (c) {
          c.pid = -2;
          try { c.send({ t: 'kicked' }); } catch (e) { /* already gone */ }
          setTimeout(function () { c.close(); }, 300);
        }
        var keys = Object.keys(conns).map(Number).sort(function (a, b) { return a - b; });
        keys.forEach(function (k) {
          if (k <= idx) return;
          conns[k - 1] = conns[k]; conns[k - 1].pid = k - 1; delete conns[k];
        });
        if (c && conns[idx] === c) delete conns[idx];
      },
      destroy: function () { peer.destroy(); }
    };
  };

  /* Phone side. onMsg(msg); onStatus('connecting'|'open'|'closed'|'error', info). */
  G.clientNet = function (code, onMsg, onStatus) {
    var peer = new window.Peer();
    var conn = null;
    peer.on('open', function () {
      conn = peer.connect(PREFIX + code.toUpperCase(), { reliable: true });
      conn.on('open', function () { onStatus('open'); });
      conn.on('data', onMsg);
      conn.on('close', function () { onStatus('closed'); });
    });
    peer.on('error', function (e) { onStatus('error', e && e.type); });
    return {
      send: function (msg) { if (conn && conn.open) conn.send(msg); },
      destroy: function () { peer.destroy(); }
    };
  };
})();
