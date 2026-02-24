<?php
namespace Components\Upload;

use Components\Db\DB;

class FileUploader
{
    private array $config;
    private DB    $db;
    private array $errors   = [];
    private array $uploaded = [];

    public function __construct(array $config, ?string $connection = null)
    {
        $this->config = $config;
        $this->db     = DB::connection($connection);
        $bp = $this->config['upload']['base_path'];
        if (!is_dir($bp)) @mkdir($bp, 0755, true);
    }

    /* ═══ CSRF ═══ */
    public static function generateCsrfToken(): string
    { if (session_status() === PHP_SESSION_NONE) session_start(); return $_SESSION['fu_csrf'] ??= bin2hex(random_bytes(32)); }

    public static function validateCsrfToken(?string $token): bool
    { if (session_status() === PHP_SESSION_NONE) session_start(); return $token && !empty($_SESSION['fu_csrf']) && hash_equals($_SESSION['fu_csrf'], $token); }

    public static function regenerateCsrfToken(): string
    { if (session_status() === PHP_SESSION_NONE) session_start(); return $_SESSION['fu_csrf'] = bin2hex(random_bytes(32)); }

    /* ═══ Upload ═══ */
    public function upload(array $file, ?string $folder = null, array $opts = []): array
    {
        $this->errors = []; $this->uploaded = [];
        return is_array($file['name']) ? $this->uploadMulti($file, $folder, $opts) : $this->process($file, $folder, $opts);
    }

    private function uploadMulti(array $files, ?string $folder, array $opts): array
    {
        $list = $this->normalize($files); $results = [];
        $max = $opts['max_files'] ?? $this->config['upload']['max_files'];
        if (count($list) > $max) return $this->err(str_replace(':max', $max, $this->msg('max_files_exceeded')));
        foreach ($list as $f) { $r = $this->process($f, $folder, $opts); $results[] = $r; if ($r['success']) $this->uploaded[] = $r['data']; }
        $sc = count(array_filter($results, fn($r) => $r['success']));
        return ['success' => $sc > 0, 'message' => str_replace(':count', $sc, $this->msg('upload_multi_success')), 'results' => $results, 'uploaded' => $this->uploaded, 'errors' => $this->errors];
    }

    /* ═══ Chunk Upload ═══ */
    public function handleChunk(string $uid, int $idx, int $total, string $name, int $totalSize, string $tmp, ?string $folder = null, array $opts = []): array
    {
        $ext = strtolower(pathinfo($name, PATHINFO_EXTENSION));
        if ($this->isDangerous($ext)) return $this->err($this->msg('file_type_not_allowed'));
        if (!$this->extAllowed($ext))  return $this->err(str_replace(':types', implode(', ', $this->allExts()), $this->msg('file_type_not_allowed')));
        $maxSize = $opts['max_size'] ?? $this->maxForType($this->typeOf($ext, '')) ?? $this->config['upload']['max_file_size'];
        if ($totalSize > $maxSize) return $this->err(str_replace(':max', $this->fmtBytes($maxSize), $this->msg('file_too_large')));

        $dir = $this->chunkDir($uid);
        if (!is_dir($dir)) mkdir($dir, 0755, true);
        $cp = $dir . '/chunk_' . str_pad($idx, 6, '0', STR_PAD_LEFT);
        if (!@\move_uploaded_file($tmp, $cp)) return $this->err($this->msg('upload_failed'));

        $recv = count(glob($dir . '/chunk_*'));
        if ($recv < $total) return ['success' => true, 'completed' => false, 'progress' => round(($recv / $total) * 100)];
        return $this->mergeChunks($uid, $name, $total, $folder, $opts);
    }

    private function mergeChunks(string $uid, string $name, int $total, ?string $folder, array $opts): array
    {
        $dir = $this->chunkDir($uid);
        $orig = $this->sanitize($name); $ext = strtolower(pathinfo($orig, PATHINFO_EXTENSION));
        $stored = $this->genName($orig, $ext); $sub = $this->subFolder($folder);

        $basePath = rtrim($this->config['upload']['base_path'], '/');
        $baseUrl  = rtrim($this->config['upload']['base_url'], '/');

        $upDir = $basePath . '/' . $sub;
        if (!is_dir($upDir)) mkdir($upDir, 0755, true);

        $path = $upDir . '/' . $stored;
        $url  = $baseUrl . '/' . $sub . '/' . $stored;

        $out = fopen($path, 'wb');
        if (!$out) { $this->cleanChunks($uid); return $this->err($this->msg('upload_failed')); }
        for ($i = 0; $i < $total; $i++) {
            $cp = $dir . '/chunk_' . str_pad($i, 6, '0', STR_PAD_LEFT);
            if (!file_exists($cp)) { fclose($out); @unlink($path); $this->cleanChunks($uid); return $this->err("تکه {$i} یافت نشد."); }
            fwrite($out, file_get_contents($cp));
        }
        fclose($out); $this->cleanChunks($uid);
        return $this->finalize($path, $url, $orig, $stored, $ext, $folder, $opts);
    }

