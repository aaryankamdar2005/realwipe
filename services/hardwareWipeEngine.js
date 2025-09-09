const { spawn } = require('child_process');
const EventEmitter = require('events');
const { v4: uuidv4 } = require('uuid');
const logger = require('../utils/logger');
const wipeCommands = require('../config/wipeCommands');
const commandValidator = require('./commandValidator');

class HardwareWipeEngine extends EventEmitter {
    constructor() {
        super();
        this.activeWipes = new Map();
        this.completedWipes = new Map();
        this.platform = process.platform;
    }

    async startHardwareWipe(driveId, method, options = {}) {
        const wipeId = uuidv4();
        
        // Validate wipe request
        const validation = await commandValidator.validateWipeRequest(driveId, method, options);
        if (!validation.valid) {
            throw new Error(validation.error);
        }

        const wipeSession = {
            id: wipeId,
            drive_id: driveId,
            drive_info: validation.drive,
            method: method,
            command_info: validation.command,
            status: 'initializing',
            progress: 0,
            start_time: new Date().toISOString(),
            operator: options.operator,
            is_hardware_wipe: true,
            phase: 'preparing',
            estimated_duration: validation.command.estimated_time,
            
            // Real-time tracking
            bytes_processed: 0,
            total_bytes: validation.drive.size,
            current_operation: 'Initializing hardware wipe'
        };

        this.activeWipes.set(wipeId, wipeSession);

        logger.warn(`🔥 HARDWARE WIPE STARTED: ${validation.command.name} on ${validation.drive.device}`);
        logger.warn(`⚠️  Command: ${validation.command.command.replace('{device}', validation.drive.device)}`);

        // Start wipe process
        setImmediate(() => {
            this.executeHardwareWipe(wipeSession);
        });

        return wipeSession;
    }

    async executeHardwareWipe(wipeSession) {
        try {
            const { drive_info, command_info, method } = wipeSession;

            wipeSession.status = 'running';
            wipeSession.phase = 'wiping';
            wipeSession.current_operation = `Executing ${command_info.name}`;

            this.emit('wipeStarted', wipeSession);
            global.broadcast?.({ 
                type: 'wipe_started', 
                session: this.sanitizeSessionForBroadcast(wipeSession)
            });

            // Determine wipe method based on drive type and capabilities
            if (method.startsWith('nvme_')) {
                await this.executeNVMeWipe(wipeSession);
            } else if (method.startsWith('hdparm_') || method.startsWith('ata_')) {
                await this.executeHDParmWipe(wipeSession);
            } else {
                await this.executeSoftwareWipe(wipeSession);
            }

        } catch (error) {
            wipeSession.status = 'failed';
            wipeSession.error = error.message;
            wipeSession.end_time = new Date().toISOString();
            
            logger.error(`Hardware wipe failed: ${wipeSession.id}`, error);
            this.emit('wipeFailed', wipeSession);
            global.broadcast?.({ 
                type: 'wipe_failed', 
                session: this.sanitizeSessionForBroadcast(wipeSession)
            });
        }
    }

    async executeNVMeWipe(wipeSession) {
        const { drive_info, command_info, method } = wipeSession;
        
        logger.warn(`⚡ NVMe Hardware Wipe: ${command_info.name} on ${drive_info.device}`);
        
        let command = command_info.command.replace('{device}', drive_info.device);
        
        // Add password for secure operations if needed
        if (method.includes('secure') && !command.includes('{password}')) {
            const tempPassword = `temp${Date.now()}`;
            command = command.replace('{password}', tempPassword);
            
            // Set password first for ATA secure erase
            if (method.includes('ata_secure')) {
                const setPassCmd = `hdparm --user-master u --security-set-pass ${tempPassword} ${drive_info.device}`;
                await this.executeCommand(setPassCmd, wipeSession, 'Setting security password');
            }
        }

        // Execute main wipe command
        await this.executeCommand(command, wipeSession, command_info.name);
        
        // Monitor NVMe sanitize progress if applicable
        if (method.includes('sanitize')) {
            await this.monitorNVMeProgress(wipeSession);
        }
    }

