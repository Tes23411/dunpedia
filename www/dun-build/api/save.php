<?php

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function fail($status, $message) {
    http_response_code($status);
    echo json_encode(['error' => $message]);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Allow: POST');
    fail(405, 'Use POST');
}

if (($_SERVER['HTTP_X_DUNPEDIA'] ?? '') !== 'practice') {
    fail(403, 'Use the editor');
}

try {
    $body = json_decode(
        file_get_contents('php://input'),
        false, 512, JSON_THROW_ON_ERROR
    );
} catch (JsonException $e) {
    fail(400, 'Invalid JSON');
}

if (!is_object($body)) {
    fail(400, 'Invalid draft');
}

$region = $body->region ?? null;
$revision = $body->revision ?? null;
$owners = $body->owners ?? null;
$proposedSeats = $body->seats ?? null;

if (!in_array($region, ['Melaka', 'Johor'], true) ||
    !is_int($revision) || $revision < 0 ||
    $revision >= 4294967295 || !is_object($owners)) {
    fail(400, 'Invalid draft');
}

$owners = (array) $owners;

if (
    !is_array($proposedSeats) ||
    count($proposedSeats) < 1 ||
    count($proposedSeats) > 99
) {
    fail(400, 'Invalid constituency count');
}

$codes = [];

$validatedSeats = [];

foreach ($proposedSeats as $seat) {

    if (!is_object($seat)) {
        fail(400, 'Invalid constituency');
    }

    $code = $seat->code ?? null;
    $name = $seat->name ?? null;

    if (
        !is_string($code) ||
        !preg_match(
            '/\AN\.(0[1-9]|[1-9][0-9])\z/',
            $code
        )
    ) {
        fail(400, 'Invalid constituency code');
    }

    if (in_array($code, $codes, true)) {
        fail(400, 'Duplicate constituency code');
    }

    if (!is_string($name)) {
        fail(400, 'Invalid constituency name');
    }

    $name = trim($name);

    if (
        !preg_match('/\A.{1,120}\z/u', $name) ||
        preg_match('/[\x00-\x1F\x7F]/u', $name)
    ) {
        fail(400, 'Invalid constituency name');
    }

    $codes[] = $code;

    $validatedSeats[] = [
        'code' => $code,
        'name' => $name
    ];
}

try {
    require dirname(__DIR__, 3) . '/dun-private/db.php';

    $q = $db->prepare('SELECT dm FROM district WHERE region = ?');
    $q->execute([$region]);
    $ids = $q->fetchAll(PDO::FETCH_COLUMN);

    if (!$ids || count($owners) !== count($ids)) {
        fail(400, 'Incomplete district list');
    }

    foreach ($ids as $id) {
        if (!array_key_exists($id, $owners) ||
            !in_array($owners[$id], $codes, true)) {
            fail(400, 'Invalid ownership: ' . $id);
        }
    }

    $json = json_encode((object) $owners, JSON_THROW_ON_ERROR);

    $seatsJson = json_encode(
        $validatedSeats,
        JSON_THROW_ON_ERROR |
        JSON_UNESCAPED_UNICODE
    );

    if ($revision === 0) {
        try {
            $q = $db->prepare(
                'INSERT INTO draft
                (region, owners, proposed_seats, revision)
                VALUES (?, ?, ?, 1)'
            );

            $q->execute([
                $region,
                $json,
                $seatsJson
            ]);
        } catch (PDOException $e) {
            if ((int) ($e->errorInfo[1] ?? 0) === 1062) {
                fail(409, 'Draft changed. Reload the editor.');
            }
            throw $e;
        }
    } else {
        $q = $db->prepare(
            'UPDATE draft
            SET owners = ?,
                proposed_seats = ?,
                revision = revision + 1
            WHERE region = ?
            AND revision = ?'
        );

        $q->execute([
            $json,
            $seatsJson,
            $region,
            $revision
        ]);

        if ($q->rowCount() !== 1) {
            fail(409, 'Draft changed. Reload the editor.');
        }
    }

    echo json_encode(['revision' => $revision + 1]);

} catch (Throwable $e) {
    error_log($e->getMessage());
    fail(500, 'Unable to save draft');
}