    public function cleanChunks(string $uid): void
    { $d = $this->chunkDir($uid); if (is_dir($d)) { foreach (glob($d . '/*') as $f) @unlink($f); @rmdir($d); } }

    public function cleanStaleChunks(int $maxAge = 86400): int
    { $base = rtrim($this->config['upload']['base_path'], '/') . '/.chunks'; if (!is_dir($base)) return 0; $n = 0;
      foreach (glob($base . '/*', GLOB_ONLYDIR) as $d) { if (time() - filemtime($d) > $maxAge) { foreach (glob($d . '/*') as $f) @unlink($f); @rmdir($d); $n++; } } return $n; }

    /* ═══ Process Single File ═══ */
    private function process(array $file, ?string $folder, array $opts): array
    {
        if ($file['error'] !== UPLOAD_ERR_OK) { $e = $this->phpErr($file['error']); $this->errors[] = $e; return $this->err($e); }
        $orig = $this->sanitize($file['name']); $ext = strtolower(pathinfo($orig, PATHINFO_EXTENSION));
        $mime = $file['type']; $size = $file['size']; $tmp = $file['tmp_name'];

        if ($this->config['security']['verify_mime']) { $r = $this->realMime($tmp); if ($r) $mime = $r; }
        if ($this->isDangerous($ext)) { $e = $this->msg('file_type_not_allowed'); $this->errors[] = $e; return $this->err($e); }

        $type = $this->typeOf($ext, $mime);
        $aTypes = $opts['allowed_types'] ?? null; $aExts = $opts['allowed_extensions'] ?? null; $maxSize = $opts['max_size'] ?? null;

        if ($aTypes && !in_array($type, $aTypes))  { $e = $this->msg('file_type_not_allowed'); $this->errors[] = $e; return $this->err($e); }
        if ($aExts && !in_array($ext, $aExts))     { $e = $this->msg('file_type_not_allowed'); $this->errors[] = $e; return $this->err($e); }
        if (!$aExts && !$this->extAllowed($ext))   { $e = $this->msg('file_type_not_allowed'); $this->errors[] = $e; return $this->err($e); }

        $effMax = $maxSize ?? $this->maxForType($type) ?? $this->config['upload']['max_file_size'];
        if ($size > $effMax) { $e = str_replace(':max', $this->fmtBytes($effMax), $this->msg('file_too_large')); $this->errors[] = $e; return $this->err($e); }

        $stored = $this->genName($orig, $ext); $sub = $this->subFolder($folder);

        $basePath = rtrim($this->config['upload']['base_path'], '/');
        $baseUrl  = rtrim($this->config['upload']['base_url'], '/');

        $dir = $basePath . '/' . $sub;
        if (!is_dir($dir)) mkdir($dir, 0755, true);

        $path = $dir . '/' . $stored;
        $url  = $baseUrl . '/' . $sub . '/' . $stored;

        if (!\move_uploaded_file($tmp, $path)) { $e = $this->msg('upload_failed'); $this->errors[] = $e; return $this->err($e); }
        $result = $this->finalize($path, $url, $orig, $stored, $ext, $folder, $opts);
        if ($result['success']) $this->uploaded[] = $result['data'];
        return $result;
    }

    /* ═══ Finalize — ذخیره در دیتابیس ═══ */
    private function finalize(string $path, string $url, string $orig, string $stored, string $ext, ?string $folder, array $opts): array
    {
        $mime = $this->realMime($path) ?? @\mime_content_type($path) ?? 'application/octet-stream';
        $size = \filesize($path); $type = $this->typeOf($ext, $mime);
        $w = null; $h = null; $thumbPath = null; $thumbUrl = null;

        if ($type === 'image' && in_array($ext, ['jpg','jpeg','png','gif','webp','bmp'])) {
            $info = @\getimagesize($path); if ($info) { $w = $info[0]; $h = $info[1]; }
            if ($this->config['upload']['generate_thumbnail']) {
                $thumbResult = $this->makeThumb($path, $stored, $this->subFolder($folder), $ext);
                if ($thumbResult) { $thumbPath = $thumbResult['path']; $thumbUrl = $thumbResult['url']; }
            }
        }

        $data = [
            'original_name'  => $orig,
            'stored_name'    => $stored,
            'file_path'      => $path,
            'file_url'       => $url,
            'mime_type'      => $mime,
            'file_size'      => $size,
            'file_extension' => $ext,
            'file_type'      => $type,
            'width'          => $w,
            'height'         => $h,
            'thumbnail_path' => $thumbPath,
            'thumbnail_url'  => $thumbUrl,
            'folder'         => $folder ?? 'general',
            'user_id'        => $opts['user_id'] ?? null,
        ];
        $data['id'] = $this->db->insert('media_files', $data);
        return ['success' => true, 'completed' => true, 'message' => $this->msg('upload_success'), 'data' => $data];
    }

