"""Parse, check and transpile one visitor circuit for a device; the simulation itself runs in child.py."""

import math
import random
import re
from typing import Any

from qiskit import QuantumCircuit, qasm2, transpile
from qiskit.circuit import Measure
from qiskit.circuit.library import get_standard_gate_name_mapping
from qiskit.transpiler import Target, TranspilerError
from qiskit_aer import AerSimulator

MAX_SOURCE = 8_000
MAX_QUBITS = 10
MAX_CLBITS = 16
MAX_GATES = 300
MAX_SHOTS = 10_000
# Density-matrix cost grows as 4^k per operation; one unit = one op on MAX_QUBITS qubits.
MAX_COST = 1_200
TRANSPILE_SEED = 7
_SKIP = {"barrier", "delay"}
_IDEAL = AerSimulator()
_BUILTIN = {"barrier", "measure", "reset"}  # QASM keywords, cannot be redefined
_CONTROL_FLOW = {"if_else", "for_loop", "while_loop", "switch_case", "box"}


class Rejected(Exception):
    def __init__(self, code: str, detail: str):
        super().__init__(detail)
        self.code = code
        self.detail = detail


_REG = re.compile(r"\b([qc])reg\s+\w+\s*\[\s*(\d+)\s*\]")
# OpenQASM 2 has only line comments, and the parser treats them as whitespace: `qreg q //x\n[9];` is a register.
_COMMENT = re.compile(r"//[^\n]*")


def parse(src: str) -> QuantumCircuit:
    if len(src) > MAX_SOURCE:
        raise Rejected("too_long", f"source is over {MAX_SOURCE} characters")
    # Before the parser: `qreg q[1000000000];` would allocate the register first.
    sizes = {"q": 0, "c": 0}
    for kind, n in _REG.findall(_COMMENT.sub(" ", src)):
        sizes[kind] += int(n)
    if sizes["q"] > MAX_QUBITS:
        raise Rejected("qubits", f"{sizes['q']} qubits, the limit is {MAX_QUBITS}")
    if sizes["c"] > MAX_CLBITS:
        raise Rejected("clbits", f"{sizes['c']} classical bits, the limit is {MAX_CLBITS}")
    try:
        # include_path=() — only the built-in qelib1.inc; no file on the server is readable.
        qc = qasm2.loads(src, include_path=())
    except qasm2.QASM2ParseError as e:
        raise Rejected("parse", str(e)[:400]) from None
    if qc.num_qubits == 0:
        raise Rejected("empty", "no qubits")
    if qc.num_qubits > MAX_QUBITS:
        raise Rejected("qubits", f"{qc.num_qubits} qubits, the limit is {MAX_QUBITS}")
    if qc.num_clbits > MAX_CLBITS:
        raise Rejected("clbits", f"{qc.num_clbits} classical bits, the limit is {MAX_CLBITS}")
    expanded_size(qc)
    if not any(isinstance(i.operation, Measure) for i in qc.data):
        if qc.num_clbits:
            raise Rejected("no_measure", "the circuit declares classical bits but never measures")
        qc.measure_all()
    return qc


def expanded_size(qc: QuantumCircuit) -> int:
    """Gate count with every custom gate inlined: nested QASM gates can blow up exponentially."""
    std = get_standard_gate_name_mapping()
    memo: dict[str, int] = {}

    def size(op: Any) -> int:
        if op.name in _CONTROL_FLOW:
            raise Rejected("control_flow", "classically controlled gates are not supported; use deferred measurement")
        if op.name in _BUILTIN:
            return 1
        # A custom gate may reuse a library name (`gate ecr a,b {…}`), so match the class too.
        if op.name in std and type(op) is type(std[op.name]):
            return 1
        if op.name in memo:
            return memo[op.name]
        if op.definition is None:
            raise Rejected("opaque", f"gate '{op.name}' has no definition")
        n = 0
        for inst in op.definition.data:
            n += size(inst.operation)
            if n > MAX_GATES:
                raise Rejected("gates", f"over {MAX_GATES} gates once custom gates are expanded")
        memo[op.name] = n
        return n

    total = 0
    for inst in qc.data:
        total += size(inst.operation)
        if total > MAX_GATES:
            raise Rejected("gates", f"over {MAX_GATES} gates once custom gates are expanded")
    return total


