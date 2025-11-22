// Dictionary is loaded from words.js as a global window.dictionary
const dictionary = window.dictionary;

// --- Game Configuration ---
const GRID_SIZE = 4;
const MIN_WORD_LENGTH = 3;
const LETTER_DISTRIBUTION = "EEEEEEEEEEEEAAAAAAAAAIIIIIIIIIOOOOOOOONNNNNNRRRRRRTTTTTTLLLLSSSSUUUDDDDGGGBBCCMMPPFFHHVVWWYYKJXQZ";

// --- State Management ---
let state = {
    playerHP: 100,
    maxPlayerHP: 100,
    enemyHP: 50,
    maxEnemyHP: 50,
    score: 0,
    level: 1,
    highScore: parseInt(localStorage.getItem('wordRpgHighScore')) || 0,
    grid: [], // 1D array of 16 chars
    selectedIndices: [], // Array of indices currently selected
    isPlayerTurn: true,
    isGameOver: false
};

// --- DOM Elements ---
const els = {
    playerHpBar: document.getElementById('player-hp-bar'),
    playerHpText: document.getElementById('player-hp-text'),
    enemyHpBar: document.getElementById('enemy-hp-bar'),
    enemyHpText: document.getElementById('enemy-hp-text'),
    levelDisplay: document.getElementById('level-display'),
    scoreDisplay: document.getElementById('score-value'),
    board: document.getElementById('board'),
    currentWord: document.getElementById('current-word-display'),
    enemyVisual: document.getElementById('enemy-visual'),
    damageOverlay: document.getElementById('damage-overlay'),
    uiOverlay: document.getElementById('ui-overlay'),
    modalTitle: document.getElementById('modal-title'),
    modalMessage: document.getElementById('modal-message'),
    restartBtn: document.getElementById('restart-btn')
};

// --- Initialization ---
function initGame() {
    state.playerHP = 100;
    state.maxPlayerHP = 100;
    state.enemyHP = 50;
    state.maxEnemyHP = 50;
    state.score = 0;
    state.level = 1;
    state.isGameOver = false;
    state.isPlayerTurn = true;

    updateUI();
    generateGrid();
    setupInput();

    els.uiOverlay.classList.add('hidden');
}

// --- Grid Logic ---
function generateGrid() {
    state.grid = [];
    for (let i = 0; i < GRID_SIZE * GRID_SIZE; i++) {
        state.grid.push(getRandomLetter());
    }
    renderBoard();
}

function getRandomLetter() {
    return LETTER_DISTRIBUTION[Math.floor(Math.random() * LETTER_DISTRIBUTION.length)];
}

function renderBoard() {
    els.board.innerHTML = '';
    state.grid.forEach((letter, index) => {
        const tile = document.createElement('div');
        tile.classList.add('tile');
        tile.textContent = letter;
        tile.dataset.index = index;
        els.board.appendChild(tile);
    });
}

// --- Input Handling ---
let isDragging = false;
let hasMoved = false; // Track if the user has dragged across tiles

function setupInput() {
    // Mouse Events
    els.board.addEventListener('mousedown', handleStart);
    document.addEventListener('mousemove', handleMove);
    document.addEventListener('mouseup', handleEnd);

    // Touch Events
    els.board.addEventListener('touchstart', handleStart, { passive: false });
    document.addEventListener('touchmove', handleMove, { passive: false });
    document.addEventListener('touchend', handleEnd);

    els.restartBtn.addEventListener('click', initGame);

    // Allow clicking the word display to submit (accessibility/usability)
    els.currentWord.addEventListener('click', () => {
        if (state.selectedIndices.length > 0) submitWord();
    });

    // Help Modal
    document.getElementById('start-game-btn').addEventListener('click', () => {
        document.getElementById('help-overlay').classList.add('hidden');
    });

    // Reshuffle
    document.getElementById('reshuffle-btn').addEventListener('click', reshuffleBoard);
}

function reshuffleBoard() {
    if (!state.isPlayerTurn || state.isGameOver) return;

    // Reshuffle costs a turn (Enemy attacks)
    generateGrid();
    state.selectedIndices = [];
    updateSelectionVisuals();
    els.currentWord.textContent = '';

    showToast("Board Reshuffled!");

    // Trigger enemy turn after a short delay to show the new board
    setTimeout(() => {
        showToast("Enemy Turn!");
        enemyTurn();
    }, 500);
}

