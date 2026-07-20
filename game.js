/*!
 * Word Battler RPG - UI / Controller layer
 * ------------------------------------------------------------------
 * Depends on:
 *   window.dictionary   (words.js)
 *   window.GameLogic    (gameLogic.js)  - pure rules
 *   window.Leaderboard  (leaderboard.js) - optional, fails gracefully
 *
 * Saves progress to localStorage so a closed tab/restart can be resumed,
 * and (when online with the Netlify Function available) submits scores to
 * the shared leaderboard.
 */
(function () {
    'use strict';

    const L = window.GameLogic;
    if (!L) { console.error('GameLogic not loaded'); return; }
    if (!window.dictionary) { console.error('dictionary not loaded'); return; }

    const isValidWord = L.createWordValidator(window.dictionary); // O(1) Set lookup

    const SAVE_KEY = 'wordRpgSave';
    const HIGHSCORE_KEY = 'wordRpgHighScore';

    // ---------- State ----------
    const initialState = function () {
        return {
            playerHP: L.PLAYER_BASE_HP,
            maxPlayerHP: L.PLAYER_BASE_HP,
            enemyHP: L.ENEMY_BASE_HP,
            maxEnemyHP: L.ENEMY_BASE_HP,
            score: 0,
            level: 1,
            combo: 0,
            bestCombo: 0,
            wordsMade: 0,
            highScore: loadHighScore(),
            grid: [],
            selectedIndices: [],
            isPlayerTurn: true,
            isGameOver: false,
            submitted: false,
            enemy: L.enemyForLevel(1)
        };
    };

    let state = initialState();

    // ---------- DOM ----------
    const els = {
        playerHpBar: document.getElementById('player-hp-bar'),
        playerHpText: document.getElementById('player-hp-text'),
        enemyHpBar: document.getElementById('enemy-hp-bar'),
        enemyHpText: document.getElementById('enemy-hp-text'),
        levelDisplay: document.getElementById('level-display'),
        scoreDisplay: document.getElementById('score-value'),
        bestDisplay: document.getElementById('best-value'),
        comboDisplay: document.getElementById('combo-display'),
        board: document.getElementById('board'),
        currentWord: document.getElementById('current-word-display'),
        enemyEmoji: document.getElementById('enemy-emoji'),
        enemyName: document.getElementById('enemy-name'),
        enemyVisual: document.getElementById('enemy-visual'),
        damageOverlay: document.getElementById('damage-overlay'),
        uiOverlay: document.getElementById('ui-overlay'),
        modalTitle: document.getElementById('modal-title'),
        modalMessage: document.getElementById('modal-message'),
        restartBtn: document.getElementById('restart-btn'),
        reshuffleBtn: document.getElementById('reshuffle-btn'),
        helpOverlay: document.getElementById('help-overlay'),
        startGameBtn: document.getElementById('start-game-btn'),
        arena: document.getElementById('arena'),
        flashLayer: document.getElementById('flash-layer'),
        // leaderboard
        leaderboardBtn: document.getElementById('leaderboard-btn'),
        leaderboardOverlay: document.getElementById('leaderboard-overlay'),
        leaderboardList: document.getElementById('leaderboard-list'),
        lbCloseBtn: document.getElementById('lb-close-btn'),
        viewLeaderboardBtn: document.getElementById('view-leaderboard-btn'),
        submitScoreRow: document.getElementById('submit-score-row'),
        playerName: document.getElementById('player-name'),
        submitScoreBtn: document.getElementById('submit-score-btn')
    };

    // ---------- Persistence ----------
    function loadHighScore() {
        try {
            return parseInt(localStorage.getItem(HIGHSCORE_KEY), 10) || 0;
        } catch (_) {
            return 0; // localStorage disabled (private mode etc.)
        }
    }
    function saveHighScore(v) {
        try { localStorage.setItem(HIGHSCORE_KEY, String(v)); } catch (_) { /* ignore */ }
    }

    function snapshotState() {
        return {
            playerHP: state.playerHP,
            maxPlayerHP: state.maxPlayerHP,
            enemyHP: state.enemyHP,
            maxEnemyHP: state.maxEnemyHP,
            score: state.score,
            level: state.level,
            combo: state.combo,
            bestCombo: state.bestCombo,
            wordsMade: state.wordsMade,
            highScore: state.highScore,
            grid: state.grid,
            enemy: state.enemy,
            isGameOver: state.isGameOver,
            submitted: state.submitted
        };
    }
    function saveState() {
        try { localStorage.setItem(SAVE_KEY, JSON.stringify(snapshotState())); } catch (_) { /* ignore */ }
    }
    function loadSave() {
        try {
            const raw = localStorage.getItem(SAVE_KEY);
            if (!raw) return null;
            const s = JSON.parse(raw);
            return s;
        } catch (_) { return null; }
    }
    function clearSave() {
        try { localStorage.removeItem(SAVE_KEY); } catch (_) { /* ignore */ }
    }

    // ---------- Init ----------
    function initGame() {
        state = initialState();
        generateGrid();
        setEnemy(state.enemy);
        state.submitted = false;
        updateUI();
        updateSelectionVisuals();
        els.uiOverlay.classList.add('hidden');
        els.leaderboardOverlay.classList.add('hidden');
        toggleSubmitRow();
        saveState();
    }

    /** Restore a saved game; returns true if a game was restored. */
    function tryRestore() {
        const s = loadSave();
        if (!s || !Array.isArray(s.grid) || s.grid.length !== L.TOTAL_TILES) return false;
        state = Object.assign(initialState(), s);
        state.highScore = loadHighScore(); // highScore lives in its own key; never trust the snapshot copy
        state.selectedIndices = [];
        state.isPlayerTurn = true; // never resume a half-fired enemy turn
        renderBoard();
        setEnemy(state.enemy || L.enemyForLevel(state.level));
        updateUI();
        updateSelectionVisuals();
        els.helpOverlay.classList.add('hidden'); // returning user skips the tutorial
        if (state.isGameOver) {
            els.uiOverlay.classList.remove('hidden');
            toggleSubmitRow();
        } else if (state.score > 0 || state.level > 1) {
            showToast('Welcome back! Resumed at level ' + state.level, 'info');
        }
        return true;
    }

    function generateGrid() {
        state.grid = L.generateGrid();
        renderBoard();
    }

    function renderBoard() {
        els.board.innerHTML = '';
        state.grid.forEach(function (letter, index) {
            const tile = document.createElement('button');
            tile.type = 'button';
            tile.className = 'tile';
            tile.textContent = letter;
            tile.dataset.index = String(index);
            tile.setAttribute('role', 'gridcell');
            tile.setAttribute('aria-label', 'Letter ' + letter + ', position ' + (index + 1));
            tile.setAttribute('aria-pressed', 'false');
            els.board.appendChild(tile);
        });
    }

    function setEnemy(enemy) {
        state.enemy = enemy;
        els.enemyEmoji.textContent = enemy.emoji;
        els.enemyEmoji.style.color = enemy.color;
        els.enemyName.textContent = enemy.name;
        els.enemyName.style.color = enemy.color;
        els.enemyVisual.style.filter = 'drop-shadow(0 0 10px ' + enemy.color + ')';
    }

    // ---------- Input wiring (bound ONCE) ----------
    let inputBound = false;
    let isDragging = false;
    let hasMoved = false;

    function setupInput() {
        if (inputBound) return; // BLOCKER fix: never double-bind
        inputBound = true;

        // Mouse
        els.board.addEventListener('mousedown', handleStart);
        document.addEventListener('mousemove', handleMove);
        document.addEventListener('mouseup', handleEnd);

        // Touch
        els.board.addEventListener('touchstart', handleStart, { passive: false });
        document.addEventListener('touchmove', handleMove, { passive: false });
        document.addEventListener('touchend', handleEnd);

        // Keyboard (accessibility) - delegated from the board
        els.board.addEventListener('keydown', handleKeydown);

        // Submit current word by clicking/activating the word display
        els.currentWord.addEventListener('click', function () {
            if (state.selectedIndices.length > 0) submitWord();
        });

        els.restartBtn.addEventListener('click', initGame);
        els.startGameBtn.addEventListener('click', function () {
            els.helpOverlay.classList.add('hidden');
        });
        els.reshuffleBtn.addEventListener('click', reshuffleBoard);

        // Leaderboard
        els.leaderboardBtn.addEventListener('click', function () { openLeaderboard(); });
        els.viewLeaderboardBtn.addEventListener('click', function () { openLeaderboard(); });
        els.lbCloseBtn.addEventListener('click', closeLeaderboard);
        els.submitScoreBtn.addEventListener('click', submitScore);
        els.playerName.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') { e.preventDefault(); submitScore(); }
        });
    }

    // ---------- Selection (shared by mouse/touch/keyboard) ----------
    function selectTile(index) {
        if (!state.isPlayerTurn || state.isGameOver) return;
        const sel = state.selectedIndices;

        // 1. Tap/activate the LAST selected tile -> submit
        if (sel.length > 0 && index === sel[sel.length - 1]) {
            submitWord();
            return;
        }
        // 2. Append an adjacent, unused tile
        if (sel.length > 0 && L.isAdjacent(sel[sel.length - 1], index) && sel.indexOf(index) === -1) {
            sel.push(index);
            updateSelectionVisuals();
            return;
        }
        // 3. Otherwise start a fresh selection
        state.selectedIndices = [index];
        updateSelectionVisuals();
    }

    function undoLast() {
        if (!state.isPlayerTurn || state.isGameOver) return;
        if (state.selectedIndices.length === 0) return;
        state.selectedIndices.pop();
        updateSelectionVisuals();
    }

    function clearSelection() {
        state.selectedIndices = [];
        updateSelectionVisuals();
    }

    // ---------- Pointer handlers ----------
    function handleStart(e) {
        if (!state.isPlayerTurn || state.isGameOver) return;
        const tile = e.target.closest('.tile');
        if (!tile) return;
        e.preventDefault();
        isDragging = true;
        hasMoved = false;
        selectTile(parseInt(tile.dataset.index, 10));
    }

    function handleMove(e) {
        if (!isDragging) return;
        handleDrag(e);
    }

    function handleEnd() {
        if (!isDragging) return;
        isDragging = false;
        if (hasMoved) submitWord();
    }

    function handleDrag(e) {
        e.preventDefault();
        const x = e.touches ? e.touches[0].clientX : e.clientX;
        const y = e.touches ? e.touches[0].clientY : e.clientY;
        const target = document.elementFromPoint(x, y);
        if (!target || !target.classList.contains('tile')) return;
        const index = parseInt(target.dataset.index, 10);
        const sel = state.selectedIndices;

        if (sel.indexOf(index) === -1) {
            if (sel.length === 0 || L.isAdjacent(sel[sel.length - 1], index)) {
                sel.push(index);
                updateSelectionVisuals();
                hasMoved = true;
            }
        } else if (sel.length > 1 && index === sel[sel.length - 2]) {
            sel.pop();
            updateSelectionVisuals();
            hasMoved = true;
        }
    }

    // ---------- Keyboard handler (accessibility) ----------
    function handleKeydown(e) {
        if (state.isGameOver) return;
        const tile = e.target.closest('.tile');
        if (!tile) return;
        const index = parseInt(tile.dataset.index, 10);

        switch (e.key) {
            case 'Enter':
            case ' ':
                e.preventDefault();
                selectTile(index);
                break;
            case 'Backspace':
                e.preventDefault();
                undoLast();
                break;
            case 'Escape':
                clearSelection();
                break;
            case 'ArrowRight':
            case 'ArrowLeft':
            case 'ArrowUp':
            case 'ArrowDown':
                e.preventDefault();
                moveFocus(index, e.key);
                break;
        }
    }

    function moveFocus(fromIndex, key) {
        let x = fromIndex % L.GRID_SIZE;
        let y = Math.floor(fromIndex / L.GRID_SIZE);
        if (key === 'ArrowRight') x = Math.min(L.GRID_SIZE - 1, x + 1);
        if (key === 'ArrowLeft') x = Math.max(0, x - 1);
        if (key === 'ArrowDown') y = Math.min(L.GRID_SIZE - 1, y + 1);
        if (key === 'ArrowUp') y = Math.max(0, y - 1);
        const next = els.board.children[y * L.GRID_SIZE + x];
        if (next) next.focus();
    }

    // ---------- Reshuffle (fixed: actually costs a turn) ----------
    function reshuffleBoard() {
        if (!state.isPlayerTurn || state.isGameOver) return;
        state.isPlayerTurn = false; // MAJOR fix: really consume the turn
        state.combo = 0;
        generateGrid();
        clearSelection();
        showToast('Board Reshuffled!', 'info');
        setTimeout(enemyTurn, 500);
        saveState();
    }

    // ---------- Visuals ----------
    function updateSelectionVisuals() {
        const tiles = els.board.children;
        for (let i = 0; i < tiles.length; i++) {
            tiles[i].classList.remove('selected', 'valid-word');
            tiles[i].setAttribute('aria-pressed', 'false');
        }
        state.selectedIndices.forEach(function (idx) {
            const t = tiles[idx];
            if (!t) return;
            t.classList.add('selected');
            t.setAttribute('aria-pressed', 'true');
        });

        const word = L.getWord(state.selectedIndices, state.grid);
        els.currentWord.textContent = word;

        if (word.length >= L.MIN_WORD_LENGTH && isValidWord(word)) {
            state.selectedIndices.forEach(function (idx) {
                if (tiles[idx]) tiles[idx].classList.add('valid-word');
            });
        }
    }

    function submitWord() {
        const word = L.getWord(state.selectedIndices, state.grid);
        if (state.selectedIndices.length === 0) return;

        if (isValidWord(word)) {
            const roll = L.calculateDamage(word, { combo: state.combo, level: state.level });
            state.combo += 1;
            state.bestCombo = Math.max(state.bestCombo, state.combo);
            state.wordsMade += 1;
            showEncouragement(L.encouragementForWord(word, roll.crit));
            if (state.combo >= 2) flashCombo(state.combo);
            playerAttack(roll.damage, roll.crit);
            replaceUsedTiles();
        } else {
            state.combo = 0; // miss breaks the streak
            shakeBoard();
            const reason = word.length < L.MIN_WORD_LENGTH ? 'Too Short' : 'Unknown Word';
            showToast(word + ': ' + reason, 'error');
        }

        clearSelection();
        updateUI();
        saveState();
    }

    function replaceUsedTiles() {
        state.selectedIndices.forEach(function (idx) {
            state.grid[idx] = L.getRandomLetter();
        });
        renderBoard();
    }

    function shakeBoard() {
        els.board.classList.add('shake');
        setTimeout(function () { els.board.classList.remove('shake'); }, 400);
    }

    // ---------- Combat loop ----------
    function playerAttack(damage, crit) {
        state.isPlayerTurn = false;
        animateDamage(damage, 'enemy', crit);
        flashEnemy(crit ? 'crit' : 'hit');
        state.enemyHP = L.clampHp(state.enemyHP - damage, state.maxEnemyHP);
        state.score += damage;
        updateUI();
        if (state.enemyHP <= 0) {
            setTimeout(handleEnemyDefeat, 500);
        } else {
            setTimeout(enemyTurn, 1000);
        }
    }

    function enemyTurn() {
        if (state.isGameOver) return;
        const damage = L.enemyAttackDamage(state.level);

        els.enemyVisual.classList.add('attack-anim');
        els.enemyEmoji.classList.add('attack-anim');
        setTimeout(function () {
            els.enemyVisual.classList.remove('attack-anim');
            els.enemyEmoji.classList.remove('attack-anim');
        }, 300);

        setTimeout(function () {
            if (state.isGameOver) return;
            animateDamage(damage, 'player');
            flashScreen();
            state.playerHP = L.clampHp(state.playerHP - damage, state.maxPlayerHP);
            updateUI();
            if (state.playerHP <= 0) {
                handleGameOver();
            } else {
                state.isPlayerTurn = true;
            }
            saveState();
        }, 300);
    }

    function handleEnemyDefeat() {
        state.level += 1;
        state.maxEnemyHP = L.enemyMaxHpForLevel(state.level);
        state.enemyHP = state.maxEnemyHP;
        state.maxPlayerHP = L.playerMaxHpForLevel(state.level); // player grows stronger
        const heal = L.healOnVictory(state.level);
        state.playerHP = L.clampHp(state.playerHP + heal, state.maxPlayerHP);

        const next = L.enemyForLevel(state.level);
        setEnemy(next);
        levelUpFlash();
        generateGrid(); // fresh board for the new foe
        clearSelection();
        showToast('LEVEL ' + state.level + '! ' + next.emoji + ' ' + next.name + ' appears!', 'info');
        animateDamage(heal, 'heal');
        updateUI();
        state.isPlayerTurn = true;
        saveState();
    }

    function handleGameOver() {
        state.isGameOver = true;
        if (state.score > state.highScore) {
            state.highScore = state.score;
            saveHighScore(state.highScore);
        }
        els.modalTitle.textContent = 'GAME OVER';
        els.modalMessage.innerHTML =
            'Score: <b>' + state.score + '</b><br>' +
            'Best: <b>' + state.highScore + '</b><br>' +
            'Top Combo: x' + state.bestCombo + '<br>' +
            '<span class="modal-flavour">' + L.gameOverLine() + '</span>';
        els.uiOverlay.classList.remove('hidden');
        toggleSubmitRow();
        saveState();
    }

    function toggleSubmitRow() {
        const canSubmit = state.score > 0 && !state.submitted;
        els.submitScoreRow.classList.toggle('hidden', !canSubmit);
        if (canSubmit) {
            els.playerName.value = '';
            setTimeout(function () { els.playerName.focus(); }, 50);
        }
    }

    // ---------- Leaderboard UI ----------
    async function openLeaderboard(optScores, highlightName) {
        els.leaderboardOverlay.classList.remove('hidden');
        els.leaderboardList.textContent = '';
        const loading = document.createElement('li');
        loading.className = 'lb-loading';
        loading.textContent = 'Loading…';
        els.leaderboardList.appendChild(loading);

        let scores = optScores;
        try {
            if (!scores && window.Leaderboard) scores = await window.Leaderboard.fetchTop();
            renderLeaderboard(scores, highlightName);
        } catch (e) {
            renderLeaderboard(null); // shows "unavailable"
        }
    }

    function closeLeaderboard() {
        els.leaderboardOverlay.classList.add('hidden');
    }

    function renderLeaderboard(scores, highlightName) {
        els.leaderboardList.textContent = '';
        const arr = Array.isArray(scores) ? scores.slice(0, 20) : [];
        if (!arr.length) {
            const li = document.createElement('li');
            li.className = 'lb-empty';
            li.textContent = Array.isArray(scores)
                ? 'No scores yet — be the first!'
                : 'Leaderboard unavailable (play online to sync).';
            els.leaderboardList.appendChild(li);
            return;
        }
        const hl = highlightName ? highlightName.toUpperCase() : null;
        arr.forEach(function (s, i) {
            const li = document.createElement('li');
            const mine = hl && s.name.toUpperCase() === hl;
            li.className = 'lb-row' + (i === 0 ? ' lb-first' : '') + (mine ? ' lb-mine' : '');
            const rank = document.createElement('span');
            rank.className = 'lb-rank';
            rank.textContent = '#' + (i + 1);
            const nm = document.createElement('span');
            nm.className = 'lb-name';
            nm.textContent = s.name;
            const sc = document.createElement('span');
            sc.className = 'lb-score';
            sc.textContent = s.score + '  ·  L' + s.level;
            li.append(rank, nm, sc);
            els.leaderboardList.appendChild(li);
        });
    }

    async function submitScore() {
        if (state.submitted) return;
        if (!window.Leaderboard) { showToast('Leaderboard not available', 'error'); return; }
        const name = els.playerName.value;
        if (!window.Leaderboard.isValidName(name)) {
            showToast('Enter your name first!', 'error');
            els.playerName.focus();
            return;
        }
        els.submitScoreBtn.disabled = true;
        const oldLabel = els.submitScoreBtn.textContent;
        els.submitScoreBtn.textContent = '…';
        try {
            const data = await window.Leaderboard.submit(name, state.score, state.level);
            state.submitted = true;
            toggleSubmitRow();
            showToast('Score submitted! 🏆', 'combo');
            const scores = (data && data.scores) ? data.scores : null;
            const myName = window.Leaderboard.sanitizeName(name) || null;
            if (!els.leaderboardOverlay.classList.contains('hidden')) {
                renderLeaderboard(scores, myName);
            } else {
                openLeaderboard(scores, myName);
            }
            saveState();
        } catch (e) {
            showToast('Could not submit (offline?)', 'error');
        } finally {
            els.submitScoreBtn.disabled = false;
            els.submitScoreBtn.textContent = oldLabel;
        }
    }

    // ---------- UI updates ----------
    function updateUI() {
        const playerPct = (state.playerHP / state.maxPlayerHP) * 100;
        const enemyPct = (state.enemyHP / state.maxEnemyHP) * 100;
        els.playerHpBar.style.width = playerPct + '%';
        els.enemyHpBar.style.width = enemyPct + '%';
        els.playerHpText.textContent = state.playerHP + '/' + state.maxPlayerHP;
        els.enemyHpText.textContent = state.enemyHP + '/' + state.maxEnemyHP;
        els.levelDisplay.textContent = state.level;
        els.scoreDisplay.textContent = state.score;
        els.bestDisplay.textContent = state.highScore;
        els.arena.setAttribute('aria-label',
            'Level ' + state.level + ', your health ' + state.playerHP + ' of ' + state.maxPlayerHP +
            ', enemy ' + state.enemy.name + ' health ' + state.enemyHP + ' of ' + state.maxEnemyHP +
            ', score ' + state.score);

        if (state.combo >= 2) {
            els.comboDisplay.textContent = '🔥 COMBO x' + state.combo;
            els.comboDisplay.classList.remove('hidden');
        } else {
            els.comboDisplay.classList.add('hidden');
        }
    }

    // ---------- Animations & feedback ----------
    function animateDamage(amount, target, crit) {
        const el = document.createElement('div');
        el.className = 'damage-number' + (crit ? ' crit' : '');
        if (target === 'heal') {
            el.textContent = '+' + amount;
            el.style.color = '#00ff66';
            el.style.left = '20%';
        } else if (target === 'enemy') {
            el.textContent = (crit ? '💥 ' : '') + '-' + amount;
            el.style.color = crit ? '#ffe600' : '#ff3333';
            el.style.left = '58%';
        } else {
            el.textContent = '-' + amount;
            el.style.color = '#ff3333';
            el.style.left = '20%';
        }
        el.style.top = '25%';
        els.damageOverlay.appendChild(el);
        setTimeout(function () { el.remove(); }, 1000);
    }

    function flashEnemy(kind) {
        const cls = kind === 'crit' ? 'crit-anim' : 'damage-anim';
        els.enemyVisual.classList.add(cls);
        els.enemyEmoji.classList.add(cls);
        setTimeout(function () {
            els.enemyVisual.classList.remove(cls);
            els.enemyEmoji.classList.remove(cls);
        }, kind === 'crit' ? 500 : 300);
    }

    function flashScreen() {
        if (!els.flashLayer) return;
        els.flashLayer.classList.add('hit-flash');
        setTimeout(function () { els.flashLayer.classList.remove('hit-flash'); }, 200);
    }

    function levelUpFlash() {
        if (!els.flashLayer) return;
        els.flashLayer.classList.add('level-flash');
        setTimeout(function () { els.flashLayer.classList.remove('level-flash'); }, 500);
    }

    // Single-slot toast: replaces any existing toast so they never overlap.
    function showToast(msg, type) {
        const existing = document.querySelector('.toast');
        if (existing) existing.remove();
        const toast = document.createElement('div');
        toast.className = 'toast ' + (type || 'info');
        toast.setAttribute('role', 'status');
        toast.textContent = msg;
        document.body.appendChild(toast);
        setTimeout(function () { toast.remove(); }, 2000);
    }

    function showEncouragement(text) {
        if (!els.damageOverlay) return;
        const el = document.createElement('div');
        el.className = 'encouragement';
        el.textContent = text;
        els.damageOverlay.appendChild(el);
        setTimeout(function () { el.remove(); }, 900);
    }

    function flashCombo(combo) {
        showToast('🔥 ' + L.comboLine(combo) + ' (+' + Math.round((L.comboMultiplier(combo) - 1) * 100) + '%)', 'combo');
    }

    // ---------- Test hooks ----------
    window.WordBattler = {
        get state() { return state; },
        L: L,
        isValidWord: isValidWord,
        submitWord: submitWord,
        selectTile: selectTile,
        undoLast: undoLast,
        clearSelection: clearSelection,
        enemyTurn: enemyTurn,
        generateGrid: generateGrid,
        renderBoard: renderBoard,
        updateUI: updateUI,
        initGame: initGame,
        // persistence
        saveState: saveState,
        loadSave: loadSave,
        clearSave: clearSave,
        tryRestore: tryRestore,
        SAVE_KEY: SAVE_KEY,
        // leaderboard
        openLeaderboard: openLeaderboard,
        closeLeaderboard: closeLeaderboard,
        submitScore: submitScore,
        renderLeaderboard: renderLeaderboard,
        forceBoard: function (letters) {
            state.grid = letters.toUpperCase().split('');
            while (state.grid.length < L.TOTAL_TILES) state.grid.push(L.getRandomLetter());
            state.grid = state.grid.slice(0, L.TOTAL_TILES);
            renderBoard();
            clearSelection();
        },
        forcePlayerHp: function (n) { state.playerHP = n; state.maxPlayerHP = Math.max(state.maxPlayerHP, n); updateUI(); },
        forceEnemyHp: function (n) { state.enemyHP = n; updateUI(); },
        setPlayerTurn: function (b) { state.isPlayerTurn = !!b; }
    };

    // ---------- Boot ----------
    setupInput();              // bound exactly once
    if (!tryRestore()) {       // resume a saved game, or start fresh
        initGame();
    }

    // Service worker registration (moved out of inline script for strict CSP).
    if ('serviceWorker' in navigator &&
        (window.location.protocol === 'http:' || window.location.protocol === 'https:')) {
        window.addEventListener('load', function () {
            navigator.serviceWorker.register('./sw.js')
                .then(function () { console.log('SW registered'); })
                .catch(function (err) { console.log('SW registration failed', err); });
        });
        // When a NEW service worker takes over (an update shipped), reload once
        // so the page runs the latest cached assets. Only added when a SW is
        // already controlling the page, so it never fires on a first visit.
        // Safe because the game autosaves and resumes on reload.
        if (navigator.serviceWorker.controller) {
            var refreshing = false;
            navigator.serviceWorker.addEventListener('controllerchange', function () {
                if (refreshing) return;
                refreshing = true;
                window.location.reload();
            });
        }
    }
})();