def compact(tq: QuantumCircuit, target: Target) -> tuple[QuantumCircuit, Target, list[int]]:
    """Keep only the physical qubits the circuit touches: a full 156-qubit noise model costs ~17 s and 165 MB."""
    used = sorted({tq.find_bit(q).index for i in tq.data if i.operation.name not in _SKIP for q in i.qubits})
    idx = {p: i for i, p in enumerate(used)}
    qprops = target.qubit_properties
    sub = Target(num_qubits=len(used), dt=target.dt, qubit_properties=[qprops[p] for p in used] if qprops else None)
    for name in target.operation_names:
        op = target.operation_from_name(name)
        props = target[name]
        if props is None or None in props:
            sub.add_instruction(op, name=name)
            continue
        kept = {tuple(idx[q] for q in qargs): p for qargs, p in props.items() if all(q in idx for q in qargs)}
        if kept:
            sub.add_instruction(op, kept, name=name)
    out = QuantumCircuit(len(used))
    for reg in tq.cregs:
        out.add_register(reg)
    for i in tq.data:
        qs = [tq.find_bit(q).index for q in i.qubits]
        if i.operation.name == "barrier" or not all(q in idx for q in qs):
            continue
        out.append(i.operation, [idx[q] for q in qs], [out.clbits[tq.find_bit(c).index] for c in i.clbits])
    return out, sub, used


def success_estimate(qc: QuantumCircuit, target: Target) -> float:
    """Product of (1 − error) over every gate and readout: the calibration's own forecast."""
    log = 0.0
    for i in qc.data:
        name = i.operation.name
        if name in _SKIP:
            continue
        qargs = tuple(qc.find_bit(q).index for q in i.qubits)
        props = target[name].get(qargs) if name in target else None
        if props is not None and props.error is not None and props.error < 1:
            log += math.log1p(-props.error)
    return math.exp(log)


def check_layout(layout: list[int], qc: QuantumCircuit, target: Target) -> None:
    if len(layout) != qc.num_qubits:
        raise Rejected("layout", f"layout names {len(layout)} physical qubits, the circuit has {qc.num_qubits}")
    if len(set(layout)) != len(layout):
        raise Rejected("layout", "layout repeats a physical qubit")
    bad = [p for p in layout if not 0 <= p < target.num_qubits]
    if bad:
        raise Rejected("layout", f"qubit {bad[0]} is not on this device (0…{target.num_qubits - 1})")


def prepare(
    src: str, target: Target, shots: int, seed: int | None = None, layout: list[int] | None = None
) -> tuple[dict, dict]:
    """Parse, check and transpile in the app (bounded by the input limits); returns the child's job and the report."""
    if not 1 <= shots <= MAX_SHOTS:
        raise Rejected("shots", f"shots must be 1…{MAX_SHOTS}")
    qc = parse(src)
    if layout is not None:
        check_layout(layout, qc, target)
    seed = random.randrange(2**31) if seed is None else seed
    try:
        tq = transpile(
            qc, target=target, initial_layout=layout, scheduling_method="alap", seed_transpiler=TRANSPILE_SEED
        )
    except TranspilerError as e:
        raise Rejected("transpile", str(e)[:400]) from None
    cq, sub, used = compact(tq, target)
    if len(used) > MAX_QUBITS:
        raise Rejected("qubits", f"routing on this device needs {len(used)} qubits, the limit is {MAX_QUBITS}")
    if cq.size() * 4.0 ** (len(used) - MAX_QUBITS) > MAX_COST:
        raise Rejected("cost", "the noisy simulation of this circuit on this device is too heavy")
    layout = tq.layout.initial_index_layout(filter_ancillas=True) if tq.layout else list(range(qc.num_qubits))
    ops = cq.count_ops()
    job = {"ideal": transpile(qc, _IDEAL), "noisy": cq, "target": sub, "shots": shots, "seed": seed}
    report = {
        "shots": shots,
        "seed": seed,
        "qubits": qc.num_qubits,
        "transpiled": {
            "depth": cq.depth(lambda i: i.operation.name not in _SKIP),
            "two_qubit": sum(1 for i in cq.data if len(i.qubits) == 2 and i.operation.name not in _SKIP),
            "gates": sum(n for k, n in ops.items() if k not in _SKIP and k != "measure"),
            "duration_us": round(tq.estimate_duration(target, unit="s") * 1e6, 2) if target.dt else None,
            "physical": used,
            "layout": list(layout),
        },
        "success_estimate": round(success_estimate(cq, sub), 4),
    }
    return job, report
