const http = require('http');
const fs = require('fs');
const path = require('path');

const UI_PORT = 3000;
const UI_HOST = '127.0.0.1';

http.createServer((req, res) => {
    // Ignore query parameters when finding the file path
    let filePath = './public' + req.url.split('?')[0]; 
    if (filePath === './public/') filePath = './public/index.html';

    const extname = path.extname(filePath);

    let contentType = 'text/html';
    if (extname === '.js') contentType = 'text/javascript';
    if (extname === '.css') contentType = 'text/css';
    if (extname === '.json') contentType = 'application/json';

    fs.readFile(filePath, (err, content) => {
        if (err) {
            res.writeHead(500);
            res.end('Error loading file');
        } else {
            res.writeHead(200, { 'Content-Type': contentType });
            res.end(content, 'utf-8');
        }
    });
}).listen(UI_PORT, UI_HOST, () => {
    console.log(`[UI Server] Running at http://${UI_HOST}:${UI_PORT}`);
    console.log(`[UI Server] You can now launch your P2P nodes using 'node peer.js'`);
});