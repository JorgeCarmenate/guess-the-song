/* Placeholder board: replace links/answers in the editor. */
(function () {
  var G = window.G = window.G || {};
  var names = ['90s', '2000s', 'Rock', 'Pop', 'Movies'];
  var round = G.blankRound(0);
  round.categories.forEach(function (c, i) { c.name = names[i]; });
  G.sampleBoard = { rounds: [round] };
  var t = round.categories[0].tiles[0];
  t.answer = 'Never Gonna Give You Up - Rick Astley';
  t.audio = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
  t.start = 43; t.duration = 10;
})();
