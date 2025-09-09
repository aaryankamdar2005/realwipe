const { exec } = require('child_process');
const util = require('util');
const logger = require('../utils/logger');
const { formatBytes } = require('../utils/formatters');

const execPromise = util.promisify(exec);

class DriveDetection {
    constructor() {
        this.platform = process.platform;
        this.cachedDrives = [];
        this.lastDetection = null;
    }

    async detectAllRealDrives() {
        try {
            logger.info('🔍 Production drive detection starting...');
            
            let drives = [];
            
            if (this.platform === 'win32') {
                drives = await this.detectWindowsDrives();
            } else if (this.platform === 'linux') {
                drives = await this.detectLinuxDrives();
            } else {
                logger.warn(`Platform ${this.platform} not supported for real drive detection`);
                return this.getMockDrives(); // Fallback to mock drives
            }
            
            // Add safety classification
            drives = drives.map(drive => ({
                ...drive,
                safe_for_wiping: this.isSafeDrive(drive),
                detected_at: new Date().toISOString(),
                platform: this.platform
            }));
            
            this.cachedDrives = drives;
            this.lastDetection = new Date();
            
            logger.info(`✅ Detected ${drives.length} drives total`);
            logger.info(`🛡️ Safe drives: ${drives.filter(d => d.safe_for_wiping).length}`);
            
            return drives;
            
        } catch (error) {
            logger.error('Drive detection failed:', error);
            logger.warn('Falling back to mock drives for demo');
            return this.getMockDrives();
        }
    }

    async detectWindowsDrives() {
        try {
            logger.info('🔍 Attempting Windows PowerShell drive detection...');
            
            // Enhanced PowerShell command with better error handling
            const psCommand = `
                try {
                    Get-Disk | Where-Object { $_.Number -ne $null } | 
                    Select-Object Number, FriendlyName, Size, BusType, PartitionStyle, OperationalStatus, HealthStatus | 
                    ConvertTo-Json -Depth 5 -Compress
                } catch {
                    Write-Output "[]"
                }
            `.replace(/\s+/g, ' ').trim();

            const { stdout, stderr } = await execPromise(`powershell -Command "${psCommand}"`, {
                timeout: 30000,
                encoding: 'utf8'
            });

            if (stderr) {
                logger.warn('PowerShell stderr:', stderr);
            }

            // Validate and sanitize output
            if (!stdout || stdout.trim() === '') {
                logger.warn('⚠️ PowerShell returned empty output, trying fallback...');
                return await this.detectWindowsFallback();
            }

            let cleanOutput = stdout.trim();
            
            // Remove any PowerShell progress indicators or extra output
            if (cleanOutput.includes('Activity')) {
                const lines = cleanOutput.split('\n');
                cleanOutput = lines.find(line => line.startsWith('[') || line.startsWith('{')) || '[]';
            }

            logger.info(`📄 PowerShell output length: ${cleanOutput.length} characters`);
            logger.debug('PowerShell raw output:', cleanOutput.substring(0, 200) + '...');

            let rawData;
            try {
                rawData = JSON.parse(cleanOutput);
            } catch (parseError) {
                logger.error('❌ JSON parse failed:', parseError);
                logger.error('Raw output that failed to parse:', cleanOutput);
                return await this.detectWindowsFallback();
            }

            // Handle both single drive (object) and multiple drives (array)
            const driveArray = Array.isArray(rawData) ? rawData : [rawData];
            
            if (driveArray.length === 0) {
                logger.warn('No drives found in PowerShell output');
                return this.getMockDrives();
            }

            const detectedDrives = driveArray.map((drive, index) => {
                if (!drive || drive.Number === null || drive.Number === undefined) {
                    return null;
                }

                return {
                    id: `windows_disk_${drive.Number}`,
                    device: `\\\\.\\PHYSICALDRIVE${drive.Number}`,
                    name: drive.FriendlyName || `Drive ${drive.Number}`,
                    size: parseInt(drive.Size) || 0,
                    size_human: formatBytes(parseInt(drive.Size) || 0),
                    bus_type: drive.BusType || 'Unknown',
                    partition_style: drive.PartitionStyle || 'Unknown',
                    operational_status: drive.OperationalStatus || 'Unknown',
                    health_status: drive.HealthStatus || 'Unknown',
                    type: this.determineDriveType(drive.BusType),
                    is_usb: drive.BusType === 'USB',
                    is_removable: drive.BusType === 'USB' || drive.BusType === 'SD',
                    is_system: drive.Number === 0,
                    is_real_hardware: true,
                    detection_method: 'PowerShell'
                };
            }).filter(drive => drive !== null);

            logger.info(`✅ Successfully parsed ${detectedDrives.length} Windows drives`);
            
            detectedDrives.forEach(drive => {
                logger.info(`📀 Found: ${drive.name} (${drive.size_human}) - Type: ${drive.type}, USB: ${drive.is_usb}`);
            });

            return detectedDrives;

        } catch (error) {
            logger.error('Windows drive detection failed:', error);
            return await this.detectWindowsFallback();
        }
    }

