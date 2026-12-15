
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

    echo json_encode([
        'region' => $region,
        'seats' => $seats,
        'districts' => $districts,
        'owners' => null,
        'draftSeats' => null,
        'revision' => 0
    ], JSON_THROW_ON_ERROR |
       JSON_UNESCAPED_UNICODE |
       JSON_UNESCAPED_SLASHES);

} catch (Throwable $e) {

    logFailure($e);
}
