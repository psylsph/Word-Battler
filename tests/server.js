/*!
 * Tiny zero-dependency static file server for local dev + Playwright.
 * Usage: node tests/server.js [port] [dir]
 *
 * Sets correct Content-Type for .js / .mjs / .json / .svg so module scripts,
 * the service worker and the manifest all load correctly.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = parseInt(process.env.PORT || process.argv[2] || '8080', 10);
const ROOT = path.resolve(process.argv[3] || path.join(__dirname, '..'));

const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.ico': 'image/x-icon',
    '.txt': 'text/plain; charset=utf-8',
    '.webmanifest': 'application/manifest+json'
};

const server = http.createServer((req, res) => {
    try {
        let urlPath = decodeURIComponent(req.url.split('?')[0]);
        if (urlPath === '/') urlPath = '/index.html';

        const filePath = path.join(ROOT, urlPath);

        // Prevent path traversal.
        if (!filePath.startsWith(ROOT)) {
            res.writeHead(403);
            res.end('Forbidden');
            return;
        }

        fs.stat(filePath, (err, stat) => {
            if (err || !stat.isFile()) {
                res.writeHead(404, { 'Content-Type': 'text/plain' });
                res.end('Not found');
                return;
            }
            const ext = path.extname(filePath).toLowerCase();
            const type = MIME[ext] || 'application/octet-stream';
            res.writeHead(200, {
                'Content-Type': type,
                'Cache-Control': 'no-cache'
            });
            fs.createReadStream(filePath).pipe(res);
        });
    } catch (e) {
        res.writeHead(500);
        res.end('Server error');
    }
});

server.listen(PORT, () => {
    // eslint-disable-next-line no-console
    console.log(`Word Battler dev server: http://localhost:${PORT}  (serving ${ROOT})`);
});

module.exports = server;
