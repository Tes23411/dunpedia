<?php

require dirname(__DIR__, 3) . '/dun-private/security.php';
runApi(function () {
    global $db;
    require dirname(__DIR__, 3) . '/dun-private/db.php';
    beginSession();
    $action = actionField();
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'GET') {
        if ($action !== '') {
            problem(405, 'Use POST');
        }
        return ['user' => currentUser(), 'csrf' => $_SESSION['csrf']];
    }
    $b = postBody();
    csrf();
    if ($action === 'register') {
        rateLimit('register', 10, 3600);
        $name = textField($b['username'] ?? null, 80, 'username', 3);
        $email = emailField($b['email'] ?? null);
        $hash = password_hash(passwordField($b['password'] ?? null), PASSWORD_DEFAULT);
        try {
            q('INSERT INTO users(username,email,password_hash) VALUES(?,?,?)', [
                $name,
                $email,
                $hash,
            ]);
        } catch (PDOException $e) {
            if (($e->errorInfo[1] ?? 0) == 1062) {
                problem(409, 'Username or email already registered');
            }
            throw $e;
        }
        $u = q('SELECT user_id,session_version FROM users WHERE user_id=?', [
            $db->lastInsertId(),
        ])->fetch();
        newLogin($u);
    } elseif ($action === 'login') {
        rateLimit('login', 15, 900);
        $email = emailField($b['email'] ?? null);
        $pw = $b['password'] ?? null;
        if (!is_string($pw) || strlen($pw) > 72 || str_contains($pw, "\0")) {
            problem(401, 'Invalid credentials');
        }
        $u = q('SELECT * FROM users WHERE email=?', [$email])->fetch();
        // Always verify a hash, including unknown accounts.
        $ok = password_verify(
            $pw,
            $u['password_hash'] ?? '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2uheWG/igi.',
        );
        if (!$u || !$ok || $u['account_status'] !== 'active') {
            problem(401, 'Invalid credentials or inactive account');
        }
        if (password_needs_rehash($u['password_hash'], PASSWORD_DEFAULT)) {
            q('UPDATE users SET password_hash=? WHERE user_id=? AND password_hash=?', [
                password_hash($pw, PASSWORD_DEFAULT),
                $u['user_id'],
                $u['password_hash'],
            ]);
        }
        newLogin($u);
    } elseif ($action === 'logout') {
        $_SESSION = [];
        session_regenerate_id(true);
        $_SESSION = ['csrf' => bin2hex(random_bytes(32)), 'last_seen' => time()];
    } elseif ($action === 'profile' || $action === 'delete') {
        requireUser();
        rateLimit('profile', 15, 900);
        $db->beginTransaction();
        $u = requireUser(true);
        $row = q('SELECT password_hash FROM users WHERE user_id=?', [$u['user_id']])->fetch();
        $pw = $b['currentPassword'] ?? null;
        if (
            !is_string($pw) ||
            strlen($pw) > 72 ||
            str_contains($pw, "\0") ||
            !password_verify($pw, $row['password_hash'])
        ) {
            problem(403, 'Current password is incorrect');
        }
        if ($action === 'delete') {
            if ($u['role'] === 'admin') {
                problem(403, 'Administrator accounts must be managed offline');
            }
            q('DELETE FROM users WHERE user_id=?', [$u['user_id']]);
            $db->commit();
            $_SESSION = [];
            session_regenerate_id(true);
            $_SESSION = ['csrf' => bin2hex(random_bytes(32)), 'last_seen' => time()];
        } else {
            $name = textField($b['username'] ?? null, 80, 'username', 3);
            $email = emailField($b['email'] ?? null);
            $hash = $row['password_hash'];
            if (isset($b['password']) && $b['password'] !== '') {
                $hash = password_hash(passwordField($b['password']), PASSWORD_DEFAULT);
            }
            try {
                q(
                    'UPDATE users SET username=?,email=?,password_hash=?,session_version=session_version+1 WHERE user_id=?',
                    [$name, $email, $hash, $u['user_id']],
                );
            } catch (PDOException $e) {
                if (($e->errorInfo[1] ?? 0) == 1062) {
                    problem(409, 'Username or email already registered');
                }
                throw $e;
            }
            $fresh = q('SELECT user_id,session_version FROM users WHERE user_id=?', [
                $u['user_id'],
            ])->fetch();
            $db->commit();
            newLogin($fresh);
        }
    } else {
        problem(400, 'Unknown action');
    }
    return ['user' => currentUser(), 'csrf' => $_SESSION['csrf']];
});
