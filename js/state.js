/* Shared helpers, board data, validation. */
(function () {
  var G = window.G = window.G || {};
  var STORE_KEY = 'guess-the-song-board';
  G.COLORS = ['#e63946', '#2a9d8f', '#f4a261', '#8e6cff', '#3aa0ff', '#ff6fb5'];
  G.MIN_PLAYERS = 3;
  G.MAX_PLAYERS = 6;
  G.POINTS = [100, 200, 300, 400, 500];

  G.el = function (tag, props, kids) {
    var e = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      if (k === 'text') e.textContent = props[k];
      else if (k.slice(0, 2) === 'on' || k === 'className' || k === 'value') e[k] = props[k];
      else e.setAttribute(k, props[k]);
    });
    (kids || []).forEach(function (c) { if (c) e.appendChild(c); });
    return e;
  };
  G.clear = function (n) { while (n.firstChild) n.removeChild(n.firstChild); };

  /* Video id from a YouTube link (watch, youtu.be, embed, shorts), or null. */
  G.youtubeId = function (url) {
    var m = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/.exec(String(url || ''));
    return m ? m[1] : null;
  };

  G.blankTile = function (points) {
    return { points: points, answer: '', audio: '', start: 0, duration: 15, gif: '' };
  };

  G.MAX_ROUNDS = 3;
  G.CATEGORIES_PER_ROUND = 5;

  /* A round is 5 categories x 5 tiles; later rounds multiply the points (x1, x2, x3). */
  G.blankRound = function (roundIndex) {
    var cats = [];
    for (var i = 0; i < G.CATEGORIES_PER_ROUND; i++) {
      cats.push({ name: 'Category ' + (i + 1), tiles: G.POINTS.map(function (p) { return G.blankTile(p * (roundIndex + 1)); }) });
    }
    return { categories: cats };
  };

  /* Accepts the old single-board shape ({categories}) and returns {rounds}. */
  G.MAX_TIEBREAKERS = 3;

  /* Accepts the old single-board shape ({categories}); always returns {rounds, tiebreakers}. */
  G.normalize = function (b) {
    if (b && Array.isArray(b.categories) && !b.rounds) b = { rounds: [{ categories: b.categories }] };
    if (b && !Array.isArray(b.tiebreakers)) b.tiebreakers = [];
    return b;
  };

  function tileError(t, where) {
    if (t.audio && !G.youtubeId(t.audio)) return where + 'audio must be a YouTube link.';
    if (t.start != null && (typeof t.start !== 'number' || t.start < 0)) return where + 'bad start time.';
    if (t.duration != null && (typeof t.duration !== 'number' || t.duration <= 0)) return where + 'bad duration.';
    return null;
  }

  G.validate = function (b) {
    if (!b || !Array.isArray(b.rounds) || !b.rounds.length) return 'Board needs at least one round.';
    if (b.rounds.length > G.MAX_ROUNDS) return 'At most ' + G.MAX_ROUNDS + ' rounds.';
    for (var r = 0; r < b.rounds.length; r++) {
      var cats = b.rounds[r] && b.rounds[r].categories;
      if (!Array.isArray(cats) || !cats.length) return 'Round ' + (r + 1) + ' needs categories.';
      for (var i = 0; i < cats.length; i++) {
        var c = cats[i];
        if (!c || typeof c.name !== 'string' || !Array.isArray(c.tiles)) return 'Round ' + (r + 1) + ', category ' + (i + 1) + ' is malformed.';
        for (var j = 0; j < c.tiles.length; j++) {
          var t = c.tiles[j], where = 'Round ' + (r + 1) + ' ' + c.name + ' ' + (t && t.points) + ': ';
          if (!t || typeof t.points !== 'number') return 'Round ' + (r + 1) + ' ' + c.name + ' tile ' + (j + 1) + ' needs a points value.';
          var e = tileError(t, where);
          if (e) return e;
        }
      }
    }
    var tbs = b.tiebreakers || [];
    if (tbs.length > G.MAX_TIEBREAKERS) return 'At most ' + G.MAX_TIEBREAKERS + ' tiebreaker songs.';
    for (var k = 0; k < tbs.length; k++) {
      var te = tbs[k] ? tileError(tbs[k], 'Tiebreaker ' + (k + 1) + ': ') : 'Tiebreaker ' + (k + 1) + ' is malformed.';
      if (te) return te;
    }
    return null;
  };

  G.loadBoard = function () {
    try {
      var raw = window.localStorage.getItem(STORE_KEY);
      if (raw) { var b = G.normalize(JSON.parse(raw)); if (!G.validate(b)) return b; }
    } catch (e) { /* fall through to sample */ }
    return JSON.parse(JSON.stringify(G.sampleBoard));
  };
  G.saveBoard = function (b) {
    try { window.localStorage.setItem(STORE_KEY, JSON.stringify(b)); } catch (e) { /* ignore */ }
  };
})();
