/* Board editor: up to 3 rounds, each 5 categories x 5 tiles (YouTube link, start, length, answer, GIF + preview). */
(function () {
  var G = window.G;
  var el = G.el, clear = G.clear;
  var app = document.getElementById('app');

  function numField(label, value, onset, min) {
    var inp = el('input', { type: 'number', min: String(min), value: String(value), className: 'num', title: label, 'aria-label': label });
    inp.oninput = function () { onset(Math.max(min, Number(inp.value) || min)); };
    return el('label', { className: 'muted small' }, [document.createTextNode(label + ' '), inp]);
  }
  function textField(placeholder, value, onset, cls) {
    var inp = el('input', { type: 'text', placeholder: placeholder, value: value || '', className: cls || '' });
    inp.oninput = function () { onset(inp.value.trim()); };
    return inp;
  }

  /* GIF link input with a live thumbnail so the host can confirm it loads. */
  function gifField(t) {
    var preview = el('div', { className: 'gif-preview' });
    var timer = null;
    function show() {
      clear(preview);
      if (!t.gif) { preview.textContent = 'GIF preview'; preview.className = 'gif-preview empty'; return; }
      preview.className = 'gif-preview loading';
      preview.textContent = 'Loading…';
      var img = new Image();
      img.onload = function () { clear(preview); preview.className = 'gif-preview ok'; preview.appendChild(img); };
      img.onerror = function () { clear(preview); preview.className = 'gif-preview bad'; preview.textContent = '✗ Does not load (use a direct link to the file)'; };
      img.src = t.gif;
    }
    var inp = textField('GIF link (direct link to the file)', t.gif, function (v) {
      t.gif = v; clearTimeout(timer); timer = setTimeout(show, 400);
    }, 'wide-input');
    show();
    return el('div', { className: 'gif-field' }, [inp, preview]);
  }

  function tileRow(t, label) {
    var hint = el('span', { className: 'error small' });
    var link = textField('YouTube link', t.audio, function (v) {
      t.audio = v; hint.textContent = v && !G.youtubeId(v) ? '✗ Not a YouTube link.' : '';
    }, 'wide-input');
    return el('div', { className: 'tile-row' }, [
      el('strong', { className: 'gold', text: label }),
      textField('Answer (song - artist)', t.answer, function (v) { t.answer = v; }),
      link,
      numField('start (s)', t.start || 0, function (v) { t.start = v; }, 0),
      numField('length (s)', t.duration || 15, function (v) { t.duration = v; }, 1),
      gifField(t),
      hint
    ]);
  }

  G.showEditor = function (board, onDone) {
    var b = JSON.parse(JSON.stringify(board));
    var cur = 0;
    var msg = el('p', { className: 'error' });

    function draw() {
      clear(app);
      var panel = el('div', { className: 'panel wide' });
      panel.appendChild(el('h2', { text: 'Edit board' }));

      var tabs = el('div', { className: 'row' });
      b.rounds.forEach(function (r, ri) {
        tabs.appendChild(el('button', { className: 'btn small' + (ri === cur ? ' primary' : ''), text: 'Round ' + (ri + 1), onclick: function () { cur = ri; draw(); } }));
      });
      if (b.rounds.length < G.MAX_ROUNDS) {
        tabs.appendChild(el('button', { className: 'btn small', text: '+ Add round', onclick: function () {
          b.rounds.push(G.blankRound(b.rounds.length)); cur = b.rounds.length - 1; draw();
        } }));
      }
      tabs.appendChild(el('button', { className: 'btn small' + (cur === 'tb' ? ' primary' : ''), text: 'Tiebreakers', onclick: function () { cur = 'tb'; draw(); } }));
      if (b.rounds.length > 1 && cur !== 'tb') {
        tabs.appendChild(el('button', { className: 'btn tiny danger', text: 'Remove round ' + (cur + 1), onclick: function () {
          if (!window.confirm('Remove round ' + (cur + 1) + '?')) return;
          b.rounds.splice(cur, 1); cur = Math.min(cur, b.rounds.length - 1); draw();
        } }));
      }
      panel.appendChild(tabs);

      if (cur === 'tb') {
        panel.appendChild(el('p', { className: 'muted', text: 'Sudden-death songs used when players tie for a podium place after the last round (first correct answer wins). Add up to ' + G.MAX_TIEBREAKERS + '.' }));
        b.tiebreakers.forEach(function (t, ti) {
          var box = el('div', { className: 'cat-edit' });
          box.appendChild(tileRow(t, 'TB ' + (ti + 1)));
          box.appendChild(el('button', { className: 'btn tiny danger', text: 'Remove', onclick: function () { b.tiebreakers.splice(ti, 1); draw(); } }));
          panel.appendChild(box);
        });
        if (b.tiebreakers.length < G.MAX_TIEBREAKERS) {
          panel.appendChild(el('button', { className: 'btn small', text: '+ Add tiebreaker song', onclick: function () {
            b.tiebreakers.push(G.blankTile(0)); draw();
          } }));
        }
      }
      var cats = cur === 'tb' ? [] : b.rounds[cur].categories;
      cats.forEach(function (c) {
        var box = el('div', { className: 'cat-edit' });
        box.appendChild(el('div', { className: 'row' }, [textField('Category name', c.name, function (v) { c.name = v; }, 'catname')]));
        c.tiles.forEach(function (t) { box.appendChild(tileRow(t, String(t.points))); });
        panel.appendChild(box);
      });

      panel.appendChild(el('div', { className: 'row' }, [
        el('button', { className: 'btn small', text: 'Export JSON', onclick: exportJson }),
        el('label', { className: 'btn small' }, [document.createTextNode('Import JSON '), importInput()])
      ]));
      panel.appendChild(msg);
      panel.appendChild(el('div', { className: 'row actions' }, [
        el('button', { className: 'btn primary big', text: 'Save', onclick: save }),
        el('button', { className: 'btn big', text: 'Cancel', onclick: function () { onDone(board); } })
      ]));
      app.appendChild(el('div', { className: 'screen-scroll' }, [panel]));
    }

    function save() {
      var err = G.validate(b);
      if (err) { msg.textContent = err; return; }
      G.saveBoard(b);
      onDone(b);
    }
    function exportJson() {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(b, null, 2)], { type: 'application/json' }));
      a.download = 'guess-the-song-board.json';
      a.click();
    }
    function importInput() {
      var inp = el('input', { type: 'file', accept: 'application/json', className: 'hidden' });
      inp.onchange = function () {
        var f = inp.files && inp.files[0];
        if (!f) return;
        var r = new FileReader();
        r.onload = function () {
          try {
            var d = G.normalize(JSON.parse(r.result)), err = G.validate(d);
            if (err) { msg.textContent = err; return; }
            b = d; cur = 0; draw();
          } catch (e) { msg.textContent = 'Not valid JSON.'; }
        };
        r.readAsText(f);
      };
      return inp;
    }
    draw();
  };
})();
