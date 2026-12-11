<?php
declare(strict_types=1);

/**
 * Painting Gallery, Likes, Collections, Follows, Remix & Artist Analytics Controller
 */
final class GalleryController
{
    public static function feed(PDO $pdo, ?string $viewerId): void
    {
        $tab = (string) ($_GET['tab'] ?? 'friends');
        $tag = trim((string) ($_GET['tag'] ?? ''));
        $limit = max(6, min(40, (int) ($_GET['limit'] ?? 24)));

        $where = ["p.status = 'live'", 'p.deleted_at IS NULL'];
        $params = [];

        if ($viewerId !== null) {
            $where[] = 'NOT EXISTS (SELECT 1 FROM user_blocks ub WHERE (ub.blocker_id = :vb1 AND ub.blocked_id = p.user_id) OR (ub.blocker_id = p.user_id AND ub.blocked_id = :vb2))';
            $params[':vb1'] = $viewerId;
            $params[':vb2'] = $viewerId;
        }

        if ($tab === 'mine') {
            if ($viewerId === null) {
                jsonResponse(['ok' => true, 'paintings' => []]);
            }
            $where[] = 'p.user_id = :mine_uid';
            $params[':mine_uid'] = $viewerId;
        } elseif ($tab === 'friends') {
            if ($viewerId === null) {
                jsonResponse(['ok' => true, 'paintings' => []]);
            }
            $where[] = '(p.user_id = :fr_self OR EXISTS (SELECT 1 FROM friendships f WHERE f.user_id = :fr_uid AND f.friend_id = p.user_id AND f.status = "accepted"))';
            $params[':fr_self'] = $viewerId;
            $params[':fr_uid'] = $viewerId;
        } elseif ($tab === 'following') {
            if ($viewerId === null) {
                jsonResponse(['ok' => true, 'paintings' => []]);
            }
            $where[] = 'EXISTS (SELECT 1 FROM follows fl WHERE fl.follower_id = :fl_uid AND fl.followee_id = p.user_id)';
            $where[] = '(p.visibility = "public" OR EXISTS (SELECT 1 FROM friendships f WHERE f.user_id = :fl_fr AND f.friend_id = p.user_id AND f.status = "accepted"))';
            $params[':fl_uid'] = $viewerId;
            $params[':fl_fr'] = $viewerId;
        } else {
            // Trending & New: public paintings (plus friends' paintings if logged in)
            if ($viewerId !== null) {
                $where[] = '(p.visibility = "public" OR p.user_id = :pub_self OR EXISTS (SELECT 1 FROM friendships f WHERE f.user_id = :pub_fr AND f.friend_id = p.user_id AND f.status = "accepted"))';
                $params[':pub_self'] = $viewerId;
                $params[':pub_fr'] = $viewerId;
            } else {
                $where[] = 'p.visibility = "public"';
            }
            if ($tab === 'trending') {
                $where[] = 'p.created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)';
            }
        }

        if ($tag !== '') {
            $where[] = 'JSON_CONTAINS(p.tags, :tag_json)';
            $params[':tag_json'] = json_encode(strtolower($tag));
        }

        $order = $tab === 'trending'
            ? '(p.like_count + 1) / POW(GREATEST(1, TIMESTAMPDIFF(HOUR, p.created_at, NOW())) + 2, 1.3) DESC'
            : 'p.created_at DESC';

        $likeCol = $viewerId !== null
            ? 'EXISTS(SELECT 1 FROM painting_likes pl WHERE pl.painting_id = p.id AND pl.user_id = :lk_uid) AS liked_by_me'
            : '0 AS liked_by_me';
        if ($viewerId !== null) {
            $params[':lk_uid'] = $viewerId;
        }

        $sql = "SELECT p.id, p.user_id, p.board_id, p.remixed_from_id, p.title, p.description, p.alt_text,
                       p.tags, p.visibility, p.allow_comments, p.allow_remix, p.allow_download,
                       p.has_timelapse, p.image_paths, p.width, p.height, p.like_count, p.comment_count,
                       p.save_count, p.view_count, p.created_at,
                       up.username AS artist_username, up.display_name AS artist_display_name, up.avatar_path AS artist_avatar,
                       {$likeCol}
                FROM paintings p
                JOIN user_profiles up ON up.user_id = p.user_id
                WHERE " . implode(' AND ', $where) . "
                ORDER BY {$order}
                LIMIT {$limit}";

        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        $rows = $stmt->fetchAll();
        foreach ($rows as &$r) {
            $r['tags'] = $r['tags'] ? json_decode((string) $r['tags'], true) : [];
            $r['image_paths'] = json_decode((string) $r['image_paths'], true) ?: [];
            $r['liked_by_me'] = (bool) $r['liked_by_me'];
        }

        jsonResponse(['ok' => true, 'tab' => $tab, 'paintings' => $rows]);
    }

