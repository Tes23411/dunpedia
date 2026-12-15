<?php
require __DIR__ . '/common.php';
requireGet();
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
try {
    require dirname(__DIR__, 3) . '/dun-private/db.php';
    echo json_encode(
        [
            'ok' => true,
            'seats' => (int) $db->query('SELECT COUNT(*) FROM seat')->fetchColumn(),
            'districts' => (int) $db->query('SELECT COUNT(*) FROM district')->fetchColumn(),
            'boundaries' => (int) $db
                ->query('SELECT COUNT(geometry_geojson) FROM district')
                ->fetchColumn(),
        ],
        JSON_THROW_ON_ERROR,
    );
} catch (Throwable $e) {
    logFailure($e);
}
