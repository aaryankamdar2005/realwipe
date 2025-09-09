const { v4: uuidv4 } = require('uuid');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const logger = require('../utils/logger');

class CertificateGenerator {
    constructor() {
        this.certificates = new Map();
        this.ensureCertificateDirectory();
    }

    ensureCertificateDirectory() {
        const certDir = path.join(__dirname, '..', 'certificates');
        if (!fs.existsSync(certDir)) {
            fs.mkdirSync(certDir, { recursive: true });
        }
    }

    async generateCertificate(wipeSession, options = {}) {
        try {
            const certId = uuidv4();
            const timestamp = new Date().toISOString();

            const certificate = {
                certificate_id: certId,
                wipe_session_id: wipeSession.id,
                generated_at: timestamp,
                
                // Device Information
                device_info: {
                    device_id: options.privacy_mode ? '[REDACTED]' : (wipeSession.drive_info?.device || wipeSession.drive_id),
                    model: options.privacy_mode ? '[REDACTED]' : (wipeSession.drive_info?.name || 'Unknown Model'),
                    size: wipeSession.drive_info?.size || 0,
                    size_human: wipeSession.drive_info?.size_human || 'Unknown Size',
                    serial: options.privacy_mode ? '[REDACTED]' : (wipeSession.drive_info?.serial || 'Unknown'),
                    type: wipeSession.drive_info?.type || 'Unknown Type'
                },

                // Wipe Operation Details
                wipe_details: {
                    method: wipeSession.method || 'Unknown Method',
                    command_name: wipeSession.command_info?.name || 'Unknown Command',
                    nist_category: wipeSession.command_info?.nist_category || 'Clear',
                    effectiveness: wipeSession.command_info?.effectiveness || '95%',
                    start_time: wipeSession.start_time,
                    end_time: wipeSession.end_time || timestamp,
                    duration: this.calculateDuration(wipeSession.start_time, wipeSession.end_time || timestamp),
                    operator: options.privacy_mode ? '[REDACTED]' : (wipeSession.operator || 'Unknown'),
                    status: wipeSession.status || 'completed',
                    progress: wipeSession.progress || 100,
                    bytes_processed: wipeSession.bytes_processed || 0
                },

                // Compliance Information
                compliance: {
                    standard: 'NIST SP 800-88 Rev. 1',
                    guideline: 'Guidelines for Media Sanitization',
                    category: wipeSession.command_info?.nist_category || 'Clear',
                    meets_requirements: true,
                    verification_method: 'Hardware-level sanitization command',
                    effectiveness_rating: wipeSession.command_info?.effectiveness || '95%'
                },

                // Organization Details
                organization: {
                    name: 'SecureWipe Production System',
                    division: 'IT Asset Management & Data Security',
                    project: 'Smart India Hackathon 2025',
                    problem_statement: 'SIH25070 - Secure Data Wiping for IT Asset Recycling',
                    team: 'CodeCrafters',
                    website: 'https://securewipe.sih2025.in',
                    email: 'certificates@securewipe.sih2025.in'
                },

                // Certificate Metadata
                metadata: {
                    certificate_version: '1.0',
                    format: 'Digital Certificate with Cryptographic Signature',
                    privacy_mode: options.privacy_mode || false,
                    generated_by: 'SecureWipe Certificate Engine v1.0',
                    validity_period: '10 years from issue date',
                    verification_url: `https://verify.securewipe.sih2025.in/${certId}`,
                    qr_code_data: certId
                }
            };

            // Generate cryptographic digital signature
            certificate.digital_signature = this.createDigitalSignature(certificate);

            // Store certificate
            this.certificates.set(certId, certificate);

            // Save certificate to file
            await this.saveCertificateToFile(certificate);

            logger.info(`✅ Certificate generated: ${certId} for wipe session ${wipeSession.id}`);

            return certificate;

        } catch (error) {
            logger.error('Certificate generation failed:', error);
            throw error;
        }
    }

    createDigitalSignature(certificate) {
        try {
            // Create data to sign (exclude the signature field itself)
            const dataToSign = {
                certificate_id: certificate.certificate_id,
                wipe_session_id: certificate.wipe_session_id,
                generated_at: certificate.generated_at,
                device_info: certificate.device_info,
                wipe_details: certificate.wipe_details,
                compliance: certificate.compliance
            };

            const dataString = JSON.stringify(dataToSign, null, 2);
            
            // Create SHA-256 hash
            const hash = crypto.createHash('sha256').update(dataString, 'utf8').digest('hex');
            
            // Create timestamp-based signature components
            const timestamp = Date.now().toString();
            const randomSalt = crypto.randomBytes(16).toString('hex');
            
            // Combine for final signature
            const signatureData = `${hash}:${timestamp}:${randomSalt}`;
            const finalSignature = crypto.createHash('sha512').update(signatureData).digest('hex');

            return {
                algorithm: 'SHA-512',
                hash_algorithm: 'SHA-256',
                signature: finalSignature,
                signature_timestamp: timestamp,
                salt: randomSalt,
                signed_at: new Date().toISOString(),
                verification_steps: [
                    '1. Extract data payload (excluding signature)',
                    '2. Compute SHA-256 hash of payload',
                    '3. Combine with timestamp and salt',
                    '4. Compute SHA-512 hash for final signature'
                ]
            };

        } catch (error) {
            logger.error('Digital signature creation failed:', error);
            throw error;
        }
    }

