# Sound Cat Game

Sound Cat is an educational card game inspired by the mechanics of **Exploding Kittens** but re‑imagined to help learners practise consonant–vowel–consonant (CVC) words.  Players combine letter cards and phonics chunks to build real words or play single letters to practise phonemes.  Draw an **Exploding Cat** and you’re out!

## How to Play

* **Players:** 2‑4.
* **Setup:** Each player starts with eight cards.  The deck contains letter cards (single phonemes), **chunk cards** and a number of Exploding Cat cards equal to the number of players minus one.  The chunk cards represent two‑letter phonics “rimes” and are **restricted to a vowel followed by a consonant** (e.g. *ad*, *ap*, *ot*, *un*).  Chunks that do not follow this vowel‑consonant pattern are left out of the deck.  Cards are shuffled and dealt; Exploding Cats are not dealt out at the beginning.
* **Turn flow:**
  1. The current player may either:
     * **Play one card** and pronounce its sound to **skip** drawing a card, or
     * **Combine two cards** (a letter plus a chunk or a chunk plus a letter) to form a valid CVC word from the in‑game dictionary.  After pronouncing the word correctly the player gets to **peek** at the next card in the draw pile.
     * **Play nothing** and simply draw a card at the end of the turn.
  2. Unless the player skipped, they draw one card.  If they draw an **Exploding Cat**, they are out of the game.  The last remaining player wins.

This repository includes a simple web implementation of the game written in HTML/CSS/JavaScript.  It uses plain DOM manipulation without any dependencies.

## Running the Game

Open `index.html` in your browser (double‑click from your file explorer or use a local HTTP server).  The game supports local pass‑and‑play for two to four players.  Use the controls at the bottom of the screen to play cards, combine them to form words, or end your turn.  You can view all valid CVC words by clicking the **Dictionary** button.

## Files

| File | Description |
| --- | --- |
| `index.html` | Main HTML file that lays out the game board and modals. |
| `style.css` | Stylesheet defining card appearance, layout, and modal dialogue. |
| `script.js` | JavaScript logic handling game setup, shuffling, turn flow, card selection, and validation. |
| `cvc_words.json` | JSON file containing the list of allowed three‑letter CVC words used by the game. |

## Licence

The code in this repository is released under the MIT Licence.  All of the artwork used in the default UI consists of emoji and simple shapes; no external assets are required.  You are free to customise the look and expand the word list for your own learning activities.