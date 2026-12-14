<?php
ini_set('display_errors','0');
function fail(int $status, string $message): void {
    http_response_code($status);header('Content-Type: application/json; charset=utf-8');header('Cache-Control: no-store');
    echo json_encode(['error'=>$message]);exit;
}
function getRegion(): string {
    $region=$_GET['state']??'Melaka';
    if (!in_array($region,['Melaka','Johor'],true)) fail(400,'Invalid state');
    return $region;
}
function requireGet(): void {
    if (($_SERVER['REQUEST_METHOD']??'GET')!=='GET') {header('Allow: GET');fail(405,'Method not allowed');}
}
function logFailure(Throwable $e): void {error_log($e->getMessage());fail(500,'Unable to retrieve data');}
