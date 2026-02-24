<?php
/**
 * نصب کامپوننت آپلود
 * بعد از نصب پاک کنید.
 */

$componentDir  = __DIR__;
$componentsDir = dirname($componentDir);
$projectRoot   = dirname($componentsDir);

// install.php در components/upload/ هست — سه سطح بالا = URL پروژه
$projectUrl = dirname(dirname(dirname($_SERVER['SCRIPT_NAME'])));
if ($projectUrl === '\\' || $projectUrl === '/' || $projectUrl === '.') $projectUrl = '';

$folderName = 'applicationuploadfolder';
$uploadPath = $projectRoot . '/' . $folderName;
$uploadUrl  = $projectUrl . '/' . $folderName;

$step    = $_POST['step'] ?? 'form';
$message = '';
$error   = '';
$done    = false;

$dbConfigFile = $componentsDir . '/db/config.php';
$dbInstalled  = file_exists($dbConfigFile);

if ($step === 'install') {
    if (!$dbInstalled) {
        $error = 'ابتدا کامپوننت دیتابیس را نصب کنید: <a href="../db/install.php">نصب دیتابیس</a>';
        goto render;
    }

    // ۱. ساخت پوشه
    if (!is_dir($uploadPath)) {
        if (!@mkdir($uploadPath, 0755, true)) {
            $error = "خطا در ساخت پوشه. دسترسی نوشتن ندارید.";
            goto render;
        }
    }
    $message .= "✅ پوشه <code>{$folderName}</code> در روت پروژه ساخته شد.<br>";

    // ۲. ساخت جدول
    try {
        require_once $componentsDir . '/db/init.php';
        $db = \Components\Db\DB::connection();

        $db->execute("
            CREATE TABLE IF NOT EXISTS `media_files` (
                `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
                `original_name` VARCHAR(500) NOT NULL,
                `stored_name` VARCHAR(500) NOT NULL,
                `file_path` VARCHAR(1000) NOT NULL,
                `file_url` VARCHAR(1000) NOT NULL,
                `mime_type` VARCHAR(100) NOT NULL,
                `file_size` BIGINT UNSIGNED NOT NULL DEFAULT 0,
                `file_extension` VARCHAR(20) NOT NULL,
                `file_type` VARCHAR(20) DEFAULT 'other',
                `width` INT UNSIGNED NULL,
                `height` INT UNSIGNED NULL,
                `thumbnail_path` VARCHAR(1000) NULL,
                `thumbnail_url` VARCHAR(1000) NULL,
                `folder` VARCHAR(255) DEFAULT 'general',
                `user_id` INT UNSIGNED NULL,
                `alt_text` VARCHAR(500) NULL,
                `title` VARCHAR(500) NULL,
                `description` TEXT NULL,
                `is_public` TINYINT(1) DEFAULT 1,
                `sort_order` INT DEFAULT 0,
                `download_count` INT UNSIGNED DEFAULT 0,
                `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX `idx_type` (`file_type`),
                INDEX `idx_folder` (`folder`),
                INDEX `idx_user` (`user_id`),
                INDEX `idx_created` (`created_at`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        ");
        $message .= '✅ جدول media_files ساخته شد.<br>';
    } catch (Throwable $e) {
        $error = 'خطا در ساخت جدول: ' . $e->getMessage();
        goto render;
    }

    // ۳. ساخت config.php
    $escapedUrl = addslashes($uploadUrl);
    $configContent = "<?php\nreturn [\n    'upload' => [\n        'base_path'          => dirname(dirname(__DIR__)) . '/{$folderName}',\n        'base_url'           => '{$escapedUrl}',\n        'max_file_size'      => 50 * 1024 * 1024,\n        'max_files'          => 20,\n        'organize_by_date'   => true,\n        'generate_thumbnail' => true,\n        'thumbnail_width'    => 300,\n        'thumbnail_height'   => 300,\n        'thumbnail_quality'  => 85,\n    ],\n\n    'allowed_types' => [\n        'image'    => ['extensions' => ['jpg','jpeg','png','gif','webp','bmp','svg'], 'mimes' => ['image/jpeg','image/png','image/gif','image/webp','image/bmp','image/svg+xml'], 'max_size' => 10*1024*1024],\n        'video'    => ['extensions' => ['mp4','avi','mkv','mov','wmv','flv','webm'],  'mimes' => ['video/mp4','video/avi','video/x-matroska','video/quicktime'],                 'max_size' => 200*1024*1024],\n        'audio'    => ['extensions' => ['mp3','wav','ogg','flac','aac'],              'mimes' => ['audio/mpeg','audio/wav','audio/ogg','audio/flac'],                             'max_size' => 50*1024*1024],\n        'document' => ['extensions' => ['pdf','doc','docx','xls','xlsx','ppt','pptx','txt','csv','rtf'], 'mimes' => ['application/pdf','application/msword','text/plain','text/csv'], 'max_size' => 25*1024*1024],\n        'archive'  => ['extensions' => ['zip','rar','7z','tar','gz'],                 'mimes' => ['application/zip','application/x-rar-compressed','application/gzip'],           'max_size' => 100*1024*1024],\n    ],\n\n    'security' => [\n        'verify_mime'          => true,\n        'rename_files'         => true,\n        'dangerous_extensions' => ['php','phtml','php3','php4','php5','phps','cgi','pl','asp','aspx','jsp','sh','bash','exe','bat','cmd'],\n        'csrf_enabled'         => true,\n    ],\n\n    'messages' => [\n        'upload_success'       => 'فایل با موفقیت آپلود شد.',\n        'upload_multi_success' => ':count فایل با موفقیت آپلود شد.',\n        'upload_failed'        => 'خطا در آپلود فایل.',\n        'file_too_large'       => 'حجم فایل بیش از حد مجاز (حداکثر: :max).',\n        'file_type_not_allowed'=> 'فرمت مجاز نیست.',\n        'max_files_exceeded'   => 'حداکثر :max فایل مجاز است.',\n        'no_file_selected'     => 'فایلی انتخاب نشده.',\n        'file_not_found'       => 'فایل یافت نشد.',\n        'delete_success'       => 'فایل حذف شد.',\n        'invalid_request'      => 'درخواست نامعتبر.',\n    ],\n];\n";

    file_put_contents(__DIR__ . '/config.php', $configContent);
    $message .= '✅ فایل تنظیمات ذخیره شد.<br>';

    $done = true;
    $message .= "<br>🎉 <b>نصب کامل شد!</b><br><small>URL فایل‌ها: <code>{$uploadUrl}/...</code></small>";
}

render:
?>
<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>نصب کامپوننت آپلود</title>
    <style>
        *{box-sizing:border-box;margin:0;padding:0}
        body{font-family:Tahoma,sans-serif;background:#f0f2f5;display:flex;justify-content:center;padding:40px 20px}
        .box{background:#fff;padding:35px;border-radius:16px;box-shadow:0 4px 25px rgba(0,0,0,0.1);max-width:520px;width:100%}
        h2{text-align:center;margin-bottom:8px;color:#2c3e50;font-size:1.3em}
        .sub{text-align:center;color:#888;font-size:0.85em;margin-bottom:20px}
        .icon{text-align:center;font-size:2.5em;margin-bottom:12px}
        button{width:100%;padding:12px;background:#4361ee;color:#fff;border:none;border-radius:10px;font-size:1em;cursor:pointer;margin-top:10px;font-family:Tahoma}
        button:hover{background:#3651d4}
        .msg{padding:14px;border-radius:10px;margin-top:16px;font-size:0.85em;line-height:1.8}
        .msg.ok{background:#d1fae5;color:#065f46;border:1px solid #a7f3d0}
        .msg.err{background:#fee2e2;color:#991b1b;border:1px solid #fca5a5}
        .msg a{color:#4361ee}
        .link{text-align:center;margin-top:20px}
        .link a{background:#27ae60;color:#fff;padding:10px 28px;border-radius:8px;text-decoration:none;font-size:0.9em}
        .warn{text-align:center;margin-top:16px;font-size:0.75em;color:#e74c3c}
        .detect{background:#f8f9fa;padding:12px 14px;border-radius:8px;font-size:0.82em;color:#555;margin-bottom:16px;line-height:1.9}
        .detect b{color:#4361ee}
        code{background:#f0f0f0;padding:2px 6px;border-radius:4px;font-size:0.85em}
        .prereq{background:#fff3cd;color:#856404;border:1px solid #ffc107;padding:12px;border-radius:8px;margin-bottom:16px;font-size:0.85em}
        .prereq a{color:#4361ee;font-weight:bold}
    </style>
</head>
<body>
<div class="box">
    <div class="icon">📁</div>
    <h2>نصب کامپوننت آپلود</h2>
    <p class="sub">ساخت پوشه آپلود و جدول دیتابیس</p>

    <?php if (!$dbInstalled && !$done): ?>
        <div class="prereq">⚠️ ابتدا کامپوننت دیتابیس را نصب کنید: <a href="../db/install.php">نصب دیتابیس ←</a></div>
    <?php endif; ?>

    <?php if ($error): ?><div class="msg err"><?= $error ?></div><?php endif; ?>
    <?php if ($message): ?><div class="msg ok"><?= $message ?></div><?php endif; ?>

    <?php if (!$done): ?>
    <div class="detect">
        مسیر پروژه: <b><?= htmlspecialchars($projectRoot) ?></b><br>
        URL پروژه: <b><?= htmlspecialchars($projectUrl ?: '/') ?></b><br>
        پوشه آپلود: <b><?= $folderName ?></b><br>
        URL نهایی فایل‌ها: <b><?= htmlspecialchars($uploadUrl) ?>/...</b>
    </div>

    <form method="POST">
        <input type="hidden" name="step" value="install">
        <button type="submit" <?= !$dbInstalled ? 'disabled style="opacity:0.5"' : '' ?>>نصب کامپوننت آپلود</button>
    </form>
    <?php else: ?>
        <div class="link"><a href="../../">بازگشت به سایت ←</a></div>
        <p class="warn">⚠️ بعد از نصب، این فایل را پاک کنید.</p>
    <?php endif; ?>
</div>
</body>
</html>
