
<?php

require __DIR__.'/common.php';

requireGet();

$region = getRegion();

header('Content-Type: application/json; charset=utf-8');

header('Cache-Control: no-store');

try {

    require dirname(__DIR__, 3).
        '/dun-private/db.php';

    $year = $_GET['year'] ?? '2018';

    if (
        !is_string($year) ||
        !preg_match('/^\d{4}$/D', $year)
    ) {

        fail(400, 'Invalid election year');
    }

    $q = $db->prepare(
        'SELECT DISTINCT election_year
         FROM dm_election
         WHERE region = ?
         ORDER BY election_year DESC'
    );

    $q->execute([$region]);

    $years = array_map(
        'intval',
        $q->fetchAll(PDO::FETCH_COLUMN)
    );

    $q = $db->prepare(
        'SELECT *
         FROM dm_election
         WHERE region = ?
         AND election_year = ?
         ORDER BY dm'
    );

    $q->execute([
        $region,
        (int) $year
    ]);

    $districts = $q->fetchAll();

    foreach ($districts as &$d) {

        $d['candidates'] = json_decode(
            $d['candidates'],
            true,
            512,
            JSON_THROW_ON_ERROR
        );

        foreach ([
            'registered',
            'ballots_issued',
            'valid_votes',
            'rejected_votes',
            'unreturned_ballots'
        ] as $field) {

            $d[$field] = $d[$field] === null

                ? null

                : (int) $d[$field];
        }
    }

    unset($d);

    echo json_encode([

        'region' => $region,

        'year' => (int) $year,

        'years' => $years,

        'districts' => $districts

    ], JSON_THROW_ON_ERROR |
       JSON_UNESCAPED_UNICODE |
       JSON_UNESCAPED_SLASHES);

} catch (Throwable $e) {

    logFailure($e);
}