function handleStart(e) {
    if (!state.isPlayerTurn || state.isGameOver) return;

    const tile = e.target.closest('.tile');
    if (!tile) return;

    e.preventDefault(); // Prevent default touch actions
    const index = parseInt(tile.dataset.index);

    // Logic for Tapping:
    // 1. If tapping the LAST selected tile -> SUBMIT
    if (state.selectedIndices.length > 0 &&
        index === state.selectedIndices[state.selectedIndices.length - 1]) {
        submitWord();
        return;
    }

    // 2. If tapping a NEIGHBOR of the last tile -> APPEND
    if (state.selectedIndices.length > 0 &&
        isAdjacent(state.selectedIndices[state.selectedIndices.length - 1], index) &&
        !state.selectedIndices.includes(index)) {

        state.selectedIndices.push(index);
        updateSelectionVisuals();
        isDragging = true;
        hasMoved = false; // Reset move flag for this new gesture
        return;
    }

    // 3. Otherwise -> RESET and START NEW
    isDragging = true;
    hasMoved = false;
    state.selectedIndices = [index];
    updateSelectionVisuals();
}

function handleMove(e) {
    if (!isDragging) return;
    handleInput(e);
}

function handleEnd() {
    if (!isDragging) return;
    isDragging = false;

    // If we dragged (moved across multiple tiles), submit on release.
    // If we just tapped (hasMoved = false), keep the selection open.
    if (hasMoved) {
        submitWord();
    }
}

function handleInput(e) {
    e.preventDefault();

    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;

    const target = document.elementFromPoint(clientX, clientY);

    if (target && target.classList.contains('tile')) {
        const index = parseInt(target.dataset.index);

        // Add if not already selected and adjacent
        if (!state.selectedIndices.includes(index)) {
            if (state.selectedIndices.length === 0 || isAdjacent(state.selectedIndices[state.selectedIndices.length - 1], index)) {
                state.selectedIndices.push(index);
                updateSelectionVisuals();
                hasMoved = true; // Mark that we have moved/dragged
            }
        }
        // Backtrack logic
        else if (state.selectedIndices.length > 1 && index === state.selectedIndices[state.selectedIndices.length - 2]) {
            state.selectedIndices.pop();
            updateSelectionVisuals();
            hasMoved = true;
        }
    }
}

function isAdjacent(idx1, idx2) {
    const x1 = idx1 % GRID_SIZE;
    const y1 = Math.floor(idx1 / GRID_SIZE);
    const x2 = idx2 % GRID_SIZE;
    const y2 = Math.floor(idx2 / GRID_SIZE);

    return Math.abs(x1 - x2) <= 1 && Math.abs(y1 - y2) <= 1;
}

function updateSelectionVisuals() {
    // Reset all tiles
    const tiles = document.querySelectorAll('.tile');
    tiles.forEach(t => {
        t.classList.remove('selected', 'valid-word');
    });

    // Highlight selected
    state.selectedIndices.forEach(idx => {
        tiles[idx].classList.add('selected');
    });

    // Update word display
    const currentWord = state.selectedIndices.map(idx => state.grid[idx]).join('');
    els.currentWord.textContent = currentWord;

    // Check validity for visual feedback
    if (isValidWord(currentWord)) {
        state.selectedIndices.forEach(idx => {
            tiles[idx].classList.add('valid-word');
        });
    }
}

// --- Game Logic ---
function isValidWord(word) {
    return word.length >= MIN_WORD_LENGTH && dictionary.includes(word);
}

function submitWord() {
    const word = state.selectedIndices.map(idx => state.grid[idx]).join('');

    if (isValidWord(word)) {
        // Valid Attack
        const damage = calculateDamage(word);
        playerAttack(damage);
        replaceUsedTiles();
    } else {
        // Invalid
        if (state.selectedIndices.length > 0) {
            shakeBoard();
            let reason = "Unknown Word";
            if (word.length < MIN_WORD_LENGTH) reason = "Too Short";
            showToast(`${word}: ${reason}`);
            console.log(`Invalid word attempt: ${word} (Reason: ${reason})`);
        }
    }

    // Reset Selection
    state.selectedIndices = [];
    updateSelectionVisuals();
    els.currentWord.textContent = '';
}

