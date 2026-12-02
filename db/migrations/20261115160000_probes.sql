-- migrate:up
-- One row per probe set: predicted from one calibration, measured on Aer with its noise or on the QPU.
CREATE TABLE probe_run (
  id                 bigserial PRIMARY KEY,
  device             text NOT NULL,
  snapshot_id        bigint REFERENCES obs_snapshot (id) ON DELETE SET NULL,
  calibrated_at      timestamptz NOT NULL,
  calibration_source text NOT NULL CHECK (calibration_source IN ('fake', 'ibm')),
  source             text NOT NULL CHECK (source IN ('simulated', 'ibm')),
  status             text NOT NULL CHECK (status IN ('pending', 'done', 'failed')),
  job_id             text,
  shots              integer NOT NULL CHECK (shots > 0),
  seconds_estimated  double precision NOT NULL,
  seconds_used       double precision,
  error              text,
  created_at         timestamptz NOT NULL DEFAULT now(),
  finished_at        timestamptz,
  CHECK (source = 'simulated' OR job_id IS NOT NULL)
);
CREATE INDEX probe_run_device ON probe_run (device, created_at DESC);

CREATE TABLE probe_result (
  run_id       bigint NOT NULL REFERENCES probe_run (id) ON DELETE CASCADE,
  position     integer NOT NULL,
  name         text NOT NULL,
  family       text NOT NULL CHECK (family IN ('bell', 'ghz', 'mirror')),
  width        integer NOT NULL CHECK (width > 0),
  depth        integer,
  seed         integer,
  qubits       integer[] NOT NULL,
  two_q_gates  integer NOT NULL,
  duration_us  double precision,
  expected     text[] NOT NULL,
  predicted    double precision NOT NULL,
  measured     double precision,
  counts       jsonb,
  PRIMARY KEY (run_id, name),
  UNIQUE (run_id, position)
);

-- migrate:down
DROP TABLE probe_result;
DROP TABLE probe_run;
