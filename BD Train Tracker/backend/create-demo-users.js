// Creates 4 demo users (password for all: 123456)
require('dotenv').config();
const bcrypt = require('bcrypt');
const pool = require('./db');

const users = [
  ['Admin User', 'admin@test.com', 'Admin', null],
  ['Station Master Dhaka', 'sm@test.com', 'Station Master', 'DHA'],
  ['Data Manager', 'dm@test.com', 'Data Manager', null],
  ['Passenger', 'p@test.com', 'Passenger', null],
];

(async () => {
  const hash = await bcrypt.hash('123456', 10);
  for (const [name, email, role, station] of users) {
    await pool.query(
      `INSERT INTO users (name, email, password_hash, role_id, assigned_station_id)
       VALUES ($1, $2, $3,
         (SELECT id FROM roles WHERE name = $4),
         (SELECT id FROM stations WHERE code = $5))
       ON CONFLICT (email) DO NOTHING`,
      [name, email, hash, role, station]);
    console.log('OK:', email, '(' + role + ')');
  }
  await pool.end();
})().catch(e => { console.error(e.message); process.exit(1); });
