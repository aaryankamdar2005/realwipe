/**
 * Utility functions for formatting data in human-readable formats
 */

function formatBytes(bytes, decimals = 2) {
    if (bytes === 0) return '0 Bytes';
    if (isNaN(bytes) || bytes < 0) return 'Invalid';
    
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB', 'ZB', 'YB'];
    
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

function formatDuration(seconds) {
    if (isNaN(seconds) || seconds <= 0) return '0s';
    
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    
    let result = '';
    if (hours > 0) result += `${hours}h `;
    if (minutes > 0) result += `${minutes}m `;
    if (secs > 0 || result === '') result += `${secs}s`;
    
    return result.trim();
}

function formatTransferRate(bytesPerSecond) {
    if (!bytesPerSecond || bytesPerSecond <= 0) return '0 B/s';
    return formatBytes(bytesPerSecond) + '/s';
}

function sanitizeString(str) {
    if (typeof str !== 'string') return '';
    
    const htmlEscapeMap = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#x27;',
        '/': '&#x2F;',
        '`': '&#x60;'
    };
    
    return str.replace(/[&<>"'/`]/g, function(match) {
        return htmlEscapeMap[match];
    });
}

function formatProgress(current, total) {
    if (!total || total <= 0) return '0%';
    const percentage = Math.min((current / total) * 100, 100);
    return `${percentage.toFixed(1)}%`;
}

function generateDriveId(prefix, index) {
    const timestamp = Date.now();
    return `${prefix}_${index}_${timestamp}`;
}

function formatTimestamp(timestamp) {
    if (!timestamp) return 'Unknown';
    
    const date = new Date(timestamp);
    return date.toLocaleString('en-US', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
    });
}

module.exports = {
    formatBytes,
    formatDuration,
    formatTransferRate,
    sanitizeString,
    formatProgress,
    generateDriveId,
    formatTimestamp
};
