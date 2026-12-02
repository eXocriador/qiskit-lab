import pytest
from fastapi.testclient import TestClient

import app.main as m
from app.circuits import SIM_LOCK
from app.lab import runner, sim
from app.observatory import devices

client = TestClient(m.app)
HEAD = 'OPENQASM 2.0;\ninclude "qelib1.inc";\n'
BELL = HEAD + "qreg q[2]; creg c[2]; h q[0]; cx q[0],q[1]; measure q -> c;"


def rejected(src: str) -> str:
    with pytest.raises(sim.Rejected) as e:
        sim.parse(src)
    return e.value.code


def test_devices_seam():
    names = [d["name"] for d in devices.list_devices()]
    assert "ibm_kingston" in names
    assert devices.backend("ibm_kingston").num_qubits == 156
    with pytest.raises(KeyError):
        devices.backend("nope")
    body = client.get("/api/lab/devices").json()
    assert body["limits"]["qubits"] == sim.MAX_QUBITS and len(body["devices"]) == len(names)


def test_parse_limits():
    assert rejected("x" * (sim.MAX_SOURCE + 1)) == "too_long"
    assert rejected(HEAD + "qreg q[2]; hh q[0];") == "parse"
    assert rejected(HEAD + f"qreg q[{sim.MAX_QUBITS + 1}];") == "qubits"
    assert rejected(HEAD + "qreg q[1]; creg c[17];") == "clbits"
    assert rejected(HEAD + "qreg q [ 1000000000 ] ;") == "qubits"
    assert rejected(HEAD + "qreg a[6];\nqreg b[6];") == "qubits"
    assert rejected(HEAD + "qreg q[1]; creg c[1]; h q[0];") == "no_measure"
    assert rejected(HEAD + "opaque foo a; qreg q[1]; foo q[0];") == "opaque"
    assert rejected(HEAD + "qreg q[1]; creg c[1]; measure q[0] -> c[0]; if(c==1) x q[0];") == "control_flow"
    assert rejected(HEAD + "qreg q[1];" + "h q[0];" * (sim.MAX_GATES + 1)) == "gates"


def test_register_sizes_are_counted_through_comments_and_newlines():
    # The parser reads `//` comments as whitespace; the size check must too, or the register is allocated first.
    assert rejected(HEAD + "qreg q //x\n[999999999];") == "qubits"
    assert rejected(HEAD + "qreg q // a\n// b\n[ 999999999 ] ;") == "qubits"
    assert rejected(HEAD + "creg c //x\n[999999999];") == "clbits"
    assert rejected(HEAD + "qreg\nq\n[\n999999999\n];") == "qubits"
    assert rejected(HEAD + "qreg q /* x */ [999999999];") == "parse"


def test_the_app_process_never_parses_a_visitor_circuit(monkeypatch):
    def refuse(*_args, **_kwargs):
        raise AssertionError("parsed in the app process")

    monkeypatch.setattr(sim, "parse", refuse)
    monkeypatch.setattr(sim, "prepare", refuse)
    r = client.post("/api/lab/run", json={"qasm": BELL, "device": "ibm_kingston", "shots": 50})
    assert r.status_code == 200, r.text
    bypass = {"qasm": HEAD + "qreg q //x\n[999999999];", "device": "ibm_kingston"}
    r = client.post("/api/lab/run", json=bypass)
    assert r.status_code == 422 and r.json()["detail"]["code"] == "qubits"


def test_no_file_includes():
    assert rejected('OPENQASM 2.0; include "/etc/passwd"; qreg q[1];') == "parse"
    assert rejected('OPENQASM 2.0; include "pyproject.toml"; qreg q[1];') == "parse"


def test_nested_gate_bomb_is_counted_expanded():
    lines = [HEAD, "gate g0 a { x a; x a; }"]
    lines += [f"gate g{i} a {{ g{i - 1} a; g{i - 1} a; }}" for i in range(1, 30)]
    lines.append("qreg q[1]; g29 q[0];")
    assert rejected("\n".join(lines)) == "gates"


def test_library_name_reused_by_custom_gate():
    lines = [HEAD, "gate g0 a,b { cx a,b; cx a,b; }"]
    lines += [f"gate g{i} a,b {{ g{i - 1} a,b; g{i - 1} a,b; }}" for i in range(1, 12)]
    lines.append("gate ecr a,b { g11 a,b; }")
    lines.append("qreg q[2]; ecr q[0],q[1];")
    assert rejected("\n".join(lines)) == "gates"


def test_measure_all_added_when_missing():
    qc = sim.parse(HEAD + "qreg q[2]; h q[0]; cx q[0],q[1];")
    assert qc.num_clbits == 2


