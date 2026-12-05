# Guess the Song

A party game for 3 to 6 players. The host screen shows the board and plays song snippets, and each player uses their phone as a buzzer.

**Play it:** https://jojeguessthesong.netlify.app/

## Features

- Join from a phone with a four-letter room code or a QR code
- Board of 5 categories with 5 point values, up to 3 rounds
- Song snippets played from YouTube links, with a chosen start time and length
- Optional GIF for each tile
- Buzzer queue: a wrong answer passes to the next player in line
- Sudden-death tiebreaker songs and a final podium
- Built-in board editor with JSON import and export

## Built with

HTML, CSS and plain JavaScript, with no build step. Uses [PeerJS](https://peerjs.com/) to connect phones to the host, [qrcodejs](https://github.com/davidshimjs/qrcodejs) for the QR code and the YouTube IFrame API for audio.

## Running it

An internet connection is required. From the project folder:

```
python -m http.server 8000
```

Then open `http://localhost:8000` on the host computer. Opening `index.html` directly as a file will not play YouTube audio.

For phones to join, they must be able to reach the page. Host the folder on a static site service such as GitHub Pages, or open the host screen using the computer's local network address (`http://<computer-ip>:8000`) so the QR code points there.

## Adding songs

The sample board is a placeholder with one song. Choose **Edit board** to add categories, answers, YouTube links and GIFs, then **Save**. Boards are stored in the browser; use **Export JSON** to keep a copy.

No music or images are included in this repository.

## Host controls

| Key | Action |
| --- | --- |
| P | Play or replay the song |
| C | Mark correct |
| X | Mark wrong |
| S | Show the answer without points |
| B | Back to the board |
| F | Fullscreen |
