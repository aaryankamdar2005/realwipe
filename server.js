const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const cors = require('cors');
require('dotenv').config();

const logger = require('./utils/logger');

// Import routes
const drivesRouter = require('./routes/drives');
const wipeRouter = require('./routes/wipe');
const certificatesRouter = require('./routes/certificates');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Security headers
app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    next();
});

// Routes
app.use('/api/drives', drivesRouter);
app.use('/api/wipe', wipeRouter);
app.use('/api/certificates', certificatesRouter);

// Health check
app.get('/health', (req, res) => {
    res.json({
        status: 'healthy',
        uptime: process.uptime(),
        timestamp: new Date().toISOString(),
        version: '1.0.0'
    });
});

// Root endpoint
app.get('/', (req, res) => {
    res.json({
        name: 'SecureWipe Production API',
        version: '1.0.0',
        team: 'CodeCrafters - SIH 2025',
        problem_statement: 'SIH25070 - Secure Data Wiping',
        endpoints: {
            drives: '/api/drives',
            wipe: '/api/wipe',
            certificates: '/api/certificates',
            health: '/health'
        }
    });
});

// Create HTTP server
const server = http.createServer(app);

// WebSocket server for real-time updates
const wss = new WebSocket.Server({ server });

wss.on('connection', (ws) => {
    logger.info('WebSocket client connected');
    
    ws.on('close', () => {
        logger.info('WebSocket client disconnected');
    });
});

// Broadcast function for real-time updates
wss.broadcast = function broadcast(data) {
    wss.clients.forEach((client) => {
        if (client.readyState === WebSocket.OPEN) {
            client.send(JSON.stringify(data));
        }
    });
};

// Make broadcast globally available
global.broadcast = wss.broadcast;

// Error handlers
process.on('uncaughtException', (error) => {
    logger.error('Uncaught Exception:', error);
    process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
    logger.error('Unhandled Rejection at:', promise, 'reason:', reason);
    process.exit(1);
});

// Start server
server.listen(PORT, () => {
    logger.info('=========================================');
    logger.info('  SecureWipe Production System');
    logger.info('  Smart India Hackathon 2025');
    logger.info('  Team: CodeCrafters');
    logger.info('  Problem: SIH25070 - Secure Data Wiping');
    logger.info('=========================================');
    logger.info(`🚀 Server running on port ${PORT}`);
    logger.info(`📊 API: http://localhost:${PORT}/api`);
    logger.info(`🔍 Health: http://localhost:${PORT}/health`);
    logger.info('⚠️  PRODUCTION MODE: Real hardware operations enabled');
});

module.exports = app;