    /* ═══ CRUD ═══ */
    public function delete(int $id): array
    {
        $f = $this->db->find('media_files', $id); if (!$f) return $this->err($this->msg('file_not_found'));
        if (file_exists($f->file_path)) @unlink($f->file_path);
        if ($f->thumbnail_path && file_exists($f->thumbnail_path)) @unlink($f->thumbnail_path);
        $this->db->delete('media_files', ['id' => $id]);
        return ['success' => true, 'message' => $this->msg('delete_success')];
    }

    public function getFiles(array $filters = []): array
    {
        $where = []; $extra = ''; $ep = [];
        if (!empty($filters['type']))      $where['file_type']      = $filters['type'];
        if (!empty($filters['folder']))    $where['folder']         = $filters['folder'];
        if (!empty($filters['user_id']))   $where['user_id']        = $filters['user_id'];
        if (!empty($filters['extension'])) $where['file_extension'] = $filters['extension'];
        if (!empty($filters['search'])) { $t = '%'.$filters['search'].'%'; $extra = " AND (original_name LIKE ? OR title LIKE ? OR description LIKE ?)"; $ep = [$t,$t,$t]; }
        [$ws, $wp] = $where ? $this->db->buildWhere($where) : ['1=1', []];
        $allP = array_merge($wp, $ep);
        $page = max(1, (int)($filters['page'] ?? 1)); $pp = max(1, min(100, (int)($filters['per_page'] ?? 24)));
        $ob = $filters['order_by'] ?? 'created_at'; $od = strtoupper($filters['order_dir'] ?? 'DESC') === 'ASC' ? 'ASC' : 'DESC';
        $total = (int) $this->db->queryValue("SELECT COUNT(*) FROM `media_files` WHERE {$ws}{$extra}", $allP);
        $files = $this->db->query("SELECT * FROM `media_files` WHERE {$ws}{$extra} ORDER BY `{$ob}` {$od} LIMIT {$pp} OFFSET " . (($page-1)*$pp), $allP);
        return ['files'=>$files, 'total'=>$total, 'page'=>$page, 'per_page'=>$pp, 'pages'=>(int)ceil($total/$pp)];
    }

    public function getFile(int $id): ?object { return $this->db->find('media_files', $id); }

    public function updateFile(int $id, array $data): array
    {
        $ok = ['title','alt_text','description','folder','is_public','sort_order']; $upd = [];
        foreach ($ok as $f) { if (array_key_exists($f, $data)) $upd[$f] = $data[$f]; }
        if (!$upd) return $this->err('فیلد معتبری نیست.');
        $this->db->update('media_files', $upd, ['id' => $id]);
        return ['success' => true, 'message' => 'فایل به‌روزرسانی شد.'];
    }

    /* ═══ Thumbnail — بندانگشتی دائمی ═══ */
    private function makeThumb(string $src, string $stored, string $sub, string $ext): ?array
    {
        if (!extension_loaded('gd')) return null;

        $basePath = rtrim($this->config['upload']['base_path'], '/');
        $baseUrl  = rtrim($this->config['upload']['base_url'], '/');

        $thumbSub = 'thumbnails/' . $sub;
        $dir = $basePath . '/' . $thumbSub;
        if (!is_dir($dir)) @mkdir($dir, 0755, true);

        $thumbName = 'thumb_' . $stored;
        $thumbPath = $dir . '/' . $thumbName;
        $thumbUrl  = $baseUrl . '/' . $thumbSub . '/' . $thumbName;

        $tw = $this->config['upload']['thumbnail_width'];
        $th = $this->config['upload']['thumbnail_height'];
        $q  = $this->config['upload']['thumbnail_quality'];

        $s = match($ext) {
            'jpg','jpeg' => @\imagecreatefromjpeg($src),
            'png'        => @\imagecreatefrompng($src),
            'gif'        => @\imagecreatefromgif($src),
            'webp'       => @\imagecreatefromwebp($src),
            'bmp'        => @\imagecreatefrombmp($src),
            default      => null,
        };
        if (!$s) return null;

        $ow = \imagesx($s); $oh = \imagesy($s);
        $r = min($tw / $ow, $th / $oh);
        $nw = max(1, (int)($ow * $r)); $nh = max(1, (int)($oh * $r));

        $t = \imagecreatetruecolor($nw, $nh);
        if (in_array($ext, ['png','gif','webp'])) {
            \imagealphablending($t, false); \imagesavealpha($t, true);
            \imagefilledrectangle($t, 0, 0, $nw, $nh, \imagecolorallocatealpha($t, 0, 0, 0, 127));
        }
        \imagecopyresampled($t, $s, 0, 0, 0, 0, $nw, $nh, $ow, $oh);

        match($ext) {
            'jpg','jpeg' => \imagejpeg($t, $thumbPath, $q),
            'png'        => \imagepng($t, $thumbPath, 9),
            'gif'        => \imagegif($t, $thumbPath),
            'webp'       => \imagewebp($t, $thumbPath, $q),
            default      => \imagejpeg($t, $thumbPath, $q),
        };
        \imagedestroy($s); \imagedestroy($t);

        return ['path' => $thumbPath, 'url' => $thumbUrl];
    }