    async detectWindowsFallback() {
        try {
            logger.info('🔄 Trying Windows fallback detection with WMIC...');
            
            const { stdout } = await execPromise(
                'wmic diskdrive get deviceid,model,size,interfacetype /format:csv',
                { timeout: 15000 }
            );
            
            if (!stdout || stdout.trim() === '') {
                logger.warn('WMIC also returned empty output');
                return this.getMockDrives();
            }

            const lines = stdout.split('\n').filter(line => line.trim() && !line.startsWith('Node'));
            
            return lines.slice(1).map((line, index) => {
                const fields = line.split(',').map(f => f.trim());
                return {
                    id: `wmic_drive_${index}`,
                    device: fields[1] || `Drive${index}`,
                    name: fields[3] || `Drive ${index}`,
                    size: parseInt(fields[4]) || 0,
                    size_human: formatBytes(parseInt(fields[4]) || 0),
                    interface_type: fields[2] || 'Unknown',
                    type: fields[2] === 'USB' ? 'USB_DRIVE' : 'INTERNAL_DRIVE',
                    is_usb: fields[2] === 'USB',
                    is_removable: fields[2] === 'USB',
                    is_system: index === 0,
                    is_real_hardware: true,
                    detection_method: 'WMIC'
                };
            });

        } catch (error) {
            logger.error('WMIC fallback also failed:', error);
            return this.getMockDrives();
        }
    }

    async detectLinuxDrives() {
        try {
            const { stdout } = await execPromise('lsblk -J -o NAME,SIZE,TYPE,MOUNTPOINT,MODEL,VENDOR,TRAN');
            const data = JSON.parse(stdout);
            
            return data.blockdevices
                .filter(device => device.type === 'disk')
                .map((drive, index) => ({
                    id: `linux_${drive.name}`,
                    device: `/dev/${drive.name}`,
                    name: `${drive.vendor || ''} ${drive.model || drive.name}`.trim(),
                    size: this.parseLinuxSize(drive.size),
                    size_human: drive.size,
                    transport: drive.tran || 'Unknown',
                    type: drive.tran === 'usb' ? 'USB_DRIVE' : 'INTERNAL_DRIVE',
                    is_usb: drive.tran === 'usb',
                    is_removable: drive.tran === 'usb',
                    is_system: drive.name === 'sda',
                    mountpoints: this.getLinuxMountPoints(drive),
                    is_real_hardware: true,
                    detection_method: 'lsblk'
                }));

        } catch (error) {
            logger.error('Linux drive detection failed:', error);
            return this.getMockDrives();
        }
    }

    getMockDrives() {
        logger.info('📋 Returning mock drives for demonstration');
        
        return [
            {
                id: 'mock_usb_1',
                device: '/dev/sdb',
                name: 'Mock USB Drive 32GB',
                size: 32000000000,
                size_human: formatBytes(32000000000),
                type: 'USB_DRIVE',
                is_usb: true,
                is_removable: true,
                is_system: false,
                safe_for_wiping: true,
                is_real_hardware: false,
                detection_method: 'Mock',
                platform: this.platform
            },
            {
                id: 'mock_system_1',
                device: this.platform === 'win32' ? '\\\\.\\PHYSICALDRIVE0' : '/dev/sda',
                name: 'Mock System Drive',
                size: 500000000000,
                size_human: formatBytes(500000000000),
                type: 'SYSTEM_DRIVE',
                is_usb: false,
                is_removable: false,
                is_system: true,
                safe_for_wiping: false,
                is_real_hardware: false,
                detection_method: 'Mock',
                platform: this.platform
            }
        ];
    }

    determineDriveType(busType) {
        if (busType === 'USB') return 'USB_DRIVE';
        if (busType === 'NVMe') return 'NVME_SSD';
        if (busType === 'SATA') return 'SATA_DRIVE';
        if (busType === 'SCSI') return 'SCSI_DRIVE';
        return 'UNKNOWN';
    }

    isSafeDrive(drive) {
        // Only USB drives are safe for wiping
        return drive.is_usb && !drive.is_system;
    }

    parseLinuxSize(sizeStr) {
        if (!sizeStr) return 0;
        const units = { K: 1024, M: 1024**2, G: 1024**3, T: 1024**4 };
        const match = sizeStr.match(/^([\d.]+)([KMGT])?$/);
        if (!match) return 0;
        return Math.floor(parseFloat(match[1]) * (units[match[2]] || 1));
    }

    getLinuxMountPoints(device) {
        const mounts = [];
        if (device.mountpoint) mounts.push(device.mountpoint);
        if (device.children) {
            device.children.forEach(child => {
                if (child.mountpoint) mounts.push(child.mountpoint);
            });
        }
        return mounts;
    }

    async getUSBDrives() {
        const drives = await this.detectAllRealDrives();
        return drives.filter(d => d.is_usb);
    }

    async getSafeDrives() {
        const drives = await this.detectAllRealDrives();
        return drives.filter(d => d.safe_for_wiping);
    }
}

module.exports = new DriveDetection();
