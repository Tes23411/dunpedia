<?php
require __DIR__ . '/common.php';
requireGet();
$region = getRegion();
$seat = $_GET['seat'] ?? null;
if ($seat !== null && (!is_string($seat) || !preg_match('/^N\.\d{2}$/D', $seat))) {
    fail(400, 'Invalid constituency code');
}
try {
    require dirname(__DIR__, 3) . '/dun-private/db.php';
    $sql = 'SELECT dm,name,original,geometry_geojson FROM district WHERE region=?';
    $params = [$region];
    if ($seat !== null) {
        $sql .= ' AND original=?';
        $params[] = $seat;
    }
    $q = $db->prepare($sql . ' ORDER BY dm');
    $q->execute($params);
    $features = [];
    while ($row = $q->fetch()) {
        $g = json_decode($row['geometry_geojson'], true, 512, JSON_THROW_ON_ERROR);
        $features[] = [
            'type' => 'Feature',
            'id' => $row['dm'],
            'properties' => [
                'region' => $region,
                'dm' => $row['dm'],
                'name' => $row['name'],
                'original' => $row['original'],
            ],
            'geometry' => $g,
        ];
    }
    if (!$features) {
        fail(404, 'No boundaries found');
    }
    $body = json_encode(
        ['type' => 'FeatureCollection', 'features' => $features],
        JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR,
    );
    $etag = 'W/"' . hash('sha256', $body) . '"';
    header('Cache-Control: public, max-age=300');
    header('ETag: ' . $etag);
    foreach (explode(',', $_SERVER['HTTP_IF_NONE_MATCH'] ?? '') as $tag) {
        $tag = trim($tag);
        if (
            $tag === '*' ||
            preg_replace('/^W\//', '', $tag) === preg_replace('/^W\//', '', $etag)
        ) {
            http_response_code(304);
            exit();
        }
    }
    header('Content-Type: application/geo+json');
    echo $body;
} catch (Throwable $e) {
    logFailure($e);
}
