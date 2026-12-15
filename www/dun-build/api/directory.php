<?php

require __DIR__.'/common.php';

requireGet();

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function directoryResponse(array $result): void {

    echo json_encode(
        $result,
        JSON_THROW_ON_ERROR |
        JSON_UNESCAPED_UNICODE |
        JSON_UNESCAPED_SLASHES
    );
}

function candidateId(
    array $candidate,
    string $region,
    int $year
): string {

    $uid = trim(
        (string) ($candidate['candidateUid'] ?? '')
    );

    if ($uid !== '') {
        return 'uid:' . $uid;
    }

    return 'contest:' .
        $region . ':' .
        $year . ':' .
        $candidate['key'];
}

function partyId(array $candidate): ?string {

    $party = strtoupper(
        trim($candidate['party'] ?? '')
    );

    $ballot = strtoupper(
        trim($candidate['ballotParty'] ?? '')
    );

    $independent = [
        'BEBAS',
        'IND',
        'INDEPENDENT'
    ];

    if (
        in_array($party, $independent, true) ||
        in_array($ballot, $independent, true)
    ) {
        return null;
    }

    $uid = trim(
        (string) ($candidate['partyUid'] ?? '')
    );

    return $uid !== ''
        ? 'party:' . $uid
        : null;
}


function buildCandidateRecords(PDO $db): array {

    $rows = $db->query(
        "SELECT region, election_year, dm,
                source_seat, candidates, issue
         FROM dm_election
         WHERE region IN ('Melaka', 'Johor')
         ORDER BY election_year DESC, region, source_seat"
    )->fetchAll();

    $records = [];

    $coverage = [];

    foreach ($rows as $row) {

        $region = $row['region'];

        $year = (int) $row['election_year'];

        $seat = $row['source_seat'];

        $contest = $region . ':' .
            $year . ':' . $seat;

        if (!isset($coverage[$contest])) {

            $coverage[$contest] = [
                'total' => 0,
                'valid' => 0
            ];
        }

        $coverage[$contest]['total']++;

        if ($row['issue'] !== null) {
            continue;
        }

        $coverage[$contest]['valid']++;

        $candidates = json_decode(
            $row['candidates'],
            true,
            512,
            JSON_THROW_ON_ERROR
        );

        foreach ($candidates as $c) {

            $id = candidateId(
                $c, $region, $year
            );

            $key = $contest . ':' . $c['key'];

            if (!isset($records[$key])) {

                $records[$key] = [

                    'candidateId' => $id,

                    'name' => $c['name'],

                    'partyId' => partyId($c),

                    'party' => $c['party'],

                    'coalition' => $c['coalition'],

                    'ballotParty' => $c['ballotParty'],

                    'region' => $region,

                    'year' => $year,

                    'seat' => $seat,

                    'contest' => $contest,

                    'votes' => 0
                ];
            }

            $records[$key]['votes'] +=
                (int) $c['votes'];
        }
    }

    foreach ($records as &$record) {

        $record['coverage'] =
            $coverage[$record['contest']];
    }

    unset($record);

    return array_values($records);
}


function getDistrictArticle(
    PDO $db,
    string $region,
    string $dm
): array {

    $q = $db->prepare(
        'SELECT d.region, d.dm, d.name,
                d.original, d.voters,
                s.name AS seatName
         FROM district d
         JOIN seat s
            ON s.region = d.region
            AND s.code = d.original
         WHERE d.region = ?
         AND d.dm = ?'
    );

    $q->execute([$region, $dm]);

    $district = $q->fetch();

    if (!$district) {

        fail(404, 'Polling district not found');
    }

    $q = $db->prepare(
        'SELECT election_year, source_seat,
                registered, ballots_issued,
                valid_votes, rejected_votes,
                unreturned_ballots,
                candidates, issue
         FROM dm_election
         WHERE region = ?
         AND dm = ?
         ORDER BY election_year DESC'
    );

    $q->execute([$region, $dm]);

    $history = $q->fetchAll();

    foreach ($history as &$election) {

        $year = (int) $election['election_year'];

        $election['candidates'] = json_decode(
            $election['candidates'],
            true,
            512,
            JSON_THROW_ON_ERROR
        );

        foreach ($election['candidates'] as &$c) {

            $c['candidateId'] =
                candidateId($c, $region, $year);

            $c['partyId'] = partyId($c);
        }

        unset($c);
    }

    unset($election);

    return [

        'district' => $district,

        'history' => $history
    ];
}


try {

    require dirname(__DIR__, 3).
        '/dun-private/db.php';

    $type = $_GET['type'] ?? 'directory';

    if ($type === 'district') {

        $region = getRegion();

        $dm = $_GET['dm'] ?? '';

        if (
            !is_string($dm) ||
            $dm === '' ||
            strlen($dm) > 30
        ) {

            fail(400, 'Invalid polling district');
        }

        directoryResponse(
            getDistrictArticle(
                $db, $region, $dm
            )
        );

        exit;
    }

    if ($type !== 'directory') {

        fail(400, 'Invalid directory type');
    }

    $districts = $db->query(
        "SELECT region, dm, name,
                original, voters
         FROM district
         WHERE region IN ('Melaka', 'Johor')
         ORDER BY region, dm"
    )->fetchAll();

    $seats = $db->query(
        "SELECT region, code, name
         FROM seat
         WHERE region IN ('Melaka', 'Johor')
         ORDER BY region, code"
    )->fetchAll();

    directoryResponse([

        'records' => buildCandidateRecords($db),

        'districts' => $districts,

        'seats' => $seats
    ]);

} catch (Throwable $e) {

    logFailure($e);
}

