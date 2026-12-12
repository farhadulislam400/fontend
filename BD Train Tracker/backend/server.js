require('dotenv').config();
const path = require('path');
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const pool = require('./db');
const { auth, role } = require('./auth');

const app = express();
app.use(cors());
app.use(express.json());

// Serve the website from the same server: http://localhost:3000
app.use(express.static(path.join(__dirname, '..', 'frontend')));

/* ---------------- PUBLIC: stations, trains, search ---------------- */

app.get('/api/stations', async (req, res) => {
  res.json((await pool.query('SELECT id, name, code FROM stations ORDER BY name')).rows);
});

app.get('/api/trains', async (req, res) => {
  res.json((await pool.query('SELECT id, name, number FROM trains ORDER BY name, number')).rows);
});

// /api/trains/search?from=DHA&to=CTG
app.get('/api/trains/search', async (req, res) => {
  const { from, to } = req.query;
  const { rows } = await pool.query(`
    SELECT t.id, t.name, t.number, t.off_day,
           a.departure_time, b.arrival_time,
           to_char(CASE WHEN b.arrival_time >= a.departure_time
                 THEN b.arrival_time - a.departure_time
                 ELSE b.arrival_time - a.departure_time + interval '24 hours' END, 'HH24:MI') AS duration,
           (b.arrival_time < a.departure_time) AS next_day
    FROM trains t
    JOIN LATERAL (
      SELECT id FROM timetable_versions
      WHERE train_id = t.id AND status = 'approved'
      ORDER BY id DESC LIMIT 1) v ON true
    JOIN scheduled_stops a ON a.timetable_version_id = v.id
      AND a.station_id = (SELECT id FROM stations WHERE code = $1)
    JOIN scheduled_stops b ON b.timetable_version_id = v.id
      AND b.station_id = (SELECT id FROM stations WHERE code = $2)
    WHERE a.stop_order < b.stop_order
    ORDER BY a.departure_time`, [from, to]);
  res.json(rows);
});

// Stop list + platform ("Not announced" if none)
app.get('/api/trains/:id', async (req, res) => {
  const { rows } = await pool.query(`
    SELECT s.name AS station, s.id AS station_id, ss.stop_order, ss.arrival_time, ss.departure_time,
      COALESCE((SELECT platform_no FROM platform_updates p
                WHERE p.train_id = $1 AND p.station_id = ss.station_id
                ORDER BY updated_at DESC, id DESC LIMIT 1), 'Not announced') AS platform
    FROM scheduled_stops ss
    JOIN stations s ON s.id = ss.station_id
    WHERE ss.timetable_version_id = (
      SELECT id FROM timetable_versions
      WHERE train_id = $1 AND status = 'approved' ORDER BY id DESC LIMIT 1)
    ORDER BY ss.stop_order`, [req.params.id]);
  res.json(rows);
});

/* ---------------- PORTAL: all trains with origin/destination + platform ---------------- */

app.get('/api/portal/trains', async (req, res) => {
  const { rows } = await pool.query(`
    SELECT t.id, t.name, t.number, t.off_day,
           sa.name AS from_name, sa.code AS from_code, sa.id AS from_id,
           sb.name AS to_name,   sb.code AS to_code,
           to_char(a.departure_time, 'HH24:MI') AS departure,
           to_char(b.arrival_time,   'HH24:MI') AS arrival,
           to_char(CASE WHEN b.arrival_time >= a.departure_time
                 THEN b.arrival_time - a.departure_time
                 ELSE b.arrival_time - a.departure_time + interval '24 hours' END, 'HH24:MI') AS duration,
           (b.arrival_time < a.departure_time) AS next_day,
           p.platform_no, p.updated_at AS platform_updated_at, pu.name AS platform_updated_by
    FROM trains t
    JOIN LATERAL (SELECT id FROM timetable_versions
                  WHERE train_id = t.id AND status = 'approved'
                  ORDER BY id DESC LIMIT 1) v ON true
    JOIN LATERAL (SELECT * FROM scheduled_stops WHERE timetable_version_id = v.id
                  ORDER BY stop_order ASC LIMIT 1) a ON true
    JOIN LATERAL (SELECT * FROM scheduled_stops WHERE timetable_version_id = v.id
                  ORDER BY stop_order DESC LIMIT 1) b ON true
    JOIN stations sa ON sa.id = a.station_id
    JOIN stations sb ON sb.id = b.station_id
    LEFT JOIN LATERAL (SELECT platform_no, updated_at, updated_by FROM platform_updates
                       WHERE train_id = t.id AND station_id = a.station_id
                       ORDER BY updated_at DESC, id DESC LIMIT 1) p ON true
    LEFT JOIN users pu ON pu.id = p.updated_by
    ORDER BY a.departure_time, t.number`);
  res.json(rows);
});

