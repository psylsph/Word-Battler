const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

const L = require('../gameLogic.js');

// ---- Constants sanity ------------------------------------------------------
describe('configuration constants', () => {
    test('grid is 4x4', () => {
        assert.equal(L.GRID_SIZE, 4);
        assert.equal(L.TOTAL_TILES, 16);
    });

    test('min word length is 3', () => {
        assert.equal(L.MIN_WORD_LENGTH, 3);
    });

    test('letter distribution only contains A-Z', () => {
        assert.match(L.LETTER_DISTRIBUTION, /^[A-Z]+$/);
        // common letters should be more frequent than rare ones
        assert.ok(L.LETTER_DISTRIBUTION.indexOf('E') < L.LETTER_DISTRIBUTION.indexOf('Z'));
    });

    test('crit and combo tuning are sensible', () => {
        assert.ok(L.CRIT_CHANCE > 0 && L.CRIT_CHANCE < 1);
        assert.equal(L.CRIT_MULTIPLIER, 2);
        assert.ok(L.MAX_COMBO >= 1);
        assert.ok(L.COMBO_STEP > 0);
    });
});

// ---- Seeded RNG ------------------------------------------------------------
describe('makeRng (deterministic)', () => {
    test('same seed produces identical sequences', () => {
        const a = L.makeRng(42);
        const b = L.makeRng(42);
        const seqA = [a(), a(), a()];
        const seqB = [b(), b(), b()];
        assert.deepEqual(seqA, seqB);
    });

    test('values are in [0, 1)', () => {
        const rng = L.makeRng(7);
        for (let i = 0; i < 1000; i++) {
            const v = rng();
            assert.ok(v >= 0 && v < 1, 'value out of range: ' + v);
        }
    });

    test('different seeds usually differ', () => {
        assert.notDeepEqual([L.makeRng(1)(), L.makeRng(1)()], [L.makeRng(999)(), L.makeRng(999)()]);
    });
});

// ---- Letters & grid --------------------------------------------------------
describe('getRandomLetter', () => {
    test('returns a single uppercase letter from the distribution', () => {
        const rng = L.makeRng(3);
        for (let i = 0; i < 200; i++) {
            const ch = L.getRandomLetter(rng);
            assert.equal(ch.length, 1);
            assert.ok(L.LETTER_DISTRIBUTION.includes(ch));
        }
    });

    test('respects a custom distribution', () => {
        const rng = L.makeRng(5);
        for (let i = 0; i < 100; i++) {
            const ch = L.getRandomLetter(rng, 'XYZ');
            assert.ok('XYZ'.includes(ch));
        }
        // deterministic index from the rng value
        assert.equal(L.getRandomLetter(() => 0.0, 'AB'), 'A'); // floor(0 * 2) = 0 -> A
        assert.equal(L.getRandomLetter(() => 0.9, 'AB'), 'B'); // floor(0.9 * 2) = 1 -> B
    });
});

describe('isVowel', () => {
    test('identifies vowels and consonants', () => {
        'AEIOU'.split('').forEach((v) => assert.equal(L.isVowel(v), true));
        'BCDFG'.split('').forEach((c) => assert.equal(L.isVowel(c), false));
    });
});

describe('generateGrid', () => {
    test('produces a 16-cell grid', () => {
        const grid = L.generateGrid(L.makeRng(1));
        assert.equal(grid.length, L.TOTAL_TILES);
    });

    test('every cell is an uppercase letter', () => {
        const grid = L.generateGrid(L.makeRng(2));
        grid.forEach((ch) => {
            assert.equal(typeof ch, 'string');
            assert.equal(ch.length, 1);
            assert.match(ch, /^[A-Z]$/);
        });
    });

    test('always meets the minimum vowel guarantee', () => {
        const rng = L.makeRng(123);
        for (let i = 0; i < 200; i++) {
            const grid = L.generateGrid(rng);
            const vowels = grid.filter((c) => L.isVowel(c)).length;
            assert.ok(vowels >= L.MIN_VOWELS_PER_BOARD,
                `only ${vowels} vowels: ${grid.join('')}`);
        }
    });

    test('honours a custom min-vowel target', () => {
        const grid = L.generateGrid(L.makeRng(9), { minVowels: 10 });
        const vowels = grid.filter((c) => L.isVowel(c)).length;
        assert.ok(vowels >= 10);
    });

    test('honours a custom size', () => {
        const grid = L.generateGrid(L.makeRng(9), { size: 25 });
        assert.equal(grid.length, 25);
    });

    test('is deterministic for a given seed', () => {
        assert.deepEqual(L.generateGrid(L.makeRng(55)), L.generateGrid(L.makeRng(55)));
    });
});

