In Postman:

New Request → GET

URL: http://localhost:3000/api/drives

Send

You'll see your real drives:

json
{
  "drives": [
    {
      "id": "windows_disk_1",
      "name": "hp v112b",
      "size_human": "7.61 GB",
      "is_usb": true,
      "safe_for_wiping": true
    }
  ]
}
Copy the "id": "windows_disk_1" for your USB drive!

Step 2: Start DESTRUCTIVE Wipe (⚠️ IRREVERSIBLE!)
In Postman:

New Request → POST

URL: http://localhost:3000/api/wipe/start

Headers:

Content-Type: application/json

Body → Raw → JSON:

json
{
  "drive_id": "windows_disk_1",
  "method": "auto",
  "operator": "your.email@domain.com",
  "confirmed_destructive": true,
  "safety_acknowledgment": "I understand this will permanently destroy all data using hardware-level commands",
  "emergency_contact": "+1-555-0123",
  "ticket_number": "SIH-DEMO-001"
}
Click Send

Step 3: Monitor Real-Time Progress
Copy the session ID from wipe response:

json
{
  "success": true,
  "wipe_session": {
    "id": "wipe_abc123_def456",
    "status": "running"
  }
}