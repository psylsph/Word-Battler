/*!
 * Word Battler leaderboard API — Netlify Function (Functions 2.0).
 *
 *   GET  /api/leaderboard   -> { scores: [ {name, score, level, date}, ...top 20 ] }
 *   POST /api/leaderboard   -> body { name, score, level } -> { ok, scores: [...] }
 *
 * IMPORTANT: This must be a genuine Functions 2.0 handler (a single DEFAULT
 * export using web Request/Response). If a NAMED `handler` export is also
 * present, Netlify treats the function as v1 / Lambda-compatibility mode, which
 * does NOT auto-inject the Netlify Blobs credentials -> MissingBlobsEnvironmentError.
 * In v2 the runtime injects NETLIFY_BLOBS_CONTEXT so plain getStore() works.
 *
 * Scores are stored in one Netlify Blob ("scores") as a JSON array. The pure
 * validation/merge rules live in ./_lib/leaderboardLogic.js (unit-tested); this
 * handler is exercised end-to-end in tests/leaderboard-function.test.js via the
 * _setStoreFactory() test seam.
 */
import { getStore as netlifyGetStore } from '@netlify/blobs';
import logic from './_lib/leaderboardLogic.js';

const STORE_NAME = 'word-battler';
const SCORES_KEY = 'scores';

// Test seam: inject an in-memory store factory. Defaults to the Netlify blob store.
let _storeFactory = null;
export function _setStoreFactory(fn) { _storeFactory = fn; }

function store(opts) {
    if (_storeFactory) return _storeFactory();
    return netlifyGetStore(STORE_NAME, opts);
}

// Strong-consistency read so a GET right after a POST reflects the write.
// (Netlify Blobs defaults to 'eventual', which can serve a stale replica for a
// few seconds after a write — so a freshly submitted score could be missing.)
// Falls back to eventual if the runtime has no uncachedEdgeURL (strong throws).
async function readKey(key) {
    try {
        return await store({ consistency: 'strong' }).get(key);
    } catch (e) {
        return await store().get(key);
    }
}

function json(data, status = 200) {
    return new Response(JSON.stringify(data), {
        status,
        headers: {
            'content-type': 'application/json; charset=utf-8',
            'cache-control': 'no-store'
        }
    });
}

function safeParse(raw) {
    try {
        const v = JSON.parse(raw);
        return Array.isArray(v) ? v : [];
    } catch {
        return [];
    }
}

export default async function handler(req) {
    const method = (req.method || 'GET').toUpperCase();

    if (method === 'OPTIONS') {
        return new Response(null, { status: 204 });
    }

    if (method === 'GET') {
        const raw = await readKey(SCORES_KEY);
        return json({ scores: logic.topN(safeParse(raw)) });
    }

    if (method === 'POST') {
        let body;
        try {
            body = await req.json();
        } catch {
            return json({ error: 'Invalid JSON body' }, 400);
        }
        const entry = logic.normalizeEntry(body);
        if (!entry) return json({ error: 'Invalid score entry' }, 400);

        const raw = await readKey(SCORES_KEY);
        const merged = logic.mergeLeaderboard(safeParse(raw), entry);
        await store().set(SCORES_KEY, JSON.stringify(merged));
        return json({ ok: true, scores: logic.topN(merged) });
    }

    return json({ error: 'Method not allowed' }, 405);
}
