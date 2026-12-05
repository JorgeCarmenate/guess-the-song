/* Host screen: lobby, board, tile overlay (GIF + audio-only Play button), judging, winner. */
(function () {
  var G = window.G;
  var el = G.el, clear = G.clear;
  var app = document.getElementById('app');

  var board = G.loadBoard();
  var game = null;
  var net = null;
  var netError = '';

  function fresh() {
    return { players: [], round: 0, tbIdx: 0, tbGroup: [], used: {}, tile: null, phase: 'lobby', buzzer: -1, locked: [], queue: [], message: '' };
  }
  game = fresh();

  /* ---------- hidden audio-only YouTube player ---------- */
  var yt = { player: null, ready: false, loading: false, queue: null, error: '' };
  document.body.appendChild(el('div', { className: 'yt-host', 'aria-hidden': 'true' }, [el('div', { id: 'yt-player' })]));

  function withPlayer(fn) {
    if (yt.ready) { fn(yt.player); return; }
    yt.queue = fn;
    if (yt.loading) return;
    yt.loading = true;
    window.onYouTubeIframeAPIReady = function () {
      yt.player = new window.YT.Player('yt-player', {
        width: '200', height: '200',
        playerVars: { playsinline: 1, controls: 0, disablekb: 1 },
        events: {
          onReady: function () { yt.ready = true; var f = yt.queue; yt.queue = null; if (f) f(yt.player); },
          onError: function () { audioFailed(); }
        }
      });
    };
    var sc = document.createElement('script');
    sc.src = 'https://www.youtube.com/iframe_api';
    sc.onerror = function () { yt.loading = false; audioFailed(); };
    document.head.appendChild(sc);
  }
  function audioFailed() {
    yt.error = window.location.protocol === 'file:'
      ? 'YouTube will not play from a file. Open the hosted site, or run start.bat / start.command.'
      : 'Song could not be played (offline, or the video blocks embedding).';
    var m = document.querySelector('.audio-msg');
    if (m) m.textContent = yt.error;
  }
  function stopAudio() { yt.queue = null; if (yt.ready) { try { yt.player.stopVideo(); } catch (e) { /* ignore */ } } }
  function pauseAudio() { if (yt.ready) { try { yt.player.pauseVideo(); } catch (e) { /* ignore */ } } }
  function resumeAudio() { if (yt.ready) { try { yt.player.playVideo(); } catch (e) { /* ignore */ } } }
  function playTile(t) {
    yt.error = '';
    var id = G.youtubeId(t.audio);
    if (!id) return;
    var start = t.start || 0;
    withPlayer(function (p) {
      p.loadVideoById({ videoId: id, startSeconds: start, endSeconds: start + (t.duration || 15) });
    });
    if (window.location.protocol === 'file:') audioFailed();
  }

  /* ---------- networking ---------- */
  function startNet() {
    if (!window.Peer) { netError = 'Could not load the networking library (are you online?).'; return; }
    net = G.hostNet({
      onJoin: function (name, rejoin) {
        name = name || 'Player';
        for (var i = 0; i < game.players.length; i++) {
          var p = game.players[i];
          /* Mid-game, also accept a still-"connected" match: a locked phone's old link can take a while to time out. */
          if ((!p.connected || game.phase !== 'lobby') && p.name.toLowerCase() === name.toLowerCase()) { p.connected = true; render(); return i; }
        }
        if (game.phase !== 'lobby' || game.players.length >= G.MAX_PLAYERS) return -1;
        game.players.push({ name: name, score: 0, tb: 0, connected: true });
        render();
        return game.players.length - 1;
      },
      onJoined: function () { render(); },
      onBuzz: onBuzz,
      onLeave: function (idx) { game.players[idx].connected = false; render(); }
    }, function () { render(); }, function (e) { netError = 'Network error: ' + (e && e.type || e); render(); });
  }

  function broadcast() {
    if (!net) return;
    game.players.forEach(function (p, i) {
      net.send(i, {
        t: 'state', phase: game.phase, score: p.score, name: p.name, color: G.COLORS[i],
        canBuzz: (game.phase === 'open' || game.phase === 'judging') && game.locked.indexOf(i) < 0 && game.buzzer !== i && game.queue.indexOf(i) < 0,
        locked: game.locked.indexOf(i) >= 0,
        pos: game.queue.indexOf(i) + 1,
        buzzer: game.buzzer >= 0 ? game.players[game.buzzer].name : '',
        you: game.buzzer === i
      });
    });
  }

  /* ---------- game actions ---------- */
  function currentTile() {
    if (game.tile.tb) return board.tiebreakers[game.tile.i];
    return board.rounds[game.round].categories[game.tile.c].tiles[game.tile.t];
  }
  function tilePoints() { return game.tile.tb ? 0 : currentTile().points; }

  /* Players ordered by score, then tiebreaker wins; place = 1 + number of players strictly ahead. */
  function standings() {
    var sorted = game.players.map(function (p, i) { return { p: p, i: i }; }).sort(function (a, b) {
      return b.p.score - a.p.score || b.p.tb - a.p.tb;
    });
    sorted.forEach(function (r) {
      r.place = 1 + sorted.filter(function (o) { return o.p.score > r.p.score || (o.p.score === r.p.score && o.p.tb > r.p.tb); }).length;
    });
    return sorted;
  }
  /* Best-placed tie that still affects the top 3, as a list of player indices (or null). */
  function openTie() {
    var st = standings();
    for (var k = 0; k < st.length; k++) {
      if (st[k].place > 3) break;
      var group = st.filter(function (r) { return r.place === st[k].place; });
      if (group.length > 1) return group.map(function (r) { return r.i; });
    }
    return null;
  }
  function connectedCount() { return game.players.filter(function (p) { return p.connected; }).length; }

  function removePlayer(i) {
    if (game.phase !== 'lobby') return;
    game.players.splice(i, 1);
    if (net) net.remove(i);
    render();
  }

  function startGame() {
    var err = G.validate(board);
    if (err) { game.message = err; render(); return; }
    game.phase = 'board'; game.message = ''; game.intro = true;
    render();
  }
  function pickTile(c, t, btn) {
    if (btn) { var r = btn.getBoundingClientRect(); game.pop = { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
    game.tile = { c: c, t: t }; game.phase = 'tile'; game.buzzer = -1; game.locked = []; game.queue = [];
    render();
  }
  function openBuzzers() {
    var t = currentTile();
    game.phase = 'open'; game.buzzer = -1; game.queue = [];
    playTile(t);
    render();
  }
  function onBuzz(idx) {
    if ((game.phase !== 'open' && game.phase !== 'judging') || game.locked.indexOf(idx) >= 0) return;
    if (game.buzzer === idx || game.queue.indexOf(idx) >= 0) return;
    if (game.phase === 'judging') { game.queue.push(idx); render(); return; }
    game.phase = 'judging'; game.buzzer = idx;
    pauseAudio();
    render();
  }
  function judge(correct) {
    var pts = tilePoints(), p = game.players[game.buzzer];
    if (correct) {
      p.score += pts;
      if (game.tile.tb) p.tb = Math.max.apply(null, game.players.map(function (q) { return q.tb; })) + 1;
      finishTile();
    } else {
      p.score -= pts;
      game.locked.push(game.buzzer);
      game.buzzer = -1;
      while (game.queue.length) {
        var next = game.queue.shift();
        if (game.players[next].connected) { game.buzzer = next; break; }
      }
      if (game.buzzer >= 0) { render(); return; }
      if (game.tile.tb) {
        var alive = game.tbGroup.filter(function (i) { return game.locked.indexOf(i) < 0; });
        if (alive.length === 1) {
          var w = game.players[alive[0]];
          w.tb = Math.max.apply(null, game.players.map(function (q) { return q.tb; })) + 1;
          finishTile(); return;
        }
        if (!alive.length) { finishTile(); return; }
      }
      var left = game.players.some(function (q, i) { return q.connected && game.locked.indexOf(i) < 0; });
      if (!left) { finishTile(); return; }
      game.phase = 'open';
      resumeAudio();
      render();
    }
  }
  function finishTile() {
    stopAudio();
    if (!game.tile.tb) game.used[game.tile.c + '-' + game.tile.t] = true;
    game.phase = 'reveal';
    render();
  }
  function backToBoard() {
    stopAudio();
    var wasTb = game.tile && game.tile.tb;
    game.tile = null; game.buzzer = -1; game.locked = []; game.queue = [];
    if (wasTb) { game.tbIdx++; return afterLastRound(); }
    var total = 0, used = Object.keys(game.used).length;
    board.rounds[game.round].categories.forEach(function (c) { total += c.tiles.length; });
    if (used < total) game.phase = 'board';
    else if (game.round + 1 < board.rounds.length) game.phase = 'roundEnd';
    else return afterLastRound();
    render();
  }
  /* After the final round: sudden-death songs for ties that affect the top 3, else the podium. */
  function afterLastRound() {
    var tie = game.tbIdx < board.tiebreakers.length ? openTie() : null;
    game.tbGroup = tie || [];
    game.phase = tie ? 'tiebreak' : 'winner';
    render();
  }
  function startTiebreak() {
    game.tile = { tb: true, i: game.tbIdx };
    game.pop = null; game.buzzer = -1; game.queue = [];
    game.locked = game.players.map(function (p, i) { return i; }).filter(function (i) { return game.tbGroup.indexOf(i) < 0; });
    game.phase = 'tile';
    render();
  }
  function nextRound() {
    game.round++; game.used = {}; game.phase = 'board'; game.intro = true;
    render();
  }
  function newGame() {
    stopAudio();
    var old = game.players;
    game = fresh();
    old.forEach(function (p) { game.players.push({ name: p.name, score: 0, tb: 0, connected: p.connected }); });
    render();
  }

  /* ---------- rendering ---------- */
  function render() {
    broadcast();
    clear(app);
    document.body.classList.toggle('in-game', game.phase !== 'lobby');
    if (game.phase === 'lobby') return renderLobby();
    if (game.phase === 'winner') return renderWinner();
    if (game.phase === 'roundEnd') return renderRoundEnd();
    if (game.phase === 'tiebreak') return renderTiebreak();
    renderBoard();
    renderScores();
    if (game.tile && game.phase !== 'board') renderTile();
  }

  function renderLobby() {
    var panel = el('div', { className: 'panel' });
    panel.appendChild(el('h1', { text: 'Guess the Song' }));
    var url = net ? new URL('play.html?room=' + net.code, window.location.href).href : '';
    panel.appendChild(el('p', { className: 'muted', text: 'Players: open this on your phone and enter the code (or scan the QR).' }));
    if (netError) panel.appendChild(el('p', { className: 'error', text: netError }));
    if (net) {
      panel.appendChild(el('div', { className: 'room-code', text: net.code }));
      panel.appendChild(el('p', { className: 'muted small', text: url }));
      var qr = el('div', { className: 'qr' });
      panel.appendChild(qr);
      if (window.QRCode) { try { new window.QRCode(qr, { text: url, width: 150, height: 150 }); } catch (e) { /* optional */ } }
    } else if (!netError) {
      panel.appendChild(el('p', { text: 'Creating room…' }));
    }
    var list = el('div', { className: 'player-list' });
    game.players.forEach(function (p, i) {
      list.appendChild(el('div', { className: 'player-chip', style: 'border-color:' + G.COLORS[i] }, [
        el('span', { className: 'dot', style: 'background:' + G.COLORS[i] }),
        el('span', { text: p.name + (p.connected ? '' : ' (offline)') }),
        el('button', { className: 'chip-x', text: '✕', title: 'Remove ' + p.name, 'aria-label': 'Remove ' + p.name, onclick: function () { removePlayer(i); } })
      ]));
    });
    panel.appendChild(list);
    var n = game.players.length;
    panel.appendChild(el('p', { className: 'muted', text: n + ' / ' + G.MAX_PLAYERS + ' players (need at least ' + G.MIN_PLAYERS + ')' }));
    if (game.message) panel.appendChild(el('p', { className: 'error', text: game.message }));
    var go = el('button', { className: 'btn primary big', text: 'Start game', onclick: startGame });
    if (n < G.MIN_PLAYERS) go.disabled = true;
    panel.appendChild(el('div', { className: 'row actions' }, [
      go,
      el('button', { className: 'btn', text: 'Edit board', onclick: function () { G.showEditor(board, function (b) { board = b; render(); }); } })
    ]));
    app.appendChild(el('div', { className: 'screen-scroll' }, [panel]));
  }

  function renderBoard() {
    var cats = board.rounds[game.round].categories;
    var rows = Math.max.apply(null, cats.map(function (c) { return c.tiles.length; }));
    var grid = el('div', { className: 'board', style: 'grid-template-columns:repeat(' + cats.length + ',1fr);grid-template-rows:auto repeat(' + rows + ',1fr)' });
    var intro = game.intro; game.intro = false;
    if (intro) grid.className += ' intro';
    cats.forEach(function (c, ci) { grid.appendChild(el('div', { className: 'cat', style: '--i:' + ci, text: c.name })); });
    for (var r = 0; r < rows; r++) {
      cats.forEach(function (c, ci) {
        var row = r;
        var t = c.tiles[row];
        if (!t) { grid.appendChild(el('div')); return; }
        var used = game.used[ci + '-' + row];
        var b = el('button', { className: 'tile', style: '--i:' + (ci + row + 1), text: used ? '' : String(t.points) });
        b.disabled = !!used || game.phase !== 'board';
        b.onclick = function () { pickTile(ci, row, b); };
        grid.appendChild(b);
      });
    }
    app.appendChild(grid);
  }

  function renderScores() {
    var bar = el('div', { className: 'scorebar' });
    game.players.forEach(function (p, i) {
      var cls = 'score' + (game.buzzer === i ? ' buzzed' : '') + (p.connected ? '' : ' offline');
      bar.appendChild(el('div', { className: cls, style: 'border-color:' + G.COLORS[i] }, [
        el('div', { className: 'sname', text: p.name }),
        el('div', { className: 'sval', text: String(p.score) }),
        game.queue.indexOf(i) >= 0 ? el('div', { className: 'qpos', text: '#' + (game.queue.indexOf(i) + 2) + ' in line' }) : null,
        el('div', { className: 'sadj' }, [
          el('button', { className: 'btn tiny', text: '−100', onclick: function () { p.score -= 100; render(); } }),
          el('button', { className: 'btn tiny', text: '+100', onclick: function () { p.score += 100; render(); } })
        ])
      ]));
    });
    app.appendChild(bar);
    if (board.rounds.length > 1) app.appendChild(el('div', { className: 'round-tag', text: 'Round ' + (game.round + 1) + ' / ' + board.rounds.length }));
    app.appendChild(el('button', { className: 'exit-btn', text: '✕', title: 'Back to setup', 'aria-label': 'Back to setup', onclick: function () {
      if (window.confirm('Return to setup? Scores and used tiles will reset (players stay joined).')) newGame();
    } }));
  }

  function renderTile() {
    var t = currentTile();
    var cat = game.tile.tb ? 'Tiebreaker' : board.rounds[game.round].categories[game.tile.c].name;
    var box = el('div', { className: 'overlay' });
    if (game.pop) {
      box.className += ' pop';
      box.style.setProperty('--x', game.pop.x + 'px');
      box.style.setProperty('--y', game.pop.y + 'px');
      game.pop = null;
    }
    var card = el('div', { className: 'tile-card' });
    card.appendChild(el('div', { className: 'tile-head', text: game.tile.tb ? 'Sudden death: ' + game.tbGroup.map(function (i) { return game.players[i].name; }).join(' vs ') : cat + ' · ' + t.points }));
    if (t.gif) {
      var img = el('img', { className: 'clue-img', src: t.gif, alt: '' });
      img.onerror = function () { img.replaceWith(el('div', { className: 'img-error', text: 'GIF could not be loaded: link must point directly to the file.' })); };
      card.appendChild(img);
    }
    var ph = game.phase;
    if (ph === 'reveal') {
      card.appendChild(el('div', { className: 'answer', text: t.answer || '(no answer set)' }));
      card.appendChild(el('button', { className: 'btn primary big', text: 'Back to board [B]', onclick: backToBoard }));
    } else {
      var hasAudio = !!G.youtubeId(t.audio);
      var play = el('button', {
        className: 'btn primary big',
        text: ph === 'tile' ? '▶ Play song [P]' : '↻ Replay song [P]',
        onclick: openBuzzers
      });
      if (!hasAudio || ph === 'judging') play.disabled = true;
      var status = ph === 'tile' ? 'Press play to open the buzzers.'
        : ph === 'open' ? 'Buzzers open…'
        : game.players[game.buzzer].name + ' buzzed in!' + (game.queue.length ? ' Next: ' + game.queue.map(function (q) { return game.players[q].name; }).join(', ') : '');
      card.appendChild(el('div', { className: 'status ' + (ph === 'judging' ? 'hot' : ''), text: status }));
      if (ph === 'judging') card.style.setProperty('--buzz', G.COLORS[game.buzzer]);
      card.appendChild(el('div', { className: 'audio-msg error', text: hasAudio ? yt.error : 'No YouTube link set for this tile.' }));
      var row = el('div', { className: 'row actions' }, [play]);
      if (ph === 'judging') {
        row.appendChild(el('button', { className: 'btn good big', text: '✓ Correct [C]', onclick: function () { judge(true); } }));
        row.appendChild(el('button', { className: 'btn bad big', text: '✗ Wrong [X]', onclick: function () { judge(false); } }));
      }
      card.appendChild(row);
      card.appendChild(el('div', { className: 'row actions' }, [
        el('button', { className: 'btn small', text: 'Show answer (no points) [S]', onclick: finishTile }),
        ph === 'tile' && !game.tile.tb ? el('button', { className: 'btn small', text: 'Back [B]', onclick: backToBoard }) : null
      ]));
    }
    box.appendChild(card);
    app.appendChild(box);
  }

  function ranking() { return standings(); }

  function renderTiebreak() {
    var panel = el('div', { className: 'panel' });
    var names = game.tbGroup.map(function (i) { return game.players[i].name; });
    var st = standings().filter(function (r) { return game.tbGroup.indexOf(r.i) >= 0; })[0];
    panel.appendChild(el('h1', { text: "It's a tie!" }));
    panel.appendChild(el('p', { className: 'status', text: names.join(' & ') + ' are tied for ' + ordinal(st.place) + ' place.' }));
    panel.appendChild(el('p', { className: 'muted', text: 'Sudden death: first correct answer wins. A wrong answer eliminates you for this song.' }));
    panel.appendChild(el('div', { className: 'row actions' }, [el('button', { className: 'btn primary big', text: 'Start tiebreaker', onclick: startTiebreak })]));
    app.appendChild(el('div', { className: 'screen-scroll' }, [panel]));
  }
  function ordinal(n) { return n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : n + 'th'; }

  function renderRoundEnd() {
    var panel = el('div', { className: 'panel' });
    panel.appendChild(el('h1', { text: 'Round ' + (game.round + 1) + ' complete!' }));
    ranking().forEach(function (r, k) {
      panel.appendChild(el('div', { className: 'player-chip big', style: 'border-color:' + G.COLORS[r.i] }, [
        el('span', { text: (k + 1) + '. ' + r.p.name }), el('span', { className: 'gold', text: String(r.p.score) })
      ]));
    });
    panel.appendChild(el('div', { className: 'row actions' }, [el('button', { className: 'btn primary big', text: 'Start round ' + (game.round + 2), onclick: nextRound })]));
    app.appendChild(el('div', { className: 'screen-scroll' }, [panel]));
  }

  /* Kahoot-style podium: 3rd, then 2nd, then 1st rise up. Tied players share a column. */
  function renderWinner() {
    var st = standings(), groups = [];
    st.forEach(function (r) {
      var g = groups[groups.length - 1];
      if (g && g.place === r.place) g.rows.push(r); else groups.push({ place: r.place, rows: [r] });
    });
    var top = groups.filter(function (g) { return g.place <= 3; });
    var wrap = el('div', { className: 'podium-screen' });
    var winners = top[0].rows.map(function (r) { return r.p.name; });
    wrap.appendChild(el('h1', { className: 'podium-title', text: winners.length > 1 ? "🏆 It's a tie! " + winners.join(' & ') : '🏆 ' + winners[0] + ' wins!' }));
    var podium = el('div', { className: 'podium' });
    var order = top.length >= 3 ? [1, 0, 2] : top.length === 2 ? [1, 0] : [0];
    order.forEach(function (k) {
      var g = top[k], rank = Math.min(k + 1, 3);
      var names = el('div', { className: 'pod-names' }, g.rows.map(function (r) {
        return el('div', { className: 'pod-name', style: 'color:' + G.COLORS[r.i], text: r.p.name });
      }));
      podium.appendChild(el('div', { className: 'pod pod-' + rank }, [
        names,
        el('div', { className: 'pod-score', text: String(g.rows[0].p.score) }),
        el('div', { className: 'pod-bar', style: 'background:' + G.COLORS[g.rows[0].i] }, [el('span', { text: String(g.place) })])
      ]));
    });
    wrap.appendChild(podium);
    var rest = groups.filter(function (g) { return g.place > 3; });
    if (rest.length) {
      var list = el('div', { className: 'player-list rest' });
      rest.forEach(function (g) {
        g.rows.forEach(function (r) {
          list.appendChild(el('div', { className: 'player-chip', style: 'border-color:' + G.COLORS[r.i] }, [
            el('span', { text: g.place + '. ' + r.p.name }), el('span', { className: 'gold', text: String(r.p.score) })
          ]));
        });
      });
      wrap.appendChild(list);
    }
    wrap.appendChild(el('div', { className: 'row actions' }, [el('button', { className: 'btn primary big', text: 'Play again', onclick: newGame })]));
    app.appendChild(wrap);
  }

  /* ---------- keyboard + fullscreen ---------- */
  function toggleFullscreen() {
    try {
      if (document.fullscreenElement || document.webkitFullscreenElement) {
        (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      } else {
        var root = document.documentElement;
        (root.requestFullscreen || root.webkitRequestFullscreen).call(root);
      }
    } catch (e) { /* fullscreen is optional */ }
  }
  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    var tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || document.querySelector('.cat-edit')) return;
    var k = e.key.toLowerCase(), ph = game.phase, inTile = !!game.tile;
    if (k === 'f') { toggleFullscreen(); return; }
    if (!inTile) return;
    if (k === 'p' && (ph === 'tile' || ph === 'open') && G.youtubeId(currentTile().audio)) openBuzzers();
    else if (k === 's' && (ph === 'tile' || ph === 'open' || ph === 'judging')) finishTile();
    else if (k === 'b' && ((ph === 'tile' && !game.tile.tb) || ph === 'reveal')) backToBoard();
    else if (k === 'c' && ph === 'judging') judge(true);
    else if (k === 'x' && ph === 'judging') judge(false);
  });

  startNet();
  render();
})();
