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

if (!in_array($region, ['Melaka', 'Johor'], true) ||
    !is_int($revision) || $revision < 0 ||
    $revision >= 4294967295 || !is_object($owners)) {
    fail(400, 'Invalid draft');
}

$owners = (array) $owners;

try {
    require dirname(__DIR__, 3) . '/dun-private/db.php';

    $q = $db->prepare('SELECT code FROM seat WHERE region = ?');
    $q->execute([$region]);
    $codes = $q->fetchAll(PDO::FETCH_COLUMN);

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

    if ($revision === 0) {
        try {
            $q = $db->prepare(
                'INSERT INTO draft (region, owners, revision)
                 VALUES (?, ?, 1)'
            );
            $q->execute([$region, $json]);
        } catch (PDOException $e) {
            if ((int) ($e->errorInfo[1] ?? 0) === 1062) {
                fail(409, 'Draft changed. Reload the editor.');
            }
            throw $e;
        }
    } else {
        $q = $db->prepare(
            'UPDATE draft SET owners = ?, revision = revision + 1
             WHERE region = ? AND revision = ?'
        );
        $q->execute([$json, $region, $revision]);

        if ($q->rowCount() !== 1) {
            fail(409, 'Draft changed. Reload the editor.');
        }
    }

    echo json_encode(['revision' => $revision + 1]);

} catch (Throwable $e) {
    error_log($e->getMessage());
    fail(500, 'Unable to save draft');
}
