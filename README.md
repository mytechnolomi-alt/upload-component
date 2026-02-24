# راهنمای کامپوننت آپلود (upload)

وابستگی: `components/db` باید نصب باشد.

## فراخوانی

```php
require_once 'components/upload/init.php';

$config   = require 'components/upload/config.php';
$uploader = new \Components\Upload\FileUploader($config);
```

---

## آپلود فایل

### یک فایل

```php
$result = $uploader->upload($_FILES['myfile']);

if ($result['success']) {
    $file = $result['data'];
    $file['id'];            // شناسه دیتابیس
    $file['file_url'];      // آدرس URL فایل
    $file['stored_name'];   // نام ذخیره‌شده
    $file['file_type'];     // image, video, document, audio, archive
    $file['file_size'];     // حجم (بایت)
    $file['width'];         // عرض (فقط تصاویر)
    $file['height'];        // ارتفاع (فقط تصاویر)
} else {
    echo $result['message'];
}
```

### چند فایل

```php
$result = $uploader->upload($_FILES['myfiles']);
foreach ($result['uploaded'] as $file) {
    echo $file['file_url'];
}
```

### با تنظیمات سفارشی

```php
$result = $uploader->upload($_FILES['photo'], 'avatars', [
    'allowed_types'      => ['image'],
    'allowed_extensions' => ['jpg', 'png'],
    'max_size'           => 2 * 1024 * 1024,
    'max_files'          => 5,
    'user_id'            => 12,
]);
```

پارامتر دوم (`'avatars'`) نام پوشه است. فایل‌ها در `uploads/2026/02/avatars/` ذخیره می‌شوند.

---

## لیست فایل‌ها

```php
$result = $uploader->getFiles([
    'type'      => 'image',      // image, video, audio, document, archive
    'folder'    => 'avatars',
    'user_id'   => 12,
    'search'    => 'عکس',
    'page'      => 1,
    'per_page'  => 24,
    'order_by'  => 'created_at', // یا file_size, original_name
    'order_dir' => 'DESC',       // DESC یا ASC
]);

$result['files'];     // آرایه فایل‌ها
$result['total'];     // تعداد کل
$result['page'];      // صفحه فعلی
$result['pages'];     // تعداد صفحات

foreach ($result['files'] as $file) {
    $file->id;
    $file->original_name;
    $file->file_url;
    $file->file_size;
    $file->file_type;
    $file->created_at;
}
```

## یک فایل

```php
$file = $uploader->getFile(15);
```

## ویرایش اطلاعات

```php
$uploader->updateFile(15, [
    'title'       => 'عکس پروفایل',
    'alt_text'    => 'عکس کاربر',
    'description' => 'توضیحات',
]);
```

## حذف

```php
$result = $uploader->delete(15);
// فایل فیزیکی + بندانگشتی + رکورد دیتابیس حذف می‌شوند
```

---

## آپلود تکه‌ای (فایل‌های بزرگ)

```php
$result = $uploader->handleChunk(
    $uploadId,     // شناسه یکتا
    $chunkIndex,   // شماره تکه (از 0)
    $totalChunks,  // تعداد کل تکه‌ها
    $fileName,     // نام فایل
    $totalSize,    // حجم کل
    $tmpPath,      // مسیر موقت
    'documents',   // پوشه (اختیاری)
    ['user_id' => 5]
);

if ($result['completed']) {
    echo $result['data']['file_url'];
} else {
    echo $result['progress'] . '%';
}
```

### پاکسازی تکه‌های قدیمی (مثلاً در cron)

```php
$uploader->cleanStaleChunks(86400); // قدیمی‌تر از 24 ساعت
```

---

## CSRF

```php
// دریافت توکن
$token = \Components\Upload\FileUploader::generateCsrfToken();

// بررسی توکن
$valid = \Components\Upload\FileUploader::validateCsrfToken($token);

// بازتولید توکن
$newToken = \Components\Upload\FileUploader::regenerateCsrfToken();
```

در فرم:

```html
<input type="hidden" name="csrf_token" 
       value="<?= \Components\Upload\FileUploader::generateCsrfToken() ?>">
```

---

## استفاده با JavaScript

```html
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap-icons@1.11.3/font/bootstrap-icons.min.css">
<link rel="stylesheet" href="components/upload/assets/css/file-uploader.css">
<script src="components/upload/assets/js/file-uploader.js"></script>

<div id="uploader"></div>

<script>
const uploader = new FileUploaderJS('#uploader', {
    ajaxUrl: 'components/upload/ajax_handler.php',
    multiple: true,
    maxFiles: 20,
    maxFileSize: 50 * 1024 * 1024,
    autoUpload: false,
    dragDrop: true,
    showPreview: true,
    chunkUpload: true,
    chunkSize: 2 * 1024 * 1024,
    csrfEnabled: true,
    enableCrop: true,
    folder: 'photos',

    onUploadSuccess: function(file, response) {
        console.log('آپلود شد:', response.data.file_url);
    },
    onUploadError: function(file, error) {
        console.log('خطا:', error.message);
    },
    onUploadComplete: function(files) {
        console.log('همه تمام شد');
    },
    onProgress: function(file, percent) {
        console.log(file.name, percent + '%');
    },
});
</script>
```

