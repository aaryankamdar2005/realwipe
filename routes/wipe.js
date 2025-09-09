const express = require('express');
const router = express.Router();
const hardwareWipeEngine = require('../services/hardwareWipeEngine');
const logger = require('../utils/logger');
const Joi = require('joi');

// Enhanced validation schema for hardware wiping
const hardwareWipeSchema = Joi.object({
    drive_id: Joi.string().required(),
    method: Joi.string().valid(
        'auto',
        'nvme_sanitize_crypto', 'nvme_sanitize_block', 'nvme_sanitize_overwrite', 'nvme_format_secure',
        'hdparm_sanitize_crypto', 'hdparm_sanitize_block', 'hdparm_sanitize_overwrite',
        'ata_secure_erase_enhanced', 'ata_secure_erase',
        'dd_zero', 'dd_random', 'shred_dod', 'shred_gutmann'
    ).default('auto'),
    operator: Joi.string().min(3).required(),
    confirmed_destructive: Joi.boolean().valid(true).required(),
    safety_acknowledgment: Joi.string().valid(
        'I understand this will permanently destroy all data using hardware-level commands'
    ).required(),
    emergency_contact: Joi.string().optional(),
    ticket_number: Joi.string().optional()
});

// POST /api/wipe/start - Start hardware-level destructive wipe
router.post('/start', async (req, res) => {
    try {
        logger.warn('🔥 HARDWARE WIPE REQUEST RECEIVED');
        
        const { error, value } = hardwareWipeSchema.validate(req.body);
        if (error) {
            return res.status(400).json({
                success: false,
                error: 'Invalid hardware wipe request',
                details: error.details[0].message,
                required_fields: {
                    drive_id: 'string (required) - Target drive identifier',
                    method: 'string - auto|nvme_sanitize_crypto|hdparm_sanitize_crypto|ata_secure_erase_enhanced|dd_zero|shred_dod',
                    operator: 'string (required) - Operator identification',
                    confirmed_destructive: 'true (required) - Explicit confirmation',
                    safety_acknowledgment: '"I understand this will permanently destroy all data using hardware-level commands"'
                }
            });
        }

        const wipeSession = await hardwareWipeEngine.startHardwareWipe(
            value.drive_id, 
            value.method, 
            {
                operator: value.operator,
                confirmed_destructive: value.confirmed_destructive,
                emergency_contact: value.emergency_contact,
                ticket_number: value.ticket_number
            }
        );

        logger.warn(`🚨 HARDWARE WIPE INITIATED: ${wipeSession.id} by ${value.operator}`);
        logger.warn(`📀 Target: ${wipeSession.drive_info.device} (${wipeSession.drive_info.name})`);
        logger.warn(`⚡ Method: ${wipeSession.command_info.name}`);

        res.json({
            success: true,
            wipe_session: {
                id: wipeSession.id,
                drive_id: wipeSession.drive_id,
                drive_device: wipeSession.drive_info.device,
                drive_name: wipeSession.drive_info.name,
                wipe_method: wipeSession.command_info.name,
                nist_category: wipeSession.command_info.nist_category,
                estimated_duration: wipeSession.estimated_duration,
                status: wipeSession.status,
                progress: wipeSession.progress,
                start_time: wipeSession.start_time,
                operator: wipeSession.operator,
                is_hardware_wipe: true
            },
            
            critical_warnings: [
                "🔥 HARDWARE-LEVEL DATA DESTRUCTION IN PROGRESS",
                "⚠️ OPERATION IS IRREVERSIBLE AND UNRECOVERABLE", 
                "🚨 DO NOT POWER OFF OR INTERRUPT SYSTEM",
                "📞 Emergency contact: " + (value.emergency_contact || 'Not provided')
            ],
            
            monitoring: {
                real_time_websocket: 'ws://localhost:3000',
                status_endpoint: `/api/wipe/status/${wipeSession.id}`,
                progress_endpoint: `/api/wipe/progress/${wipeSession.id}`,
                emergency_stop: `/api/wipe/emergency-stop/${wipeSession.id}`
            },
            
            compliance_info: {
                standard: 'NIST SP 800-88',
                category: wipeSession.command_info.nist_category,
                effectiveness: wipeSession.command_info.effectiveness,
                method_description: wipeSession.command_info.description
            }
        });

    } catch (error) {
        logger.error('Hardware wipe start failed:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to start hardware wipe operation',
            details: error.message,
            safety_note: 'If this error persists, the drive may require physical destruction'
        });
    }
});