    /* ═══ Helpers ═══ */
    private function normalize(array $f): array { $n = []; if (is_array($f['name'])) { for ($i = 0; $i < count($f['name']); $i++) $n[] = ['name'=>$f['name'][$i],'type'=>$f['type'][$i],'tmp_name'=>$f['tmp_name'][$i],'error'=>$f['error'][$i],'size'=>$f['size'][$i]]; } else $n[] = $f; return $n; }
    private function typeOf(string $ext, string $mime): string { foreach ($this->config['allowed_types'] as $t => $c) { if (in_array($ext, $c['extensions']) || in_array($mime, $c['mimes'])) return $t; } return 'other'; }
    private function extAllowed(string $ext): bool { foreach ($this->config['allowed_types'] as $c) { if (in_array($ext, $c['extensions'])) return true; } return false; }
    private function allExts(): array { $e = []; foreach ($this->config['allowed_types'] as $c) $e = array_merge($e, $c['extensions']); return $e; }
    private function maxForType(string $t): ?int { return $this->config['allowed_types'][$t]['max_size'] ?? null; }
    private function isDangerous(string $ext): bool { return in_array(strtolower($ext), $this->config['security']['dangerous_extensions'] ?? []); }
    private function realMime(string $p): ?string { if (\function_exists('finfo_open')) { $f = \finfo_open(FILEINFO_MIME_TYPE); $m = \finfo_file($f, $p); \finfo_close($f); return $m ?: null; } return \function_exists('mime_content_type') ? (\mime_content_type($p) ?: null) : null; }
    private function genName(string $o, string $ext): string { if ($this->config['security']['rename_files']) return uniqid('file_',true).'_'.bin2hex(random_bytes(4)).'.'.$ext; return substr(preg_replace('/[^a-zA-Z0-9_\-]/u','_',pathinfo($o,PATHINFO_FILENAME)),0,200).'_'.time().'.'.$ext; }
    private function subFolder(?string $f): string { $p = []; if ($this->config['upload']['organize_by_date']) $p[] = date('Y/m'); if ($f) $p[] = preg_replace('/[^a-zA-Z0-9_\-\/]/u','_',$f); return implode('/', $p) ?: 'general'; }
    private function sanitize(string $n): string { return str_replace(['..', "\0"], '', basename($n)); }
    private function chunkDir(string $id): string { return rtrim($this->config['upload']['base_path'], '/').'/.chunks/'.preg_replace('/[^a-zA-Z0-9_\-]/','',$id); }
    private function msg(string $k): string { return $this->config['messages'][$k] ?? $k; }
    private function err(string $m): array { return ['success' => false, 'message' => $m, 'data' => null]; }
    private function phpErr(int $c): string { return match($c) { UPLOAD_ERR_INI_SIZE=>'حجم بیش از محدودیت سرور.', UPLOAD_ERR_FORM_SIZE=>'حجم بیش از محدودیت فرم.', UPLOAD_ERR_PARTIAL=>'ناقص آپلود شد.', UPLOAD_ERR_NO_FILE=>$this->msg('no_file_selected'), default=>$this->msg('upload_failed') }; }
    public function fmtBytes(int $b, int $p = 2): string { $u = ['بایت','KB','MB','GB','TB']; $b = max($b,0); $pw = floor(($b?log($b):0)/log(1024)); $pw = min($pw,count($u)-1); return round($b/(1<<(10*$pw)),$p).' '.$u[$pw]; }

    public function getErrors(): array   { return $this->errors; }
    public function getUploaded(): array { return $this->uploaded; }
}
