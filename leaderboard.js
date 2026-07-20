/*!
 * Leaderboard API client (browser). Talks to the Netlify Function at /api/leaderboard.
 * Fails gracefully when offline or running on the plain static dev server
 * (where there is no function runtime) — the game stays fully playable.
 */
(function () {
    'use strict';

    var API = '/api/leaderboard';
    var MAX_NAME = 12;

    function sanitizeName(raw) {
        if (typeof raw !== 'string') return '';
        var name = raw.trim()
            .replace(/[^\w \-.]/g, '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, MAX_NAME)
            .trim();
        return name;
    }

    function isValidName(raw) {
        return sanitizeName(raw).length >= 1;
    }

    async function fetchTop() {
        var res = await fetch(API, { method: 'GET', cache: 'no-store' });
        if (!res.ok) throw new Error('Leaderboard HTTP ' + res.status);
        var data = await res.json();
        return Array.isArray(data.scores) ? data.scores : [];
    }

    async function submit(name, score, level) {
        var res = await fetch(API, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ name: sanitizeName(name), score: score, level: level })
        });
        if (!res.ok) throw new Error('Leaderboard HTTP ' + res.status);
        return res.json();
    }

    window.Leaderboard = {
        API: API,
        MAX_NAME: MAX_NAME,
        sanitizeName: sanitizeName,
        isValidName: isValidName,
        fetchTop: fetchTop,
        submit: submit
    };
})();
