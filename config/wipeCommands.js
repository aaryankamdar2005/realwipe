// Production-grade hardware wipe commands
module.exports = {
    // NVMe SSD Commands
    NVME_COMMANDS: {
        sanitize_crypto: {
            command: 'nvme sanitize -a 1 {device}',
            name: 'NVMe Cryptographic Sanitize',
            description: 'Hardware crypto-erase - destroys encryption keys (seconds)',
            nist_category: 'Purge',
            estimated_time: 30,
            effectiveness: '100%'
        },
        sanitize_block: {
            command: 'nvme sanitize -a 2 {device}',
            name: 'NVMe Block Erase Sanitize',
            description: 'Hardware block-level erase of all NAND flash (minutes)',
            nist_category: 'Purge',
            estimated_time: 600,
            effectiveness: '100%'
        },
        sanitize_overwrite: {
            command: 'nvme sanitize -a 3 {device}',
            name: 'NVMe Overwrite Sanitize',
            description: 'Hardware pattern overwrite with verification',
            nist_category: 'Clear',
            estimated_time: 1800,
            effectiveness: '100%'
        },
        format_secure: {
            command: 'nvme format -s 1 {device}',
            name: 'NVMe Secure Format',
            description: 'Secure format with crypto-erase',
            nist_category: 'Purge',
            estimated_time: 120,
            effectiveness: '99.9%'
        }
    },

    // SATA/SCSI Drive Commands (hdparm)
    HDPARM_COMMANDS: {
        sanitize_crypto: {
            command: 'hdparm --yes-i-know-what-i-am-doing --sanitize-crypto-scramble {device}',
            name: 'SATA Cryptographic Scramble',
            description: 'Hardware crypto-erase for self-encrypting drives',
            nist_category: 'Purge',
            estimated_time: 60,
            effectiveness: '100%'
        },
        sanitize_block: {
            command: 'hdparm --yes-i-know-what-i-am-doing --sanitize-block-erase {device}',
            name: 'SATA Block Erase',
            description: 'Hardware block erase for SSDs',
            nist_category: 'Purge',
            estimated_time: 1800,
            effectiveness: '100%'
        },
        sanitize_overwrite: {
            command: 'hdparm --yes-i-know-what-i-am-doing --sanitize-overwrite {device}',
            name: 'SATA Sanitize Overwrite',
            description: 'Hardware overwrite sanitization',
            nist_category: 'Clear',
            estimated_time: 3600,
            effectiveness: '99.9%'
        },
        secure_erase_enhanced: {
            command: 'hdparm --user-master u --security-erase-enhanced {password} {device}',
            name: 'ATA Enhanced Secure Erase',
            description: 'Hardware secure erase with enhanced patterns',
            nist_category: 'Purge',
            estimated_time: 7200,
            effectiveness: '99.9%'
        },
        secure_erase: {
            command: 'hdparm --user-master u --security-erase {password} {device}',
            name: 'ATA Secure Erase',
            description: 'Hardware secure erase (standard)',
            nist_category: 'Clear',
            estimated_time: 3600,
            effectiveness: '99%'
        }
    },

    // Software fallback commands
    SOFTWARE_COMMANDS: {
        dd_zero: {
            command: 'dd if=/dev/zero of={device} bs=4M status=progress',
            name: 'DD Zero Fill',
            description: 'Software overwrite with zeros',
            nist_category: 'Clear',
            estimated_time: 7200,
            effectiveness: '95%'
        },
        dd_random: {
            command: 'dd if=/dev/urandom of={device} bs=4M status=progress',
            name: 'DD Random Overwrite',
            description: 'Software overwrite with random data',
            nist_category: 'Clear',
            estimated_time: 10800,
            effectiveness: '98%'
        },
        shred_dod: {
            command: 'shred -vfz -n 3 {device}',
            name: 'Shred DoD 3-Pass',
            description: 'DoD 5220.22-M standard (3 passes)',
            nist_category: 'Clear',
            estimated_time: 14400,
            effectiveness: '99%'
        },
        shred_gutmann: {
            command: 'shred -vfz -n 35 {device}',
            name: 'Shred Gutmann 35-Pass',
            description: 'Gutmann method (35 passes) - maximum security',
            nist_category: 'Clear',
            estimated_time: 86400,
            effectiveness: '99.9%'
        }
    },

    // Windows-specific commands
    WINDOWS_COMMANDS: {
        cipher_wipe: {
            command: 'cipher /w:{drive}',
            name: 'Windows Cipher Wipe',
            description: 'Windows built-in secure deletion',
            nist_category: 'Clear',
            estimated_time: 3600,
            effectiveness: '90%'
        },
        sdelete: {
            command: 'sdelete -p 3 -s -z {drive}',
            name: 'SDelete 3-Pass',
            description: 'Microsoft SDelete utility (3 passes)',
            nist_category: 'Clear',
            estimated_time: 7200,
            effectiveness: '95%'
        }
    },

    // Command validation patterns
    VALIDATION: {
        nvme_device_pattern: /^\/dev\/nvme\d+n\d+$/,
        sata_device_pattern: /^\/dev\/sd[a-z]+$/,
        windows_device_pattern: /^\\\\\.\\PHYSICALDRIVE\d+$/,
        dangerous_devices: ['/dev/sda', '/dev/nvme0n1', '\\\\.\\PHYSICALDRIVE0']
    }
};