def test_run_after_aer_ran_in_the_app():
    assert client.post("/run/ghz", params={"qubits": 4, "shots": 64}).status_code == 200
    r = client.post("/api/lab/run", json={"qasm": BELL, "device": "ibm_torino", "shots": 100})
    assert r.status_code == 200, r.text


def test_run_ideal_and_noisy():
    r = client.post("/api/lab/run", json={"qasm": BELL, "device": "ibm_kingston", "shots": 2000, "seed": 1})
    assert r.status_code == 200, r.text
    b = r.json()
    assert set(b["ideal"]) <= {"00", "11"} and sum(b["ideal"].values()) == 2000
    assert sum(b["noisy"].values()) == 2000 and set(b["noisy"]) - {"00", "11"}
    t = b["transpiled"]
    assert len(t["physical"]) == 2 and t["two_qubit"] >= 1 and t["depth"] > 0
    assert sorted(t["layout"]) == t["physical"]
    assert 0.9 < b["success_estimate"] < 1
    again = client.post("/api/lab/run", json={"qasm": BELL, "device": "ibm_kingston", "shots": 2000, "seed": 1})
    assert again.json()["noisy"] == b["noisy"]


def test_run_request_errors():
    assert client.post("/api/lab/run", json={"qasm": BELL, "device": "nope"}).status_code == 404
    assert client.post("/api/lab/run", json={"qasm": BELL, "device": "../x"}).status_code == 422
    big = {"qasm": BELL, "device": "ibm_kingston", "shots": sim.MAX_SHOTS + 1}
    assert client.post("/api/lab/run", json=big).status_code == 422
    r = client.post("/api/lab/run", json={"qasm": HEAD + "qreg q[1]; hh q[0];", "device": "ibm_kingston"})
    assert r.status_code == 422 and r.json()["detail"]["code"] == "parse"


def test_busy_simulator_answers_429():
    assert SIM_LOCK.acquire(blocking=False)
    try:
        r = client.post("/api/lab/run", json={"qasm": BELL, "device": "ibm_kingston"})
        assert r.status_code == 429
        assert client.post("/run/bell").status_code == 429
    finally:
        SIM_LOCK.release()


def test_cost_cap(monkeypatch):
    monkeypatch.setattr(sim, "MAX_COST", 0)
    with pytest.raises(sim.Rejected) as e:
        sim.prepare(BELL, devices.backend("ibm_kingston").target, 100)
    assert e.value.code == "cost"


HEAVY = (
    HEAD
    + "qreg q[10]; creg c[10];"
    + "".join(f"rx(0.3) q[{i}];" + (f"cx q[{i}],q[{i + 1}];" if i < 9 else "") for _ in range(14) for i in range(10))
    + "measure q -> c;"
)


def heavy_job() -> dict:
    return runner.lab_request(HEAVY, devices.backend("ibm_kingston").target, 100)


def test_cpu_ceiling_kills_the_child():
    with pytest.raises(runner.Overrun) as e:
        runner.run(heavy_job(), cpu=1)
    assert str(e.value) == "cpu"


@pytest.mark.parametrize("mib", [32, 128])
def test_memory_ceiling_stops_the_child(mib):
    # Far below what HEAVY needs. Depending on which allocation fails first (a thread stack, OpenBLAS's buffer, a
    # Python object), the child answers or dies; either way it is a memory overrun, never "cpu" or an error.
    try:
        outcome = runner.run(heavy_job(), memory=mib * 1024 * 1024)
    except runner.Overrun as e:
        outcome = ("overrun", str(e))
    assert outcome == ("overrun", "memory")


def test_wall_ceiling_kills_the_child():
    with pytest.raises(runner.Overrun) as e:
        runner.run(heavy_job(), wall=1)
    assert str(e.value) == "time"


def test_layout_pins_physical_qubits():
    r = client.post("/api/lab/run", json={"qasm": BELL, "device": "ibm_kingston", "shots": 200, "layout": [3, 4]})
    assert r.status_code == 200, r.text
    t = r.json()["transpiled"]
    assert t["layout"] == [3, 4] and t["physical"] == [3, 4]


@pytest.mark.parametrize(
    ("layout", "words"),
    [([3], "circuit has 2"), ([3, 4, 5], "circuit has 2"), ([4, 4], "repeats"), ([3, 156], "not on this device")],
)
def test_layout_rejected(layout, words):
    r = client.post("/api/lab/run", json={"qasm": BELL, "device": "ibm_kingston", "layout": layout})
    assert r.status_code == 422
    d = r.json()["detail"]
    assert d["code"] == "layout" and words in d["detail"]


def test_layout_shape_rejected():
    for layout in ([], [-1, 2], list(range(sim.MAX_QUBITS + 1)), ["a", "b"]):
        r = client.post("/api/lab/run", json={"qasm": BELL, "device": "ibm_kingston", "layout": layout})
        assert r.status_code == 422, layout