    public static function publish(PDO $pdo, string $userId): void
    {
        $prof = UserProfile::findByUserId($pdo, $userId);
        if (!$prof || empty($prof['email_verified_at'])) {
            jsonError('EMAIL_VERIFICATION_REQUIRED', 'Verify your email before publishing paintings.', 403);
        }

        $body = readJsonBody();
        $boardId = isset($body['board_id']) && $body['board_id'] !== '' ? trim((string) $body['board_id']) : null;
        if ($boardId !== null && PolicyService::isVaultItem($pdo, 'board', $boardId)) {
            jsonError('VAULT_FORBIDDEN', 'Safe Folder boards can never be published.', 403);
        }

        $title = trim((string) ($body['title'] ?? ''));
        $desc = trim((string) ($body['description'] ?? ''));
        $alt = trim((string) ($body['alt_text'] ?? ''));
        $visibility = (string) ($body['visibility'] ?? 'friends');
        if (!in_array($visibility, ['public', 'friends'], true)) {
            $visibility = 'friends';
        }

        if ($visibility === 'public') {
            if (!empty($prof['is_minor_restricted'])) {
                jsonError('MINOR_RESTRICTION', 'Public gallery publishing is disabled for ages 13-17.', 403);
            }
            $ageHours = (time() - strtotime((string) $prof['joined_at'])) / 3600;
            if ($ageHours < 24) {
                jsonError('NEW_ACCOUNT_WAIT', 'New accounts can publish publicly after 24 hours.', 403);
            }
        }

        if ($title === '' || mb_strlen($title) > 120) {
            jsonError('INVALID_TITLE', 'Title must be 1-120 characters.', 422);
        }
        if (UserProfile::containsDisallowedText($title) || UserProfile::containsDisallowedText($desc)) {
            jsonError('DISALLOWED_TEXT', 'Title or description contains disallowed language.', 422);
        }
        if ($alt === '') {
            $alt = "Painting titled {$title} by @{$prof['username']}";
        }

        $dataUrl = (string) ($body['image_data_url'] ?? '');
        if ($dataUrl === '') {
            jsonError('MISSING_IMAGE', 'Rendered painting image is required.', 422);
        }

        $watermark = !empty($body['watermark']);
        $media = MediaService::processPaintingDataUrl($userId, $dataUrl, $watermark, "@{$prof['username']}");

        // Check perceptual hash blocklist
        $phChk = $pdo->prepare('SELECT 1 FROM phash_blocklist WHERE phash = :ph LIMIT 1');
        try {
            $phChk->execute([':ph' => $media['phash']]);
            if ($phChk->fetchColumn()) {
                jsonError('CONTENT_BLOCKED', 'This image matches blocked content.', 403);
            }
        } catch (PDOException) {
            // Table created in Phase 7
        }

        $rawTags = is_array($body['tags'] ?? null) ? $body['tags'] : [];
        $tags = array_values(array_unique(array_filter(array_map(
            static fn($t): string => substr(preg_replace('/[^a-z0-9_-]/', '', strtolower(trim((string) $t))), 0, 24),
            array_slice($rawTags, 0, 8)
        ))));

        $id = generateUuidV4();
        $hasTimelapse = !empty($body['has_timelapse']) && !empty($body['timelapse_json']);
        $stmt = $pdo->prepare(
            'INSERT INTO paintings
             (id, user_id, board_id, remixed_from_id, title, description, alt_text, tags, visibility,
              allow_comments, allow_remix, allow_download, watermark, has_timelapse, timelapse_json,
              image_paths, width, height, phash, status)
             VALUES (:id, :uid, :bid, :rem, :t, :d, :alt, :tags, :vis, :ac, :ar, :ad, :wm, :htl, :tl, :paths, :w, :h, :ph, "live")'
        );
        $stmt->execute([
            ':id' => $id,
            ':uid' => $userId,
            ':bid' => $boardId,
            ':rem' => isset($body['remixed_from_id']) && $body['remixed_from_id'] !== '' ? (string) $body['remixed_from_id'] : null,
            ':t' => $title,
            ':d' => mb_substr($desc, 0, 500),
            ':alt' => mb_substr($alt, 0, 300),
            ':tags' => json_encode($tags),
            ':vis' => $visibility,
            ':ac' => isset($body['allow_comments']) ? (!empty($body['allow_comments']) ? 1 : 0) : 1,
            ':ar' => !empty($body['allow_remix']) ? 1 : 0,
            ':ad' => !empty($body['allow_download']) ? 1 : 0,
            ':wm' => $watermark ? 1 : 0,
            ':htl' => $hasTimelapse ? 1 : 0,
            ':tl' => $hasTimelapse ? (string) $body['timelapse_json'] : null,
            ':paths' => json_encode($media['paths']),
            ':w' => $media['width'],
            ':h' => $media['height'],
            ':ph' => $media['phash'],
        ]);

        // Award +15 pts (max 1/day)
        $cfg = (require dirname(__DIR__) . '/Config/gamification.php')['points'];
        if (PointsService::countActionToday($pdo, $userId, 'painting_publish') < $cfg['painting_publish_daily_cap']) {
            PointsService::award($pdo, $userId, 'painting_publish', $cfg['painting_publish'], "paint:{$userId}:" . date('Y-m-d'), 'painting', $id);
        }

        // Add calm activity feed item
        $pdo->prepare(
            "INSERT INTO activity_feed_items (id, actor_id, event_type, summary_text, meta)
             VALUES (:id, :aid, 'painting_published', :sum, :meta)"
        )->execute([
            ':id' => generateUuidV4(),
            ':aid' => $userId,
            ':sum' => "{$prof['display_name']} published a new painting: {$title}",
            ':meta' => json_encode(['painting_id' => $id]),
        ]);

        jsonResponse(['ok' => true, 'id' => $id, 'image_paths' => $media['paths']], 201);
    }

