<?php
require dirname(__DIR__, 3) . '/dun-private/security.php';
runApi(function () {
    global $db;
    require dirname(__DIR__, 3) . '/dun-private/db.php';
    global $db;
    $action = actionField();
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'GET') {
        requireAdmin();
        return [
            'users' => q(
                'SELECT user_id,username,email,role,account_status,created_at FROM users ORDER BY user_id LIMIT 1000',
            )->fetchAll(),
            'publications' => q(
                'SELECT pub.publication_id,pub.title,pub.visibility,pub.moderation_status,p.region,u.username FROM plan_publication pub JOIN plan p ON p.plan_id=pub.plan_id JOIN users u ON u.user_id=p.owner_id ORDER BY publication_id DESC LIMIT 1000',
            )->fetchAll(),
            'log' => q(
                'SELECT log_id,actor_id,action,target_type,target_id,reason,created_at FROM moderation_log ORDER BY log_id DESC LIMIT 200',
            )->fetchAll(),
        ];
    }
    $b = postBody();
    $db->beginTransaction();
    $u = requireAdmin(true);
    csrf();
    $id = idField($b['id'] ?? null);
    $reason = textField($b['reason'] ?? null, 250, 'reason');
    if ($action === 'account') {
        $status = $b['status'] ?? null;
        if (!in_array($status, ['active', 'suspended'], true)) {
            problem(400, 'Invalid status');
        }
        $target = q('SELECT role FROM users WHERE user_id=? FOR UPDATE', [$id])->fetch();
        if (!$target) {
            problem(404, 'Account not found');
        }
        if ($target['role'] === 'admin') {
            problem(403, 'Cannot moderate administrator accounts');
        }
        q('UPDATE users SET account_status=?,session_version=session_version+1 WHERE user_id=?', [
            $status,
            $id,
        ]);
        $type = 'user';
    } elseif ($action === 'publication') {
        $status = $b['status'] ?? null;
        if (!in_array($status, ['visible', 'hidden'], true)) {
            problem(400, 'Invalid status');
        }
        if (
            !q('SELECT publication_id FROM plan_publication WHERE publication_id=? FOR UPDATE', [
                $id,
            ])->fetch()
        ) {
            problem(404, 'Publication not found');
        }
        q('UPDATE plan_publication SET moderation_status=? WHERE publication_id=?', [$status, $id]);
        $type = 'publication';
    } else {
        problem(400, 'Unknown action');
    }
    q(
        'INSERT INTO moderation_log(actor_id,action,target_type,target_id,reason) VALUES(?,?,?,?,?)',
        [$u['user_id'], $status, $type, $id, $reason],
    );
    $db->commit();
    return ['ok' => true];
});
