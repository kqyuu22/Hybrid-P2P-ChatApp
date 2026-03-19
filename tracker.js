const WebSocket = require('ws'); // npm install ws
const fs = require('fs');
const sqlite3 = require('sqlite3').verbose(); // npm install sqlite3
const path = require('path');
const dbPath = path.join(__dirname, 'tracker.db');

const TRACKER_PORT = 9000;
const TRACKER_HOST = '0.0.0.0';

// Check if the file exists and delete it before starting the DB connection
if (fs.existsSync(dbPath)) {
    try {
        fs.unlinkSync(dbPath);
    } catch (err) {
        console.error('[Database] Could not clear old data:', err.message);
    }
}

const db = new sqlite3.Database(path.join(__dirname, 'tracker.db'));


// Initialize Database
db.serialize(() => {
    db.run("CREATE TABLE IF NOT EXISTS channels (id INTEGER PRIMARY KEY, name TEXT UNIQUE)");
    db.run("INSERT OR IGNORE INTO channels (name) VALUES ('general')");
    db.run(`CREATE TABLE IF NOT EXISTS messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        channel TEXT,
        userName TEXT,
        message TEXT,
        timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
});

const wss = new WebSocket.Server({ port: TRACKER_PORT, host: TRACKER_HOST });
const peers = new Map(); // Keep in-memory for real-time routing

console.log(`[Tracker] WebSocket server started on port ${TRACKER_PORT}`);

wss.on('connection', (ws) => {
    console.log('[Tracker] New client connected to tracker.');
    ws.on('message', async (msg) => {
        const data = JSON.parse(msg.toString());

        switch (data.type) {
            case "register":
                console.log(`[Tracker] Registering user ${data.userName} at ${data.ip}`);
                // Peer registers, auto bring them to the "general" channel
                peers.set(data.userName, { ...data, ws });
                broadcastPeerList();
                // Send available channels to new user
                sendChannelList(ws);
                // Send history for default channel
                db.all("SELECT * FROM messages WHERE channel = 'general' ORDER BY timestamp ASC LIMIT 50", 
                    (err, rows) => {
                    ws.send(JSON.stringify({ type: "history", channel: 'general', history: rows }));
                });
                break;

            case "message":
                console.log(`[Tracker] Received message from ${data.userName} for channel ${data.channel}: ${data.message}`);
                db.run("INSERT INTO messages (channel, userName, message) VALUES (?, ?, ?)", 
                    [data.channel || 'general', data.userName, data.message]);
                break;

            case "createChannel":
                console.log(`[Tracker] Creating channel ${data.channelName} requested by ${data.userName}`);
                db.run("INSERT OR IGNORE INTO channels (name) VALUES (?)", [data.channelName], (err) => {
                    if (!err) broadcastChannelList();
                });
                break;

            case "joinChannel":
                console.log(`[Tracker] ${data.userName} requested to join channel ${data.channelName}`);
                // Fetch history for specific channel
                db.all("SELECT * FROM messages WHERE channel = ? ORDER BY timestamp ASC LIMIT 50", 
                    [data.channelName], (err, rows) => {
                    ws.send(JSON.stringify({ type: "history", channel: data.channelName, history: rows }));
                });
                break;
        }
    });

    ws.on('close', () => {
        console.log('[Tracker] Client disconnected from tracker.');
        for (const [name, info] of peers.entries()) {
            if (info.ws === ws) { peers.delete(name); break; }
        }
        broadcastPeerList();
    });
});

function broadcastPeerList() {
    console.log('[Tracker] Broadcasting peer list to all clients.');
    console.log(`[Tracker] Current peers:`, Array.from(peers.keys()));
    const list = Array.from(peers.values()).map(p => ({ userName: p.userName, tcpPort: p.tcpPort, ip: p.ip, wsPort: p.wsPort }));
    wss.clients.forEach(c => c.readyState === WebSocket.OPEN && c.send(JSON.stringify({ type: "peerList", peers: list })));
}


function fetchChannelData(callback) {
    db.all("SELECT c.name, COUNT(m.id) as count FROM channels c LEFT JOIN messages m ON c.name = m.channel GROUP BY c.name", (err, rows) => {
        const channels = [];
        const counts = {};
        if (rows) {
            rows.forEach(r => {
                channels.push(r.name);
                counts[r.name] = r.count; // Total messages in this channel
            });
        }
        callback(channels, counts);
    });
}

function sendChannelList(ws) {
    fetchChannelData((channels, counts) => {
        ws.send(JSON.stringify({ type: "channelList", channels, counts }));
    });
}

function broadcastChannelList() {
    fetchChannelData((channels, counts) => {
        const msg = JSON.stringify({ type: "channelList", channels, counts });
        wss.clients.forEach(c => c.readyState === WebSocket.OPEN && c.send(msg));
    });
}