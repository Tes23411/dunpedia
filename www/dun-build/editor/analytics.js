let originalAnalytics=null;

const ELECTORATE_TOLERANCE = 5;

const SEVERE_DEVIATION = 25;


function getBaselineOwners() {

    return Object.fromEntries(
        data.districts.map(d => [
            d.dm,
            d.original
        ])
    );
}


function electorateDeviation(voters, average) {

    if (average <= 0) return null;

    return (voters / average - 1) * 100;
}


function calculateMalapportionment(totals) {

    const values = Object.values(totals);

    const seatCount = values.length;

    const total = values.reduce(
        (sum, voters) => sum + voters,
        0
    );

    if (total <= 0 || seatCount === 0) {
        return null;
    }

    let difference = 0;

    for (const voters of values) {

        const electorateShare =
            voters / total;

        const seatShare =
            1 / seatCount;

        difference += Math.abs(
            electorateShare - seatShare
        );
    }

    return difference * 50;
}


function calculateDistribution(rows) {

    const groups = [
        { label: "Severely undersized", count: 0 },
        { label: "Undersized", count: 0 },
        { label: "Within target", count: 0 },
        { label: "Oversized", count: 0 },
        { label: "Severely oversized", count: 0 }
    ];

    for (const row of rows) {

        const d = row.deviation;

        if (d === null) continue;

        if (d < -SEVERE_DEVIATION) {

            groups[0].count++;

        } else if (d < -ELECTORATE_TOLERANCE) {

            groups[1].count++;

        } else if (d <= ELECTORATE_TOLERANCE) {

            groups[2].count++;

        } else if (d <= SEVERE_DEVIATION) {

            groups[3].count++;

        } else {

            groups[4].count++;
        }
    }

    return groups;
}


function calculateAnalytics(totals) {

    const values = Object.values(totals);

    const seatCount = values.length;

    const total = values.reduce(
        (sum, voters) => sum + voters,
        0
    );

    const average = seatCount > 0
        ? total / seatCount
        : 0;

    const rows = Object.entries(totals).map(
        ([code, voters]) => ({

            code: code,

            voters: voters,

            deviation: electorateDeviation(
                voters,
                average
            )
        })
    );

    const ranked = [...rows].sort(
        (a, b) => a.voters - b.voters
    );

    const smallest = ranked[0] ?? null;

    const largest =
        ranked[ranked.length - 1] ?? null;

    const ratio =
        smallest && largest &&
        smallest.voters > 0

        ? largest.voters / smallest.voters

        : null;

    const withinTarget = rows.filter(
        row => row.deviation !== null &&
        Math.abs(row.deviation) <=
            ELECTORATE_TOLERANCE
    ).length;

    return {

        total,

        seatCount,

        average,

        smallest,

        largest,

        ratio,

        withinTarget,

        malapportionment:
            calculateMalapportionment(totals),

        zeroElectorSeats:
            rows.filter(r => r.voters === 0).length,

        distribution:
            calculateDistribution(rows),

        rows
    };
}


function signedNumber(value, decimals = 0) {

    if (
        value === null ||
        !Number.isFinite(value)
    ) {
        return "N/A";
    }

    const rounded = Number(
        value.toFixed(decimals)
    );

    return (rounded > 0 ? "+" : "") +
        rounded.toFixed(decimals);
}


function analyticsPercent(value) {

    return value === null
        ? "N/A"
        : value.toFixed(2) + "%";
}


function analyticsRatio(value) {

    return value === null
        ? "N/A"
        : value.toFixed(2) + ":1";
}


function analyticsSeatName(row) {

    if (!row) return "N/A";

    const seat = seatByCode.get(row.code);

    return row.code + " " +
        (seat?.name ?? "");
}