    async executeHDParmWipe(wipeSession) {
        const { drive_info, command_info, method } = wipeSession;
        
        logger.warn(`⚡ HDParm Hardware Wipe: ${command_info.name} on ${drive_info.device}`);
        
        let command = command_info.command.replace('{device}', drive_info.device);
        
        // Handle ATA secure erase (requires password)
        if (method.includes('secure_erase')) {
            const tempPassword = `temp${Date.now()}`;
            command = command.replace('{password}', tempPassword);
            
            // Check if drive is frozen
            wipeSession.current_operation = 'Checking drive security state';
            const { stdout: driveInfo } = await this.executeCommand(
                `hdparm -I ${drive_info.device}`, 
                wipeSession, 
                'Checking drive info', 
                false
            );
            
            if (driveInfo.includes('frozen')) {
                throw new Error('Drive is frozen. Please suspend and resume system to unfreeze.');
            }
            
            // Set password
            wipeSession.current_operation = 'Setting temporary security password';
            const setPassCmd = `hdparm --user-master u --security-set-pass ${tempPassword} ${drive_info.device}`;
            await this.executeCommand(setPassCmd, wipeSession, 'Setting password', false);
        }

        // Execute wipe command
        await this.executeCommand(command, wipeSession, command_info.name);
        
        // Monitor sanitize progress if applicable
        if (method.includes('sanitize')) {
            await this.monitorHDParmProgress(wipeSession);
        }
    }

    async executeSoftwareWipe(wipeSession) {
        const { drive_info, command_info } = wipeSession;
        
        logger.warn(`💾 Software Wipe: ${command_info.name} on ${drive_info.device}`);
        
        const command = command_info.command.replace('{device}', drive_info.device);
        await this.executeCommand(command, wipeSession, command_info.name);
    }

    async executeCommand(command, wipeSession, operationName, monitorProgress = true) {
        return new Promise((resolve, reject) => {
            logger.info(`Executing: ${command}`);
            wipeSession.current_operation = operationName;
            
            const args = command.split(' ');
            const proc = spawn(args[0], args.slice(1), {
                stdio: ['pipe', 'pipe', 'pipe']
            });

            let progressData = '';

            if (monitorProgress) {
                proc.stdout.on('data', (data) => {
                    progressData += data.toString();
                    this.parseCommandProgress(wipeSession, data.toString());
                });

                proc.stderr.on('data', (data) => {
                    progressData += data.toString();
                    this.parseCommandProgress(wipeSession, data.toString());
                });
            }

            proc.on('close', (code) => {
                if (code === 0) {
                    wipeSession.progress = 100;
                    wipeSession.status = 'completed';
                    wipeSession.end_time = new Date().toISOString();
                    wipeSession.current_operation = 'Hardware wipe completed successfully';
                    
                    this.activeWipes.delete(wipeSession.id);
                    this.completedWipes.set(wipeSession.id, wipeSession);
                    
                    logger.info(`✅ Hardware wipe completed: ${wipeSession.id}`);
                    this.emit('wipeCompleted', wipeSession);
                    global.broadcast?.({ 
                        type: 'wipe_completed', 
                        session: this.sanitizeSessionForBroadcast(wipeSession)
                    });
                    
                    resolve(wipeSession);
                } else {
                    reject(new Error(`Command failed with exit code ${code}. Output: ${progressData}`));
                }
            });

            proc.on('error', (error) => {
                reject(error);
            });
        });
    }

    async monitorNVMeProgress(wipeSession) {
        const device = wipeSession.drive_info.device;
        let completed = false;
        let attempts = 0;
        const maxAttempts = 300; // 25 minutes max

        while (!completed && attempts < maxAttempts) {
            try {
                await new Promise(resolve => setTimeout(resolve, 5000)); // Wait 5 seconds
                
                const { stdout } = await this.executeCommand(
                    `nvme sanitize-log ${device} -H`,
                    wipeSession,
                    'Checking sanitize progress',
                    false
                );

                // Parse NVMe sanitize progress
                const progressMatch = stdout.match(/Sanitize Progress.*?(\d+)/);
                const statusMatch = stdout.match(/Most Recent Sanitize Command.*?(Completed Successfully|In Progress|Failed)/);

                if (progressMatch) {
                    const progress = Math.min(parseInt(progressMatch[1]) / 65535 * 100, 99);
                    wipeSession.progress = progress;
                    wipeSession.current_operation = `NVMe Sanitize: ${Math.round(progress)}% complete`;
                    
                    this.emit('wipeProgress', wipeSession);
                    global.broadcast?.({ 
                        type: 'wipe_progress', 
                        session: this.sanitizeSessionForBroadcast(wipeSession)
                    });
                }

                if (statusMatch && statusMatch[1] === 'Completed Successfully') {
                    completed = true;
                }

                attempts++;
            } catch (error) {
                logger.debug(`NVMe progress check failed: ${error.message}`);
                attempts++;
            }
        }
    }

