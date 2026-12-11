<?php
declare(strict_types=1);

/**
 * Media Validation, EXIF Stripping, and Re-encoding Service.
 */
final class MediaService
{
    private const MAX_BYTES = 8388608; // 8 MB
    private const ALLOWED_MIMES = ['image/jpeg', 'image/png', 'image/webp'];

    public static function processAvatarDataUrl(string $userId, string $dataUrl): string
    {
        if (!preg_match('#^data:(image/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$#', $dataUrl, $m)) {
            jsonError('INVALID_IMAGE', 'Avatar must be a valid JPEG, PNG, or WebP image.', 422);
        }

        $raw = base64_decode($m[2], true);
        if ($raw === false || strlen($raw) === 0) {
            jsonError('INVALID_IMAGE', 'Unable to decode avatar image.', 422);
        }
        if (strlen($raw) > self::MAX_BYTES) {
            jsonError('IMAGE_TOO_LARGE', 'Avatar image must be 8 MB or smaller.', 422);
        }

        $finfo = new finfo(FILEINFO_MIME_TYPE);
        $mime = $finfo->buffer($raw);
        if (!in_array($mime, self::ALLOWED_MIMES, true)) {
            jsonError('INVALID_IMAGE', 'Unsupported image format.', 422);
        }

        $imgInfo = @getimagesizefromstring($raw);
        if (!$imgInfo || $imgInfo[0] < 32 || $imgInfo[1] < 32 || $imgInfo[0] > 4096 || $imgInfo[1] > 4096) {
            jsonError('INVALID_DIMENSIONS', 'Image dimensions must be between 32x32 and 4096x4096.', 422);
        }

        if (!function_exists('imagecreatefromstring')) {
            jsonError('MEDIA_UNAVAILABLE', 'Server GD extension is required for image processing.', 500);
        }

        $src = @imagecreatefromstring($raw);
        if (!$src) {
            jsonError('INVALID_IMAGE', 'Corrupt image payload.', 422);
        }

        // Center-crop to square and resize to 256x256, re-encoding to strip all EXIF/metadata
        $srcW = imagesx($src);
        $srcH = imagesy($src);
        $side = min($srcW, $srcH);
        $srcX = (int) floor(($srcW - $side) / 2);
        $srcY = (int) floor(($srcH - $side) / 2);

        $dst = imagecreatetruecolor(256, 256);
        imagealphablending($dst, false);
        imagesavealpha($dst, true);
        imagecopyresampled($dst, $src, 0, 0, $srcX, $srcY, 256, 256, $side, $side);
        imagedestroy($src);

        $relDir = 'storage/avatars';
        $absDir = dirname(__DIR__, 2) . '/public/' . $relDir;
        if (!is_dir($absDir)) {
            mkdir($absDir, 0755, true);
        }

        $token = bin2hex(random_bytes(8));
        if (function_exists('imagewebp')) {
            $fileName = "{$userId}_{$token}.webp";
            imagewebp($dst, $absDir . '/' . $fileName, 84);
        } else {
            $fileName = "{$userId}_{$token}.png";
            imagepng($dst, $absDir . '/' . $fileName, 6);
        }
        imagedestroy($dst);

        return '/' . $relDir . '/' . $fileName;
    }

