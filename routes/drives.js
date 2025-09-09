const express = require('express');
const router = express.Router();
const driveDetection = require('../services/driveDetection');
const logger = require('../utils/logger');

// Helper function to get drive icon (define at module level, not as method)
function getDriveIcon(drive) {
    if (drive.is_usb) return '🔌';
    if (drive.type === 'NVME_SSD') return '⚡';
    if (drive.type && drive.type.includes('SSD')) return '💾';
    if (drive.type && drive.type.includes('HDD')) return '💽';
    if (drive.is_system) return '💻';
    return '❓';
}

// Helper function to get safety color
function getSafetyColor(drive) {
    if (drive.safe_for_wiping) return 'green';
    if (drive.is_system) return 'red';
    return 'orange';
}

// Helper function to get safety level
function getSafetyLevel(drive) {
    if (drive.safe_for_wiping) return 'SAFE';
    if (drive.is_system) return 'SYSTEM';
    return 'UNSAFE';
}

// GET /api/drives - Detect all real hardware drives
router.get('/', async (req, res) => {
    try {
        const { filter = 'all', capabilities = 'false' } = req.query;
        
        logger.info(`🔍 Hardware drive detection: filter=${filter}`);
        
        let drives = await driveDetection.detectAllRealDrives();
        
        // Apply filters
        switch (filter) {
            case 'usb':
                drives = drives.filter(d => d.is_usb);
                break;
            case 'safe':
                drives = drives.filter(d => d.safe_for_wiping);
                break;
            case 'nvme':
                drives = drives.filter(d => d.type === 'NVME_SSD');
                break;
            case 'sata':
                drives = drives.filter(d => d.type && d.type.includes('SATA'));
                break;
        }
        
        // Add available wipe methods if requested
        if (capabilities === 'true') {
            try {
                const commandValidator = require('../services/commandValidator');
                drives = drives.map(drive => ({
                    ...drive,
                    available_wipe_methods: commandValidator.getAvailableMethods ? 
                        commandValidator.getAvailableMethods(drive) : 
                        ['dd_zero', 'shred_dod']
                }));
            } catch (error) {
                logger.warn('Could not load command validator for capabilities:', error.message);
            }
        }

        res.json({
            success: true,
            detection_method: 'hardware_level',
            platform: process.platform,
            filter_applied: filter,
            count: drives.length,
            
            drives: drives.map(drive => ({
                ...drive,
                ui_info: {
                    icon: getDriveIcon(drive),  // ✅ Call function directly, not as method
                    safety_color: getSafetyColor(drive),
                    safety_level: getSafetyLevel(drive),
                    wipe_capability: drive.wipe_capabilities?.recommended_method || 'software'
                }
            })),
            
            summary: {
                total_drives: drives.length,
                safe_drives: drives.filter(d => d.safe_for_wiping).length,
                usb_drives: drives.filter(d => d.is_usb).length,
                nvme_drives: drives.filter(d => d.type === 'NVME_SSD').length,
                sata_drives: drives.filter(d => d.type && d.type.includes('SATA')).length,
                system_drives: drives.filter(d => d.is_system).length
            },
            
            hardware_capabilities: {
                nvme_sanitize: drives.some(d => d.wipe_capabilities?.nvme_sanitize),
                hdparm_sanitize: drives.some(d => d.wipe_capabilities?.hdparm_sanitize),
                ata_secure_erase: drives.some(d => d.wipe_capabilities?.ata_secure_erase)
            },
            
            safety_notice: "Only USB/removable drives are safe for wiping. System drives are blocked.",
            timestamp: new Date().toISOString()
        });
        
    } catch (error) {
        logger.error('Drive detection failed:', error);
        res.status(500).json({
            success: false,
            error: 'Hardware drive detection failed',
            details: error.message
        });
    }
});

// GET /api/drives/methods - Get available wipe methods
router.get('/methods', (req, res) => {
    try {
        // Mock wipe methods if config file not available
        const mockWipeMethods = {
            nvme_hardware: [
                { id: 'nvme_sanitize_crypto', name: 'NVMe Cryptographic Sanitize', nist_category: 'Purge' },
                { id: 'nvme_sanitize_block', name: 'NVMe Block Erase Sanitize', nist_category: 'Purge' }
            ],
            sata_hardware: [
                { id: 'hdparm_sanitize_crypto', name: 'SATA Cryptographic Scramble', nist_category: 'Purge' },
                { id: 'ata_secure_erase_enhanced', name: 'ATA Enhanced Secure Erase', nist_category: 'Purge' }
            ],
            software: [
                { id: 'dd_zero', name: 'DD Zero Fill', nist_category: 'Clear' },
                { id: 'dd_random', name: 'DD Random Overwrite', nist_category: 'Clear' },
                { id: 'shred_dod', name: 'Shred DoD 3-Pass', nist_category: 'Clear' }
            ]
        };

        res.json({
            success: true,
            wipe_methods: mockWipeMethods,
            recommended_order: [
                'nvme_sanitize_crypto',
                'hdparm_sanitize_crypto', 
                'ata_secure_erase_enhanced',
                'shred_dod',
                'dd_zero'
            ]
        });
    } catch (error) {
        logger.error('Methods endpoint failed:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to get wipe methods'
        });
    }
});

module.exports = router;
