const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

const LB = require('../netlify/functions/_lib/leaderboardLogic.js');

describe('sanitizeName', () => {
    test('trims surrounding whitespace', () => {
        assert.equal(LB.sanitizeName('  Stu  '), 'Stu');
    });

    test('enforces the max length', () => {
        assert.equal(LB.sanitizeName('ABCDEFGHIJKLMNOPQRSTUVWXYZ').length, LB.MAX_NAME);
    });

    test('strips HTML / script characters to prevent injection', () => {
        const dangerous = ['<script>x</script>', '<img src=x onerror=alert(1)>', 'A&B"C', 'a<b>c'];
        for (const bad of dangerous) {
            const clean = LB.sanitizeName(bad);
            assert.ok(clean !== null, 'should not be null for: ' + bad);
            assert.ok(!/[<>"'&/()=]/.test(clean), 'dangerous chars remain: ' + clean);
        }
    });

    test('collapses internal whitespace runs', () => {
        assert.equal(LB.sanitizeName('Ada    Lovelace'), 'Ada Lovelace');
    });

    test('allows letters, digits, spaces, hyphens, periods', () => {
        assert.equal(LB.sanitizeName('Jean-Luc'), 'Jean-Luc');
        assert.equal(LB.sanitizeName('Mary J.'), 'Mary J.');
        assert.equal(LB.sanitizeName('Player 1'), 'Player 1');
    });

    test('returns null for empty / non-string', () => {
        assert.equal(LB.sanitizeName(''), null);
        assert.equal(LB.sanitizeName('   '), null);
        assert.equal(LB.sanitizeName('!!!'), null); // all stripped -> empty
        assert.equal(LB.sanitizeName(null), null);
        assert.equal(LB.sanitizeName(42), null);
    });
});

describe('normalizeEntry', () => {
    test('accepts and normalises a valid entry', () => {
        const e = LB.normalizeEntry({ name: '  stu ', score: '150', level: '3' });
        assert.deepEqual({ name: e.name, score: e.score, level: e.level },
            { name: 'STU', score: 150, level: 3 });
        assert.equal(typeof e.date, 'number');
    });

    test('rejects invalid name', () => {
        assert.equal(LB.normalizeEntry({ name: '', score: 10, level: 1 }), null);
        assert.equal(LB.normalizeEntry({ name: '!!!', score: 10, level: 1 }), null);
    });

    test('rejects bad scores', () => {
        assert.equal(LB.normalizeEntry({ name: 'A', score: -1, level: 1 }), null);
        assert.equal(LB.normalizeEntry({ name: 'A', score: 'abc', level: 1 }), null);
        assert.equal(LB.normalizeEntry({ name: 'A', score: 1e12, level: 1 }), null); // over cap
    });

    test('rejects bad levels', () => {
        assert.equal(LB.normalizeEntry({ name: 'A', score: 10, level: 0 }), null);
        assert.equal(LB.normalizeEntry({ name: 'A', score: 10, level: -2 }), null);
    });

    test('rejects non-object input', () => {
        assert.equal(LB.normalizeEntry(null), null);
        assert.equal(LB.normalizeEntry(undefined), null);
        assert.equal(LB.normalizeEntry('hello'), null);
        assert.equal(LB.normalizeEntry(42), null);
    });
});

describe('mergeLeaderboard', () => {
    test('inserts the first entry', () => {
        const out = LB.mergeLeaderboard([], { name: 'Ada', score: 100, level: 1 });
        assert.equal(out.length, 1);
        assert.equal(out[0].name, 'ADA'); // uppercased
    });

    test('sorts descending by score', () => {
        let list = [];
        list = LB.mergeLeaderboard(list, { name: 'A', score: 50, level: 1 });
        list = LB.mergeLeaderboard(list, { name: 'B', score: 200, level: 2 });
        list = LB.mergeLeaderboard(list, { name: 'C', score: 100, level: 1 });
        assert.deepEqual(list.map((e) => e.name), ['B', 'C', 'A']);
    });

    test('allows multiple entries per name (arcade-style, no dedup)', () => {
        let list = LB.mergeLeaderboard([], { name: 'Stu', score: 100, level: 1 });
        list = LB.mergeLeaderboard(list, { name: 'stu', score: 50, level: 1 });
        list = LB.mergeLeaderboard(list, { name: 'STU', score: 300, level: 3 });
        assert.equal(list.length, 3); // all three kept
        assert.deepEqual(list.map((e) => e.score), [300, 100, 50]); // sorted desc
        assert.deepEqual(list.map((e) => e.name), ['STU', 'STU', 'STU']); // uppercased
    });

    test('caps the list at MAX_ENTRIES', () => {
        let list = [];
        for (let i = 0; i < LB.MAX_ENTRIES + 20; i++) {
            list = LB.mergeLeaderboard(list, { name: 'p' + i, score: i, level: 1 });
        }
        assert.equal(list.length, LB.MAX_ENTRIES);
        // the lowest scores should have been dropped (kept the top MAX_ENTRIES)
        assert.ok(list.every((e) => e.score >= 20));
    });

    test('does not mutate the input array', () => {
        const existing = [{ name: 'A', score: 10, level: 1, date: 1 }];
        const snapshot = JSON.stringify(existing);
        LB.mergeLeaderboard(existing, { name: 'B', score: 99, level: 1 });
        assert.equal(JSON.stringify(existing), snapshot); // unchanged
    });

    test('ignores an invalid entry but still returns a sanitised list', () => {
        const out = LB.mergeLeaderboard(
            [{ name: 'A', score: 10, level: 1, date: 1 }],
            { name: '', score: 999, level: 1 } // invalid
        );
        assert.equal(out.length, 1);
        assert.equal(out[0].name, 'A');
    });

    test('drops corrupted stored entries', () => {
        const messy = [{ name: 'A', score: 10, level: 1, date: 1 }, { who: 'knows' }, null];
        const out = LB.mergeLeaderboard(messy, { name: 'B', score: 5, level: 1 });
        assert.equal(out.length, 2); // only A and B survive
    });
});

describe('topN', () => {
    test('returns up to TOP_N sorted', () => {
        const list = [];
        for (let i = 0; i < LB.TOP_N + 5; i++) list.push({ name: 'n' + i, score: i, level: 1 });
        const out = LB.topN(list);
        assert.equal(out.length, LB.TOP_N);
        assert.equal(out[0].score, LB.TOP_N + 4); // highest first
    });

    test('handles null/empty input', () => {
        assert.deepEqual(LB.topN(null), []);
        assert.deepEqual(LB.topN([]), []);
    });

    test('honours a custom n', () => {
        const list = [{ name: 'a', score: 1 }, { name: 'b', score: 2 }, { name: 'c', score: 3 }];
        assert.equal(LB.topN(list, 2).length, 2);
    });
});

describe('constants', () => {
    test('are sensible', () => {
        assert.ok(LB.MAX_NAME >= 3 && LB.MAX_NAME <= 20);
        assert.ok(LB.MAX_ENTRIES >= LB.TOP_N);
        assert.ok(LB.TOP_N >= 5);
        assert.ok(LB.MAX_SCORE > 1e6);
    });
});
