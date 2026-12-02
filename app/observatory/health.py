"""One 0–100 health number per chip for the device list."""

READOUTS = 10
TWO_Q_GATES = 20
GOOD = 75
FAIR = 50


def health(summary: dict, num_qubits: int, couplers: int) -> dict | None:
    ro, two_q = summary.get("readout_error"), summary.get("two_q_error")
    if ro is None or two_q is None or not num_qubits or not couplers:
        return None
    # score = 100 · (1 − median readout)^10 · (1 − median 2q error)^20 · working qubits share · working couplers share
    clean = (1 - min(ro, 1)) ** READOUTS * (1 - min(two_q, 1)) ** TWO_Q_GATES
    qubits = (summary.get("qubits_ok") or 0) / num_qubits
    links = 1 - (summary.get("edges_broken") or 0) / couplers
    score = round(100 * clean * min(1.0, qubits) * max(0.0, links))
    return {"score": score, "grade": "good" if score >= GOOD else "fair" if score >= FAIR else "poor"}