/* ---------------- REGISTER / LOGIN ---------------- */

app.post('/api/register', async (req, res) => {
  const { name, email, password } = req.body;
  if (!name || !email || !password)
    return res.status(400).json({ error: 'Name, email and password required' });
  const hash = await bcrypt.hash(password, 10);
  try {
    await pool.query(
      `INSERT INTO users (name, email, password_hash, role_id)
       VALUES ($1,$2,$3,(SELECT id FROM roles WHERE name='Passenger'))`,
      [name, email, hash]);
    res.json({ message: 'Registered' });
  } catch {
    res.status(400).json({ error: 'Email already used' });
  }
});

app.post('/api/login', async (req, res) => {
  const { email, password } = req.body;
  const { rows } = await pool.query(
    `SELECT u.*, r.name AS role FROM users u
     JOIN roles r ON r.id = u.role_id WHERE email = $1`, [email]);
  const u = rows[0];
  if (!u || !(await bcrypt.compare(password || '', u.password_hash)))
    return res.status(401).json({ error: 'Wrong email or password' });
  const token = jwt.sign(
    { id: u.id, role: u.role, station: u.assigned_station_id },
    process.env.JWT_SECRET, { expiresIn: '8h' });
  res.json({ token, role: u.role });
});

app.get('/api/me', auth, async (req, res) => {
  const { rows } = await pool.query(
    `SELECT u.id, u.name, u.email, r.name AS role,
            s.id AS station_id, s.name AS station_name, s.code AS station_code
     FROM users u JOIN roles r ON r.id = u.role_id
     LEFT JOIN stations s ON s.id = u.assigned_station_id
     WHERE u.id = $1`, [req.user.id]);
  if (!rows[0]) return res.status(401).json({ error: 'Login required' });
  res.json(rows[0]);
});

/* ---------------- STATION MASTER: platform ---------------- */

app.post('/api/platform', auth, role('Station Master'), async (req, res) => {
  const { train_id, station_id, platform_no } = req.body;
  if (station_id !== req.user.station)
    return res.status(403).json({ error: 'Not your station' });
  if (!platform_no)
    return res.status(400).json({ error: 'Platform number required' });
  await pool.query(
    `INSERT INTO platform_updates (train_id, station_id, platform_no, updated_by)
     VALUES ($1,$2,$3,$4)`, [train_id, station_id, platform_no, req.user.id]);
  await pool.query(
    `INSERT INTO audit_log (user_id, action, details) VALUES ($1,$2,$3)`,
    [req.user.id, 'PLATFORM_UPDATE',
     `train ${train_id}, station ${station_id}, platform ${platform_no}`]);
  res.json({ message: 'Platform updated' });
});

/* ---------------- DATA MANAGER: submit timetable ---------------- */

app.post('/api/timetables', auth, role('Data Manager'), async (req, res) => {
  const { train_id, stops, reason } = req.body;
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const v = await c.query(
      `INSERT INTO timetable_versions (train_id, status, created_by)
       VALUES ($1,'pending',$2) RETURNING id`, [train_id, req.user.id]);
    for (const s of stops)
      await c.query(
        `INSERT INTO scheduled_stops
           (timetable_version_id, station_id, stop_order, arrival_time, departure_time)
         VALUES ($1,$2,$3,$4,$5)`,
        [v.rows[0].id, s.station_id, s.stop_order, s.arrival_time, s.departure_time]);
    await c.query(
      `INSERT INTO audit_log (user_id, action, details)
       SELECT $1, 'TIMETABLE_PROPOSAL', 'version ' || $2::text || ' | train ' || number || ' | ' || $3::text
       FROM trains WHERE id = $4`,
      [req.user.id, v.rows[0].id, reason || '-', train_id]);
    await c.query('COMMIT');
    res.json({ message: 'Submitted for approval', id: v.rows[0].id });
  } catch (e) {
    await c.query('ROLLBACK');
    res.status(400).json({ error: 'Invalid data' });
  } finally {
    c.release();
  }
});

