# Small helpers for the warships: a piecewise-linear profile along a hull, and where a section's top surface is.
def lerp_table(table, t):
    """Values at t from a table of (t, {name: value}) rows, linear between rows (held at the ends)."""
    if t <= table[0][0]:
        return dict(table[0][1])
    for (ta, a), (tb, b) in zip(table, table[1:]):
        if t <= tb:
            f = (t - ta) / (tb - ta) if tb > ta else 0.0
            return {k: a[k] + (b[k] - a[k]) * f for k in a}
    return dict(table[-1][1])


def oval_top(st, x):
    """The height of a round_ring section's top at x (s the squareness)."""
    w, h, s = st["w"], st["h"], st.get("s", 2.0)
    u = min(1.0, abs(x) / w)
    return st.get("z", 0.0) + h * (1 - u ** s) ** (1 / s)