    public static function show(PDO $pdo, ?string $viewerId, string $paintingId): void
    {
        $stmt = $pdo->prepare(
            "SELECT p.*, up.username AS artist_username, up.display_name AS artist_display_name, up.avatar_path AS artist_avatar
             FROM paintings p
             JOIN user_profiles up ON up.user_id = p.user_id
             WHERE p.id = :id AND p.deleted_at IS NULL AND p.status = 'live'
             LIMIT 1"
        );
        $stmt->execute([':id' => $paintingId]);
        $p = $stmt->fetch();
        if (!$p) {
            jsonError('NOT_FOUND', 'Painting not found.', 404);
        }
        if ($viewerId !== null && PolicyService::isBlocked($pdo, $viewerId, $p['user_id'])) {
            jsonError('NOT_FOUND', 'Painting not found.', 404);
        }
        if ($p['visibility'] === 'friends' && $viewerId !== $p['user_id']) {
            if ($viewerId === null || !PolicyService::isFriend($pdo, $viewerId, $p['user_id'])) {
                jsonError('FORBIDDEN', 'Friends only painting.', 403);
            }
        }

        $pdo->prepare('UPDATE paintings SET view_count = view_count + 1 WHERE id = :id')->execute([':id' => $paintingId]);
        $pdo->prepare(
            'INSERT INTO painting_analytics_daily (painting_id, stat_date, views) VALUES (:pid, CURDATE(), 1)
             ON DUPLICATE KEY UPDATE views = views + 1'
        )->execute([':pid' => $paintingId]);

        $p['tags'] = $p['tags'] ? json_decode((string) $p['tags'], true) : [];
        $p['image_paths'] = json_decode((string) $p['image_paths'], true) ?: [];
        jsonResponse(['ok' => true, 'painting' => $p]);
    }