// ---- Adjacency -------------------------------------------------------------
describe('isAdjacent (8-directional)', () => {
    test('orthogonal neighbours', () => {
        assert.equal(L.isAdjacent(0, 1), true);   // right
        assert.equal(L.isAdjacent(0, 4), true);   // down
        assert.equal(L.isAdjacent(5, 6), true);   // right
        assert.equal(L.isAdjacent(5, 9), true);   // down
    });

    test('diagonal neighbours', () => {
        assert.equal(L.isAdjacent(0, 5), true);   // down-right
        assert.equal(L.isAdjacent(6, 1), true);   // up-right? (6 -> 1) yes diagonal
        assert.equal(L.isAdjacent(10, 5), true);  // up-left
    });

    test('a tile is not adjacent to itself', () => {
        for (let i = 0; i < 16; i++) assert.equal(L.isAdjacent(i, i), false);
    });

    test('no wrapping across row/column edges', () => {
        // idx 3 (top-right) and idx 4 (second row, leftmost) are NOT adjacent
        assert.equal(L.isAdjacent(3, 4), false);
        // idx 7 and idx 8
        assert.equal(L.isAdjacent(7, 8), false);
        // far apart
        assert.equal(L.isAdjacent(0, 15), false);
        assert.equal(L.isAdjacent(0, 10), false);
    });

    test('respects a custom grid size', () => {
        // 5-wide grid: 0 and 1 adjacent; 4 and 5 NOT adjacent
        assert.equal(L.isAdjacent(0, 1, 5), true);
        assert.equal(L.isAdjacent(4, 5, 5), false);
        // 0 and 6 diagonal in a 5-grid
        assert.equal(L.isAdjacent(0, 6, 5), true);
    });
});

// ---- getWord ---------------------------------------------------------------
describe('getWord', () => {
    test('joins selected letters in order', () => {
        const grid = 'ABCDEFGHIJKLMNOP'.split('');
        assert.equal(L.getWord([0, 1, 2], grid), 'ABC');
        assert.equal(L.getWord([5, 10, 0], grid), 'FKA');
    });

    test('empty selection yields empty string', () => {
        assert.equal(L.getWord([], 'ABCDEF'.split('')), '');
    });
});

// ---- Word validation -------------------------------------------------------
describe('createWordValidator', () => {
    const isValid = L.createWordValidator(['CAT', 'DOG', 'BIRD']);

    test('accepts known words at or above min length', () => {
        assert.equal(isValid('CAT'), true);
        assert.equal(isValid('DOG'), true);
        assert.equal(isValid('BIRD'), true);
    });

    test('rejects words shorter than min length', () => {
        assert.equal(isValid('HI'), false);
        assert.equal(isValid(''), false);
        assert.equal(isValid('A'), false);
    });

    test('rejects unknown words', () => {
        assert.equal(isValid('ZZZ'), false);
        assert.equal(isValid('ELEPHANT'), false);
    });

    test('is case-insensitive', () => {
        assert.equal(isValid('cat'), true);
        assert.equal(isValid('Dog'), true);
        assert.equal(isValid('BiRd'), true);
    });

    test('accepts a Set as the dictionary', () => {
        const v = L.createWordValidator(new Set(['HELLO', 'WORLD']));
        assert.equal(v('HELLO'), true);
        assert.equal(v('hello'), true);
        assert.equal(v('NOPE'), false);
    });

    test('normalises lower-case dictionary entries to upper-case', () => {
        const v = L.createWordValidator(['apple', 'Pie']);
        assert.equal(v('APPLE'), true);
        assert.equal(v('pie'), true);
    });

    test('throws when no dictionary is provided', () => {
        assert.throws(() => L.createWordValidator(), /dictionary/);
        assert.throws(() => L.createWordValidator(null), /dictionary/);
    });

    test('non-string input is rejected', () => {
        const v = L.createWordValidator(['CAT']);
        assert.equal(v(undefined), false);
        assert.equal(v(42), false);
        assert.equal(v(null), false);
    });
});

// ---- Damage model ----------------------------------------------------------
describe('baseDamageForWord', () => {
    test('scales with length and rewards long words', () => {
        assert.equal(L.baseDamageForWord('CAT'), 30);     // 3*10
        assert.equal(L.baseDamageForWord('DOGS'), 40);    // 4*10
        assert.equal(L.baseDamageForWord('TIGER'), 60);   // 5*10 + 10
        assert.equal(L.baseDamageForWord('DRAGON'), 90);  // 6*10 + 10 + 20
        assert.equal(L.baseDamageForWord('PENGUIN'), 140);// 7*10 + 10 + 20 + 40
    });
});

