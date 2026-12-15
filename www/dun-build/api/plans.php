<?php
require dirname(__DIR__, 3) . '/dun-private/security.php';
require dirname(__DIR__, 3) . '/dun-private/plans.php';
runApi(function () {
    global $db;
    require dirname(__DIR__, 3) . '/dun-private/db.php';
    global $db;
    $action = actionField();
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'GET') {
        if ($action === 'gallery') {
            return [
                'plans' => q(
                    "SELECT pub.share_token,pub.title,pub.description,p.region,p.boundary_year,p.revision,u.username,(SELECT COUNT(*) FROM plan_seat s WHERE s.plan_id=p.plan_id) AS seats FROM plan_publication pub JOIN plan p ON p.plan_id=pub.plan_id JOIN users u ON u.user_id=p.owner_id WHERE pub.visibility='public' AND pub.moderation_status='visible' AND u.account_status='active' ORDER BY pub.published_at DESC LIMIT 500",
                )->fetchAll(),
            ];
        }
        if ($action === 'public') {
            $token = $_GET['token'] ?? '';
            if (!is_string($token)) {
                problem(404, 'Map not found');
            }
            $db->beginTransaction();
            $p = publicPlan($token);
            $r = snapshot($p);
            $db->commit();
            return $r;
        }
        $u = requireUser();
        if ($action === 'list') {
            return [
                'plans' => q(
                    'SELECT p.plan_id,p.region,p.name,p.revision,p.updated_at,pub.title,pub.description,pub.visibility,pub.moderation_status,pub.share_token,(SELECT COUNT(*) FROM plan_seat s WHERE s.plan_id=p.plan_id) AS seats FROM plan p LEFT JOIN plan_publication pub ON pub.plan_id=p.plan_id WHERE p.owner_id=? ORDER BY p.updated_at DESC',
                    [$u['user_id']],
                )->fetchAll(),
            ];
        }
        if ($action === 'load') {
            $db->beginTransaction();
            $p = ownedPlan(idField($_GET['id'] ?? null), $u);
            $r = snapshot($p);
            $r['planId'] = (int) $p['plan_id'];
            $db->commit();
            return $r;
        }
        if ($action === 'scenarios') {
            $p = ownedPlan(idField($_GET['id'] ?? null), $u);
            return [
                'scenarios' => q(
                    'SELECT * FROM simulation_scenario WHERE plan_id=? ORDER BY scenario_id',
                    [$p['plan_id']],
                )->fetchAll(),
            ];
        }
        problem(400, 'Unknown action');
    }
    $b = postBody();
    $db->beginTransaction();
    $u = requireUser(true);
    csrf();
    if ($action === 'create') {
        $region = regionField($b['region'] ?? null);
        $r = createPlan(
            $u,
            $region,
            textField($b['name'] ?? null, 120, 'plan name'),
            baselineSnapshot($region),
        );
        $db->commit();
        return $r;
    }
    if ($action === 'duplicate') {
        if (isset($b['token'])) {
            if (!is_string($b['token'])) {
                problem(400, 'Invalid token');
            }
            $source = publicPlan($b['token'], true);
        } else {
            $source = ownedPlan(idField($b['planId'] ?? null), $u, true);
        }
        $s = snapshot($source);
        $s['owners'] = (array) $s['owners'];
        $r = createPlan($u, $source['region'], textField($b['name'] ?? null, 120, 'plan name'), $s);
        $db->commit();
        return $r;
    }
    $id = idField($b['planId'] ?? null);
    $p = ownedPlan($id, $u, true);
    if ($action === 'rename') {
        q('UPDATE plan SET name=? WHERE plan_id=?', [
            textField($b['name'] ?? null, 120, 'plan name'),
            $id,
        ]);
    } elseif ($action === 'delete') {
        q('DELETE FROM plan WHERE plan_id=?', [$id]);
    } elseif ($action === 'publish') {
        $title = textField($b['title'] ?? null, 120, 'publication title');
        $desc = textField($b['description'] ?? '', 1000, 'description', 0);
        $visibility = $b['visibility'] ?? null;
        if (!in_array($visibility, ['public', 'unlisted'], true)) {
            problem(400, 'Invalid visibility');
        }
        $pub = q('SELECT * FROM plan_publication WHERE plan_id=? FOR UPDATE', [$id])->fetch();
        if ($pub && $pub['moderation_status'] === 'hidden') {
            problem(403, 'Publication is hidden by moderation');
        }
        $token = $pub['share_token'] ?? bin2hex(random_bytes(32));
        q(
            'INSERT INTO plan_publication(plan_id,title,description,visibility,share_token) VALUES(?,?,?,?,?) ON DUPLICATE KEY UPDATE title=VALUES(title),description=VALUES(description),visibility=VALUES(visibility)',
            [$id, $title, $desc, $visibility, $token],
        );
        $db->commit();
        return ['token' => $token];
    } elseif ($action === 'unpublish') {
        $pub = q('SELECT moderation_status FROM plan_publication WHERE plan_id=? FOR UPDATE', [
            $id,
        ])->fetch();
        if ($pub && $pub['moderation_status'] === 'hidden') {
            problem(403, 'Hidden publications require administrator review');
        }
        q('DELETE FROM plan_publication WHERE plan_id=?', [$id]);
    } elseif ($action === 'scenario-save') {
        $name = textField($b['name'] ?? null, 120, 'scenario name');
        $year = $b['year'] ?? null;
        $mode = $b['mode'] ?? null;
        if (
            !is_int($year) ||
            !in_array($mode, ['party', 'coalition', 'ballot'], true) ||
            !q(
                'SELECT 1 FROM dm_election WHERE region=? AND election_year=? AND issue IS NULL LIMIT 1',
                [$p['region'], $year],
            )->fetchColumn()
        ) {
            problem(400, 'Election dataset unavailable');
        }
        if (isset($b['scenarioId'])) {
            $sid = idField($b['scenarioId']);
            if (
                !q('SELECT 1 FROM simulation_scenario WHERE scenario_id=? AND plan_id=?', [
                    $sid,
                    $id,
                ])->fetchColumn()
            ) {
                problem(404, 'Scenario not found');
            }
            q(
                'UPDATE simulation_scenario SET name=?,election_year=?,aggregation_mode=?,plan_revision=? WHERE scenario_id=? AND plan_id=?',
                [$name, $year, $mode, $p['revision'], $sid, $id],
            );
        } else {
            q(
                'INSERT INTO simulation_scenario(plan_id,name,election_year,aggregation_mode,plan_revision) VALUES(?,?,?,?,?)',
                [$id, $name, $year, $mode, $p['revision']],
            );
        }
    } elseif ($action === 'scenario-delete') {
        q('DELETE FROM simulation_scenario WHERE scenario_id=? AND plan_id=?', [
            idField($b['scenarioId'] ?? null),
            $id,
        ]);
    } else {
        problem(400, 'Unknown action');
    }
    $db->commit();
    return ['ok' => true];
});