    public static function toggleLike(PDO $pdo, string $userId, string $paintingId, bool $like): void
    {
        $stmt = $pdo->prepare("SELECT user_id, title FROM paintings WHERE id = :id AND deleted_at IS NULL AND status = 'live' LIMIT 1");
        $stmt->execute([':id' => $paintingId]);
        $p = $stmt->fetch();
        if (!$p) {
            jsonError('NOT_FOUND', 'Painting not found.', 404);
        }
        if (PolicyService::isBlocked($pdo, $userId, $p['user_id'])) {
            jsonError('NOT_FOUND', 'Painting not found.', 404);
        }

        if ($like) {
            $ins = $pdo->prepare('INSERT IGNORE INTO painting_likes (painting_id, user_id) VALUES (:pid, :uid)');
            $ins->execute([':pid' => $paintingId, ':uid' => $userId]);
            if ($ins->rowCount() > 0) {
                $pdo->prepare('UPDATE paintings SET like_count = like_count + 1 WHERE id = :id')->execute([':id' => $paintingId]);
                $pdo->prepare(
                    'INSERT INTO painting_analytics_daily (painting_id, stat_date, likes) VALUES (:pid, CURDATE(), 1)
                     ON DUPLICATE KEY UPDATE likes = likes + 1'
                )->execute([':pid' => $paintingId]);

                // Anti-cheat: self-likes earn 0 points
                if ($p['user_id'] !== $userId) {
                    $cfg = (require dirname(__DIR__) . '/Config/gamification.php')['points'];
                    if (PointsService::countActionToday($pdo, $p['user_id'], 'painting_like_received') < $cfg['painting_like_daily_cap']) {
                        PointsService::award(
                            $pdo,
                            $p['user_id'],
                            'painting_like_received',
                            $cfg['painting_like_received'],
                            "plike:{$paintingId}:{$userId}",
                            'painting',
                            $paintingId
                        );
                    }
                    $liker = UserProfile::findByUserId($pdo, $userId);
                    Notification::create($pdo, $p['user_id'], 'like', $userId, [
                        'text' => ($liker['display_name'] ?? 'Someone') . " liked your painting \"{$p['title']}\"",
                    ]);
                }
            }
        } else {
            $del = $pdo->prepare('DELETE FROM painting_likes WHERE painting_id = :pid AND user_id = :uid');
            $del->execute([':pid' => $paintingId, ':uid' => $userId]);
            if ($del->rowCount() > 0) {
                $pdo->prepare('UPDATE paintings SET like_count = GREATEST(0, like_count - 1) WHERE id = :id')->execute([':id' => $paintingId]);
            }
        }

        $cntStmt = $pdo->prepare('SELECT like_count FROM paintings WHERE id = :id LIMIT 1');
        $cntStmt->execute([':id' => $paintingId]);
        jsonResponse(['ok' => true, 'liked' => $like, 'like_count' => (int) $cntStmt->fetchColumn()]);
    }

    public static function saveToCollection(PDO $pdo, string $userId, string $paintingId): void
    {
        $body = readJsonBody();
        $colName = trim((string) ($body['collection_name'] ?? 'Saved'));
        if ($colName === '') $colName = 'Saved';

        $cStmt = $pdo->prepare('SELECT id FROM collections WHERE user_id = :uid AND name = :n LIMIT 1');
        $cStmt->execute([':uid' => $userId, ':n' => mb_substr($colName, 0, 80)]);
        $colId = $cStmt->fetchColumn();
        if (!$colId) {
            $colId = generateUuidV4();
            $pdo->prepare('INSERT INTO collections (id, user_id, name) VALUES (:id, :uid, :n)')
                ->execute([':id' => $colId, ':uid' => $userId, ':n' => mb_substr($colName, 0, 80)]);
        }

        $ins = $pdo->prepare('INSERT IGNORE INTO collection_items (collection_id, painting_id) VALUES (:cid, :pid)');
        $ins->execute([':cid' => $colId, ':pid' => $paintingId]);
        if ($ins->rowCount() > 0) {
            $pdo->prepare('UPDATE paintings SET save_count = save_count + 1 WHERE id = :id')->execute([':id' => $paintingId]);
        }
        jsonResponse(['ok' => true, 'collection_id' => $colId]);
    }

    public static function follow(PDO $pdo, string $userId, string $artistId, bool $doFollow): void
    {
        if ($userId === $artistId) {
            jsonError('INVALID_TARGET', 'You cannot follow yourself.', 422);
        }
        if ($doFollow) {
            if (PolicyService::isBlocked($pdo, $userId, $artistId)) {
                jsonError('NOT_FOUND', 'User not found.', 404);
            }
            $pdo->prepare('INSERT IGNORE INTO follows (follower_id, followee_id) VALUES (:f1, :f2)')
                ->execute([':f1' => $userId, ':f2' => $artistId]);
        } else {
            $pdo->prepare('DELETE FROM follows WHERE follower_id = :f1 AND followee_id = :f2')
                ->execute([':f1' => $userId, ':f2' => $artistId]);
        }
        jsonResponse(['ok' => true, 'following' => $doFollow]);
    }

    public static function analytics(PDO $pdo, string $userId, string $paintingId): void
    {
        $own = $pdo->prepare('SELECT id, title, view_count, like_count, comment_count, save_count FROM paintings WHERE id = :id AND user_id = :uid LIMIT 1');
        $own->execute([':id' => $paintingId, ':uid' => $userId]);
        $p = $own->fetch();
        if (!$p) {
            jsonError('NOT_FOUND', 'Painting not found.', 404);
        }
        $daily = $pdo->prepare('SELECT * FROM painting_analytics_daily WHERE painting_id = :pid ORDER BY stat_date DESC LIMIT 30');
        $daily->execute([':pid' => $paintingId]);
        jsonResponse(['ok' => true, 'totals' => $p, 'daily' => $daily->fetchAll()]);
    }
}
