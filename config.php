<?php
return [
    'upload' => [
        'base_path'          => dirname(dirname(__DIR__)) . '/applicationuploadfolder',
        'base_url'           => '/children/applicationuploadfolder',
        'max_file_size'      => 50 * 1024 * 1024,
        'max_files'          => 20,
        'organize_by_date'   => true,
        'generate_thumbnail' => true,
        'thumbnail_width'    => 300,
        'thumbnail_height'   => 300,
        'thumbnail_quality'  => 85,
    ],

    'allowed_types' => [
        'image'    => ['extensions' => ['jpg','jpeg','png','gif','webp','bmp','svg'], 'mimes' => ['image/jpeg','image/png','image/gif','image/webp','image/bmp','image/svg+xml'], 'max_size' => 10*1024*1024],
        'video'    => ['extensions' => ['mp4','avi','mkv','mov','wmv','flv','webm'],  'mimes' => ['video/mp4','video/avi','video/x-matroska','video/quicktime'],                 'max_size' => 200*1024*1024],
        'audio'    => ['extensions' => ['mp3','wav','ogg','flac','aac'],              'mimes' => ['audio/mpeg','audio/wav','audio/ogg','audio/flac'],                             'max_size' => 50*1024*1024],
        'document' => ['extensions' => ['pdf','doc','docx','xls','xlsx','ppt','pptx','txt','csv','rtf'], 'mimes' => ['application/pdf','application/msword','text/plain','text/csv'], 'max_size' => 25*1024*1024],
        'archive'  => ['extensions' => ['zip','rar','7z','tar','gz'],                 'mimes' => ['application/zip','application/x-rar-compressed','application/gzip'],           'max_size' => 100*1024*1024],
    ],

    'security' => [
        'verify_mime'          => true,
        'rename_files'         => true,
        'dangerous_extensions' => ['php','phtml','php3','php4','php5','phps','cgi','pl','asp','aspx','jsp','sh','bash','exe','bat','cmd'],
        'csrf_enabled'         => true,
    ],

    'messages' => [
        'upload_success'       => 'فایل با موفقیت آپلود شد.',
        'upload_multi_success' => ':count فایل با موفقیت آپلود شد.',
        'upload_failed'        => 'خطا در آپلود فایل.',
        'file_too_large'       => 'حجم فایل بیش از حد مجاز (حداکثر: :max).',
        'file_type_not_allowed'=> 'فرمت مجاز نیست.',
        'max_files_exceeded'   => 'حداکثر :max فایل مجاز است.',
        'no_file_selected'     => 'فایلی انتخاب نشده.',
        'file_not_found'       => 'فایل یافت نشد.',
        'delete_success'       => 'فایل حذف شد.',
        'invalid_request'      => 'درخواست نامعتبر.',
    ],
];