app.get('/api/my/proposals', auth, role('Data Manager'), async (req, res) => {
  const { rows } = await pool.query(
    `SELECT v.id, v.status, v.created_at, t.name, t.number,
       (SELECT to_char(departure_time,'HH24:MI') FROM scheduled_stops WHERE timetable_version_id=v.id ORDER BY stop_order ASC LIMIT 1) AS new_dep,
       (SELECT to_char(arrival_time,'HH24:MI')   FROM scheduled_stops WHERE timetable_version_id=v.id ORDER BY stop_order DESC LIMIT 1) AS new_arr,
       (SELECT details FROM audit_log WHERE action='TIMETABLE_PROPOSAL' AND details LIKE 'version ' || v.id || ' |%' LIMIT 1) AS note
     FROM timetable_versions v JOIN trains t ON t.id = v.train_id
     WHERE v.created_by = $1 ORDER BY v.id DESC LIMIT 20`, [req.user.id]);
  res.json(rows);
});

/* ---------------- ADMIN ---------------- */

app.get('/api/admin/pending', auth, role('Admin'), async (req, res) => {
  const { rows } = await pool.query(
    `SELECT v.id, t.name, t.number, v.created_at, u.name AS proposed_by,
       (SELECT to_char(departure_time,'HH24:MI') FROM scheduled_stops WHERE timetable_version_id=v.id ORDER BY stop_order ASC LIMIT 1) AS new_dep,
       (SELECT to_char(arrival_time,'HH24:MI')   FROM scheduled_stops WHERE timetable_version_id=v.id ORDER BY stop_order DESC LIMIT 1) AS new_arr,
       (SELECT to_char(departure_time,'HH24:MI') FROM scheduled_stops WHERE timetable_version_id=
          (SELECT id FROM timetable_versions WHERE train_id=v.train_id AND status='approved' ORDER BY id DESC LIMIT 1)
          ORDER BY stop_order ASC LIMIT 1) AS old_dep,
       (SELECT details FROM audit_log WHERE action='TIMETABLE_PROPOSAL' AND details LIKE 'version ' || v.id || ' |%' LIMIT 1) AS note
     FROM timetable_versions v
     JOIN trains t ON t.id = v.train_id
     LEFT JOIN users u ON u.id = v.created_by
     WHERE v.status = 'pending' ORDER BY v.id`);
  res.json(rows);
});

app.post('/api/admin/timetables/:id/:decision', auth, role('Admin'), async (req, res) => {
  if (!['approve', 'reject'].includes(req.params.decision))
    return res.status(400).json({ error: 'Use approve or reject' });
  const status = req.params.decision === 'approve' ? 'approved' : 'rejected';
  await pool.query(
    `UPDATE timetable_versions SET status=$1, approved_by=$2 WHERE id=$3`,
    [status, req.user.id, req.params.id]);
  await pool.query(
    `INSERT INTO audit_log (user_id, action, details) VALUES ($1,$2,$3)`,
    [req.user.id, 'TIMETABLE_' + status.toUpperCase(), 'version ' + req.params.id]);
  res.json({ message: status });
});

app.get('/api/admin/users', auth, role('Admin'), async (req, res) => {
  const { rows } = await pool.query(
    `SELECT u.id, u.name, u.email, r.name AS role
     FROM users u JOIN roles r ON r.id = u.role_id ORDER BY u.id`);
  res.json(rows);
});

app.get('/api/admin/audit', auth, role('Admin'), async (req, res) => {
  const { rows } = await pool.query(
    `SELECT a.id, a.user_id, a.action, a.details, a.created_at, u.name AS actor, r.name AS role
     FROM audit_log a
     LEFT JOIN users u ON u.id = a.user_id
     LEFT JOIN roles r ON r.id = u.role_id
     ORDER BY a.id DESC LIMIT 50`);
  res.json(rows);
});

/* ---------------- START ---------------- */

const port = process.env.PORT || 3000;
app.listen(port, () => console.log('Server running: http://localhost:' + port));
