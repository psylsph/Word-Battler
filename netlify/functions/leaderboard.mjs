/*!
 * Word Battler leaderboard API (Netlify Function, v2 / web Request+Response).
 *   GET  /api/leaderboard   -> { scores: [ {name, score, level, date}, ...top 20 ] }
 *   POST /api/leaderboard   -> body { name, score, level } -> { ok, scores: [...top 20] }
 *
 * Scores are stored in a single Netlify Blob ("scores") as a JSON array.
 * The pure validation/merge rules live in ./_lib/leaderboardLogic.js and are
 * unit-tested in tests/leaderboard.test.js; this handler is exercised end-to-end
 * in tests/leaderboard-function.test.js via the _setStoreFactory() test seam.
 *
 * `.mjs` so it is unambiguously ESM for both Netlify and Node test imports.
 */
import { getStore as netlifyGetStore } from '@netlify/blobs';
import logic from './_lib/leaderboardLogic.js';

const STORE_NAME = 'word-battler';
const SCORES_KEY = 'scores';

// Test seam: inject an in-memory store factory. Defaults to the Netlify blob store.
let _storeFactory = null;
export function _setStoreFactory(fn) { _storeFactory = fn; }
function store() {
    if (_storeFactory) return _storeFactory();
    return netlifyGetStore(STORE_NAME);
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

async function handler(req) {
    const method = (req.method || 'GET').toUpperCase();
    const s = store();

    if (method === 'OPTIONS') {
        return new Response(null, { status: 204 });
    }

    if (method === 'GET') {
        const raw = await s.get(SCORES_KEY);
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

        const raw = await s.get(SCORES_KEY);
        const merged = logic.mergeLeaderboard(safeParse(raw), entry);
        await s.set(SCORES_KEY, JSON.stringify(merged));
        return json({ ok: true, scores: logic.topN(merged) });
    }

    return json({ error: 'Method not allowed' }, 405);
}

export default handler;
export { handler };