// GET /api/wipe/status/:id - Get detailed wipe status
router.get('/status/:id', (req, res) => {
    try {
        const wipeSession = hardwareWipeEngine.getWipeStatus(req.params.id);
        
        if (!wipeSession) {
            return res.status(404).json({
                success: false,
                error: 'Hardware wipe session not found'
            });
        }

        const elapsedTime = wipeSession.start_time ? 
            Math.floor((Date.now() - new Date(wipeSession.start_time)) / 1000) : 0;
        
        const remainingTime = wipeSession.estimated_duration ? 
            Math.max(wipeSession.estimated_duration - elapsedTime, 0) : 0;

        res.json({
            success: true,
            wipe_session: wipeSession,
            real_time_info: {
                progress_percent: Math.round(wipeSession.progress * 100) / 100,
                current_operation: wipeSession.current_operation,
                bytes_processed: wipeSession.bytes_processed,
                total_bytes: wipeSession.total_bytes,
                elapsed_time_seconds: elapsedTime,
                estimated_remaining_seconds: remainingTime,
                completion_eta: remainingTime > 0 ? 
                    new Date(Date.now() + remainingTime * 1000).toISOString() : null
            },
            hardware_info: {
                device: wipeSession.drive_info?.device,
                wipe_method: wipeSession.command_info?.name,
                nist_category: wipeSession.command_info?.nist_category,
                is_hardware_level: wipeSession.is_hardware_wipe
            }
        });

    } catch (error) {
        logger.error('Status check failed:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to get wipe status'
        });
    }
});

// GET /api/wipe/progress/:id - Lightweight progress endpoint
router.get('/progress/:id', (req, res) => {
    try {
        const session = hardwareWipeEngine.getWipeStatus(req.params.id);
        
        if (!session) {
            return res.status(404).json({
                success: false,
                error: 'Session not found'
            });
        }

        res.json({
            success: true,
            progress: {
                session_id: session.id,
                progress_percent: session.progress,
                status: session.status,
                current_operation: session.current_operation,
                timestamp: new Date().toISOString()
            }
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            error: 'Failed to get progress'
        });
    }
});

// POST /api/wipe/emergency-stop/:id - Emergency stop hardware wipe
router.post('/emergency-stop/:id', (req, res) => {
    try {
        const { reason, operator } = req.body;
        
        logger.warn(`🛑 EMERGENCY STOP REQUESTED: Session ${req.params.id}`);
        logger.warn(`👤 Stopped by: ${operator}`);
        logger.warn(`📝 Reason: ${reason}`);
        
        const stoppedSession = hardwareWipeEngine.emergencyStop(req.params.id);
        
        if (!stoppedSession) {
            return res.status(404).json({
                success: false,
                error: 'Hardware wipe session not found'
            });
        }

        res.json({
            success: true,
            message: 'Hardware wipe emergency stop executed',
            session_id: req.params.id,
            stopped_by: operator,
            stop_reason: reason,
            final_progress: stoppedSession.progress,
            timestamp: new Date().toISOString(),
            critical_warning: [
                "HARDWARE WIPE INTERRUPTED",
                "Drive may be in partially wiped state",
                "Data recovery may be impossible",
                "Consider physical destruction for security compliance"
            ]
        });

    } catch (error) {
        logger.error('Emergency stop failed:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to execute emergency stop'
        });
    }
});

// GET /api/wipe/active - List all active hardware wipes
router.get('/active', (req, res) => {
    try {
        const activeWipes = hardwareWipeEngine.getAllActiveWipes();

        res.json({
            success: true,
            active_hardware_wipes: activeWipes.length,
            sessions: activeWipes.map(session => ({
                id: session.id,
                drive_id: session.drive_id,
                drive_device: session.drive_info?.device,
                wipe_method: session.command_info?.name,
                status: session.status,
                progress: session.progress,
                current_operation: session.current_operation,
                operator: session.operator,
                start_time: session.start_time,
                is_hardware_wipe: session.is_hardware_wipe
            })),
            system_info: {
                platform: process.platform,
                max_concurrent_wipes: 3,
                hardware_wiping_enabled: true
            }
        });

    } catch (error) {
        logger.error('Active wipes listing failed:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to list active hardware wipes'
        });
    }
});

module.exports = router;
