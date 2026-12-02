-- migrate:up
CREATE TABLE obs_device (
  id          serial PRIMARY KEY,
  provider    text NOT NULL,
  name        text NOT NULL,
  num_qubits  integer NOT NULL CHECK (num_qubits > 0),
  processor   text,
  two_q_gate  text NOT NULL,
  dt_ns       double precision,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, name)
);

-- One row per device per calibration timestamp; the collector relies on this for idempotency.
CREATE TABLE obs_snapshot (
  id            bigserial PRIMARY KEY,
  device_id     integer NOT NULL REFERENCES obs_device (id) ON DELETE CASCADE,
  source        text NOT NULL CHECK (source IN ('fake', 'ibm')),
  calibrated_at timestamptz NOT NULL,
  fetched_at    timestamptz NOT NULL,
  UNIQUE (device_id, calibrated_at)
);

CREATE TABLE obs_qubit (
  snapshot_id      bigint NOT NULL REFERENCES obs_snapshot (id) ON DELETE CASCADE,
  qubit            integer NOT NULL CHECK (qubit >= 0),
  operational      boolean NOT NULL,
  t1_us            double precision,
  t2_us            double precision,
  frequency_ghz    double precision,
  readout_error    double precision,
  prob_meas0_prep1 double precision,
  prob_meas1_prep0 double precision,
  readout_ns       double precision,
  sx_error         double precision,
  sx_ns            double precision,
  PRIMARY KEY (snapshot_id, qubit)
);

CREATE TABLE obs_edge (
  snapshot_id  bigint NOT NULL REFERENCES obs_snapshot (id) ON DELETE CASCADE,
  q0           integer NOT NULL,
  q1           integer NOT NULL,
  gate         text NOT NULL,
  operational  boolean NOT NULL,
  error        double precision,
  duration_ns  double precision,
  PRIMARY KEY (snapshot_id, q0, q1, gate)
);

CREATE TABLE obs_collect_run (
  id          bigserial PRIMARY KEY,
  source      text NOT NULL,
  started_at  timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  devices     integer NOT NULL DEFAULT 0,
  inserted    integer NOT NULL DEFAULT 0,
  error       text
);

-- migrate:down
DROP TABLE obs_collect_run;
DROP TABLE obs_edge;
DROP TABLE obs_qubit;
DROP TABLE obs_snapshot;
DROP TABLE obs_device;
