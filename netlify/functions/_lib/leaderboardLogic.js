/*!
 * Leaderboard pure logic (shared by the Netlify Function and unit tests).
 * Lives under netlify/functions/_lib/ so Netlify does NOT expose it as an
 * endpoint (files/dirs starting with "_" are ignored), but it can be bundled
 * into the function and required directly by Node tests.
 *
 * UMD: works as a CommonJS module (Node tests) and as a default import from
 * the ESM function file.
 */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.LeaderboardLogic = factory();
    }
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    var MAX_NAME = 12;
    var MAX_ENTRIES = 100;
    var TOP_N = 20;
    var MAX_SCORE = 1e9;

    // Strip anything that isn't a letter, digit, space, or safe punctuation.
    // This also removes <, >, &, ", ' etc. to defeat HTML/script injection.
    function sanitizeName(raw) {
        if (typeof raw !== 'string') return null;
        var name = raw.trim()
            .replace(/[^\w \-.]/g, '')   // strip anything that isn't safe
            .replace(/\s+/g, ' ')          // collapse whitespace runs
            .trim()
            .slice(0, MAX_NAME)            // enforce length on the cleaned name
            .trim();
        return name.length >= 1 ? name : null;
    }

    function normalizeEntry(input) {
        if (!input || typeof input !== 'object') return null;
        var name = sanitizeName(input.name);
        if (!name) return null;
        var score = Math.floor(Number(input.score));
        if (!isFinite(score) || score < 0 || score > MAX_SCORE) return null;
        var level = Math.floor(Number(input.level));
        if (!isFinite(level) || level < 1) return null;
        return { name: name, score: score, level: level, date: input.date || Date.now() };
    }

    function isValidStored(e) {
        return !!e && typeof e.name === 'string' && typeof e.score === 'number' && isFinite(e.score);
    }

    function sortByScoreDesc(list) {
        return list.slice().sort(function (a, b) {
            return (b.score - a.score) || ((a.date || 0) - (b.date || 0));
        });
    }

    /**
     * Merge a new entry into the leaderboard.
     *  - keeps only the BEST score per (case-insensitive) name -> "high score per user"
     *  - sorts descending by score
     *  - caps at MAX_ENTRIES
     * Returns a NEW array; never mutates the input.
     */
    function mergeLeaderboard(existing, entry) {
        var normalized = normalizeEntry(entry);
        var list = (Array.isArray(existing) ? existing : []).filter(isValidStored);
        if (!normalized) return sortByScoreDesc(list).slice(0, MAX_ENTRIES);

        var idx = -1;
        for (var i = 0; i < list.length; i++) {
            if (list[i].name.toUpperCase() === normalized.name.toUpperCase()) { idx = i; break; }
        }
        if (idx >= 0) {
            if (normalized.score > list[idx].score) list[idx] = normalized;
            // else: keep the existing (better) entry
        } else {
            list.push(normalized);
        }
        return sortByScoreDesc(list).slice(0, MAX_ENTRIES);
    }

    function topN(list, n) {
        return sortByScoreDesc(list || []).slice(0, n == null ? TOP_N : n);
    }

    return {
        MAX_NAME: MAX_NAME,
        MAX_ENTRIES: MAX_ENTRIES,
        TOP_N: TOP_N,
        MAX_SCORE: MAX_SCORE,
        sanitizeName: sanitizeName,
        normalizeEntry: normalizeEntry,
        mergeLeaderboard: mergeLeaderboard,
        sortByScoreDesc: sortByScoreDesc,
        topN: topN
    };
});