function showToast(msg) {
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = msg;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 2000);
}

function calculateDamage(word) {
    // Base damage = length * 10. Bonus for long words.
    let damage = word.length * 10;
    if (word.length >= 5) damage += 10;
    if (word.length >= 6) damage += 20;
    return damage;
}

function replaceUsedTiles() {
    state.selectedIndices.forEach(idx => {
        state.grid[idx] = getRandomLetter();
    });
    renderBoard();
}

function shakeBoard() {
    els.board.classList.add('shake');
    setTimeout(() => els.board.classList.remove('shake'), 400);
}

// --- Combat Loop ---
function playerAttack(damage) {
    state.isPlayerTurn = false;

    // Visuals
    animateDamage(damage, 'enemy');
    els.enemyVisual.classList.add('damage-anim');
    setTimeout(() => els.enemyVisual.classList.remove('damage-anim'), 300);

    // Logic
    state.enemyHP = Math.max(0, state.enemyHP - damage);
    state.score += damage;
    updateUI();

    if (state.enemyHP <= 0) {
        handleEnemyDefeat();
    } else {
        // Enemy Turn after delay
        setTimeout(enemyTurn, 1000);
    }
}

function enemyTurn() {
    if (state.isGameOver) return;

    // Enemy Attack Logic
    const damage = Math.floor(5 + (state.level * 2) + (Math.random() * 5));

    // Visuals
    els.enemyVisual.classList.add('attack-anim');
    setTimeout(() => els.enemyVisual.classList.remove('attack-anim'), 300);

    setTimeout(() => {
        animateDamage(damage, 'player');
        state.playerHP = Math.max(0, state.playerHP - damage);
        updateUI();

        if (state.playerHP <= 0) {
            handleGameOver();
        } else {
            state.isPlayerTurn = true;
        }
    }, 300);
}

function handleEnemyDefeat() {
    state.level++;
    state.maxEnemyHP = Math.floor(state.maxEnemyHP * 1.2);
    state.enemyHP = state.maxEnemyHP;

    // Heal Player slightly
    const heal = 20;
    state.playerHP = Math.min(state.maxPlayerHP, state.playerHP + heal);
    animateDamage(heal, 'heal'); // Green number for heal

    updateUI();
    state.isPlayerTurn = true;
}

function handleGameOver() {
    state.isGameOver = true;
    if (state.score > state.highScore) {
        state.highScore = state.score;
        localStorage.setItem('wordRpgHighScore', state.highScore);
    }

    els.modalTitle.textContent = "GAME OVER";
    els.modalMessage.innerHTML = `Score: ${state.score}<br>High Score: ${state.highScore}`;
    els.uiOverlay.classList.remove('hidden');
}

// --- UI Updates ---
function updateUI() {
    // HP Bars
    const playerPct = (state.playerHP / state.maxPlayerHP) * 100;
    const enemyPct = (state.enemyHP / state.maxEnemyHP) * 100;

    els.playerHpBar.style.width = `${playerPct}%`;
    els.enemyHpBar.style.width = `${enemyPct}%`;

    els.playerHpText.textContent = `${state.playerHP}/${state.maxPlayerHP}`;
    els.enemyHpText.textContent = `${state.enemyHP}/${state.maxEnemyHP}`;

    // Stats
    els.levelDisplay.textContent = state.level;
    els.scoreDisplay.textContent = state.score;
}

function animateDamage(amount, target) {
    const el = document.createElement('div');
    el.classList.add('damage-number');

    if (target === 'heal') {
        el.textContent = `+${amount}`;
        el.style.color = '#00ff66';
        el.style.left = '20%';
        el.style.top = '20%';
    } else if (target === 'enemy') {
        el.textContent = `-${amount}`;
        el.style.color = '#ff3333';
        el.style.left = '60%'; // Near enemy
        el.style.top = '20%';
    } else {
        el.textContent = `-${amount}`;
        el.style.color = '#ff3333';
        el.style.left = '20%'; // Near player
        el.style.top = '20%';
    }

    els.damageOverlay.appendChild(el);
    setTimeout(() => el.remove(), 1000);
}

// Start
initGame();
