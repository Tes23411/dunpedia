<?php
// Local development settings. Override in db.local.php (never commit it).
function dbConfig(): array {
    $config = ['host'=>'127.0.0.1','port'=>3306,'name'=>'dun_practice','user'=>'root','password'=>''];
    $local = __DIR__ . '/db.local.php';
    if (is_file($local)) $config = array_replace($config, require $local);
    if (!preg_match('/^[A-Za-z0-9_]+$/D', $config['name'])) throw new RuntimeException('Invalid database name');
    return $config;
}
function connectDatabase(bool $withDatabase = true): PDO {
    $c = dbConfig();
    $dsn = 'mysql:host='.$c['host'].';port='.$c['port'].';charset=utf8mb4';
    if ($withDatabase) $dsn .= ';dbname='.$c['name'];
    return new PDO($dsn,$c['user'],$c['password'],[
        PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES=>false
    ]);
}
if (!defined('DUN_SETUP')) $db = connectDatabase();
