
const Database = require('better-sqlite3');

const db = new Database('./northpoint.db');

// Enable database protection and performance settings
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Create all NorthPoint database tables
db.exec(`
  CREATE TABLE IF NOT EXISTS employees (
    user_id TEXT PRIMARY KEY,
    username TEXT,
    position TEXT DEFAULT 'Applicant',
    department TEXT DEFAULT 'Transportation',
    hire_date TEXT DEFAULT CURRENT_TIMESTAMP,
    status TEXT DEFAULT 'Active'
  );

  CREATE TABLE IF NOT EXISTS warnings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    moderator_id TEXT NOT NULL,
    reason TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS moderation_cases (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    moderator_id TEXT NOT NULL,
    action TEXT NOT NULL,
    reason TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS staff_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    staff_id TEXT NOT NULL,
    action TEXT NOT NULL,
    details TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reporter_id TEXT NOT NULL,
    reported_id TEXT,
    reason TEXT NOT NULL,
    status TEXT DEFAULT 'Open',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS routes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    route_name TEXT NOT NULL,
    driver_id TEXT,
    bus_number TEXT,
    details TEXT,
    status TEXT DEFAULT 'Active'
  );

  CREATE TABLE IF NOT EXISTS fleet (
    bus_number TEXT PRIMARY KEY,
    bus_model TEXT,
    status TEXT DEFAULT 'Available',
    assigned_driver TEXT
  );

  CREATE TABLE IF NOT EXISTS dispatch_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    dispatcher_id TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
`);

console.log('NorthPoint database initialized successfully!');

module.exports = db;