    /**
     * Validate, strip EXIF, optionally watermark, compute 64-bit dHash/aHash, and save 3 WebP/PNG sizes.
     */
    public static function processPaintingDataUrl(string $userId, string $dataUrl, bool $watermark = false, string $watermarkText = ''): array
    {
        if (!preg_match('#^data:(image/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$#', $dataUrl, $m)) {
            jsonError('INVALID_IMAGE', 'Painting must be a valid JPEG, PNG, or WebP image.', 422);
        }
        $raw = base64_decode($m[2], true);
        if ($raw === false || strlen($raw) === 0) {
            jsonError('INVALID_IMAGE', 'Unable to decode painting image.', 422);
        }
        if (strlen($raw) > self::MAX_BYTES) {
            jsonError('IMAGE_TOO_LARGE', 'Painting image must be 8 MB or smaller.', 422);
        }

        $finfo = new finfo(FILEINFO_MIME_TYPE);
        $mime = $finfo->buffer($raw);
        if (!in_array($mime, self::ALLOWED_MIMES, true)) {
            jsonError('INVALID_IMAGE', 'Unsupported image format.', 422);
        }
        $imgInfo = @getimagesizefromstring($raw);
        if (!$imgInfo || $imgInfo[0] < 64 || $imgInfo[1] < 64 || $imgInfo[0] > 4096 || $imgInfo[1] > 4096) {
            jsonError('INVALID_DIMENSIONS', 'Painting dimensions must be between 64x64 and 4096x4096.', 422);
        }
        if (!function_exists('imagecreatefromstring')) {
            jsonError('MEDIA_UNAVAILABLE', 'Server GD extension is required for image processing.', 500);
        }

        $src = @imagecreatefromstring($raw);
        if (!$src) {
            jsonError('INVALID_IMAGE', 'Corrupt image payload.', 422);
        }

        $srcW = imagesx($src);
        $srcH = imagesy($src);
        $phash = self::computeAverageHash($src);

        if ($watermark && $watermarkText !== '') {
            $col = imagecolorallocatealpha($src, 232, 236, 241, 60);
            imagestring($src, 3, max(8, $srcW - (strlen($watermarkText) * 8) - 12), max(8, $srcH - 22), $watermarkText, $col);
        }

        $relDir = 'storage/paintings';
        $absDir = dirname(__DIR__, 2) . '/public/' . $relDir;
        if (!is_dir($absDir)) {
            mkdir($absDir, 0755, true);
        }

        $token = bin2hex(random_bytes(8));
        $ext = function_exists('imagewebp') ? 'webp' : 'png';
        $sizes = ['sm' => 360, 'md' => 720, 'lg' => 1440];
        $paths = [];

        foreach ($sizes as $label => $maxW) {
            $scale = min(1.0, $maxW / max(1, $srcW));
            $dstW = max(1, (int) round($srcW * $scale));
            $dstH = max(1, (int) round($srcH * $scale));
            $dst = imagecreatetruecolor($dstW, $dstH);
            imagealphablending($dst, false);
            imagesavealpha($dst, true);
            imagecopyresampled($dst, $src, 0, 0, 0, 0, $dstW, $dstH, $srcW, $srcH);

            $fileName = "{$userId}_{$token}_{$label}.{$ext}";
            if ($ext === 'webp') {
                imagewebp($dst, $absDir . '/' . $fileName, 84);
            } else {
                imagepng($dst, $absDir . '/' . $fileName, 6);
            }
            imagedestroy($dst);
            $paths[$label] = '/' . $relDir . '/' . $fileName;
        }
        imagedestroy($src);

        return [
            'paths' => $paths,
            'width' => $srcW,
            'height' => $srcH,
            'phash' => $phash,
        ];
    }

    private static function computeAverageHash($img): string
    {
        $tiny = imagecreatetruecolor(8, 8);
        imagecopyresampled($tiny, $img, 0, 0, 0, 0, 8, 8, imagesx($img), imagesy($img));
        $vals = [];
        $sum = 0;
        for ($y = 0; $y < 8; $y++) {
            for ($x = 0; $x < 8; $x++) {
                $rgb = imagecolorat($tiny, $x, $y);
                $lum = (int) round(((($rgb >> 16) & 0xFF) * 0.299) + ((($rgb >> 8) & 0xFF) * 0.587) + (($rgb & 0xFF) * 0.114));
                $vals[] = $lum;
                $sum += $lum;
            }
        }
        imagedestroy($tiny);
        $avg = $sum / 64;
        $hex = '';
        for ($i = 0; $i < 64; $i += 4) {
            $nibble = 0;
            for ($b = 0; $b < 4; $b++) {
                if ($vals[$i + $b] >= $avg) {
                    $nibble |= (1 << (3 - $b));
                }
            }
            $hex .= dechex($nibble);
        }
        return $hex;
    }
}