    async monitorHDParmProgress(wipeSession) {
        const device = wipeSession.drive_info.device;
        let completed = false;
        let attempts = 0;
        const maxAttempts = 240; // 20 minutes max

        while (!completed && attempts < maxAttempts) {
            try {
                await new Promise(resolve => setTimeout(resolve, 5000)); // Wait 5 seconds
                
                const { stdout } = await this.executeCommand(
                    `hdparm --sanitize-status ${device}`,
                    wipeSession,
                    'Checking sanitize status',
                    false
                );

                if (stdout.includes('Sanitize Idle') && stdout.includes('Completed Without Error')) {
                    completed = true;
                } else if (stdout.includes('In Progress')) {
                    // Try to extract progress if available
                    const progressMatch = stdout.match(/(\d+)%/);
                    if (progressMatch) {
                        const progress = parseInt(progressMatch[1]);
                        wipeSession.progress = progress;
                        wipeSession.current_operation = `HDParm Sanitize: ${progress}% complete`;
                        
                        this.emit('wipeProgress', wipeSession);
                        global.broadcast?.({ 
                            type: 'wipe_progress', 
                            session: this.sanitizeSessionForBroadcast(wipeSession)
                        });
                    }
                }

                attempts++;
            } catch (error) {
                logger.debug(`HDParm progress check failed: ${error.message}`);
                attempts++;
            }
        }
    }

    parseCommandProgress(wipeSession, output) {
        // Parse dd progress
        const ddMatch = output.match(/(\d+) bytes.*copied.*?([\d.]+\s*[kMG]?B\/s)/);
        if (ddMatch && wipeSession.total_bytes > 0) {
            const bytesCopied = parseInt(ddMatch[1]);
            const transferRate = ddMatch[2];
            const progress = Math.min((bytesCopied / wipeSession.total_bytes) * 100, 99);
            
            wipeSession.progress = progress;
            wipeSession.bytes_processed = bytesCopied;
            wipeSession.current_operation = `Software wipe: ${Math.round(progress)}% (${transferRate})`;
            
            this.emit('wipeProgress', wipeSession);
            global.broadcast?.({ 
                type: 'wipe_progress', 
                session: this.sanitizeSessionForBroadcast(wipeSession)
            });
        }

        // Parse shred progress
        const shredMatch = output.match(/pass (\d+)\/(\d+).*?(\d+)%/);
        if (shredMatch) {
            const pass = parseInt(shredMatch[1]);
            const totalPasses = parseInt(shredMatch[2]);
            const passProgress = parseInt(shredMatch[3]);
            const overallProgress = ((pass - 1) / totalPasses) * 100 + (passProgress / totalPasses);
            
            wipeSession.progress = Math.min(overallProgress, 99);
            wipeSession.current_operation = `Shred: Pass ${pass}/${totalPasses} (${passProgress}%)`;
            
            this.emit('wipeProgress', wipeSession);
            global.broadcast?.({ 
                type: 'wipe_progress', 
                session: this.sanitizeSessionForBroadcast(wipeSession)
            });
        }
    }

    sanitizeSessionForBroadcast(session) {
        return {
            id: session.id,
            drive_id: session.drive_id,
            status: session.status,
            progress: session.progress,
            current_operation: session.current_operation,
            method: session.method,
            start_time: session.start_time,
            estimated_duration: session.estimated_duration
        };
    }

    getWipeStatus(wipeId) {
        return this.activeWipes.get(wipeId) || this.completedWipes.get(wipeId);
    }

    emergencyStop(wipeId) {
        const session = this.activeWipes.get(wipeId);
        if (session) {
            session.status = 'emergency_stopped';
            session.end_time = new Date().toISOString();
            session.current_operation = 'Emergency stop executed';
            
            this.activeWipes.delete(wipeId);
            this.completedWipes.set(wipeId, session);
            
            logger.warn(`🛑 Emergency stop: ${wipeId}`);
            return session;
        }
        return null;
    }

    getAllActiveWipes() {
        return Array.from(this.activeWipes.values());
    }
}

module.exports = new HardwareWipeEngine();
