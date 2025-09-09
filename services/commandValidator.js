const driveDetection = require('./driveDetection');
const wipeCommands = require('../config/wipeCommands');
const logger = require('../utils/logger');

class CommandValidator {
    async validateWipeRequest(driveId, method, options) {
        try {
            // Get drive information
            const drives = await driveDetection.detectAllRealDrives();
            const drive = drives.find(d => d.id === driveId);
            
            if (!drive) {
                return { valid: false, error: `Drive ${driveId} not found` };
            }

            // Critical safety checks
            if (this.isSystemDrive(drive)) {
                return { 
                    valid: false, 
                    error: `SAFETY VIOLATION: ${drive.device} is a system drive. Operation blocked.`,
                    safety_info: {
                        drive_type: drive.type,
                        mountpoints: drive.mountpoints,
                        is_system: drive.is_system
                    }
                };
            }

            if (!drive.safe_for_wiping) {
                return {
                    valid: false,
                    error: `Drive ${drive.device} is not safe for wiping. Only USB/removable drives allowed.`,
                    safety_info: {
                        is_usb: drive.is_usb,
                        is_removable: drive.is_removable,
                        is_system: drive.is_system,
                        mountpoints: drive.mountpoints
                    }
                };
            }

            // Validate confirmations
            if (!options.confirmed_destructive) {
                return {
                    valid: false,
                    error: 'Hardware wipe requires explicit confirmation: confirmed_destructive: true'
                };
            }

            if (!options.operator) {
                return {
                    valid: false,
                    error: 'Operator identification required for hardware wipe operations'
                };
            }

            // Get appropriate command
            const command = this.selectWipeCommand(drive, method);
            if (!command) {
                return {
                    valid: false,
                    error: `Wipe method '${method}' not available for drive type '${drive.type}'`
                };
            }

            // Platform-specific validation
            if (process.platform === 'linux' && !this.validateLinuxPermissions()) {
                return {
                    valid: false,
                    error: 'Insufficient permissions. Run as root for hardware wipe operations.'
                };
            }

            logger.info(`✅ Wipe validation passed: ${drive.device} with ${command.name}`);
            
            return { 
                valid: true, 
                drive, 
                command,
                safety_confirmed: true
            };

        } catch (error) {
            return { valid: false, error: error.message };
        }
    }

    selectWipeCommand(drive, method) {
        const { NVME_COMMANDS, HDPARM_COMMANDS, SOFTWARE_COMMANDS, WINDOWS_COMMANDS } = wipeCommands;
        
        // Auto-select best method if 'auto' specified
        if (method === 'auto') {
            if (drive.wipe_capabilities?.nvme_sanitize) {
                method = 'nvme_sanitize_crypto';
            } else if (drive.wipe_capabilities?.hdparm_sanitize) {
                method = 'hdparm_sanitize_crypto';
            } else if (drive.wipe_capabilities?.ata_secure_erase) {
                method = 'ata_secure_erase_enhanced';
            } else {
                method = 'dd_zero';
            }
        }

        // Select command based on method
        if (NVME_COMMANDS[method]) {
            return NVME_COMMANDS[method];
        } else if (HDPARM_COMMANDS[method]) {
            return HDPARM_COMMANDS[method];
        } else if (SOFTWARE_COMMANDS[method]) {
            return SOFTWARE_COMMANDS[method];
        } else if (process.platform === 'win32' && WINDOWS_COMMANDS[method]) {
            return WINDOWS_COMMANDS[method];
        }

        return null;
    }

    isSystemDrive(drive) {
        // Multiple safety checks
        if (drive.is_system) return true;
        
        const dangerousDevices = [
            '/dev/sda', '/dev/nvme0n1', // Linux system drives
            '\\\\.\\PHYSICALDRIVE0',    // Windows system drive
            '/dev/disk0'                // macOS system drive
        ];
        
        if (dangerousDevices.includes(drive.device)) return true;
        
        // Check mount points
        const systemMounts = ['/', '/boot', '/usr', '/var', 'C:\\', 'C:\\Windows'];
        if (drive.mountpoints?.some(mp => 
            systemMounts.some(sysMount => mp.startsWith(sysMount))
        )) {
            return true;
        }
        
        return false;
    }

    validateLinuxPermissions() {
        return process.getuid && process.getuid() === 0;
    }

    getAvailableMethods(drive) {
        const methods = [];
        
        if (drive.wipe_capabilities?.nvme_sanitize) {
            methods.push('nvme_sanitize_crypto', 'nvme_sanitize_block', 'nvme_format_secure');
        }
        
        if (drive.wipe_capabilities?.hdparm_sanitize) {
            methods.push('hdparm_sanitize_crypto', 'hdparm_sanitize_block');
        }
        
        if (drive.wipe_capabilities?.ata_secure_erase) {
            methods.push('ata_secure_erase_enhanced', 'ata_secure_erase');
        }
        
        // Software methods always available
        methods.push('dd_zero', 'dd_random', 'shred_dod', 'shred_gutmann');
        
        return methods;
    }
}

module.exports = new CommandValidator();
