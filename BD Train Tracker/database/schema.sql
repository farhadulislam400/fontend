-- BD Train Tracker: database schema (PostgreSQL)

CREATE TABLE roles (
  id SERIAL PRIMARY KEY,
  name VARCHAR(30) UNIQUE NOT NULL
);

CREATE TABLE stations (
  id SERIAL PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  code VARCHAR(10) UNIQUE NOT NULL,
  city VARCHAR(60)
);

CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  email VARCHAR(120) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role_id INT NOT NULL REFERENCES roles(id),
  assigned_station_id INT REFERENCES stations(id)
);

CREATE TABLE trains (
  id SERIAL PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  number VARCHAR(10) UNIQUE NOT NULL,
  off_day VARCHAR(15)
);

CREATE TABLE routes (
  id SERIAL PRIMARY KEY,
  train_id INT NOT NULL REFERENCES trains(id),
  name VARCHAR(100)
);

CREATE TABLE route_stops (
  id SERIAL PRIMARY KEY,
  route_id INT NOT NULL REFERENCES routes(id),
  station_id INT NOT NULL REFERENCES stations(id),
  stop_order INT NOT NULL,
  UNIQUE (route_id, stop_order)
);

CREATE TABLE timetable_versions (
  id SERIAL PRIMARY KEY,
  train_id INT NOT NULL REFERENCES trains(id),
  status VARCHAR(10) NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','pending','approved','rejected')),
  created_by INT REFERENCES users(id),
  approved_by INT REFERENCES users(id),
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE scheduled_stops (
  id SERIAL PRIMARY KEY,
  timetable_version_id INT NOT NULL REFERENCES timetable_versions(id),
  station_id INT NOT NULL REFERENCES stations(id),
  stop_order INT NOT NULL,
  arrival_time TIME,
  departure_time TIME,
  UNIQUE (timetable_version_id, stop_order)
);

CREATE TABLE platform_updates (
  id SERIAL PRIMARY KEY,
  train_id INT NOT NULL REFERENCES trains(id),
  station_id INT NOT NULL REFERENCES stations(id),
  platform_no VARCHAR(5) NOT NULL,
  updated_by INT NOT NULL REFERENCES users(id),
  updated_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE audit_log (
  id SERIAL PRIMARY KEY,
  user_id INT REFERENCES users(id),
  action VARCHAR(100) NOT NULL,
  details TEXT,
  created_at TIMESTAMP DEFAULT NOW()
);

INSERT INTO roles (name) VALUES
  ('Passenger'), ('Station Master'), ('Data Manager'), ('Admin');
