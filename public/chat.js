///////////////////////////////
const log = document.getElementById("chatLog");
const msgInput = document.getElementById('msgInput');
const sendBtn = document.getElementById('sendBtn');

const setupForm = document.querySelector('.setup-form');
const connectBtn = document.getElementById('connectWS');
const userName = document.getElementById('userName');
const channelName = document.getElementById('channelName');
const selectedUserEl = document.getElementById('selectedUser');
const addChannelBtn = document.getElementById('addChannelBtn');

let ws; 
let currentChannel = "general";
let currentChannelsList = [];
let unreadCounts = {};

// Automatically grab the port passed by peer.js
const urlParams = new URLSearchParams(window.location.search);
const wsPort = urlParams.get('ws'); // Get the WebSocket port from URL query parameters

window.addEventListener('DOMContentLoaded', () => {
    const savedUserName = sessionStorage.getItem('chatName');
    if (savedUserName) {
        userName.value = savedUserName;
        if (wsPort) {
            connectBtn.click();
        }
    }
    
    // Load the log specific to the starting channel (general)
    loadLocalHistory(currentChannel);
});

connectBtn.addEventListener("click", () => {
    if (!wsPort) {
        alert("No WS port found in URL. Please start the app via 'node peer.js'");
        return;
    }
    if (ws && ws.readyState === WebSocket.OPEN) return;
    if (!userName.value.trim()) {
        alert("Please enter your name.");
        return;
    }
    
    ws = new WebSocket(`ws://localhost:${wsPort}`);
    
    ws.onopen = () => {
        console.log(`Connected to local P2P Engine.`);

        updateUI(userName.value.trim());
        sessionStorage.setItem('chatName', userName.value.trim());

        ws.send(JSON.stringify({
            type: "register",
            userName: userName.value.trim()
        }));
    };

    ws.onmessage = (event) => {
        try {
            const data = JSON.parse(event.data);
            const time = new Date().toLocaleTimeString();
            console.log(`[Message Received]`, data);
            
            if (data.type === "receive") {
                if(currentChannel === data.channel){ // Ensure we only display messages for the current channel
                    updateChatArea(data.userName, data.message, time, data.channel);
                }
                else {
                    console.log(`[Message Received] New unread message for channel ${data.channel}:`, data);
                    unreadCounts[data.channel] = (unreadCounts[data.channel] || 0) + 1;
                    updateChannelList(currentChannelsList); // Refresh channel list to show unread counts
                }
            } else if (data.type === "selfReceive") {
                updateChatArea(userName.value.trim(), data.message, time, currentChannel);
            } else if (data.type === "peerList") {
                updatePeers(data[data.type]);
            } else if (data.type === "history"){
                // Clear UI to prevent duplicate history if switching fast
                log.innerHTML = ''; 
                data.history.forEach(msg => {
                    const msgTime = msg.timestamp ? new Date(msg.timestamp).toLocaleTimeString() : time;
                    updateChatArea(msg.userName, msg.message, msgTime, msg.channel, false); 
                });
                saveCurrentLogToStorage(data.channel);
            } else if (data.type === "channelList") {
                const chans = data.message.channels;
                const counts = data.message.counts;

                chans.forEach(ch => {
                    if (unreadCounts[ch] === undefined) {
                        unreadCounts[ch] = counts[ch] || 0;
                    }
                })

                // Ensure the current channel is 0 unread
                unreadCounts[currentChannel] = 0;

                updateChannelList(chans);
            } else if (data.type === "error" || data.type === "status") {
                console.log(`[${data.type.toUpperCase()}]: ${data.message}`);
                alert(data.message);
            }
        } catch (err) {
            console.error("Failed to parse message:", err);
        }
    };

    ws.onclose = () => {
        console.log("[System] Disconnected from P2P Engine.");
        userName.disabled = false;
        connectBtn.disabled = false;
        setupForm.style.opacity = '1';
        msgInput.disabled = true;
        sendBtn.disabled = true;

        sessionStorage.clear();

        log.innerHTML = '<div class="empty-state"><p>Disconnected</p></div>';
    }
});