### تنظیمات JavaScript

- `ajaxUrl` — آدرس ajax_handler.php
- `multiple` — آپلود چند فایل (پیش‌فرض: true)
- `maxFiles` — حداکثر تعداد (پیش‌فرض: 20)
- `maxFileSize` — حداکثر حجم بایت (پیش‌فرض: 50MB)
- `autoUpload` — آپلود خودکار بعد انتخاب (پیش‌فرض: false)
- `dragDrop` — کشیدن و رها کردن (پیش‌فرض: true)
- `showPreview` — پیش‌نمایش (پیش‌فرض: true)
- `showGallery` — نمایش گالری رسانه (پیش‌فرض: false)
- `chunkUpload` — آپلود تکه‌ای (پیش‌فرض: true)
- `chunkSize` — اندازه هر تکه (پیش‌فرض: 2MB)
- `chunkThreshold` — از چه حجمی تکه‌ای شود (پیش‌فرض: 5MB)
- `csrfEnabled` — محافظت CSRF (پیش‌فرض: true)
- `enableCrop` — برش تصویر (پیش‌فرض: true)
- `cropAspectRatio` — نسبت ابعاد برش (null = آزاد, 1 = مربع, 16/9 = عریض)
- `maxRetries` — تعداد تلاش مجدد (پیش‌فرض: 3)
- `folder` — پوشه ذخیره (پیش‌فرض: null)
- `userId` — شناسه کاربر (پیش‌فرض: null)
- `allowedTypes` — آرایه انواع مجاز: ['image', 'document']
- `allowedExtensions` — آرایه پسوندهای مجاز: ['jpg', 'png']

### گالری رسانه

```javascript
const gallery = new FileUploaderJS('#gallery', {
    ajaxUrl: 'components/upload/ajax_handler.php',
    showGallery: true,
    showPreview: false,
    dragDrop: false,
    onGallerySelect: function(file, selected) {
        console.log(file.id, selected);
    },
});

// بازخوانی گالری
gallery.refreshGallery();
```

### متدهای JavaScript

```javascript
uploader.getFiles();          // همه فایل‌ها
uploader.getUploadedFiles();  // فقط موفق‌ها
uploader.getPendingFiles();   // فقط در انتظار
uploader.getServerData();     // اطلاعات سرور
uploader.isUploading();       // در حال آپلود؟
uploader.cancelAll();         // لغو همه
uploader.clearAll();          // پاکسازی همه
uploader.reset();             // ریست کامل
uploader.destroy();           // نابودسازی
```

---

## AJAX Endpoints

- `GET ?action=csrf_token` — دریافت توکن CSRF
- `POST ?action=upload` — آپلود (فیلد: files, folder, user_id, csrf_token)
- `POST ?action=chunk_upload` — آپلود تکه‌ای (chunk, upload_id, chunk_index, total_chunks, file_name, total_size)
- `POST ?action=cancel_chunk` — لغو تکه‌ای (upload_id)
- `POST ?action=delete` — حذف (file_id, csrf_token)
- `POST ?action=update` — ویرایش (file_id, title, alt_text, description)
- `GET ?action=list` — لیست (type, folder, search, user_id, page, per_page, order_by, order_dir)
- `GET ?action=get&file_id=5` — جزئیات یک فایل

---

## دسترسی مستقیم به دیتابیس

```php
$db = \Components\Db\DB::connection();

$images = $db->from('media_files')
    ->where('file_type', 'image')
    ->latest()
    ->limit(12)
    ->get();

$totalSize = $db->from('media_files')
    ->where('user_id', 5)
    ->sum('file_size');
```

---

## ستون‌های جدول media_files

- `id` — شناسه
- `original_name` — نام اصلی
- `stored_name` — نام ذخیره‌شده
- `file_path` — مسیر فیزیکی
- `file_url` — آدرس URL
- `mime_type` — نوع MIME
- `file_size` — حجم (بایت)
- `file_extension` — پسوند
- `file_type` — image, video, audio, document, archive, other
- `width` — عرض تصویر
- `height` — ارتفاع تصویر
- `thumbnail_path` — مسیر بندانگشتی
- `folder` — پوشه
- `user_id` — کاربر
- `alt_text` — متن جایگزین
- `title` — عنوان
- `description` — توضیحات
- `is_public` — عمومی/خصوصی
- `sort_order` — ترتیب
- `download_count` — تعداد دانلود
- `created_at` — تاریخ ایجاد
- `updated_at` — تاریخ ویرایش
