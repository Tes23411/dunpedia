<?php
require __DIR__ . '/common.php';
requireGet();
$region = getRegion();
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
try {
    require dirname(__DIR__, 3) . '/dun-private/db.php';
    $q = $db->prepare(
        'SELECT district_count,edge_count,generated_at FROM adjacency_metadata WHERE region=?',
    );
    $q->execute([$region]);
    $meta = $q->fetch();
    $q = $db->prepare('SELECT dm_a,dm_b FROM district_adjacency WHERE region=?');
    $q->execute([$region]);
    $edges = $q->fetchAll(PDO::FETCH_NUM);
    echo json_encode(['metadata' => $meta ?: null, 'edges' => $edges], JSON_THROW_ON_ERROR);
} catch (Throwable $e) {
    logFailure($e);
}
