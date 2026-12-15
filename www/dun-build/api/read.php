
<?php

require __DIR__.'/common.php';

requireGet();

$region = getRegion();

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

try {

    require dirname(__DIR__, 3).'/dun-private/db.php';

    function rows(string $sql): array {

        global $db, $region;

        $q = $db->prepare($sql);

        $q->execute([$region]);

        return $q->fetchAll();
    }

    $seats = [];

    foreach (
        rows('SELECT article FROM seat
              WHERE region=? ORDER BY code')
        as $row
    ) {

        $seats[] = json_decode(
            $row['article'],
            true,
            512,
            JSON_THROW_ON_ERROR
        );
    }

    $districts = rows(
        'SELECT dm, name, original, voters
         FROM district
         WHERE region=?
         ORDER BY dm'
    );

    if (!$seats || !$districts) {

        fail(404, 'No electoral records found');
    }

    $draft = rows(
        'SELECT owners, proposed_seats, revision
         FROM draft
         WHERE region=?'
    );

    echo json_encode([

        'region' => $region,

        'seats' => $seats,

        'districts' => $districts,

        'owners' => $draft
            ? json_decode(
                $draft[0]['owners'],
                true,
                512,
                JSON_THROW_ON_ERROR
            )
            : null,

        'draftSeats' => isset($draft[0]['proposed_seats'])
            ? json_decode(
                $draft[0]['proposed_seats'],
                true,
                512,
                JSON_THROW_ON_ERROR
            )
            : null,

        'revision' => (int) ($draft[0]['revision'] ?? 0)

    ], JSON_THROW_ON_ERROR |
       JSON_UNESCAPED_UNICODE |
       JSON_UNESCAPED_SLASHES);

} catch (Throwable $e) {

    logFailure($e);
}