function renderAnalytics() {
    if($("editor-summary").hidden)return;

    const baseline = originalAnalytics ??= calculateAnalytics(calculateTotals(getBaselineOwners(),data.seats));

    const proposed = calculateAnalytics(
        calculateTotals()
    );

    const panel = $("editor-summary");

    panel.replaceChildren();

    // State summary
    panel.append(
        node("h3", "Electorate overview"),

        node("div", "Constituencies: " +
            fmt(proposed.seatCount)),

        node("div", "Polling districts: " +
            fmt(data.districts.length)),

        node("div", "Mapped electors: " +
            fmt(proposed.total)),

        node("div", "Average electorate: " +
            fmt(Math.round(proposed.average)))
    );

    if (proposed.zeroElectorSeats > 0) {

        const warning = node(
            "p",
            proposed.zeroElectorSeats +
            " constituencies have zero electors."
        );

        warning.className = "analytics-warning";

        panel.append(warning);
    }

    // Baseline versus proposed comparison
    panel.append(
        node("h3", "Boundary comparison")
    );

    const table = node("table", "");

    table.className = "analytics-table";

    function addRow(values, heading = false) {

        const tr = node("tr", "");

        for (const value of values) {

            tr.append(
                node(
                    heading ? "th" : "td",
                    String(value)
                )
            );
        }

        table.append(tr);
    }

    addRow([
        "Metric",
        "Original",
        "Proposed"
    ], true);

    addRow([
        "Constituencies",
        baseline.seatCount,
        proposed.seatCount
    ]);

    addRow([
        "Average electorate",
        fmt(Math.round(baseline.average)),
        fmt(Math.round(proposed.average))
    ]);

    addRow([
        "Malapportionment",
        analyticsPercent(
            baseline.malapportionment
        ),
        analyticsPercent(
            proposed.malapportionment
        )
    ]);

    addRow([
        "Largest / smallest",
        analyticsRatio(baseline.ratio),
        analyticsRatio(proposed.ratio)
    ]);

    addRow([
        "Within target",
        baseline.withinTarget,
        proposed.withinTarget
    ]);

    panel.append(table);

    // Malapportionment improvement
    if (
        baseline.malapportionment !== null &&
        proposed.malapportionment !== null
    ) {

        const change =
            proposed.malapportionment -
            baseline.malapportionment;

        const result = node(
            "p",
            "Malapportionment change: " +
            signedNumber(change, 2) + " pp"
        );

        result.className =
            change < -0.000001
                ? "analytics-good"
                : change > 0.000001
                    ? "analytics-bad"
                    : "";

        panel.append(result);
    }

    // Largest and smallest constituencies
    if (proposed.largest && proposed.smallest) {

        panel.append(

            node("h3", "Largest constituency"),

            node("div",
                analyticsSeatName(proposed.largest)),

            node("strong",
                fmt(proposed.largest.voters)),

            node("h3", "Smallest constituency"),

            node("div",
                analyticsSeatName(proposed.smallest)),

            node("strong",
                fmt(proposed.smallest.voters))
        );
    }

    renderDistribution(
        panel,
        baseline,
        proposed
    );

    renderSelectedAnalytics(
        panel,
        baseline,
        proposed
    );
}


function renderDistribution(
    panel,
    baseline,
    proposed
) {

    panel.append(
        node("h3", "Electorate distribution")
    );

    if (proposed.average <= 0) {

        panel.append(
            node("p", "Distribution unavailable.")
        );

        return;
    }

    const colors = [
        "#dc2626",
        "#f59e0b",
        "#16a34a",
        "#f59e0b",
        "#dc2626"
    ];

    for (
        let i = 0;
        i < proposed.distribution.length;
        i++
    ) {

        const original =
            baseline.distribution[i];

        const current =
            proposed.distribution[i];

        const item = node("div", "");

        item.className = "distribution-item";

        const heading = node(
            "div",
            current.label + " · " +
            original.count + " → " +
            current.count
        );

        heading.className =
            "distribution-label";

        const track = node("div", "");

        track.className = "distribution-track";

        const bar = node("div", "");

        bar.className = "distribution-bar";

        bar.style.backgroundColor =
            colors[i];

        bar.style.width =

            (current.count /
                proposed.seatCount * 100) + "%";

        track.append(bar);

        item.append(
            heading,
            track
        );

        panel.append(item);
    }
}



function renderSelectedAnalytics(
    panel,
    baseline,
    proposed
) {

    const original = baseline.rows.find(
        row => row.code === target
    );

    const current = proposed.rows.find(
        row => row.code === target
    );

    if (!current) return;

    const difference =
        current.voters - (original?.voters ?? 0);

    panel.append(

        node("h3", "Selected constituency"),

        node("strong",
            analyticsSeatName(current)),

        node("div",
            original
                ? "Original: " + fmt(original.voters)
                : "New constituency"),

        node("div",
            "Proposed: " + fmt(current.voters)),

        node("div",
            "Electorate change: " +
            signedNumber(difference)),

        node("div",
            "Original deviation: " +
            (
                original?.deviation != null

                ? signedNumber(
                    original.deviation, 2
                  ) + "%"

                : "N/A"
            )),

        node("div",
            "Proposed deviation: " +
            (
                current.deviation !== null

                ? signedNumber(
                    current.deviation, 2
                  ) + "%"

                : "N/A"
            ))
    );
}

