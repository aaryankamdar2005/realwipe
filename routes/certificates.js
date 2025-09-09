const express = require('express');
const router = express.Router();
const certificateGenerator = require('../services/certificateGenerator');
const logger = require('../utils/logger');

// POST /api/certificates/generate - Generate destruction certificate
router.post('/generate', async (req, res) => {
    try {
        const { 
            wipe_session_id, 
            privacy_mode = false, 
            operator, 
            organization 
        } = req.body;
        
        if (!wipe_session_id) {
            return res.status(400).json({
                success: false,
                error: 'wipe_session_id required',
                example: {
                    wipe_session_id: 'uuid-of-completed-wipe-session',
                    privacy_mode: false,
                    operator: 'admin@company.com',
                    organization: 'IT Department'
                }
            });
        }

        // Mock wipe session data (replace with actual database lookup)
        const mockWipeSession = {
            id: wipe_session_id,
            status: 'completed',
            drive_info: {
                device: '/dev/sdb',
                name: 'SanDisk Ultra USB 3.0 32GB',
                size: 32000000000,
                size_human: '29.8 GB',
                serial: 'SU3S48A1B2C3D4E5',
                type: 'USB_DRIVE'
            },
            method: 'nvme_sanitize_crypto',
            command_info: {
                name: 'NVMe Cryptographic Sanitize',
                nist_category: 'Purge',
                effectiveness: '100%'
            },
            start_time: new Date(Date.now() - 180000).toISOString(), // 3 minutes ago
            end_time: new Date().toISOString(),
            operator: operator || 'admin@securewipe.com',
            progress: 100,
            bytes_processed: 32000000000
        };

        const certificate = await certificateGenerator.generateCertificate(
            mockWipeSession,
            { 
                privacy_mode, 
                operator, 
                organization 
            }
        );

        logger.info(`Certificate generated: ${certificate.certificate_id}`);

        res.json({
            success: true,
            message: 'Secure data destruction certificate generated successfully',
            certificate: certificate,
            verification: {
                certificate_id: certificate.certificate_id,
                verification_url: `/api/certificates/verify/${certificate.certificate_id}`,
                download_url: `/api/certificates/download/${certificate.certificate_id}`,
                qr_code_data: certificateGenerator.generateQRCodeData(certificate.certificate_id)
            },
            compliance_info: {
                standard: certificate.compliance.standard,
                category: certificate.compliance.category,
                meets_nist_requirements: certificate.compliance.meets_requirements,
                effectiveness: certificate.compliance.effectiveness_rating
            }
        });

    } catch (error) {
        logger.error('Certificate generation failed:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to generate certificate',
            details: error.message
        });
    }
});

// GET /api/certificates/verify/:id - Verify certificate authenticity
router.get('/verify/:id', async (req, res) => {
    try {
        const certificateId = req.params.id;
        const verification = await certificateGenerator.verifyCertificate(certificateId);

        if (verification.valid) {
            res.json({
                success: true,
                verification_status: 'VALID',
                certificate_details: {
                    certificate_id: verification.certificate_id,
                    generated_at: verification.generated_at,
                    wipe_session_id: verification.wipe_session_id,
                    device_model: verification.device_model,
                    wipe_method: verification.wipe_method,
                    nist_compliance: verification.nist_compliance,
                    operator: verification.operator
                },
                signature_verification: verification.signature_verification,
                compliance: {
                    standard: 'NIST SP 800-88 Rev. 1',
                    category: verification.nist_compliance,
                    verified: true
                },
                organization: {
                    name: 'SecureWipe Production System',
                    project: 'Smart India Hackathon 2025'
                }
            });
        } else {
            res.status(404).json({
                success: false,
                verification_status: 'INVALID',
                error: verification.error || 'Certificate verification failed',
                certificate_id: certificateId
            });
        }

    } catch (error) {
        logger.error('Certificate verification error:', error);
        res.status(500).json({
            success: false,
            error: 'Certificate verification service error'
        });
    }
});

// GET /api/certificates/download/:id - Download certificate
router.get('/download/:id', async (req, res) => {
    try {
        const certificateId = req.params.id;
        const certificate = certificateGenerator.getCertificate(certificateId);

        if (!certificate) {
            return res.status(404).json({
                success: false,
                error: 'Certificate not found'
            });
        }

        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Content-Disposition', `attachment; filename="securewipe-certificate-${certificateId}.json"`);
        
        res.json(certificate);

    } catch (error) {
        logger.error('Certificate download failed:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to download certificate'
        });
    }
});

// GET /api/certificates/summary - Get certificate system summary
router.get('/summary', async (req, res) => {
    try {
        const summary = await certificateGenerator.generateCertificateSummary();

        res.json({
            success: true,
            certificate_system: summary,
            capabilities: {
                digital_signatures: true,
                nist_compliance: true,
                qr_code_generation: true,
                privacy_mode: true,
                cryptographic_verification: true
            },
            supported_formats: ['JSON', 'Digital Certificate'],
            verification_methods: ['Cryptographic Signature', 'Hash Verification']
        });

    } catch (error) {
        logger.error('Certificate summary failed:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to generate certificate summary'
        });
    }
});

module.exports = router;
