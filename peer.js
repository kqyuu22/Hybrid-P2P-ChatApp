const WebSocket = require('ws');
const net = require('net');
const { exec } = require('child_process');
const config = require('./config'); // Remember to configure your IPs and ports in this file

const MY_IP_ADDRESS = config.MY_IP;
const TRACKER_URL = `ws://${config.TRACKER_IP}:${config.TRACKER_PORT}`;
const UI_SERVER_URL = `http://${config.UI_SERVER_IP}:${config.UI_PORT}`;

// Ports will be auto-assigned if USE_DYNAMIC_PORTS is true, otherwise they will use the fixed ports specified in config
let TCP_PORT = config.PEER_CONFIG.USE_DYNAMIC_PORTS ? 0 : config.PEER_CONFIG.FIXED_TCP_PORT;
let WS_PORT = config.PEER_CONFIG.USE_DYNAMIC_PORTS ? 0 : config.PEER_CONFIG.FIXED_WS_PORT;

const browserClients = [];
const tcpPeers = [];
let myChatName = null;
let trackerWs = null;

// TCP Server for incoming peer connections
const tcpServer = net.createServer((socket) => {
    // Create TCP server to listen for incoming peer connections
    // This means for incoming connections a.k.a receiving messages
    socket.on('data', (data) => {
        console.log(`[TCP Server] Received message from peer ${socket.remoteAddress}:${socket.remotePort}:`, data.toString().trim());
        const rawMessage = data.toString().trim();
        try {
            const parsed = JSON.parse(rawMessage);
            broadcastToBrowsers("receive", parsed.message, parsed.userName, `${socket.remoteAddress}:${parsed.senderPort}`, parsed.channel || "general");
        } catch (err) {
            // If message is not JSON, still broadcast it but mark as unknown format and send it in general channel
            broadcastToBrowsers("receive", rawMessage, "Unknown", `${socket.remoteAddress}:${socket.remotePort}`, "general");
        }
    });

    socket.on('close', () => {
        console.log(`[TCP Server] Connection closed with peer ${socket.remoteAddress}:${socket.remotePort}`);
        const idx = tcpPeers.indexOf(socket);
        if (idx >= 0) tcpPeers.splice(idx, 1);
    });

    socket.on('error', (err) => {
        console.error(`[TCP Server] Socket error: ${err.message}`);
    });
});

tcpServer.listen(TCP_PORT, '0.0.0.0', () => {
    TCP_PORT = tcpServer.address().port;
    console.log(`[TCP Server] Server listening on port ${TCP_PORT}`);

    const wss = new WebSocket.Server({ port: WS_PORT });
    
    wss.on('listening', () => {
        WS_PORT = wss.address().port;
        console.log(`[WebSocket] Server listening on port ${WS_PORT}`);
        
        connectToTracker();

        // Automatically launch the UI in the browser
        const targetUrl = `${UI_SERVER_URL}/?ws=${WS_PORT}`;
        console.log(`Launching browser UI at ${targetUrl}`);
        exec(`start "" "${targetUrl}"`);
    });

    wss.on('connection', (ws) => {
        ws.on('message', (msg) => { // Messages received from Browser UI
            try {
                const data = JSON.parse(msg.toString());
                console.log(`[WebSocket] Received message from browser:`, data);
                if (data.type === "register") {
                    if (myChatName && myChatName !== data.userName) {
                        console.warn(`[WebSocket] Attempt to register as ${data.userName} but already registered as ${myChatName}`);
                        ws.send(JSON.stringify({ type: "error", message: `Node already registered as ${myChatName}` }));
                        return;
                    }
                    browserClients.push(ws);
                    myChatName = data.userName;
                    
                    registerWithTracker(myChatName, MY_IP_ADDRESS); 
                    return;
                }
                
                if (data.type === "send" && data.message) {
                    const messagePayload = JSON.stringify({
                        message: data.message,
                        senderPort: TCP_PORT,
                        userName: myChatName,
                        channel: data.channel || "general",
                        timestamp: new Date().toLocaleTimeString()
                    });

                    // Send to tracker chat history
                    if (trackerWs && trackerWs.readyState === WebSocket.OPEN) {
                        trackerWs.send(JSON.stringify({
                            type: "message", 
                            userName: myChatName, 
                            tcpPort: TCP_PORT, 
                            message: data.message,
                            channel: data.channel || "general"
                        }));
                    }

                    // Send to TCP peers
                    tcpPeers.forEach(peer => {
                        if (!peer.destroyed) peer.write(`${messagePayload}\n`);
                    });

                    // Reflect to browser
                    broadcastToBrowsers("selfReceive", data.message, myChatName, `${TCP_PORT}`);
                }

                // Pass join/create requests directly to tracker
                if (data.type === "joinChannel" || data.type === "createChannel") {
                    trackerWs.send(JSON.stringify(data));
                }

            } catch (err) {
                console.error("[WebSocket] Error parsing message", err);
            }
        });

        ws.on('close', () => {
            // Remove this specific browser window from the clients list
            const idx = browserClients.indexOf(ws);
            if (idx >= 0) browserClients.splice(idx, 1);
            
            console.log('[WebSocket] Browser UI disconnected.');

            // If there are no more browser windows connected, shut down the engine
            if (browserClients.length === 0) {
                console.log('[System] All browser windows closed. Shutting down P2P engine...');
                
                // Tell the Tracker server we are going offline so we disappear from the peer list
                setTimeout(() => {
                    // Only shut down if still no clients after 2 seconds
                    if (browserClients.length === 0) {
                        console.log('[System] Shutting down P2P engine (no reconnection within 2 seconds)...');
                        if (trackerWs && trackerWs.readyState === WebSocket.OPEN && myChatName) {
                            trackerWs.send(JSON.stringify({ 
                                type: "unregister", 
                                userName: myChatName 
                            }));
                        }
                        setTimeout(() => {
                            process.exit(0);
                        }, 100);
                    }
                }, 2000);
            }
        });
    });
});


