/*!
 * Word Battler RPG - Pure Game Logic
 * ------------------------------------------------------------------
 * No DOM, no browser globals. Safe to require() in Node for unit tests
 * and to load as a <script> in the browser (exposes window.GameLogic).
 *
 * Everything combat/grid/progression-related lives here so it can be
 * tested without a browser.
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.GameLogic = factory();
    }
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    // ---------- Configuration ----------
    const GRID_SIZE = 4;
    const TOTAL_TILES = GRID_SIZE * GRID_SIZE;
    const MIN_WORD_LENGTH = 3;

    // Scrabble-flavoured frequency distribution (vowels common, Q/Z rare).
    const LETTER_DISTRIBUTION =
        'EEEEEEEEEEEEAAAAAAAAAIIIIIIIIIOOOOOOOONNNNNNRRRRRRTTTTTT' +
        'LLLLSSSSUUUDDDDGGGBBCCMMPPFFHHVVWWYYKJXQZ';

    const VOWELS = 'AEIOU';
    const MIN_VOWELS_PER_BOARD = 5; // guarantee boards are playable

    // Combat tuning
    const CRIT_CHANCE = 0.15;      // 15% chance to land a critical hit
    const CRIT_MULTIPLIER = 2;     // crit doubles damage
    const MAX_COMBO = 5;           // combo bonus caps here
    const COMBO_STEP = 0.25;       // +25% per combo step

    // Player progression
    const PLAYER_BASE_HP = 100;
    const PLAYER_HP_PER_LEVEL = 15;

    // Enemy progression
    const ENEMY_BASE_HP = 50;
    const ENEMY_HP_GROWTH = 1.2;   // multiplicative per level

    // ---------- Seeded RNG (deterministic tests) ----------
    function makeRng(seed) {
        // mulberry32
        let a = seed >>> 0;
        return function () {
            a |= 0;
            a = (a + 0x6d2b79f5) | 0;
            let t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function pick(arr, rng) {
        const r = rng || Math.random;
        return arr[Math.floor(r() * arr.length)];
    }

    // ---------- Letters & Grid ----------
    function isVowel(ch) {
        return VOWELS.indexOf(ch) !== -1;
    }

    function getRandomLetter(rng, distribution) {
        const r = rng || Math.random;
        const dist = distribution || LETTER_DISTRIBUTION;
        return dist[Math.floor(r() * dist.length)];
    }

    /**
     * Build a random grid, then top up vowels until it has at least
     * `opts.minVowels` vowels so the board is always playable.
     */
    function generateGrid(rng, opts) {
        const r = rng || Math.random;
        const o = opts || {};
        const size = o.size || TOTAL_TILES;
        const minVowels = o.minVowels == null ? MIN_VOWELS_PER_BOARD : o.minVowels;
        const dist = o.distribution || LETTER_DISTRIBUTION;

        const grid = new Array(size);
        let vowels = 0;
        for (let i = 0; i < size; i++) {
            const ch = getRandomLetter(r, dist);
            grid[i] = ch;
            if (isVowel(ch)) vowels++;
        }

        // Guarantee a minimum number of vowels by overwriting random
        // consonants. Bounded loop to stay safe.
        let guard = 0;
        while (vowels < minVowels && guard < size * 4) {
            const idx = Math.floor(r() * size);
            if (!isVowel(grid[idx])) {
                grid[idx] = VOWELS[Math.floor(r() * VOWELS.length)];
                vowels++;
            }
            guard++;
        }
        return grid;
    }

    // ---------- Adjacency (Boggle-style: 8 directions) ----------
    function isAdjacent(idx1, idx2, gridSize) {
        if (idx1 === idx2) return false;
        const gs = gridSize || GRID_SIZE;
        const x1 = idx1 % gs;
        const y1 = Math.floor(idx1 / gs);
        const x2 = idx2 % gs;
        const y2 = Math.floor(idx2 / gs);
        return Math.abs(x1 - x2) <= 1 && Math.abs(y1 - y2) <= 1;
    }

    function getWord(indices, grid) {
        return indices.map(function (i) { return grid[i]; }).join('');
    }

    // ---------- Word validation ----------
    /**
     * Build an O(1) validator from any dictionary (Array or Set).
     * Comparison is case-insensitive; dictionary is normalised to upper-case.
     */
    function createWordValidator(dictionary) {
        if (!dictionary) throw new Error('createWordValidator: dictionary is required');
        const source = dictionary instanceof Set ? Array.from(dictionary) : dictionary;
        const set = new Set();
        for (let i = 0; i < source.length; i++) {
            set.add(String(source[i]).toUpperCase());
        }
        return function isValidWord(word) {
            return typeof word === 'string' &&
                word.length >= MIN_WORD_LENGTH &&
                set.has(word.toUpperCase());
        };
    }

    // ---------- Damage & combat ----------
    function baseDamageForWord(word) {
        const len = word.length;
        let dmg = len * 10;
        if (len >= 5) dmg += 10;
        if (len >= 6) dmg += 20;
        if (len >= 7) dmg += 40; // big reward for long words
        return dmg;
    }

    function comboMultiplier(combo) {
        if (combo <= 0) return 1;
        return 1 + Math.min(combo, MAX_COMBO) * COMBO_STEP; // up to 2.25x
    }

    function rollCritical(rng) {
        const r = rng || Math.random;
        return r() < CRIT_CHANCE;
    }

    /**
     * Full damage roll. Pass `crit` (boolean) to force the outcome,
     * otherwise it is rolled with `rng` (defaults to Math.random).
     * Returns { damage, crit }.
     */
    function calculateDamage(word, opts) {
        const o = opts || {};
        const combo = o.combo || 0;
        const level = o.level || 1;
        const rng = o.rng || Math.random;

        let dmg = baseDamageForWord(word);
        dmg *= 1 + (level - 1) * 0.1;           // +10% damage per level
        dmg *= comboMultiplier(combo);          // combo bonus
        const crit = typeof o.crit === 'boolean' ? o.crit : rollCritical(rng);
        if (crit) dmg *= CRIT_MULTIPLIER;
        return { damage: Math.max(1, Math.floor(dmg)), crit: crit };
    }

    // ---------- Enemy scaling ----------
    function enemyMaxHpForLevel(level, base) {
        const b = base || ENEMY_BASE_HP;
        return Math.floor(b * Math.pow(ENEMY_HP_GROWTH, (level || 1) - 1));
    }

    function enemyAttackDamage(level, rng) {
        const r = rng || Math.random;
        return Math.floor(5 + (level || 1) * 2 + r() * 5);
    }

    // ---------- Player progression ----------
    function playerMaxHpForLevel(level, base) {
        const b = base || PLAYER_BASE_HP;
        return b + ((level || 1) - 1) * PLAYER_HP_PER_LEVEL;
    }

    function healOnVictory(level) {
        return 20 + ((level || 1) - 1) * 5;
    }

    function clampHp(hp, max) {
        return Math.max(0, Math.min(hp, max));
    }

    // ---------- Fun flavour (kids & young adults) ----------
    const ENCOURAGEMENT_LEN = {
        epic: ['INCREDIBLE! 🌟', 'LEGENDARY! 🏆', 'MEGA WORD! 🚀', 'UNSTOPPABLE! 🔥'],
        great: ['AWESOME! 🔥', 'AMAZING! ⭐', 'SUPERB! ✨', 'RAD! 🤘'],
        good: ['GREAT! 👍', 'NICE! 🎯', 'COOL! 😎', 'SWEET! 🍭'],
        small: ['GOOD! 🙂', 'NICE! 👌', 'KEEP GOING! 💪']
    };
    const CRIT_LINES = ['CRITICAL HIT! 💥', 'BOOM! 💥', 'MEGA CRIT! 💥', 'KABOOM! 💥'];
    const COMBO_LINES = ['COMBO!', 'ON FIRE!', 'STREAK!', 'COMBO X', 'CHAIN!'];

    function encouragementForWord(word, crit, rng) {
        if (crit) return pick(CRIT_LINES, rng);
        const len = word.length;
        if (len >= 7) return pick(ENCOURAGEMENT_LEN.epic, rng);
        if (len >= 6) return pick(ENCOURAGEMENT_LEN.great, rng);
        if (len >= 5) return pick(ENCOURAGEMENT_LEN.good, rng);
        return pick(ENCOURAGEMENT_LEN.small, rng);
    }

    function comboLine(combo, rng) {
        return pick(COMBO_LINES, rng).replace('X', 'x' + combo);
    }

    const ENEMIES = [
        { name: 'GLITCH BUG', emoji: '🐛', color: '#ff0055' },
        { name: 'PIXEL GOBLIN', emoji: '👺', color: '#ff8800' },
        { name: 'DATA WRAITH', emoji: '👻', color: '#aa00ff' },
        { name: 'NULL DRAGON', emoji: '🐲', color: '#00f3ff' },
        { name: 'ERROR TROLL', emoji: '👹', color: '#ffe600' },
        { name: 'VIRUS SLIME', emoji: '🦠', color: '#00ff66' },
        { name: 'MALWARE BOT', emoji: '🤖', color: '#ff00ff' },
        { name: 'SPAM SKELETON', emoji: '💀', color: '#dddddd' },
        { name: 'TROJAN KNIGHT', emoji: '🐴', color: '#ff4444' },
        { name: 'POP-UP GREMLIN', emoji: '👹', color: '#22ddff' }
    ];

    function enemyForLevel(level) {
        const lvl = (level || 1) - 1;
        return ENEMIES[lvl % ENEMIES.length];
    }

    const GAME_OVER_LINES = [
        'Nice run! Want a rematch? 🔄',
        'So close! Try again! 💪',
        'GG! The bugs will be back! 🐛',
        'Good fight! Go again? ⚔️'
    ];
    function gameOverLine(rng) {
        return pick(GAME_OVER_LINES, rng);
    }

    return {
        // constants
        GRID_SIZE: GRID_SIZE,
        TOTAL_TILES: TOTAL_TILES,
        MIN_WORD_LENGTH: MIN_WORD_LENGTH,
        LETTER_DISTRIBUTION: LETTER_DISTRIBUTION,
        VOWELS: VOWELS,
        MIN_VOWELS_PER_BOARD: MIN_VOWELS_PER_BOARD,
        CRIT_CHANCE: CRIT_CHANCE,
        CRIT_MULTIPLIER: CRIT_MULTIPLIER,
        MAX_COMBO: MAX_COMBO,
        COMBO_STEP: COMBO_STEP,
        PLAYER_BASE_HP: PLAYER_BASE_HP,
        ENEMY_BASE_HP: ENEMY_BASE_HP,
        ENEMIES: ENEMIES,
        // functions
        makeRng: makeRng,
        pick: pick,
        isVowel: isVowel,
        getRandomLetter: getRandomLetter,
        generateGrid: generateGrid,
        isAdjacent: isAdjacent,
        getWord: getWord,
        createWordValidator: createWordValidator,
        baseDamageForWord: baseDamageForWord,
        comboMultiplier: comboMultiplier,
        rollCritical: rollCritical,
        calculateDamage: calculateDamage,
        enemyMaxHpForLevel: enemyMaxHpForLevel,
        enemyAttackDamage: enemyAttackDamage,
        playerMaxHpForLevel: playerMaxHpForLevel,
        healOnVictory: healOnVictory,
        clampHp: clampHp,
        encouragementForWord: encouragementForWord,
        comboLine: comboLine,
        enemyForLevel: enemyForLevel,
        gameOverLine: gameOverLine
    };
});
