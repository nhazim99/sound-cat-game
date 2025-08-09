/*
 * Sound Cat Game – game logic
 *
 * This script drives the card game defined in the project description.  It loads
 * a list of allowed CVC words from a JSON file, builds a deck of letter and
 * chunk cards, deals hands to players, and manages turn order.  Players can
 * play a single card to skip drawing or combine two cards to form a valid
 * CVC word and peek at the next card in the draw pile.
 */

(() => {
  /** Helper to shuffle an array in place using Fisher–Yates. */
  function shuffle(array) {
    for (let i = array.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [array[i], array[j]] = [array[j], array[i]];
    }
  }

  /**
   * The list of valid CVC words.  This constant is inlined from the JSON file
   * because fetching local files via `fetch()` can be restricted when the
   * document is served with the `file://` protocol.  Each entry is forced
   * lowercase and trimmed to ensure consistency.
   */
  // Full list of allowed CVC words, as specified by the user.  Only these
  // words can be formed during gameplay.  The computeSets function will
  // derive the letter and chunk sets from this list.
  const WORDS = [
    "bad", "dad", "mad", "lad", "pad", "sad",
    "bag", "gag", "nag", "rag", "tag", "wag",
    "can", "fan", "man", "pan", "tan", "van",
    "cap", "lap", "map", "nap", "tap", "zap",
    "bat", "cat", "fat", "hat", "mat", "rat",
    "bed", "fed", "red", "wed",
    "hen", "men", "pen", "ten",
    "get", "jet", "met", "net", "pet", "set",
    "big", "dig", "fig", "jig", "rig", "wig",
    "bin", "fin", "pin", "tin",
    "dip", "hip", "lip", "sip", "tip", "zip",
    "bit", "fit", "hit", "kit", "pit", "sit",
    "cog", "dog", "jog", "log",
    "cop", "mop", "pop", "top",
    "cot", "dot", "hot", "jot", "not", "tot",
    "cub", "rub", "sub", "tub",
    "bug", "hug", "jug", "mug", "rug", "tug",
    "bun", "fun", "gun", "nun", "run", "sun",
    "cut", "gut", "hut", "nut"
  ];

  /**
   * Compute sets of letters and chunks from the valid words and mapping for combos.
   *
   * Chunk cards are restricted to two‑letter sequences of the form vowel + consonant
   * (e.g. "ad", "ap", "ot", "ug").  Only chunks matching this pattern are
   * included in the deck and used when building combos.  Words whose prefix or
   * suffix does not include a valid chunk are effectively unplayable and are
   * filtered out of the dictionary.
   */
  function computeSets(words) {
    const vowels = new Set(['a', 'e', 'i', 'o', 'u']);
    function isVC(chunk) {
      return chunk.length === 2 && vowels.has(chunk[0]) && !vowels.has(chunk[1]);
    }
    const letterSet = new Set();
    const chunkSet = new Set();
    const combosForward = {}; // letter -> [chunkSuffix]
    const combosReverse = {}; // chunkPrefix -> [letterSuffix]
    words.forEach(word => {
      const startLetter = word[0];
      const endLetter = word[2];
      const suffix = word.slice(1); // last two letters
      const prefix = word.slice(0, 2); // first two letters
      letterSet.add(startLetter);
      letterSet.add(endLetter);
      // Only include suffix chunk if it is vowel+consonant
      if (isVC(suffix)) {
        chunkSet.add(suffix);
        if (!combosForward[startLetter]) combosForward[startLetter] = new Set();
        combosForward[startLetter].add(suffix);
      }
      // Only include prefix chunk if it is vowel+consonant
      if (isVC(prefix)) {
        chunkSet.add(prefix);
        if (!combosReverse[prefix]) combosReverse[prefix] = new Set();
        combosReverse[prefix].add(endLetter);
      }
    });
    // Convert sets to arrays for easier use
    for (const key in combosForward) {
      combosForward[key] = Array.from(combosForward[key]);
    }
    for (const key in combosReverse) {
      combosReverse[key] = Array.from(combosReverse[key]);
    }
    return { letters: Array.from(letterSet), chunks: Array.from(chunkSet), combosForward, combosReverse };
  }

  /** Build a shuffled deck given the sets of letters and chunks and player count. */
  function buildDeck(letters, chunks, playerCount) {
    const deck = [];
    // add multiple copies of each letter card
    letters.forEach(letter => {
      for (let i = 0; i < 4; i++) {
        deck.push({ type: 'letter', value: letter });
      }
    });
    // add multiple copies of each chunk card
    chunks.forEach(chunk => {
      for (let i = 0; i < 4; i++) {
        deck.push({ type: 'chunk', value: chunk });
      }
    });
    // add exploding cat cards (playerCount - 1)
    for (let i = 0; i < playerCount - 1; i++) {
      deck.push({ type: 'exploding', value: 'cat' });
    }
    shuffle(deck);
    return deck;
  }

  /** Render a card object into its display string. */
  function cardDisplay(card) {
    if (!card) return '';
    if (card.type === 'letter' || card.type === 'chunk') {
      return card.value.toUpperCase();
    }
    if (card.type === 'exploding') {
      return '💥';
    }
    return '?';
  }

  /**
   * Create a DOM element representing a card for animation purposes.  The
   * returned element has the same classes and appearance as an in‑play card
   * but is positioned absolutely for animation.  The caller must set
   * the element's position and append it to the document body before
   * triggering any transforms.
   *
   * @param {Object} card - A card object with `type` and `value`.
   * @returns {HTMLElement} A div element styled like the card.
   */
  function createAnimatedCardEl(card) {
    const el = document.createElement('div');
    el.classList.add('card');
    // assign type‑specific class for gradient colours
    if (card.type === 'letter') {
      el.classList.add('letter-card');
    } else if (card.type === 'chunk') {
      el.classList.add('chunk-card');
    } else if (card.type === 'exploding') {
      el.classList.add('exploding');
    }
    el.classList.add('animated-card');
    el.textContent = cardDisplay(card);
    // Ensure pointer events are disabled on animated clones
    el.style.pointerEvents = 'none';
    return el;
  }

  /**
   * Animate a card moving from one rectangle to another.  The card's
   * appearance (colour and text) is derived from the provided card
   * object; the start and end positions are specified via DOMRect
   * objects.  When the animation completes, the callback is invoked.
   *
   * This helper creates a temporary clone element, positions it at the
   * start location, then applies a CSS transform to translate it to the
   * destination.  After the transition finishes, the clone is removed.
   *
   * @param {Object} card - The card data (type and value).
   * @param {DOMRect} sourceRect - Bounding rectangle of the source
   *   location (e.g. deck or player's card).
   * @param {DOMRect} destRect - Bounding rectangle of the destination
   *   location (e.g. player's hand or slot).
   * @param {Function} callback - Function to call after animation completes.
   */
  function animateCardMove(card, sourceRect, destRect, callback) {
    const clone = createAnimatedCardEl(card);
    // Set initial position and size based on the source rectangle
    clone.style.position = 'absolute';
    clone.style.top = `${sourceRect.top}px`;
    clone.style.left = `${sourceRect.left}px`;
    clone.style.width = `${sourceRect.width}px`;
    clone.style.height = `${sourceRect.height}px`;
    clone.style.transition = 'transform 0.6s ease-out';
    clone.style.transform = 'translate(0, 0)';
    document.body.appendChild(clone);
    // Force a reflow so that the transition will run
    void clone.offsetWidth;
    // Compute translation distances relative to the source rectangle
    const dx = destRect.left - sourceRect.left;
    const dy = destRect.top - sourceRect.top;
    clone.style.transform = `translate(${dx}px, ${dy}px)`;
    // Remove clone after animation and invoke callback
    setTimeout(() => {
      clone.remove();
      if (callback) callback();
    }, 600);
  }

  // Global game state
  let validWords = [];
  let combosF = {};
  let combosR = {};
  let letters = [];
  let chunks = [];
  let deck = [];
  let discard = [];
  let players = [];
  let currentPlayer = 0;
  let selectedIndex = null; // index of selected card in current player's hand
  let secondIndex = null; // index of second card when combining
  let skipDraw = false;
  let gameStarted = false;

  // DOM elements
  const playerArea = document.getElementById('player-area');
  const deckEl = document.getElementById('deck');
  const discardEl = document.getElementById('discard');
  // New central slots for combining/playing cards
  const slot1El = document.getElementById('slot1');
  const slot2El = document.getElementById('slot2');
  const dictionaryBtn = document.getElementById('dictionary-btn');
  const skipBtn = document.getElementById('skip-btn');
  const endTurnBtn = document.getElementById('end-turn-btn');
  const dictionaryModal = document.getElementById('dictionary-modal');
  const wordListEl = document.getElementById('word-list');
  const closeDictionaryBtn = document.getElementById('close-dictionary');
  const speechOverlay = document.getElementById('speech-overlay');
  const speechTextEl = document.getElementById('speech-text');
  const confirmSpeechBtn = document.getElementById('confirm-speech');
  const peekArea = document.getElementById('peek-area');
  const turnIndicator = document.getElementById('turn-indicator');

  /**
   * Clear the combination slots to their empty state.  Each slot is reset
   * with the base classes so they display as dashed placeholders.  This
   * function is called when starting a new turn.
   */
  function clearSlots() {
    if (slot1El) {
      slot1El.textContent = '';
      slot1El.className = 'card slot';
    }
    if (slot2El) {
      slot2El.textContent = '';
      slot2El.className = 'card slot';
    }
  }

  /**
   * Render a single card into the given slot element.  Assigns the
   * appropriate card type class so that the slot takes on the correct
   * gradient and border colour.
   */
  function renderCardInSlot(slotEl, card) {
    slotEl.textContent = cardDisplay(card);
    // Reset classes: base card + slot
    slotEl.className = 'card slot';
    if (card.type === 'letter') {
      slotEl.classList.add('letter-card');
    } else if (card.type === 'chunk') {
      slotEl.classList.add('chunk-card');
    } else if (card.type === 'exploding') {
      slotEl.classList.add('exploding');
    }
  }

  /**
   * Update slots when performing a skip.  Shows the single card used
   * in the first slot and clears the second slot.
   */
  function updateSlotsForSkip(card) {
    if (!slot1El || !slot2El) return;
    renderCardInSlot(slot1El, card);
    slot2El.textContent = '';
    slot2El.className = 'card slot';
    // Trigger a placement animation so the player sees the card being put on the table
    slot1El.classList.add('place-animation');
    // Remove the animation class after it completes
    setTimeout(() => {
      slot1El.classList.remove('place-animation');
    }, 400);
  }

  /**
   * Update slots when performing a combine.  Places the two cards in
   * the order they form the word (first card then second card).
   */
  function updateSlotsForCombine(cardA, cardB) {
    if (!slot1El || !slot2El) return;
    // Determine order: cardA then cardB form the word
    renderCardInSlot(slot1El, cardA);
    renderCardInSlot(slot2El, cardB);
    // Trigger placement animations on both slots
    slot1El.classList.add('place-animation');
    slot2El.classList.add('place-animation');
    setTimeout(() => {
      slot1El.classList.remove('place-animation');
      slot2El.classList.remove('place-animation');
    }, 400);
  }

  /** Initialise the game once words have loaded. */
  function initGame() {
    // Ask the number of players via prompt.  Default to 2.
    let num = parseInt(prompt('Enter number of players (2–4):', '2'), 10);
    if (isNaN(num) || num < 2 || num > 4) num = 2;
    players = [];
    for (let i = 0; i < num; i++) {
      players.push({ hand: [], alive: true });
    }
    // Build deck
    deck = buildDeck(letters, chunks, num);
    discard = [];
    // Deal 8 cards to each player.  Exploding cats are not dealt at start; if drawn, put back and draw again.
    for (let i = 0; i < players.length; i++) {
      while (players[i].hand.length < 8) {
        const card = deck.shift();
        if (!card) break;
        if (card.type === 'exploding') {
          // place back at bottom of deck
          deck.push(card);
        } else {
          players[i].hand.push(card);
        }
      }
    }
    shuffle(deck);
    currentPlayer = 0;
    selectedIndex = null;
    secondIndex = null;
    skipDraw = false;
    gameStarted = true;
    updateTurnIndicator();
    renderHands();
    updateButtons();
    updateDeckDisplay();
    updateDiscardDisplay();

    // Reset the central slots at the start of a new game
    clearSlots();
  }

  /** Update the turn indicator text. */
  function updateTurnIndicator() {
    const aliveCount = players.filter(p => p.alive).length;
    if (aliveCount <= 1) {
      // Game over
      const winnerIndex = players.findIndex(p => p.alive);
      if (winnerIndex >= 0) {
        turnIndicator.textContent = `Player ${winnerIndex + 1} wins!`;
      } else {
        turnIndicator.textContent = 'Game over';
      }
      skipBtn.disabled = true;
      endTurnBtn.disabled = true;
    } else {
      turnIndicator.textContent = `Player ${currentPlayer + 1}'s turn`;
    }
  }

  /** Render the current player's hand. */
  function renderHands() {
    playerArea.innerHTML = '';
    const player = players[currentPlayer];
    player.hand.forEach((card, index) => {
      const cardEl = document.createElement('div');
      cardEl.classList.add('card');
      // apply type‑specific classes for styling
      if (card.type === 'letter') {
        cardEl.classList.add('letter-card');
      } else if (card.type === 'chunk') {
        cardEl.classList.add('chunk-card');
      } else if (card.type === 'exploding') {
        cardEl.classList.add('exploding');
      }
      cardEl.textContent = cardDisplay(card);
      // highlight selected
      if (index === selectedIndex) cardEl.classList.add('selected');
      // highlight potential combos if one card is selected
      if (selectedIndex !== null && index !== selectedIndex) {
        const selectedCard = player.hand[selectedIndex];
        if (selectedCard) {
          const highlights = getPossibleMatches(selectedCard);
          // if this card is in matches
          if (highlights.some(h => h === card.value && card.type === hType(selectedCard))) {
            cardEl.classList.add('highlight');
          }
        }
      }
      cardEl.addEventListener('click', () => handleCardClick(index));
      playerArea.appendChild(cardEl);
    });
  }

  /** Determine the type of card that could match the selected card for a combo. */
  function hType(selectedCard) {
    // If selected is letter -> need chunk; else if chunk -> need letter
    return selectedCard.type === 'letter' ? 'chunk' : 'letter';
  }

  /** Get possible matching values for the selected card. */
  function getPossibleMatches(selectedCard) {
    if (selectedCard.type === 'letter') {
      return combosF[selectedCard.value] || [];
    } else if (selectedCard.type === 'chunk') {
      return combosR[selectedCard.value] || [];
    }
    return [];
  }

  /** Handle clicking a card in the player's hand. */
  function handleCardClick(index) {
    const player = players[currentPlayer];
    if (!player.alive) return;
    if (selectedIndex === null) {
      // first selection
      selectedIndex = index;
    } else if (selectedIndex === index) {
      // deselect
      selectedIndex = null;
      secondIndex = null;
    } else {
      // second selection attempt
      secondIndex = index;
      // check if valid combination
      const firstCard = player.hand[selectedIndex];
      const secondCard = player.hand[secondIndex];
      const pairValid = isValidCombo(firstCard, secondCard);
      if (pairValid) {
        // combine these cards
        performCombine(firstCard, secondCard);
        return; // the combine function triggers rerender
      } else {
        // invalid pair; reset selection to new card
        selectedIndex = index;
        secondIndex = null;
      }
    }
    renderHands();
    updateButtons();
  }

  /** Check if two cards can form a valid CVC word. */
  function isValidCombo(cardA, cardB) {
    if (!cardA || !cardB) return false;
    // ensure different indices; types letter/chunk combination
    if (cardA.type === 'letter' && cardB.type === 'chunk') {
      const candidate = cardA.value + cardB.value;
      return validWords.includes(candidate);
    }
    if (cardA.type === 'chunk' && cardB.type === 'letter') {
      const candidate = cardA.value + cardB.value;
      return validWords.includes(candidate);
    }
    return false;
  }

  /** Perform combining two cards into a word, then peek at the next card. */
  function performCombine(cardA, cardB) {
    const player = players[currentPlayer];
    // Determine the candidate word
    let word;
    if (cardA.type === 'letter' && cardB.type === 'chunk') {
      word = cardA.value + cardB.value;
    } else {
      word = cardA.value + cardB.value;
    }
    // Determine the indices of the selected cards before removal
    const indexA = selectedIndex;
    const indexB = secondIndex;
    // Obtain the DOM elements for the selected cards
    const sourceElA = playerArea.children[indexA];
    const sourceElB = playerArea.children[indexB];
    // Hide the original card elements so they don't flicker during animation
    if (sourceElA) sourceElA.style.visibility = 'hidden';
    if (sourceElB) sourceElB.style.visibility = 'hidden';
    // Compute source and destination rectangles for animations
    const sourceRectA = sourceElA ? sourceElA.getBoundingClientRect() : deckEl.getBoundingClientRect();
    const sourceRectB = sourceElB ? sourceElB.getBoundingClientRect() : deckEl.getBoundingClientRect();
    const destRect1 = slot1El.getBoundingClientRect();
    const destRect2 = slot2El.getBoundingClientRect();
    // Counter to track when both animations complete
    let completed = 0;
    const finish = () => {
      completed++;
      if (completed < 2) return;
      // After both cards have moved: remove them from the player's hand
      const removalOrder = [indexA, indexB].sort((a, b) => b - a);
      removalOrder.forEach(i => {
        const removed = player.hand.splice(i, 1)[0];
        discard.push(removed);
      });
      // Place the cards into the slots (with no extra bounce)
      updateSlotsForCombine(cardA, cardB);
      slot1El.classList.remove('place-animation');
      slot2El.classList.remove('place-animation');
      // Reset selection and skip flags
      selectedIndex = null;
      secondIndex = null;
      skipDraw = false;
      // Update UI
      renderHands();
      updateButtons();
      updateDiscardDisplay();
      // Show speech overlay for word pronunciation, then peek, then end turn
      showSpeech(`Say the word "${word.toUpperCase()}"`, () => {
        showPeek(() => {
          endTurn();
        });
      });
    };
    // Trigger animations for both cards concurrently
    animateCardMove(cardA, sourceRectA, destRect1, finish);
    animateCardMove(cardB, sourceRectB, destRect2, finish);
  }

  /** Perform skip using a single selected card. */
  function performSkip() {
    const player = players[currentPlayer];
    if (selectedIndex === null) return;
    // Grab the card object and its DOM element before removal
    const removed = player.hand[selectedIndex];
    const sourceEl = playerArea.children[selectedIndex];
    // If the source element exists, hide it to avoid duplicating while animating
    if (sourceEl) sourceEl.style.visibility = 'hidden';
    // Determine the destination rectangle (first slot)
    const sourceRect = sourceEl ? sourceEl.getBoundingClientRect() : deckEl.getBoundingClientRect();
    const destRect = slot1El.getBoundingClientRect();
    // Animate the card moving to the first slot
    animateCardMove(removed, sourceRect, destRect, () => {
      // Remove the card from the player's hand and add to discard
      player.hand.splice(selectedIndex, 1);
      discard.push(removed);
      // Display the card in the slot without triggering the place animation bounce
      // by calling updateSlotsForSkip and then removing the animation class
      updateSlotsForSkip(removed);
      slot1El.classList.remove('place-animation');
      // Reset selection
      selectedIndex = null;
      secondIndex = null;
      // Re-render hand and update controls
      renderHands();
      updateButtons();
      updateDiscardDisplay();
      // Show speech overlay for phoneme
      const sound = removed.value.toUpperCase();
      showSpeech(`Say the sound "${sound}"`, () => {
        skipDraw = true;
        endTurn();
      });
    });
  }

  /** End the current player's turn: draw a card unless skipped, then switch players. */
  function endTurn() {
    if (!players[currentPlayer].alive) {
      // If the current player is already out, skip directly to the next
      nextPlayer();
      return;
    }
    // When not skipping the draw, animate the draw and move to the next
    // player only after the animation completes.  Otherwise advance
    // immediately.
    if (!skipDraw) {
      drawCardForCurrentPlayer(() => {
        skipDraw = false;
        nextPlayer();
      });
    } else {
      skipDraw = false;
      nextPlayer();
    }
  }

  /**
   * Draw a card for the current player and optionally run a callback when
   * complete.  When a non‑exploding card is drawn, a glide animation
   * moves a temporary card from the draw pile to the player's hand.  The
   * actual card is added to the player's hand but kept hidden until
   * the animation finishes.  Exploding cats cause an immediate player
   * elimination without animation.  The callback, if provided, will be
   * invoked after the animation or elimination logic concludes.
   *
   * @param {Function} [cb] - Optional callback executed after draw
   *   completes.
   */
  function drawCardForCurrentPlayer(cb) {
    // Pulse the draw pile to indicate a card is being taken
    deckEl.classList.add('draw-animation');
    setTimeout(() => {
      deckEl.classList.remove('draw-animation');
    }, 400);

    // Reshuffle discard into deck if the draw pile is empty
    if (deck.length === 0) {
      const nonExploding = discard.filter(c => c.type !== 'exploding');
      const explodingCats = discard.filter(c => c.type === 'exploding');
      discard = explodingCats;
      deck = nonExploding;
      shuffle(deck);
    }
    const card = deck.shift();
    if (!card) {
      if (typeof cb === 'function') cb();
      return;
    }
    // Handle exploding cats instantly
    if (card.type === 'exploding') {
      players[currentPlayer].alive = false;
      discard.push(card);
      alert(`💥 Player ${currentPlayer + 1} drew an Exploding Cat and is out!`);
      updateDeckDisplay();
      updateDiscardDisplay();
      if (typeof cb === 'function') cb();
      return;
    }
    // Add the card to the player's hand
    players[currentPlayer].hand.push(card);
    // Render hands so the new card element exists in the DOM
    renderHands();
    const player = players[currentPlayer];
    const destIndex = player.hand.length - 1;
    const destEl = playerArea.children[destIndex];
    // Temporarily hide the new card so we can animate its arrival
    destEl.style.visibility = 'hidden';
    // Capture source and destination rectangles for animation
    const sourceRect = deckEl.getBoundingClientRect();
    const destRect = destEl.getBoundingClientRect();
    animateCardMove(card, sourceRect, destRect, () => {
      // Reveal the actual card once the animation completes
      destEl.style.visibility = '';
      updateDeckDisplay();
      updateDiscardDisplay();
      if (typeof cb === 'function') cb();
    });
  }

  /** Advance to the next alive player's turn. */
  function nextPlayer() {
    if (players.filter(p => p.alive).length <= 1) {
      updateTurnIndicator();
      return;
    }
    let next = currentPlayer;
    const playerCount = players.length;
    do {
      next = (next + 1) % playerCount;
    } while (!players[next].alive);
    currentPlayer = next;
    selectedIndex = null;
    secondIndex = null;
    // Clear the central slots at the beginning of the new player's turn
    clearSlots();
    renderHands();
    updateButtons();
    updateTurnIndicator();
  }

  /** Update the state of the control buttons (skip button) based on selection. */
  function updateButtons() {
    // Skip button enabled only when exactly one card selected and player alive
    // Skip is only allowed when exactly one card is selected and that card is a single letter
    if (players[currentPlayer].alive && selectedIndex !== null && secondIndex === null) {
      const selectedCard = players[currentPlayer].hand[selectedIndex];
      skipBtn.disabled = !(selectedCard && selectedCard.type === 'letter');
    } else {
      skipBtn.disabled = true;
    }
    // End turn is always available if player alive
    endTurnBtn.disabled = !players[currentPlayer].alive;
  }

  /** Display the deck and discard visually. */
  function updateDeckDisplay() {
    if (deckEl) {
      deckEl.textContent = deck.length.toString();
      deckEl.title = `${deck.length} cards in deck`;
    }
  }
  function updateDiscardDisplay() {
    if (discardEl) {
      const topCard = discard[discard.length - 1];
      discardEl.textContent = topCard ? cardDisplay(topCard) : '0';
      discardEl.title = `${discard.length} cards in discard`;
    }
  }

  /** Show the speech overlay and call callback when done. */
  function showSpeech(text, callback) {
    speechTextEl.textContent = text;
    speechOverlay.classList.remove('hidden');
    const handler = () => {
      speechOverlay.classList.add('hidden');
      confirmSpeechBtn.removeEventListener('click', handler);
      callback();
    };
    confirmSpeechBtn.addEventListener('click', handler);
  }

  /** Show a peek of the next card, then hide after callback. */
  function showPeek(callback) {
    if (deck.length === 0) {
      callback();
      return;
    }
    const nextCard = deck[0];
    peekArea.textContent = cardDisplay(nextCard);
    peekArea.classList.remove('hidden');
    // automatically hide after 2 seconds then call callback
    setTimeout(() => {
      peekArea.classList.add('hidden');
      peekArea.textContent = '';
      callback();
    }, 2000);
  }

  /** Show dictionary modal with all words. */
  function showDictionary() {
    wordListEl.innerHTML = '';
    const sorted = [...validWords].sort();
    sorted.forEach(word => {
      const li = document.createElement('li');
      li.textContent = word.toUpperCase();
      wordListEl.appendChild(li);
    });
    dictionaryModal.classList.remove('hidden');
  }
  function hideDictionary() {
    dictionaryModal.classList.add('hidden');
  }

  /** Event listeners */
  skipBtn.addEventListener('click', () => {
    performSkip();
  });
  endTurnBtn.addEventListener('click', () => {
    // if there is a selected card we want to deselect before drawing
    selectedIndex = null;
    secondIndex = null;
    renderHands();
    updateButtons();
    skipDraw = false;
    endTurn();
  });
  dictionaryBtn.addEventListener('click', showDictionary);
  closeDictionaryBtn.addEventListener('click', hideDictionary);

  // Hide dictionary if clicking on the backdrop outside the content
  dictionaryModal.addEventListener('click', (e) => {
    if (e.target === dictionaryModal) hideDictionary();
  });

  // Start up sequence: set up word lists and begin the game
  (function start() {
    // Filter words to only those containing an allowed chunk (vowel+consonant) either at
    // the end or beginning.  This ensures that every word in the dictionary is
    // achievable with the restricted chunk cards.
    const vowels = new Set(['a', 'e', 'i', 'o', 'u']);
    function isVC(chunk) {
      return chunk.length === 2 && vowels.has(chunk[0]) && !vowels.has(chunk[1]);
    }
    validWords = WORDS.map(w => w.toLowerCase()).filter(w => {
      const suffix = w.slice(1);
      const prefix = w.slice(0, 2);
      return isVC(suffix) || isVC(prefix);
    });
    const sets = computeSets(validWords);
    letters = sets.letters;
    chunks = sets.chunks;
    combosF = sets.combosForward;
    combosR = sets.combosReverse;
    // Fill dictionary list
    const sortedWords = [...validWords].sort();
    sortedWords.forEach(word => {
      const li = document.createElement('li');
      li.textContent = word.toUpperCase();
      wordListEl.appendChild(li);
    });
    // Start the game after a slight delay to allow DOM to render
    setTimeout(initGame, 100);
  })();
})();