// TCP Client for outgoing peer connections
function connectToPeer(host, port) {
    // Create TCP client connection to the new peer
    // This means for outgoing connections a.k.a sending messages
    const socket = net.createConnection({ host, port }, () => {
        socket._peerPort = port; 
        tcpPeers.push(socket);
        console.log(`[TCP Client] Connected to peer ${host}:${port}`);
    });

    socket.on('error', (err) => {
        console.error(`[TCP Client] Connection error with ${host}:${port} - ${err.message}`);
    });

    socket.on('close', () => {
        const idx = tcpPeers.indexOf(socket);
        if (idx >= 0) tcpPeers.splice(idx, 1);
    });
}



function connectToTracker() {
    trackerWs = new WebSocket(TRACKER_URL);
    trackerWs.on('message', (msg) => { // Messages received from Tracker
        try {
            const data = JSON.parse(msg.toString());
            if (data.type === "peerList") {
                data.peers.forEach(peer => {
                    if (peer.userName !== myChatName && peer.tcpPort !== TCP_PORT) {
                        console.log(`["peerList" from Tracker] Current tcpPeers: ${tcpPeers.map(p => p._peerPort).join(", ")}, Received peer: ${peer.userName} at ${peer.ip}:${peer.tcpPort}`);
                        const alreadyConnected = tcpPeers.some(p => p.remotePort === peer.tcpPort || p._peerPort === peer.tcpPort);
                        if (!alreadyConnected) connectToPeer(peer.ip, peer.tcpPort);
                    }
                });
                broadcastToBrowsers("peerList", data.peers);
            }
            if (data.type === "history") {
                broadcastToBrowsers("history", data.history);
            }
            if (data.type === "channelList") {
                console.log(`[Tracker] Received channel list: ${data.channels.join(", ")}`);
                broadcastToBrowsers("channelList", { channels: data.channels, counts: data.counts });
            }
        } catch (err) {
            console.error(`[Tracker] Error parsing message - ${err.message}`);
        }
    });
    trackerWs.on('error', (err) => {
        console.error(`[Tracker] Connection error - ${err.message}`);
    });
    trackerWs.on('close', () => setTimeout(connectToTracker, 5000));
}

function registerWithTracker(userName, ipAddress) {
    if (trackerWs && trackerWs.readyState === WebSocket.OPEN && userName) {
        trackerWs.send(JSON.stringify({
            type: "register", userName: userName, ip: ipAddress, tcpPort: TCP_PORT, wsPort: WS_PORT
        }));
    }
}



function broadcastToBrowsers(type, payload, userName = null, from = null, channel = "general") {
    console.log(`[Broadcast] Type: ${type}, Payload:`, payload);
    browserClients.forEach(ws => {
        if (ws.readyState === WebSocket.OPEN) {
            const msg = { type };
            if (type === "peerList" || type === "history") {
                msg[type] = payload;
            } else {
                msg.message = payload;
                msg.userName = userName;
                msg.from = from;
                msg.channel = channel;
            }
            ws.send(JSON.stringify(msg));
        }
    });
}

process.on('SIGINT', () => { // Handle Ctrl+C for graceful shutdown
    console.log('\nCaught interrupt signal (SIGINT). Shutting down gracefully...');
    // Auto-cleanup: Unregister from tracker before exiting
    if (trackerWs && trackerWs.readyState === WebSocket.OPEN && myChatName) {
        trackerWs.send(JSON.stringify({ type: "unregister", userName: myChatName }));
    }
    process.exit(0);
});