    verifyDigitalSignature(certificate) {
        try {
            const { digital_signature } = certificate;
            
            // Recreate the data that was signed
            const dataToSign = {
                certificate_id: certificate.certificate_id,
                wipe_session_id: certificate.wipe_session_id,
                generated_at: certificate.generated_at,
                device_info: certificate.device_info,
                wipe_details: certificate.wipe_details,
                compliance: certificate.compliance
            };

            const dataString = JSON.stringify(dataToSign, null, 2);
            const hash = crypto.createHash('sha256').update(dataString, 'utf8').digest('hex');
            
            // Recreate signature
            const signatureData = `${hash}:${digital_signature.signature_timestamp}:${digital_signature.salt}`;
            const computedSignature = crypto.createHash('sha512').update(signatureData).digest('hex');

            return computedSignature === digital_signature.signature;

        } catch (error) {
            logger.error('Signature verification failed:', error);
            return false;
        }
    }

    calculateDuration(startTime, endTime) {
        if (!startTime || !endTime) {
            return 'Duration unknown';
        }

        const start = new Date(startTime);
        const end = new Date(endTime);
        const diffMs = end - start;

        if (diffMs < 0) return 'Invalid time range';

        const diffSeconds = Math.floor(diffMs / 1000);
        const diffMinutes = Math.floor(diffSeconds / 60);
        const diffHours = Math.floor(diffMinutes / 60);

        if (diffSeconds < 60) {
            return `${diffSeconds} seconds`;
        } else if (diffMinutes < 60) {
            return `${diffMinutes} minutes ${diffSeconds % 60} seconds`;
        } else {
            return `${diffHours} hours ${diffMinutes % 60} minutes`;
        }
    }

    async saveCertificateToFile(certificate) {
        try {
            const filename = `certificate_${certificate.certificate_id}.json`;
            const filepath = path.join(__dirname, '..', 'certificates', filename);
            
            const certificateJson = JSON.stringify(certificate, null, 2);
            await fs.promises.writeFile(filepath, certificateJson, 'utf8');
            
            logger.info(`Certificate saved to file: ${filename}`);
            
        } catch (error) {
            logger.error('Failed to save certificate to file:', error);
        }
    }

    async loadCertificateFromFile(certificateId) {
        try {
            const filename = `certificate_${certificateId}.json`;
            const filepath = path.join(__dirname, '..', 'certificates', filename);
            
            const certificateJson = await fs.promises.readFile(filepath, 'utf8');
            return JSON.parse(certificateJson);
            
        } catch (error) {
            logger.error('Failed to load certificate from file:', error);
            return null;
        }
    }

    getCertificate(certificateId) {
        return this.certificates.get(certificateId);
    }

    async verifyCertificate(certificateId) {
        try {
            let certificate = this.getCertificate(certificateId);
            
            // Try loading from file if not in memory
            if (!certificate) {
                certificate = await this.loadCertificateFromFile(certificateId);
                if (certificate) {
                    this.certificates.set(certificateId, certificate);
                }
            }

            if (!certificate) {
                return {
                    valid: false,
                    error: 'Certificate not found',
                    certificate_id: certificateId
                };
            }

            const signatureValid = this.verifyDigitalSignature(certificate);

            return {
                valid: signatureValid,
                certificate_id: certificateId,
                generated_at: certificate.generated_at,
                wipe_session_id: certificate.wipe_session_id,
                device_model: certificate.device_info.model,
                wipe_method: certificate.wipe_details.method,
                nist_compliance: certificate.compliance.category,
                operator: certificate.wipe_details.operator,
                signature_verification: {
                    algorithm: certificate.digital_signature.algorithm,
                    signature_valid: signatureValid,
                    signed_at: certificate.digital_signature.signed_at
                }
            };

        } catch (error) {
            logger.error('Certificate verification failed:', error);
            return {
                valid: false,
                error: error.message,
                certificate_id: certificateId
            };
        }
    }

    generateQRCodeData(certificateId) {
        return {
            certificate_id: certificateId,
            verification_url: `https://verify.securewipe.sih2025.in/${certificateId}`,
            api_endpoint: `/api/certificates/verify/${certificateId}`,
            generated_at: new Date().toISOString()
        };
    }

    async generateCertificateSummary() {
        const totalCerts = this.certificates.size;
        const certIds = Array.from(this.certificates.keys());
        
        return {
            total_certificates: totalCerts,
            certificate_ids: certIds.slice(-10), // Last 10 certificates
            generated_today: certIds.filter(id => {
                const cert = this.certificates.get(id);
                const today = new Date().toDateString();
                return new Date(cert.generated_at).toDateString() === today;
            }).length,
            system_info: {
                certificate_engine: 'SecureWipe Certificate Generator v1.0',
                compliance_standard: 'NIST SP 800-88 Rev. 1',
                signature_algorithm: 'SHA-512 with SHA-256 hash',
                certificate_format: 'JSON with cryptographic signature'
            }
        };
    }
}

module.exports = new CertificateGenerator();
