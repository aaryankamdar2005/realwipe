/**
 * Safety validation utilities for secure drive wiping
 */
const logger = require('./logger');

// Define dangerous system paths that should NEVER be wiped
const SYSTEM_DRIVE_PATHS = [
    // Windows system drives
    '\\\\.\\PHYSICALDRIVE0',
    'C:\\',
    
    // Linux system drives
    '/dev/sda',
    '/dev/nvme0n1',
    '/dev/disk0',
    
    // macOS system drives
    '/dev/disk0s1',
    '/dev/disk1'
];

// System mount points that indicate system drives
const SYSTEM_MOUNT_POINTS = [
    '/',           // Linux root
    '/boot',       // Linux boot partition
    '/usr',        // Linux user programs
    '/var',        // Linux variable data
    '/etc',        // Linux configuration
    'C:\\',        // Windows C drive
    'C:\\Windows', // Windows system directory
    '/System',     // macOS system directory
    '/Applications' // macOS applications
];

// Safe bus types for wiping (removable drives only)
const SAFE_BUS_TYPES = [
    'USB',
    'SD',
    'MMC',
    'Removable'
];

function isDriveSafeForWiping(drive) {
    if (!drive) {
        logger.warn('Safety check: No drive information provided');
        return false;
    }

    // Check 1: System drive path validation
    if (isSystemDrivePath(drive.device || drive.path)) {
        logger.warn(`Safety check FAILED: ${drive.device} is a system drive path`);
        return false;
    }

    // Check 2: Mount point validation
    if (hasSystemMountPoints(drive)) {
        logger.warn(`Safety check FAILED: ${drive.device} has system mount points`);
        return false;
    }

    // Check 3: Bus type validation (must be removable)
    if (!isSafeBusType(drive)) {
        logger.warn(`Safety check FAILED: ${drive.device} bus type '${drive.bus_type}' not safe`);
        return false;
    }

    // Check 4: Read-only drive validation
    if (drive.read_only === true) {
        logger.warn(`Safety check FAILED: ${drive.device} is read-only`);
        return false;
    }

    // Check 5: Size validation (reject extremely large drives that might be system drives)
    if (drive.size && drive.size > 10 * 1024 * 1024 * 1024 * 1024) { // > 10TB
        logger.warn(`Safety check FAILED: ${drive.device} size ${drive.size} too large for USB`);
        return false;
    }

    logger.info(`Safety check PASSED: ${drive.device} is safe for wiping`);
    return true;
}

function isSystemDrivePath(devicePath) {
    if (!devicePath) return false;
    
    return SYSTEM_DRIVE_PATHS.some(systemPath => {
        return devicePath === systemPath || devicePath.startsWith(systemPath);
    });
}

function hasSystemMountPoints(drive) {
    if (!drive.mountpoints || !Array.isArray(drive.mountpoints)) {
        return false;
    }

    return drive.mountpoints.some(mountpoint => {
        return SYSTEM_MOUNT_POINTS.some(systemMount => {
            return mountpoint === systemMount || mountpoint.startsWith(systemMount);
        });
    });
}

function isSafeBusType(drive) {
    if (!drive.bus_type && !drive.transport) {
        // If no bus type info, check other indicators
        return drive.is_usb === true || drive.is_removable === true;
    }

    const busType = drive.bus_type || drive.transport;
    return SAFE_BUS_TYPES.includes(busType);
}

async function validateWipeRequest(driveId, method, options = {}) {
    try {
        // Import drive detection service
        const driveDetection = require('../services/driveDetection');
        
        // Get all drives
        const allDrives = await driveDetection.detectAllRealDrives();
        const drive = allDrives.find(d => d.id === driveId);

        if (!drive) {
            return {
                valid: false,
                error: `Drive with ID '${driveId}' not found`,
                error_code: 'DRIVE_NOT_FOUND'
            };
        }

        // Safety validation
        if (!isDriveSafeForWiping(drive)) {
            return {
                valid: false,
                error: `Drive '${drive.device}' failed safety validation`,
                error_code: 'UNSAFE_DRIVE',
                drive_info: {
                    device: drive.device,
                    bus_type: drive.bus_type,
                    is_system: isSystemDrivePath(drive.device),
                    mountpoints: drive.mountpoints
                }
            };
        }

        // Confirmation validation
        if (!options.confirmed_destructive) {
            return {
                valid: false,
                error: 'Destructive operation requires explicit confirmation',
                error_code: 'CONFIRMATION_REQUIRED',
                required_field: 'confirmed_destructive: true'
            };
        }

        // Operator validation
        if (!options.operator) {
            return {
                valid: false,
                error: 'Operator identification required for destructive operations',
                error_code: 'OPERATOR_REQUIRED',
                required_field: 'operator: "user@domain.com"'
            };
        }

        // Method validation
        const validMethods = ['auto', 'dd_zero', 'shred_dod', 'nvme_sanitize', 'hdparm_sanitize'];
        if (!validMethods.includes(method)) {
            return {
                valid: false,
                error: `Invalid wipe method '${method}'`,
                error_code: 'INVALID_METHOD',
                valid_methods: validMethods
            };
        }

        logger.info(`Wipe validation PASSED: Drive ${driveId} by ${options.operator}`);

        return {
            valid: true,
            drive: drive,
            safety_validated: true,
            operator: options.operator,
            method: method
        };

    } catch (error) {
        logger.error('Wipe validation error:', error);
        return {
            valid: false,
            error: 'Validation process failed',
            error_code: 'VALIDATION_ERROR',
            details: error.message
        };
    }
}

module.exports = {
    isDriveSafeForWiping,
    validateWipeRequest,
    SYSTEM_DRIVE_PATHS,
    SYSTEM_MOUNT_POINTS,
    SAFE_BUS_TYPES
};