describe('comboMultiplier', () => {
    test('no combo is 1x', () => {
        assert.equal(L.comboMultiplier(0), 1);
        assert.equal(L.comboMultiplier(-3), 1);
    });

    test('grows by COMBO_STEP per combo step', () => {
        assert.equal(L.comboMultiplier(1), 1 + L.COMBO_STEP);
        assert.equal(L.comboMultiplier(2), 1 + 2 * L.COMBO_STEP);
    });

    test('caps at MAX_COMBO', () => {
        const cap = 1 + L.MAX_COMBO * L.COMBO_STEP;
        assert.equal(L.comboMultiplier(L.MAX_COMBO), cap);
        assert.equal(L.comboMultiplier(L.MAX_COMBO + 50), cap);
    });
});

describe('rollCritical', () => {
    test('returns false when rng is always below threshold', () => {
        assert.equal(L.rollCritical(() => 0.99), false);
    });

    test('returns true when rng is below the chance', () => {
        assert.equal(L.rollCritical(() => 0.0), true);
    });

    test('statistically hovers near CRIT_CHANCE', () => {
        let crits = 0;
        const N = 20000;
        for (let i = 0; i < N; i++) if (L.rollCritical()) crits++;
        const rate = crits / N;
        assert.ok(rate > L.CRIT_CHANCE - 0.03 && rate < L.CRIT_CHANCE + 0.03,
            'crit rate ' + rate + ' far from ' + L.CRIT_CHANCE);
    });
});

describe('calculateDamage', () => {
    test('base damage with no combo/level/crit', () => {
        const r = L.calculateDamage('CAT', { crit: false });
        assert.equal(r.damage, 30);
        assert.equal(r.crit, false);
    });

    test('crit doubles damage', () => {
        const r = L.calculateDamage('CAT', { crit: true });
        assert.equal(r.damage, 60);
        assert.equal(r.crit, true);
    });

    test('combo multiplies damage', () => {
        const base = L.calculateDamage('TIGER', { combo: 0, crit: false }).damage; // 60
        const combo = L.calculateDamage('TIGER', { combo: 2, crit: false }).damage;
        assert.equal(combo, Math.floor(base * L.comboMultiplier(2)));
    });

    test('level adds 10% per level beyond 1', () => {
        const l1 = L.calculateDamage('CAT', { level: 1, crit: false }).damage;
        const l3 = L.calculateDamage('CAT', { level: 3, crit: false }).damage;
        assert.equal(l3, Math.floor(l1 * 1.2));
    });

    test('forced crit via rng threshold below CRIT_CHANCE', () => {
        const r = L.calculateDamage('CAT', { rng: () => 0.0 });
        assert.equal(r.crit, true);
        assert.equal(r.damage, 60);
    });

    test('forced non-crit via rng threshold above CRIT_CHANCE', () => {
        const r = L.calculateDamage('CAT', { rng: () => 0.99 });
        assert.equal(r.crit, false);
    });

    test('damage is always at least 1', () => {
        const r = L.calculateDamage('', { crit: false });
        assert.ok(r.damage >= 1);
    });

    test('crit overrides rng when explicitly passed', () => {
        // rng says crit, but explicit crit:false wins
        const r = L.calculateDamage('CAT', { crit: false, rng: () => 0.0 });
        assert.equal(r.crit, false);
    });
});

// ---- Enemy scaling ---------------------------------------------------------
describe('enemyMaxHpForLevel', () => {
    test('level 1 is the base', () => {
        assert.equal(L.enemyMaxHpForLevel(1), L.ENEMY_BASE_HP);
    });

    test('grows by the growth factor each level (floored)', () => {
        assert.equal(L.enemyMaxHpForLevel(2), Math.floor(L.ENEMY_BASE_HP * 1.2)); // 60
        assert.equal(L.enemyMaxHpForLevel(3), Math.floor(L.ENEMY_BASE_HP * 1.2 * 1.2)); // 72
    });

    test('is monotonically non-decreasing', () => {
        let prev = 0;
        for (let lvl = 1; lvl <= 20; lvl++) {
            const hp = L.enemyMaxHpForLevel(lvl);
            assert.ok(hp >= prev, `hp dropped at level ${lvl}`);
            prev = hp;
        }
    });

    test('accepts a custom base', () => {
        assert.equal(L.enemyMaxHpForLevel(1, 100), 100);
    });
});

describe('enemyAttackDamage', () => {
    test('respects the level term', () => {
        // rng = 0 -> floor(5 + level*2 + 0)
        assert.equal(L.enemyAttackDamage(1, () => 0), 7);
        assert.equal(L.enemyAttackDamage(5, () => 0), 15);
    });

    test('rng term adds 0..4 (floored)', () => {
        // rng ~ 1 -> floor(... + 1*5) but 1 is exclusive max; use 0.999 -> floor(4.995)=4
        assert.equal(L.enemyAttackDamage(1, () => 0.999), 7 + 4);
    });

    test('damage stays in expected range across many rolls', () => {
        const rng = L.makeRng(5);
        for (let i = 0; i < 1000; i++) {
            const lvl = (i % 10) + 1;
            const d = L.enemyAttackDamage(lvl, rng);
            assert.ok(d >= 5 + lvl * 2 && d <= 5 + lvl * 2 + 4);
        }
    });
});

