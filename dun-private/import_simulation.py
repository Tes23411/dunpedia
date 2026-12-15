import pandas as pd
import mysql.connector
import json
import re

from getpass import getpass
from collections import defaultdict

BASE_URL = (
    "https://lake.electiondata.my/"
    "results_saluran/"
)

SOURCES = [
    ("Melaka", 2018, "mlk_se14"),
    ("Melaka", 2021, "mlk_se15"),

    ("Johor", 2018, "jhr_se14"),
    ("Johor", 2022, "jhr_se15"),
    ("Johor", 2026, "jhr_se16")
]

def clean_text(value):

    if pd.isna(value):
        return ""

    return str(value).strip()


def read_count(value):

    if pd.isna(value):
        raise ValueError("Missing numerical value")

    number = int(value)

    if number < 0 or number != value:
        raise ValueError("Invalid vote count")

    return number


def prepare(df, region):

    if set(df["state"].dropna()) != {region}:
        raise ValueError("Unexpected state")

    df = df.copy()

    df["dm_code"] = df["dm"].map(
        lambda x: clean_text(x).split(" ")[0]
    )

    df["seat_code"] = df["seat"].map(
        lambda x: clean_text(x).split(" ")[0]
    )

    df["pm_key"] = df["pm"].map(clean_text)

    df["stream"] = df["saluran"].map(clean_text)

    if not df["dm_code"].str.fullmatch(
        r"\d{3}/\d{2}/(?:\d{2}|UP)"
    ).all():

        raise ValueError("Unrecognised DM code")

    if not df["seat_code"].str.fullmatch(
        r"N\.\d{2}"
    ).all():

        raise ValueError("Unrecognised seat code")

    return df

def aggregate_dm(ballots, stats):

    stream_keys = [
        "seat_code",
        "pm_key",
        "stream"
    ]

    if stats.empty:
        raise ValueError("Missing statistics")

    if stats.duplicated(stream_keys).any():
        raise ValueError("Duplicate statistics stream")

    if ballots.duplicated(
        stream_keys + ["ballot_order"]
    ).any():

        raise ValueError("Duplicate candidate ballot")

    totals = {
        "voters_total": 0,
        "ballots_issued": 0,
        "votes_valid": 0,
        "votes_rejected": 0,
        "ballots_not_returned": 0
    }

    expected = {}

    for _, row in stats.iterrows():

        key = tuple(row[k] for k in stream_keys)

        for field in totals:

            totals[field] += read_count(row[field])

        expected[key] = read_count(
            row["votes_valid"]
        )

        accounted = (
            read_count(row["votes_valid"]) +
            read_count(row["votes_rejected"]) +
            read_count(row["ballots_not_returned"])
        )

        if accounted != read_count(
            row["ballots_issued"]
        ):

            raise ValueError(
                "Inconsistent ballot statistics"
            )

    actual = defaultdict(int)

    candidates = {}

    for _, row in ballots.iterrows():

        key = tuple(row[k] for k in stream_keys)

        if key not in expected:
            raise ValueError("Ballot without statistics")

        votes = read_count(row["votes"])

        actual[key] += votes

        uid = clean_text(row["candidate_uid"])

        candidate_key = (
            row["seat_code"] + ":" +
            (uid or clean_text(row["ballot_order"]))
        )

        candidate = {

            "key": candidate_key,
            "candidateUid": uid,

            "name": clean_text(row["name"])
                or clean_text(row["name_on_ballot"]),

            "sourceSeat": row["seat_code"],

            "partyUid": clean_text(row["party_uid"]),

            "party": clean_text(row["party"]),

            "ballotParty": clean_text(
                row["party_on_ballot"]
            ),

            "coalitionUid": clean_text(
                row["coalition_uid"]
            ),

            "coalition": clean_text(
                row["coalition"]
            ),

            "votes": 0
        }

        if candidate_key not in candidates:

            candidates[candidate_key] = candidate

        candidates[candidate_key]["votes"] += votes

    for key, valid in expected.items():

        if actual[key] != valid:

            raise ValueError(
                "Candidate votes do not match valid votes"
            )

    return totals, list(candidates.values())


def import_election(cursor, region, year, prefix):

    print(f"\nProcessing {region} {year}")

    ballots = pd.read_parquet(
        BASE_URL + prefix + "_ballots.parquet"
    )

    stats = pd.read_parquet(
        BASE_URL + prefix + "_stats.parquet"
    )

    ballots = prepare(ballots, region)

    stats = prepare(stats, region)

    print("Ballot rows:", len(ballots))
    print("Statistics rows:", len(stats))

    dm_codes = sorted(
        set(ballots["dm_code"]) |
        set(stats["dm_code"])
    )

    records = []

    for dm in dm_codes:

        b = ballots[ballots["dm_code"] == dm]

        s = stats[stats["dm_code"] == dm]

        source_seats = (
            set(b["seat_code"]) |
            set(s["seat_code"])
        )

        if len(source_seats) != 1:

            raise ValueError(
                f"Ambiguous historical seat: {dm}"
            )

        source_seat = next(iter(source_seats))

        try:

            totals, candidates = aggregate_dm(b, s)

            record = (

                region,
                year,
                dm,
                source_seat,

                totals["voters_total"],
                totals["ballots_issued"],
                totals["votes_valid"],
                totals["votes_rejected"],
                totals["ballots_not_returned"],

                json.dumps(
                    candidates,
                    ensure_ascii=False
                ),

                None
            )

        except ValueError as e:

            print("Invalid result:", dm, str(e))

            record = (

                region, year, dm, source_seat,

                None, None, None, None, None,

                "[]",

                str(e)[:255]
            )

        records.append(record)

    cursor.execute(

        """
        DELETE FROM dm_election
        WHERE region = %s
        AND election_year = %s
        """,

        (region, year)
    )

    cursor.executemany(

        """
        INSERT INTO dm_election (
            region,
            election_year,
            dm,
            source_seat,
            registered,
            ballots_issued,
            valid_votes,
            rejected_votes,
            unreturned_ballots,
            candidates,
            issue
        )
        VALUES (
            %s,%s,%s,%s,%s,%s,
            %s,%s,%s,%s,%s
        )
        """,

        records
    )

    print("Imported DM records:", len(records))

    print(
        "Valid records:",
        sum(r[-1] is None for r in records)
    )

if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description="Import historical saluran results into dm_election")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=3306)
    parser.add_argument("--database", default="dun_practice")
    parser.add_argument("--user", default="root")
    parser.add_argument("--years", type=int, nargs="+", help="Only import specified years (e.g. 2018)")
    args = parser.parse_args()
    selected = [s for s in SOURCES if not args.years or s[1] in args.years]
    if not selected:
        parser.error("No matching configured source years")
    connection = mysql.connector.connect(host=args.host, port=args.port, user=args.user,
        password=getpass("MySQL password: "), database=args.database)
    cursor = connection.cursor()
    try:
        for region, year, prefix in selected:
            import_election(cursor, region, year, prefix)
        connection.commit()
        print("\nImport completed successfully.")
    except Exception:
        connection.rollback()
        raise
    finally:
        cursor.close()
        connection.close()
