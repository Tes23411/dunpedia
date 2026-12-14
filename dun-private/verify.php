<?php
if (PHP_SAPI !== 'cli') exit(1);
$base=rtrim($argv[1]??'http://localhost/dun-build','/');
function request(string $url,array $headers=[]): array {
    $ctx=stream_context_create(['http'=>['ignore_errors'=>true,'timeout'=>30,'header'=>implode("\r\n",$headers)]]);
    $body=@file_get_contents($url,false,$ctx);
    if ($body===false || empty($http_response_header)) throw new RuntimeException('Cannot reach '.$url);
    preg_match('/\s(\d{3})\s/',$http_response_header[0],$m);
    return [(int)($m[1]??0),$body,$http_response_header];
}
function expect($condition,string $message): void {if (!$condition)throw new RuntimeException($message);echo "PASS: $message\n";}
try {
    [$status,$body]=request($base.'/api/check.php');$d=json_decode($body,true);expect($status===200&&($d['seats']??0)===84&&($d['districts']??0)===1160&&($d['boundaries']??0)===1160,'Database counts 84 / 1160 / 1160');
    foreach (['Melaka'=>[28,211],'Johor'=>[56,949]] as $r=>[$seats,$dms]) {
        [$status,$body]=request($base.'/api/read.php?state='.$r);$d=json_decode($body,true);expect($status===200&&count($d['seats']??[])===$seats&&count($d['districts']??[])===$dms,"$r electoral records");
        [$status,$body]=request($base.'/api/geometry.php?state='.$r);$g=json_decode($body,true);$features=$g['features']??[];
        expect($status===200&&($g['type']??'')==='FeatureCollection'&&count($features)===$dms&&count(array_unique(array_column($features,'id')))===$dms,"$r geometry and unique IDs");
    }
    $url=$base.'/api/geometry.php?state=Melaka&seat=N.16';[$status,$body,$headers]=request($url);$g=json_decode($body,true);expect($status===200&&count($g['features']??[])===8,'Ayer Keroh filtered map');
    $etag=null;foreach ($headers as $h)if (stripos($h,'ETag:')===0)$etag=trim(substr($h,5));expect($etag!==null,'ETag returned');
    [$status,$body]=request($url,['If-None-Match: '.$etag]);expect($status===304&&$body==='','Conditional GET 304');
    [$status]=request($base.'/api/geometry.php?state=Sabah');expect($status===400,'Invalid state rejected');
    [$status]=request($base.'/api/geometry.php?state=Melaka&seat=N.99');expect($status===404,'Unknown constituency rejected');
    echo "All HTTP checks passed. Test browser rendering separately.\n";
} catch(Throwable $e) {fwrite(STDERR,'FAIL: '.$e->getMessage()."\n");exit(1);}