// ---- Player progression ----------------------------------------------------
describe('playerMaxHpForLevel', () => {
    test('level 1 is the base', () => {
        assert.equal(L.playerMaxHpForLevel(1), L.PLAYER_BASE_HP);
    });

    test('grows linearly with level', () => {
        assert.equal(L.playerMaxHpForLevel(2), L.PLAYER_BASE_HP + 15);
        assert.equal(L.playerMaxHpForLevel(5), L.PLAYER_BASE_HP + 60);
    });
});

describe('healOnVictory', () => {
    test('level 1 heals 20', () => {
        assert.equal(L.healOnVictory(1), 20);
    });

    test('heal grows with level', () => {
        assert.equal(L.healOnVictory(3), 30);
        assert.ok(L.healOnVictory(5) > L.healOnVictory(2));
    });
});

describe('clampHp', () => {
    test('clamps below zero', () => {
        assert.equal(L.clampHp(-10, 100), 0);
    });

    test('clamps above max', () => {
        assert.equal(L.clampHp(150, 100), 100);
    });

    test('passes through in-range values', () => {
        assert.equal(L.clampHp(50, 100), 50);
    });

    test('handles exact bounds', () => {
        assert.equal(L.clampHp(0, 100), 0);
        assert.equal(L.clampHp(100, 100), 100);
    });
});

// ---- Fun flavour -----------------------------------------------------------
describe('encouragementForWord', () => {
    test('crit always returns a crit line', () => {
        for (let i = 0; i < 20; i++) {
            const msg = L.encouragementForWord('CAT', true, L.makeRng(i));
            assert.match(msg, /CRIT|BOOM|KABOOM/i);
        }
    });

    test('longer words give more excited (non-small) lines', () => {
        const msg = L.encouragementForWord('PENGUINS', false, () => 0);
        assert.ok(msg.length > 0);
    });

    test('deterministic with a seeded rng', () => {
        const a = L.encouragementForWord('CAT', false, L.makeRng(1));
        const b = L.encouragementForWord('CAT', false, L.makeRng(1));
        assert.equal(a, b);
    });
});

describe('comboLine', () => {
    test('mentions the combo count when X placeholder present', () => {
        const line = L.comboLine(3, () => 0);
        // one of the templates has 'X' replaced by 'x3'
        assert.ok(line.includes('x3') || line.includes('COMBO') || line.includes('FIRE'));
    });
});

describe('enemyForLevel', () => {
    test('returns a valid enemy object', () => {
        const e = L.enemyForLevel(1);
        assert.ok(typeof e.name === 'string' && e.name.length > 0);
        assert.ok(typeof e.emoji === 'string' && e.emoji.length > 0);
        assert.match(e.color, /^#/);
    });

    test('cycles through the roster', () => {
        const first = L.enemyForLevel(1);
        const again = L.enemyForLevel(1 + L.ENEMIES.length);
        assert.equal(first.name, again.name);
    });

    test('every enemy in the roster is well-formed', () => {
        L.ENEMIES.forEach((e) => {
            assert.ok(e.name && e.emoji && e.color, 'malformed enemy: ' + JSON.stringify(e));
        });
    });
});

describe('gameOverLine', () => {
    test('returns a non-empty string', () => {
        assert.ok(L.gameOverLine().length > 0);
    });
});

// ---- Integration-style -----------------------------------------------------
describe('a full level-1 kill scenario', () => {
    test('two average words can defeat the first enemy', () => {
        const enemyHp = L.enemyMaxHpForLevel(1); // 50
        let hp = enemyHp;
        let combo = 0;
        // word 1: CAT (no combo, no crit) = 30
        const r1 = L.calculateDamage('CAT', { combo: combo, level: 1, crit: false });
        hp -= r1.damage; combo += 1;
        // word 2: DOGS (combo 1, no crit)
        const r2 = L.calculateDamage('DOGS', { combo: combo, level: 1, crit: false });
        hp -= r2.damage; combo += 1;
        assert.ok(hp <= 0, 'enemy should be dead, got ' + hp);
    });

    test('player stays alive after a few early-game hits', () => {
        let playerHp = L.playerMaxHpForLevel(1);
        const rng = L.makeRng(11);
        for (let turn = 0; turn < 5; turn++) {
            playerHp = L.clampHp(playerHp - L.enemyAttackDamage(1, rng), L.playerMaxHpForLevel(1));
        }
        assert.ok(playerHp > 0, 'player should survive 5 hits at level 1, got ' + playerHp);
    });
});
