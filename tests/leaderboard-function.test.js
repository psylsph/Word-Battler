const { test, describe, before } = require('node:test');
const assert = require('node:assert/strict');

/**
 * Integration tests for the Netlify Function HTTP handler. We import the real
 * .mjs handler and inject an in-memory blob store via _setStoreFactory(), so we
 * exercise the actual Request -> validation -> store -> Response wiring without
 * needing the Netlify runtime. Pure rules are covered in leaderboard.test.js.
 */

function makeMemoryStore(initial) {
    const data = {};
    if (Array.isArray(initial)) data.scores = JSON.stringify(initial);
    return {
        get: async (k) => (k in data ? data[k] : null),
        set: async (k, v) => { data[k] = String(v); },
        delete: async (k) => { delete data[k]; }
    };
}

let api;
before(async () => {
    api = await import('../netlify/functions/leaderboard.mjs');
});

function makeReq(method, body) {
    const opts = { method };
    if (body !== undefined) {
        opts.body = JSON.stringify(body);
        opts.headers = { 'content-type': 'application/json' };
    }
    return new Request('http://localhost/api/leaderboard', opts);
}

describe('leaderboard function', () => {
    test('GET on an empty store returns 200 + []', async () => {
        api._setStoreFactory(() => makeMemoryStore());
        const res = await api.default(makeReq('GET'));
        assert.equal(res.status, 200);
        assert.deepEqual((await res.json()).scores, []);
    });

    test('POST adds an entry and echoes the list', async () => {
        api._setStoreFactory(() => makeMemoryStore());
        const res = await api.default(makeReq('POST', { name: 'Ada', score: 100, level: 1 }));
        assert.equal(res.status, 200);
        const body = await res.json();
        assert.equal(body.ok, true);
        assert.equal(body.scores.length, 1);
        assert.equal(body.scores[0].name, 'ADA'); // uppercased
    });

    test('POST persists across requests on the same store', async () => {
        const store = makeMemoryStore();
        api._setStoreFactory(() => store);
        await api.default(makeReq('POST', { name: 'Ada', score: 100, level: 1 }));
        const body = await (await api.default(makeReq('GET'))).json();
        assert.equal(body.scores.length, 1);
        assert.equal(body.scores[0].name, 'ADA');
    });

    test('allows multiple entries per name (no dedup)', async () => {
        const store = makeMemoryStore();
        api._setStoreFactory(() => store);
        await api.default(makeReq('POST', { name: 'Stu', score: 50, level: 1 }));
        await api.default(makeReq('POST', { name: 'stu', score: 200, level: 3 }));
        await api.default(makeReq('POST', { name: 'STU', score: 30, level: 1 }));
        const body = await (await api.default(makeReq('GET'))).json();
        assert.equal(body.scores.length, 3); // all three kept
        assert.deepEqual(body.scores.map((s) => s.name), ['STU', 'STU', 'STU']);
        assert.deepEqual(body.scores.map((s) => s.score), [200, 50, 30]);
    });

    test('GET returns scores sorted by score descending', async () => {
        const store = makeMemoryStore();
        api._setStoreFactory(() => store);
        await api.default(makeReq('POST', { name: 'A', score: 10, level: 1 }));
        await api.default(makeReq('POST', { name: 'B', score: 99, level: 1 }));
        await api.default(makeReq('POST', { name: 'C', score: 50, level: 1 }));
        const body = await (await api.default(makeReq('GET'))).json();
        assert.deepEqual(body.scores.map((s) => s.name), ['B', 'C', 'A']);
    });

    test('POST rejects an invalid entry with 400', async () => {
        api._setStoreFactory(() => makeMemoryStore());
        const res = await api.default(makeReq('POST', { name: '', score: 10, level: 1 }));
        assert.equal(res.status, 400);
    });

    test('POST rejects a negative score with 400', async () => {
        api._setStoreFactory(() => makeMemoryStore());
        const res = await api.default(makeReq('POST', { name: 'X', score: -5, level: 1 }));
        assert.equal(res.status, 400);
    });

    test('POST handles malformed JSON body with 400', async () => {
        api._setStoreFactory(() => makeMemoryStore());
        const res = await api.default(new Request('http://localhost/api/leaderboard', {
            method: 'POST',
            body: 'not-json',
            headers: { 'content-type': 'application/json' }
        }));
        assert.equal(res.status, 400);
    });

    test('sanitizes names (strips HTML) before storing', async () => {
        const store = makeMemoryStore();
        api._setStoreFactory(() => store);
        await api.default(makeReq('POST', { name: '<b>Evil</b>', score: 10, level: 1 }));
        const body = await (await api.default(makeReq('GET'))).json();
        assert.equal(body.scores[0].name, 'BEVILB'); // sanitized + uppercased
    });

    test('unsupported method returns 405', async () => {
        api._setStoreFactory(() => makeMemoryStore());
        const res = await api.default(makeReq('DELETE'));
        assert.equal(res.status, 405);
    });

    test('OPTIONS returns 204 (CORS preflight)', async () => {
        api._setStoreFactory(() => makeMemoryStore());
        const res = await api.default(makeReq('OPTIONS'));
        assert.equal(res.status, 204);
    });

    test('response is marked no-store (never cached)', async () => {
        api._setStoreFactory(() => makeMemoryStore());
        const res = await api.default(makeReq('GET'));
        assert.match(res.headers.get('cache-control'), /no-store/);
        assert.match(res.headers.get('content-type'), /application\/json/);
    });
});
