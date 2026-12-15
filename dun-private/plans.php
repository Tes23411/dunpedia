<?php
function planRow(int $id,bool $lock=false): array {
 $p=q('SELECT * FROM plan WHERE plan_id=?'.($lock?' FOR UPDATE':''),[$id])->fetch();if(!$p)problem(404,'Plan not found');return $p;
}
function ownedPlan(int $id,array $u,bool $lock=false): array {$p=planRow($id,$lock);if((int)$p['owner_id']!==$u['user_id'])problem(404,'Plan not found');return $p;}
function publicPlan(string $token,bool $lock=false): array {
 if(!preg_match('/^[a-f0-9]{64}$/D',$token))problem(404,'Map not found');
 $p=q("SELECT p.*,pub.title AS public_title FROM plan p JOIN plan_publication pub ON pub.plan_id=p.plan_id JOIN users u ON u.user_id=p.owner_id WHERE pub.share_token=? AND pub.moderation_status='visible' AND u.account_status='active'".($lock?' FOR UPDATE':''),[$token])->fetch();if(!$p)problem(404,'Map not found');return $p;
}
function snapshot(array $p): array {
 $id=$p['plan_id'];$seats=q('SELECT seat_code AS code,name FROM plan_seat WHERE plan_id=? ORDER BY seat_code',[$id])->fetchAll();$owners=[];
 foreach(q('SELECT dm,seat_code FROM plan_district WHERE plan_id=? ORDER BY dm',[$id]) as $r)$owners[$r['dm']]=$r['seat_code'];
 return ['region'=>$p['region'],'name'=>$p['public_title']??$p['name'],'boundaryYear'=>(int)$p['boundary_year'],'revision'=>(int)$p['revision'],'seats'=>$seats,'owners'=>(object)$owners];
}
function validateSnapshot(array $b,string $region): array {
 $seats=$b['seats']??null;$owners=$b['owners']??null;
 if(!is_array($seats)||!array_is_list($seats)||count($seats)<1||count($seats)>99||!is_array($owners)||array_is_list($owners))problem(400,'Invalid constituency or ownership list');
 $codes=[];foreach($seats as $s){if(!is_array($s)||!is_string($s['code']??null)||!preg_match('/\AN\.(0[1-9]|[1-9][0-9])\z/',$s['code'])||isset($codes[$s['code']]))problem(400,'Invalid or duplicate constituency code');$codes[$s['code']]=textField($s['name']??null,120,'constituency name');}
 $ids=q('SELECT dm FROM district WHERE region=?',[$region])->fetchAll(PDO::FETCH_COLUMN);
 if(!$ids||count($ids)!==count($owners))problem(400,'Incomplete polling district assignments');
 foreach($ids as $dm){if(!isset($owners[$dm])||!is_string($owners[$dm])||!isset($codes[$owners[$dm]]))problem(400,'Invalid assignment: '.$dm);}
 return [$codes,$owners];
}
function baselineSnapshot(string $region): array {
 $seats=q('SELECT code,name FROM seat WHERE region=? ORDER BY code',[$region])->fetchAll();$owners=[];
 foreach(q('SELECT dm,original FROM district WHERE region=?',[$region]) as $r)$owners[$r['dm']]=$r['original'];
 return ['seats'=>$seats,'owners'=>$owners];
}
function persistSnapshot(int $id,string $region,array $codes,array $owners): void {
 // Upsert new and retained seats, move all districts, then delete dissolved seats.
 foreach($codes as $code=>$name)q('INSERT INTO plan_seat(plan_id,seat_code,name) VALUES(?,?,?) ON DUPLICATE KEY UPDATE name=VALUES(name)',[$id,$code,$name]);
 foreach($owners as $dm=>$code)q('INSERT INTO plan_district(plan_id,region,dm,seat_code) VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE seat_code=VALUES(seat_code)',[$id,$region,$dm,$code]);
 foreach(q('SELECT seat_code FROM plan_seat WHERE plan_id=?',[$id])->fetchAll(PDO::FETCH_COLUMN) as $code)if(!isset($codes[$code]))q('DELETE FROM plan_seat WHERE plan_id=? AND seat_code=?',[$id,$code]);
}
function createPlan(array $u,string $region,string $name,array $b): array {
 global $db;[$codes,$owners]=validateSnapshot($b,$region);
 q('INSERT INTO plan(owner_id,region,name) VALUES(?,?,?)',[$u['user_id'],$region,$name]);$id=(int)$db->lastInsertId();persistSnapshot($id,$region,$codes,$owners);return ['planId'=>$id,'revision'=>1,'name'=>$name];
}
function savePlan(array $b): array {
 global $db;$db->beginTransaction();$u=requireUser(true);csrf();$region=regionField($b['region']??null);$id=$b['planId']??null;
 if($id===null){$result=createPlan($u,$region,textField($b['name']??null,120,'plan name'),$b);$db->commit();return $result;}
 $id=idField($id);$p=ownedPlan($id,$u,true);if($p['region']!==$region)problem(400,'Plan state mismatch');
 $rev=$b['revision']??null;if(!is_int($rev)||$rev<1||$rev>=4294967295)problem(400,'Invalid revision');if((int)$p['revision']!==$rev)problem(409,'Plan changed elsewhere. Reload or save a separate copy.');
 [$codes,$owners]=validateSnapshot($b,$region);persistSnapshot($id,$region,$codes,$owners);q('UPDATE plan SET revision=revision+1 WHERE plan_id=?',[$id]);$db->commit();return ['planId'=>$id,'revision'=>$rev+1,'name'=>$p['name']];
}
