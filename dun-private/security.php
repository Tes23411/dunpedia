<?php
// All protected API requests pass through this module. No trust in browser role or owner fields.
class ApiProblem extends RuntimeException {
    public int $status;
    public function __construct(int $status,string $message){parent::__construct($message);$this->status=$status;}
}
function problem(int $status,string $message): void {throw new ApiProblem($status,$message);}
function respond(array $value): void {echo json_encode($value,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE|JSON_UNESCAPED_SLASHES);}
function runApi(callable $f): void {
    global $db;
    header('Content-Type: application/json; charset=utf-8');header('Cache-Control: no-store');header('X-Content-Type-Options: nosniff');
    try {respond($f());} catch(ApiProblem $e) {if(isset($db)&&$db->inTransaction())$db->rollBack();http_response_code($e->status);respond(['error'=>$e->getMessage()]);}
    catch(Throwable $e){if(isset($db)&&$db->inTransaction())$db->rollBack();error_log($e->getMessage());http_response_code(500);respond(['error'=>'Request failed. Check server log.']);}
}
function q(string $sql,array $params=[]): PDOStatement {global $db;$s=$db->prepare($sql);$s->execute($params);return $s;}
function postBody(): array {
    if(($_SERVER['REQUEST_METHOD']??'GET')!=='POST'){header('Allow: POST');problem(405,'Use POST');}
    if(!preg_match('~^application/json(?:\s*;|$)~i',$_SERVER['CONTENT_TYPE']??''))problem(415,'JSON required');
    $raw=file_get_contents('php://input',false,null,0,1048577);if(strlen($raw)>1048576)problem(413,'Request too large');
    try{$b=json_decode($raw,true,64,JSON_THROW_ON_ERROR);}catch(JsonException $e){problem(400,'Invalid JSON');}
    if(!is_array($b)||!str_starts_with(ltrim($raw),'{'))problem(400,'Invalid request');return $b;
}
function beginSession(): void {
    if(session_status()===PHP_SESSION_ACTIVE)return;
    ini_set('session.use_strict_mode','1');ini_set('session.use_only_cookies','1');
    $secure=(!empty($_SERVER['HTTPS'])&&$_SERVER['HTTPS']!=='off');
    session_name('DUNPEDIA_SESSION');
    $path=rtrim(dirname(dirname($_SERVER['SCRIPT_NAME']??'/dun-build/api/session.php')),'/').'/';
    session_set_cookie_params(['lifetime'=>0,'path'=>$path,'secure'=>$secure,'httponly'=>true,'samesite'=>'Lax']);
    session_start();
    if(!isset($_SESSION['csrf']))$_SESSION['csrf']=bin2hex(random_bytes(32));
    if(isset($_SESSION['user_id'])&&time()-($_SESSION['last_seen']??0)>7200){$_SESSION=[];session_regenerate_id(true);$_SESSION['csrf']=bin2hex(random_bytes(32));}
    $_SESSION['last_seen']=time();
}
function csrf(): void {beginSession();$token=$_SERVER['HTTP_X_CSRF_TOKEN']??'';if(!is_string($token)||!hash_equals($_SESSION['csrf'],$token))problem(403,'Invalid CSRF token');}
function currentUser(bool $lock=false): ?array {
    beginSession();if(!isset($_SESSION['user_id']))return null;
    $u=q('SELECT user_id,username,email,role,account_status,session_version FROM users WHERE user_id=?'.($lock?' FOR UPDATE':''),[$_SESSION['user_id']])->fetch();
    if(!$u||$u['account_status']!=='active'||(int)$u['session_version']!==($_SESSION['version']??0)){unset($_SESSION['user_id'],$_SESSION['version']);return null;}
    $u['user_id']=(int)$u['user_id'];unset($u['session_version']);return $u;
}
function requireUser(bool $lock=false): array {$u=currentUser($lock);if(!$u)problem(401,'Sign in required');return $u;}
function requireAdmin(bool $lock=false): array {$u=requireUser($lock);if($u['role']!=='admin')problem(403,'Administrator access required');return $u;}
function newLogin(array $u): void {beginSession();session_regenerate_id(true);$_SESSION=['user_id'=>(int)$u['user_id'],'version'=>(int)$u['session_version'],'csrf'=>bin2hex(random_bytes(32)),'last_seen'=>time()];}
function textField($value,int $max,string $label,int $min=1): string {
    if(!is_string($value))problem(400,'Invalid '.$label);$value=trim($value);
    if(preg_match('/[\x00-\x1F\x7F]/u',$value)||!preg_match('/\A.{'.$min.','.$max.'}\z/u',$value))problem(400,'Invalid '.$label);return $value;
}
function idField($v): int {if(is_int($v)&&$v>0&&$v<=4294967295)return $v;if(is_string($v)&&preg_match('/^[1-9][0-9]{0,9}$/D',$v)&&(int)$v<=4294967295)return(int)$v;problem(400,'Invalid identifier');}
function regionField($v): string {if(!in_array($v,['Melaka','Johor'],true))problem(400,'Invalid state');return $v;}
function passwordField($v): string {if(!is_string($v)||strlen($v)>72||str_contains($v,"\0")||!preg_match('/\A.{12,}\z/us',$v))problem(400,'Password requires at least 12 characters, max 72 UTF-8 bytes');return $v;}
function emailField($v): string {if(!is_string($v)||strlen($v)>254||!filter_var($v,FILTER_VALIDATE_EMAIL))problem(400,'Invalid email');return strtolower($v);}
function actionField(): string {$v=$_GET['action']??'';if(!is_string($v))problem(400,'Invalid action');return $v;}
function rateLimit(string $kind,int $limit=15,int $period=900): void {
    global $db;$key=hash('sha256',$kind.'|'.($_SERVER['REMOTE_ADDR']??'unknown'));$now=time();
    $db->beginTransaction();
    q('INSERT INTO login_attempt(bucket,attempts,window_start) VALUES(?,0,?) ON DUPLICATE KEY UPDATE bucket=bucket',[$key,$now]);
    $r=q('SELECT attempts,window_start FROM login_attempt WHERE bucket=? FOR UPDATE',[$key])->fetch();
    $n=$now-(int)$r['window_start'] >= $period?0:(int)$r['attempts'];$start=$n===0?$now:(int)$r['window_start'];
    if($n >= $limit){$db->commit();header('Retry-After: '.max(1,$period-($now-$start)));problem(429,'Too many attempts. Try again later.');}
    q('UPDATE login_attempt SET attempts=?,window_start=? WHERE bucket=?',[$n+1,$start,$key]);$db->commit();
}