addChannelBtn.addEventListener("click", () => {
    const name = channelName.value.trim().replace(/^#/, ''); // Remove # if user typed it
    if (!name || !ws) return;

    ws.send(JSON.stringify({
        type: "createChannel",
        channelName: name,
        userName: userName.value.trim()
    }));
    channelName.value = '';
    switchChannel(name); // Auto-switch to the new channel
});


sendBtn.addEventListener("click", () => { 
    if (!ws || ws.readyState !== WebSocket.OPEN) return;

    const message = msgInput.value;
    if (!message) return;

    console.log(`[System] Sending message: ${message}`);

    ws.send(JSON.stringify({
        type: "send",
        message: message,
        userName: userName.value.trim(),
        channel: currentChannel
    }));
    
    msgInput.value = '';
});


function updateChannelList(channels) {
    currentChannelsList = channels;
    const list = document.getElementById('channelsList');
    list.innerHTML = '';

    channels.forEach(ch => {
        const div = document.createElement('div');
        div.className = `user-item ${ch === currentChannel ? 'active' : ''}`;
        
        const nameSpan = document.createElement('span');
        nameSpan.textContent = `#${ch}`;
        div.appendChild(nameSpan);

        if (unreadCounts[ch]) {
            const badge = document.createElement('span');
            badge.className = 'unread-badge';
            badge.textContent = unreadCounts[ch];
            div.appendChild(badge);
        } 

        div.onclick = () => switchChannel(ch);
        list.appendChild(div);
    });
}

function switchChannel(channelName) {
    // if (channelName === currentChannel) return; // No need to switch if it's the same channel
    
    saveCurrentLogToStorage(currentChannel); // Save current channel log before switching
    
    currentChannel = channelName;
    
    // localStorage.setItem('currentChannel', channelName); // ?
    console.log(`[System] Switching to channel: ${channelName}`);

    unreadCounts[channelName] = 0; // Reset unread count for this channel
    updateChannelList(currentChannelsList); // Refresh channel list to update unread countsS

    document.getElementById('selectedChannel').textContent = `#${channelName}`;

    // Clear current view
    log.innerHTML = '<div class="empty-state"><p>Loading channel history...</p></div>';

    // Load locally cached messages for this channel
    loadLocalHistory(channelName);

    // Request fresh history from tracker
    ws.send(JSON.stringify({ 
        type: "joinChannel", 
        channelName: channelName,
        userName: userName.value.trim()
    }));
    // Update channel list UI to reflect the active channel
    const channelItems = document.querySelectorAll('#channelsList .user-item');
    channelItems.forEach(item => {
        item.classList.toggle('active', item.textContent === `#${channelName}`);
    });

    console.log(`Current channel set to ${currentChannel}`);  
}

function loadLocalHistory(channel) {
    const savedLog = sessionStorage.getItem(`chatLog_${channel}`);
    if (savedLog) {
        log.innerHTML = savedLog;
        log.scrollTop = log.scrollHeight;
    }
}

function saveCurrentLogToStorage(channel) {
    sessionStorage.setItem(`chatLog_${channel}`, log.innerHTML);
}

function updateUI(chatName) {
    userName.disabled = true;
    connectBtn.disabled = true;
    setupForm.style.opacity = '0.5';
    
    if(selectedUserEl){
        selectedUserEl.textContent = `${chatName}`;
    }

    msgInput.disabled = false;
    sendBtn.disabled = false;

    // Clear empty state
    if (log.innerHTML.includes('empty-state')) log.innerHTML = ''; 
}

function updatePeers(peers) {
    const usersList = document.getElementById('usersList');
    usersList.innerHTML = ''; // Clear existing list

    console.log("[System] Updated peer list:", peers);

    peers.forEach(peer => {
        const userDiv = document.createElement("div");
        userDiv.className = "user-item";
        userDiv.textContent = peer.userName;
        usersList.appendChild(userDiv);
    });
}

function updateChatArea(username, message, timestamp, channel, saveToStorage = true) {
    // If we receive a message for a channel we aren't looking at, ignore UI update
    if (channel !== currentChannel) return;

    if (log.querySelector('.empty-state')) log.innerHTML = '';

    const userDiv = document.createElement("div");
    userDiv.className="message-sender";
    
    if(username === userName.value.trim()){
        userDiv.innerHTML = `<strong>You</strong> <span class="message-time">${timestamp}</span>`;
        userDiv.style.textAlign = "right";
    }
    else{
        userDiv.innerHTML = `<strong>${escapeHtml(username)}</strong> <span class="message-time">${timestamp}</span>`;
        userDiv.style.textAlign = "left";
    }

    log.appendChild(userDiv);

    const msgDiv=document.createElement("div");
    msgDiv.className="message";
    if(username === userName.value.trim()) msgDiv.classList.add("own");
    msgDiv.textContent = message;
    log.appendChild(msgDiv);

    log.scrollTop = log.scrollHeight; // Auto-scroll to the latest message

    if(saveToStorage) saveCurrentLogToStorage(channel);
}

function escapeHtml(text) {
    console.log("[Escaping HTML]", text);
    if (!text) return '';
    const map = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
    };
    return text.replace(/[&<>"']/g, m => map[m]);
}
