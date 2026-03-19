# ✦ Hybrid P2P Chat Application ✦
A decentralized, multi-channel LAN chat application built with Node.js. This project utilizes a hybrid architecture: it uses **raw TCP sockets** for actual peer-to-peer messaging, **WebSockets** to bridge the background engine to the browser UI, and a centralized **tracker** for peer discovery and chat history.

<p align="center">
  <img src="./assets/ui-preview.PNG" alt="P2P Chat UI Preview" width="800">
</p>

## Architecture (˶˃⤙˂˶)
1. **The Tracker (`tracker.js`):** A lightweight centralized server that acts as a phonebook. It tracks who is online, manages channel lists, and saves temporary message history using SQLite.
2. **The P2P Engine (`peer.js`):** The core Node.js engine running on each user's machine. It connects to the Tracker to discover peers and establishes a **TCP Server** (for incoming messages) and **TCP Client** (for outgoing messages). It also hosts a local WebSocket server to talk to your browser.
3. **The UI Server (`ui-server.js`):** A simple HTTP server to serve the frontend files (HTML/CSS/JS).
4. **The Client (`public/`):** A HTML/CSS/JS interface that connects locally via WebSocket to the user's running `peer.js` engine. Note that one running `peer.js` corresponds to only one URL (to the interface) and one username!

---

## Features( ˶°ㅁ°) !!

* **True P2P Messaging:** Messages are routed via direct TCP sockets between peers. You can see the 'Kill the Tracker Test' section if you doubt it!
* **Zero-Configuration Ports:** If you want, `peer.js` can automatically assign available TCP and WebSocket ports using OS-level port `0` binding.
* **Auto-Launching UI:** Running the peer engine automatically opens the user's default web browser securely injected with their assigned local WebSocket port.
* **Channels & Unread Badges:** Users can create and join multiple channels dynamically, complete with unread message notifications for inactive channels.
* **Session Persistence:** UI gracefully handles reloads using `sessionStorage` while background P2P connections remain stable.

---

## How to Run ( ◡̀_◡́)ᕤ

### Prerequisites
Ensure you have [Node.js](https://nodejs.org/) installed on your machine, then install the necessary dependency
```bash
npm install ws
```
And this too, if you run `tracker.js`
```bash
npm install sqlite
```

### Configuration
Before running, check `config.js` to set

* **IP Addresses:** Set your Peer's LAN IP and the Tracker/UI-server IP.
* **Auto-assigned Port:**
    * **ON:** More convenient if testing multiple peers on the **same device**.
    * **OFF:** More convenient for **different devices** so you know exactly which port to allow through your firewall.

### Starting the Network
To test this locally, you will need to open at least three separate terminal windows.

**Terminal 1: Start the UI Server**
```bash
node ui-server.js
```

**Terminal 2: Start the Tracker Server**
```bash
node tracker.js
```

**Terminal 3 (and 4, 5, etc): Start Peer Nodes**
*Run this command for every user you want to simulate on the network.*
```bash
node peer.js
```

*The app will automatically launch a browser window. Enter a username, click "Connect", and start chatting!* (๑˃ᴗ˂)ﻭ

*The app also supports multiple browsers connecting with the same `peer.js` (`peer.js` only allows one username). You just need to acess to the same url.*

---

## Tech Stack (っº - ºς)
* **Backend:** Node.js, `net` (TCP Sockets), `ws` (WebSockets)
* **Database:** SQLite3
* **Frontend:** Vanilla JavaScript, HTML5, CSS3 (Custom properties, Flexbox)

---

## Kill the Tracker Test! (╭ರ_•́)
Wondering if this is *really* P2P? Try killing the tracker while at least 3 peers are online:
1.  **Tracker Connection Errors!?** Peers will log errors trying to reach the tracker, but the app won't crash!
2. **What can the peers still do?** Peers in the same channel can still send messages directly to each other. Unread notifications will still pop up.
3. **What can't they do?** You won't be able to create new channels or fetch old history from the database, as the "librarian" (the tracker) is away. Some chat history is still retained in session storage, though.
4. **What if a peer switches channels?** If a peer switches to a different channels, the messages on that channel may be lost. And if that peer switches back to the last channels, it can still see the previous messages.

**In conclusion**, the peers can still technically chat to each other even if the tracker is killed. However, there maybe some problems regarding message history and channels creation because the tracker is the one managing these. 

## Acknowledged Shortcomings (ᵕ—ᴗ—)
* **LAN-Only Connectivity:** Without **NAT Traversal** (like STUN/TURN servers) or Port Forwarding, peers can only "see" each other if they are on the same Wi-Fi or Local Area Network.
* **Channel-Centric Only:** The current architecture focuses on **Group Pub/Sub** (Channels). One-on-one Private Messaging (PM) is not yet implemented, though you could technically create a "private" channel for two!
* **Edge-Case Stability:** While the system is robust in normal flow, certain "race conditions" (like multiple peers joining and leaving at the exact same millisecond) or sudden network drops might cause hanging TCP connections or even, system crash.
* **Security & Encryption:** Messages currently travel in **Plaintext**. In a production environment, we would need to implement TLS for our TCP sockets to keep the snoopers away!
* **Inconsistent Time Format:** There still some inconsistency in how time is recorded and displayed so you may see some "out of place" time format.
---
ദ്ദി(˵ •̀ ᴗ - ˵ ) ✧

Thank you for your attention.