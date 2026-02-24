<?php
/**
 * Ajax Handler — پردازشگر درخواست‌های AJAX آپلود
 *
 * از output buffering استفاده می‌کنیم تا هرگونه warning/notice
 * قبل از JSON را بگیریم و JSON خراب نشود.
 */

// ── مرحله ۱: شروع بافر و مهار خطاها ──
ob_start();
error_reporting(E_ALL);
ini_set('display_errors', '0');  // خطاها چاپ نشوند — ما خودمان می‌گیریم

$__phpErrors = [];
set_error_handler(function ($errno, $errstr, $errfile, $errline) use (&$__phpErrors) {
    $__phpErrors[] = "{$errstr} in {$errfile}:{$errline}";
    return true; // جلوی چاپ را بگیر
});

header('Content-Type: application/json; charset=utf-8');
if (session_status() === PHP_SESSION_NONE) session_start();

/**
 * ارسال JSON تمیز — هرچه در بافر بود پاک می‌شود
 */
function sendJson(array $data): void
{
    global $__phpErrors;
    $noise = ob_get_clean(); // هرچه چاپ شده بود می‌گیریم

    // اگر خطا یا خروجی ناخواسته بود، در debug اضافه کن
    if ($noise || $__phpErrors) {
        $data['_debug'] = [];
        if ($noise)         $data['_debug']['output']   = mb_substr(trim($noise), 0, 500);
        if ($__phpErrors)   $data['_debug']['warnings'] = array_slice($__phpErrors, 0, 10);
    }

    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

// ── مرحله ۲: بارگذاری کامپوننت‌ها ──
try {
    require_once __DIR__ . '/init.php';
} catch (\Throwable $e) {
    sendJson(['success' => false, 'message' => 'خطای بارگذاری کامپوننت: ' . $e->getMessage()]);
}

use Components\Upload\FileUploader;

try {
    $cfg      = require __DIR__ . '/config.php';
    $uploader = new FileUploader($cfg);
} catch (\Throwable $e) {
    sendJson(['success' => false, 'message' => 'خطای اتصال یا تنظیمات: ' . $e->getMessage()]);
}

$action = $_GET['action'] ?? $_POST['action'] ?? '';

// ── مرحله ۳: بررسی CSRF ──
if (in_array($action, ['upload', 'chunk_upload', 'delete', 'update']) && ($cfg['security']['csrf_enabled'] ?? true)) {
    $token = $_POST['csrf_token'] ?? $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    if (!FileUploader::validateCsrfToken($token)) {
        sendJson(['success' => false, 'message' => 'توکن امنیتی نامعتبر. صفحه را رفرش کنید.']);
    }
}

// ── مرحله ۴: پردازش درخواست ──
try {
    switch ($action) {

        case 'csrf_token':
            sendJson(['success' => true, 'token' => FileUploader::generateCsrfToken()]);

        case 'upload':
            if (empty($_FILES['files'])) sendJson(['success' => false, 'message' => $cfg['messages']['no_file_selected'] ?? 'فایلی انتخاب نشده.']);

            $opts = [];
            if (!empty($_POST['allowed_types']))      $opts['allowed_types']      = explode(',', $_POST['allowed_types']);
            if (!empty($_POST['allowed_extensions']))  $opts['allowed_extensions']  = explode(',', $_POST['allowed_extensions']);
            if (!empty($_POST['max_size']))            $opts['max_size']           = (int) $_POST['max_size'];
            if (!empty($_POST['max_files']))           $opts['max_files']          = (int) $_POST['max_files'];
            if (!empty($_POST['user_id']))             $opts['user_id']            = (int) $_POST['user_id'];

            sendJson($uploader->upload($_FILES['files'], $_POST['folder'] ?? null, $opts));

        case 'chunk_upload':
            if (empty($_FILES['chunk'])) sendJson(['success' => false, 'message' => 'تکه دریافت نشد.']);
            $opts = [];
            if (!empty($_POST['user_id'])) $opts['user_id'] = (int) $_POST['user_id'];
            sendJson($uploader->handleChunk(
                $_POST['upload_id'] ?? '', (int)($_POST['chunk_index'] ?? 0), (int)($_POST['total_chunks'] ?? 0),
                $_POST['file_name'] ?? '', (int)($_POST['total_size'] ?? 0), $_FILES['chunk']['tmp_name'],
                $_POST['folder'] ?? null, $opts
            ));

        case 'cancel_chunk':
            if (!empty($_POST['upload_id'])) $uploader->cleanChunks($_POST['upload_id']);
            sendJson(['success' => true, 'message' => 'لغو شد.']);

        case 'delete':
            $id = (int)($_POST['file_id'] ?? $_GET['file_id'] ?? 0);
            if (!$id) sendJson(['success' => false, 'message' => $cfg['messages']['invalid_request'] ?? 'درخواست نامعتبر.']);
            sendJson($uploader->delete($id));

        case 'list':
            $f = array_filter([
                'type'      => $_GET['type']      ?? null,
                'folder'    => $_GET['folder']     ?? null,
                'search'    => $_GET['search']     ?? null,
                'user_id'   => $_GET['user_id']    ?? null,
                'page'      => $_GET['page']       ?? 1,
                'per_page'  => $_GET['per_page']   ?? 24,
                'order_by'  => $_GET['order_by']   ?? null,
                'order_dir' => $_GET['order_dir']  ?? null,
            ]);
            sendJson(['success' => true, ...$uploader->getFiles($f)]);

        case 'get':
            $f = $uploader->getFile((int)($_GET['file_id'] ?? 0));
            sendJson($f ? ['success' => true, 'data' => $f] : ['success' => false, 'message' => $cfg['messages']['file_not_found'] ?? 'فایل یافت نشد.']);

        case 'update':
            $id = (int)($_POST['file_id'] ?? 0);
            if (!$id) sendJson(['success' => false, 'message' => $cfg['messages']['invalid_request'] ?? 'درخواست نامعتبر.']);
            sendJson($uploader->updateFile($id, array_filter([
                'title'       => $_POST['title']       ?? null,
                'alt_text'    => $_POST['alt_text']     ?? null,
                'description' => $_POST['description']  ?? null,
            ], fn($v) => $v !== null)));

        default:
            sendJson(['success' => false, 'message' => $cfg['messages']['invalid_request'] ?? 'درخواست نامعتبر.']);
    }
} catch (\Throwable $e) {
    sendJson(['success' => false, 'message' => 'خطای سرور: ' . $e->getMessage()]);
}
