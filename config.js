module.exports = {
    // IP Configurations
    MY_IP: '127.0.0.1', // Change to your device's IP (e.g., 192.168.1.3)
    TRACKER_IP: '127.0.0.1', // Change to the server's IP (e.g., 192.168.1.5)
    UI_SERVER_IP: '127.0.0.1', // Change to the server's IP (e.g., 192.168.1.5)
    
    // Port Configurations
    TRACKER_PORT: 9000,
    UI_PORT: 3000,

    // Peer Port Auto-Assignment Toggle
    PEER_CONFIG: {
        USE_DYNAMIC_PORTS: true, // Set to false to use fixed ports below
        FIXED_TCP_PORT: 3001,
        FIXED_WS_PORT: 8081
    }
};