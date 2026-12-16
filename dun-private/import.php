<?php
// php import.php              Baseline + ten sample maps (requires MySQL routine privileges).
// php import.php --base-only  Baseline only.
// php import.php --full       Also rebuild adjacency and import election results.
// Install requirements.txt first for --full. Set DUN_PYTHON to override python.
if (PHP_SAPI !== 'cli') { http_response_code(403); exit; }
define('DUN_SETUP',true);
require __DIR__.'/db.php';
function loadJson(string $path): array {
    $raw=file_get_contents($path);
    if ($raw===false) throw new RuntimeException('Cannot read '.$path);
    return json_decode($raw,true,512,JSON_THROW_ON_ERROR);
}
function encodeJson($value): string {
    return json_encode($value,JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES|JSON_THROW_ON_ERROR);
}
function seedGallery(PDO $db): void {
    // DELIMITER is a MySQL client command. Send the complete routine to PDO instead.
    $sql=file_get_contents(__DIR__.'/DUNpedia-Community.sql');
    if ($sql===false) throw new RuntimeException('Missing DUNpedia-Community.sql');
    $start=strpos($sql,'CREATE PROCEDURE dp_seed_gallery_61bc207a()');
    $end=strpos($sql,'END$$');
    if ($start===false || $end===false || $end<=$start) throw new RuntimeException('Invalid gallery SQL');
    $name='dp_gallery_'.bin2hex(random_bytes(8));
    $routine=str_replace('dp_seed_gallery_61bc207a',$name,substr($sql,$start,$end+3-$start));
    $db->exec($routine);
    try {
        $result=$db->query("CALL $name()");
        do {
            if ($result->columnCount()) foreach ($result->fetchAll() as $row) echo encodeJson($row)."\n";
        } while ($result->nextRowset());
    } finally {
        if (isset($result)) $result->closeCursor();
        $db->exec("DROP PROCEDURE IF EXISTS $name");
    }
}
function runImporter(string $file, array $config): void {
    echo "Running $file. Enter your MySQL password when prompted.\n";
    $cmd=[getenv('DUN_PYTHON') ?: 'python',__DIR__.'/'.$file,'--host',$config['host'],
          '--port',(string)$config['port'],'--database',$config['name'],'--user',$config['user']];
    $process=proc_open($cmd,[STDIN,STDOUT,STDERR],$pipes,__DIR__);
    if (!is_resource($process) || proc_close($process)!==0)
        throw new RuntimeException("$file failed. Earlier completed steps remain saved.");
}
$mode=$argv[1]??'';
if ($argc>2 || !in_array($mode,['','--base-only','--full'],true)) {
    fwrite(STDERR,"Usage: php import.php [--base-only|--full]\n"); exit(2);
}
$db=null;
try {
    $records=loadJson(__DIR__.'/records.json');
    $expected=['Melaka'=>[28,211],'Johor'=>[56,949]];
    $seats=[]; $districts=[]; $boundaries=[];
    foreach ($records['seats'] as $s) {
        $r=$s['state']; $id=$s['code'];
        if (!isset($expected[$r]) || isset($seats[$r][$id])) throw new RuntimeException('Unexpected or duplicate seat');
        $seats[$r][$id]=$s;
    }
    foreach ($records['districts'] as $d) {
        $r=$d['state'];$id=$d['dm'];
        if (!isset($seats[$r][$d['seat']]) || isset($districts[$r][$id]) || !is_int($d['voters']) || $d['voters']<0) throw new RuntimeException('Invalid district '.$id);
        $districts[$r][$id]=$d;
    }
    foreach ($expected as $r=>[$seatCount,$dmCount]) {
        $geo=loadJson(__DIR__.'/geometry/'.$r.'.geojson');
        if (($geo['type']??null)!=='FeatureCollection' || count($seats[$r]??[])!==$seatCount || count($districts[$r]??[])!==$dmCount || count($geo['features']??[])!==$dmCount) throw new RuntimeException('Count mismatch: '.$r);
        foreach ($geo['features'] as $f) {
            $p=$f['properties'];$id=$p['dm'];$g=$f['geometry'];
            if (!isset($districts[$r][$id]) || isset($boundaries[$r][$id]) || $p['region']!==$r || $p['original']!==$districts[$r][$id]['seat'] || !in_array($g['type'],['Polygon','MultiPolygon'],true) || !is_array($g['coordinates']) || !$g['coordinates']) throw new RuntimeException('Boundary mismatch: '.$r.'/'.$id);
            $boundaries[$r][$id]=$g;
        }
        echo "$r: $seatCount seats, $dmCount boundaries matched.\n";
    }
    $db=connectDatabase(false);$c=dbConfig();
    $db->exec('CREATE DATABASE IF NOT EXISTS `'.$c['name'].'` CHARACTER SET utf8mb4');
    $db=connectDatabase();
    foreach (explode(';',file_get_contents(__DIR__.'/schema.sql')) as $sql) if (trim($sql)!=='') $db->exec($sql);
    // Support the earlier lesson schema, but refuse to discard native spatial data.
    $columns=$db->query('SHOW COLUMNS FROM district')->fetchAll(PDO::FETCH_COLUMN);
    if (in_array('geometry',$columns,true) && (int)$db->query('SELECT COUNT(geometry) FROM district')->fetchColumn()>0) throw new RuntimeException('Existing native geometries found. Back up and migrate manually; no data overwritten.');
    if (!in_array('geometry_geojson',$columns,true)) $db->exec('ALTER TABLE district ADD COLUMN geometry_geojson JSON NULL');
    // Reject incompatible existing IDs before making data changes.
    foreach ($db->query('SELECT region,code FROM seat') as $row) if (!isset($seats[$row['region']][$row['code']])) throw new RuntimeException('Existing seat not in baseline; use a separate database.');
    foreach ($db->query('SELECT region,dm,original FROM district') as $row) if (!isset($districts[$row['region']][$row['dm']]) || $districts[$row['region']][$row['dm']]['seat']!==$row['original']) throw new RuntimeException('Existing district not in baseline; use a separate database.');
    $db->beginTransaction();
    $s=$db->prepare('INSERT INTO seat(region,code,name,article) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE name=VALUES(name),article=VALUES(article)');
    $d=$db->prepare('INSERT INTO district(region,dm,name,original,voters,geometry_geojson) VALUES (?,?,?,?,?,?) ON DUPLICATE KEY UPDATE name=VALUES(name),voters=VALUES(voters),geometry_geojson=VALUES(geometry_geojson)');
    foreach ($seats as $r=>$list) foreach ($list as $row) $s->execute([$r,$row['code'],$row['name'],encodeJson($row)]);
    foreach ($districts as $r=>$list) foreach ($list as $id=>$row) $d->execute([$r,$id,$row['name'],$row['seat'],$row['voters'],encodeJson($boundaries[$r][$id])]);
    foreach ($db->query('SELECT region,COUNT(*) AS total,COUNT(geometry_geojson) AS imported,SUM(voters) AS voters FROM district GROUP BY region') as $row) {
        if ((int)$row['total']!==$expected[$row['region']][1] || (int)$row['imported']!==(int)$row['total']) throw new RuntimeException('Import count mismatch');
        echo $row['region'].': '.$row['imported'].' districts / '.$row['voters']." mapped electors\n";
    }
    if ((int)$db->query("SELECT COUNT(*) FROM district WHERE geometry_geojson IS NULL OR COALESCE(geometry_geojson->>'$.type','') NOT IN ('Polygon','MultiPolygon') OR COALESCE(JSON_TYPE(geometry_geojson->'$.coordinates'),'') <> 'ARRAY' OR COALESCE(JSON_LENGTH(geometry_geojson->'$.coordinates'),0)=0")->fetchColumn()!==0) throw new RuntimeException('JSON structure validation failed');
    $db->commit();
    $db->exec('ALTER TABLE district MODIFY COLUMN geometry_geojson JSON NOT NULL');
    echo "Baseline saved: 84 seats, 1160 boundaries.\n";
    if ($mode!=='--base-only') seedGallery($db);
    if ($mode==='--full') {
        runImporter('update_database.py',$c);
        runImporter('import_simulation.py',$c);
    }
    echo "Import complete.\n";
} catch(Throwable $e) {
    if ($db && $db->inTransaction()) $db->rollBack();
    fwrite(STDERR,'Setup failed: '.$e->getMessage()."\n"); exit(1);
}
