/**
 * ============================================
 * FileUploaderJS v2.0
 * ============================================
 * 
 * قابلیت‌های جدید:
 *   ✅ Chunk Upload (آپلود تکه‌ای فایل‌های بزرگ)
 *   ✅ Cancel Upload (لغو آپلود)
 *   ✅ Retry (تلاش مجدد)
 *   ✅ CSRF Protection (توکن امنیتی)
 *   ✅ Image Crop/Resize (برش تصویر)
 *   ✅ Lightbox (پیش‌نمایش بزرگ)
 */
class FileUploaderJS {

    static defaults = {
        ajaxUrl: 'components/upload/ajax_handler.php',
        multiple: true,
        maxFiles: 20,
        maxFileSize: 50 * 1024 * 1024,
        allowedExtensions: [],
        allowedTypes: [],
        folder: null,
        userId: null,
        autoUpload: false,
        dragDrop: true,
        showPreview: true,
        showGallery: false,
        editable: true,

        // ── Chunk Upload ──
        chunkUpload: true,
        chunkSize: 2 * 1024 * 1024, // 2MB per chunk
        chunkThreshold: 5 * 1024 * 1024, // فایل‌های بالای 5MB چانک می‌شوند

        // ── CSRF ──
        csrfEnabled: true,
        csrfToken: null, // اگر از قبل توکن دارید اینجا ست کنید

        // ── Image Crop ──
        enableCrop: true,
        cropAspectRatio: null, // null = آزاد, مثلاً 1 = مربع, 16/9 = عریض

        // ── Retry ──
        maxRetries: 3,
        retryDelay: 2000, // میلی‌ثانیه

        // ── پیام‌ها ──
        messages: {
            dropHere: 'فایل‌ها را اینجا بکشید و رها کنید',
            orClickTo: 'یا کلیک کنید برای انتخاب',
            browse: 'انتخاب فایل',
            upload: 'آپلود',
            clearAll: 'حذف همه',
            uploading: 'در حال آپلود...',
            uploadSuccess: 'فایل با موفقیت آپلود شد',
            uploadError: 'خطا در آپلود فایل',
            fileTooLarge: 'حجم فایل بیش از حد مجاز است (حداکثر: {max})',
            fileTypeNotAllowed: 'فرمت فایل مجاز نیست',
            maxFilesExceeded: 'حداکثر {max} فایل مجاز است',
            confirmDelete: 'آیا از حذف این فایل مطمئنید؟',
            noFiles: 'فایلی وجود ندارد',
            searchPlaceholder: 'جستجو...',
            allFiles: 'همه', images: 'تصاویر', videos: 'ویدیوها',
            audios: 'صداها', documents: 'اسناد', archives: 'آرشیوها',
            cancel: 'لغو', retry: 'تلاش مجدد',
            cropTitle: 'برش تصویر', cropConfirm: 'تأیید برش', cropCancel: 'انصراف',
            retrying: 'تلاش مجدد ({n}/{max})...',
        },

        // ── Callbacks ──
        onSelect: null, onBeforeUpload: null, onProgress: null,
        onUploadSuccess: null, onUploadError: null, onUploadComplete: null,
        onFileRemove: null, onGallerySelect: null, onCrop: null,
    };

    constructor(selector, options = {}) {
        this.container = typeof selector === 'string' ? document.querySelector(selector) : selector;
        if (!this.container) { console.error('FileUploader: Container not found:', selector); return; }

        this.options = { ...FileUploaderJS.defaults, ...options };
        this.options.messages = { ...FileUploaderJS.defaults.messages, ...(options.messages || {}) };
        this.files = [];
        this.uploading = false;
        this.xhrMap = new Map(); // برای cancel
        this.csrfToken = this.options.csrfToken;
        this.gallery = { files: [], page: 1, pages: 1, filter: 'all' };

        this.init();
    }

    // ═════════════════════════════════════════
    //  مقداردهی اولیه
    // ═════════════════════════════════════════

    async init() {
        if (this.options.csrfEnabled && !this.csrfToken) {
            await this.fetchCsrfToken();
        }
        this.render();
        this.bindEvents();
        if (this.options.showGallery) this.loadGallery();
    }

    async fetchCsrfToken() {
        try {
            const resp = await fetch(`${this.options.ajaxUrl}?action=csrf_token`);
            const data = await resp.json();
            if (data.success) this.csrfToken = data.token;
        } catch (e) { console.warn('CSRF token fetch failed:', e); }
    }

    // ═════════════════════════════════════════
    //  رندر HTML
    // ═════════════════════════════════════════

    render() {
        const m = this.options.messages;
        const multipleAttr = this.options.multiple ? 'multiple' : '';
        const acceptAttr = this.options.allowedExtensions.length
            ? `accept="${this.options.allowedExtensions.map(e => '.' + e).join(',')}"` : '';

        // ساخت متن راهنمای فرمت و حجم
        const allTypeExts = { image: ['JPG','JPEG','PNG','GIF','WEBP','BMP','SVG'], video: ['MP4','AVI','MKV','MOV','WMV','FLV','WEBM'], audio: ['MP3','WAV','OGG','FLAC','AAC'], document: ['PDF','DOC','DOCX','XLS','XLSX','PPT','PPTX','TXT','CSV','RTF'], archive: ['ZIP','RAR','7Z','TAR','GZ'] };
        const typeLabels = { image: 'تصاویر', video: 'ویدیوها', audio: 'صداها', document: 'اسناد', archive: 'آرشیوها' };

        let hintsHtml = '';
        hintsHtml += `<div class="fu-dropzone-formats"><i class="bi bi-hdd"></i> حداکثر حجم: <b>${this.formatBytes(this.options.maxFileSize)}</b></div>`;

        if (this.options.allowedExtensions.length) {
            hintsHtml += `<div class="fu-dropzone-formats"><i class="bi bi-file-earmark-check"></i> فرمت‌های مجاز: <b>${this.options.allowedExtensions.map(e => e.toUpperCase()).join('، ')}</b></div>`;
        } else if (this.options.allowedTypes.length) {
            this.options.allowedTypes.forEach(t => {
                if (allTypeExts[t]) hintsHtml += `<div class="fu-dropzone-formats"><i class="bi bi-file-earmark-check"></i> ${typeLabels[t] || t}: <b>${allTypeExts[t].join('، ')}</b></div>`;
            });
        } else {
            Object.keys(allTypeExts).forEach(t => {
                hintsHtml += `<div class="fu-dropzone-formats"><i class="bi bi-file-earmark-check"></i> ${typeLabels[t]}: <b>${allTypeExts[t].join('، ')}</b></div>`;
            });
        }

        this.container.innerHTML = `
            <div class="fu-uploader-wrapper">
                <div class="fu-dropzone" data-fu="dropzone">
                    <div class="fu-dropzone-icon"><i class="bi bi-cloud-arrow-up"></i></div>
                    <div class="fu-dropzone-text">${m.dropHere}</div>
                    <div class="fu-dropzone-hint">${m.orClickTo}</div>
                    <button type="button" class="fu-browse-btn" data-fu="browse">${m.browse}</button>
                    <input type="file" data-fu="input" ${multipleAttr} ${acceptAttr}>
                    <div class="fu-dropzone-info">${hintsHtml}</div>
                </div>
                <div data-fu="messages"></div>
                <div class="fu-global-progress" data-fu="globalProgress">
                    <div class="progress"><div class="progress-bar" role="progressbar" data-fu="globalProgressBar"></div></div>
                    <div class="fu-global-stats">
                        <span data-fu="progressText">${m.uploading}</span>
                        <span data-fu="progressPercent">0%</span>
                    </div>
                </div>
                <div class="fu-preview-area" data-fu="previewArea" style="display:none;">
                    <div class="fu-preview-grid" data-fu="previewGrid"></div>
                </div>
                <div class="fu-actions" data-fu="actions" style="display:none;">
                    <button type="button" class="fu-btn-upload" data-fu="uploadBtn"><i class="bi bi-upload"></i> ${m.upload}</button>
                    <button type="button" class="fu-btn-clear" data-fu="clearBtn"><i class="bi bi-trash3"></i> ${m.clearAll}</button>
                </div>
                ${this.options.showGallery ? this._galleryHTML() : ''}
            </div>

            <!-- Crop Modal -->
            <div class="fu-crop-overlay" data-fu="cropOverlay" style="display:none;">
                <div class="fu-crop-modal">
                    <div class="fu-crop-header">
                        <h5>${m.cropTitle}</h5>
                        <button type="button" class="fu-crop-close" data-fu="cropClose">&times;</button>
                    </div>
                    <div class="fu-crop-body">
                        <div class="fu-crop-canvas-wrapper">
                            <canvas data-fu="cropCanvas"></canvas>
                            <div class="fu-crop-selection" data-fu="cropSelection"></div>
                        </div>
                    </div>
                    <div class="fu-crop-footer">
                        <button type="button" class="fu-btn-clear" data-fu="cropCancelBtn">${m.cropCancel}</button>
                        <button type="button" class="fu-btn-upload" data-fu="cropConfirmBtn">${m.cropConfirm}</button>
                    </div>
                </div>
            </div>

            <!-- Lightbox Modal -->
            <div class="fu-lightbox-overlay" data-fu="lightbox" style="display:none;">
                <button class="fu-lightbox-close" data-fu="lightboxClose">&times;</button>
                <div class="fu-lightbox-content">
                    <img data-fu="lightboxImg" src="" alt="">
                </div>
                <div class="fu-lightbox-info" data-fu="lightboxInfo"></div>
            </div>
        `;

        this.dropzone          = this.container.querySelector('[data-fu="dropzone"]');
        this.fileInput         = this.container.querySelector('[data-fu="input"]');
        this.previewArea       = this.container.querySelector('[data-fu="previewArea"]');
        this.previewGrid       = this.container.querySelector('[data-fu="previewGrid"]');
        this.messagesEl        = this.container.querySelector('[data-fu="messages"]');
        this.globalProgress    = this.container.querySelector('[data-fu="globalProgress"]');
        this.globalProgressBar = this.container.querySelector('[data-fu="globalProgressBar"]');
        this.progressText      = this.container.querySelector('[data-fu="progressText"]');
        this.progressPercent   = this.container.querySelector('[data-fu="progressPercent"]');
        this.actionsEl         = this.container.querySelector('[data-fu="actions"]');
        this.uploadBtn         = this.container.querySelector('[data-fu="uploadBtn"]');
        this.clearBtn          = this.container.querySelector('[data-fu="clearBtn"]');
        this.cropOverlay       = this.container.querySelector('[data-fu="cropOverlay"]');
        this.cropCanvas        = this.container.querySelector('[data-fu="cropCanvas"]');
        this.cropSelection     = this.container.querySelector('[data-fu="cropSelection"]');
        this.lightbox          = this.container.querySelector('[data-fu="lightbox"]');
        this.lightboxImg       = this.container.querySelector('[data-fu="lightboxImg"]');
        this.lightboxInfo      = this.container.querySelector('[data-fu="lightboxInfo"]');
    }

    _galleryHTML() {
        const m = this.options.messages;
        return `
            <div class="fu-gallery" data-fu="gallery">
                <hr class="my-4">
                <div class="fu-gallery-header">
                    <h5 class="mb-0"><i class="bi bi-collection"></i> گالری رسانه</h5>
                    <div class="d-flex gap-2 flex-wrap align-items-center">
                        <div class="fu-gallery-filters" data-fu="galleryFilters">
                            <button class="fu-filter-btn active" data-filter="all">${m.allFiles}</button>
                            <button class="fu-filter-btn" data-filter="image">${m.images}</button>
                            <button class="fu-filter-btn" data-filter="video">${m.videos}</button>
                            <button class="fu-filter-btn" data-filter="audio">${m.audios}</button>
                            <button class="fu-filter-btn" data-filter="document">${m.documents}</button>
                        </div>
                        <div class="fu-gallery-search">
                            <i class="bi bi-search"></i>
                            <input type="text" placeholder="${m.searchPlaceholder}" data-fu="gallerySearch">
                        </div>
                    </div>
                </div>
                <div class="fu-gallery-grid" data-fu="galleryGrid"></div>
                <div class="fu-pagination" data-fu="galleryPagination"></div>
            </div>`;
    }

    // ═════════════════════════════════════════
    //  رویدادها
    // ═════════════════════════════════════════

    bindEvents() {
        this.dropzone.addEventListener('click', (e) => {
            if (e.target.closest('[data-fu="browse"]') || e.target === this.dropzone || e.target.closest('.fu-dropzone-icon,.fu-dropzone-text,.fu-dropzone-hint'))
                this.fileInput.click();
        });

        this.fileInput.addEventListener('change', () => { this.addFiles(this.fileInput.files); this.fileInput.value = ''; });

        if (this.options.dragDrop) {
            ['dragenter','dragover'].forEach(ev => this.dropzone.addEventListener(ev, e => { e.preventDefault(); e.stopPropagation(); this.dropzone.classList.add('fu-dragover'); }));
            ['dragleave','drop'].forEach(ev => this.dropzone.addEventListener(ev, e => { e.preventDefault(); e.stopPropagation(); this.dropzone.classList.remove('fu-dragover'); }));
            this.dropzone.addEventListener('drop', e => this.addFiles(e.dataTransfer.files));
        }

        this.uploadBtn.addEventListener('click', () => this.uploadAll());
        this.clearBtn.addEventListener('click', () => this.clearAll());

        // Crop modal events
        this.container.querySelector('[data-fu="cropClose"]').addEventListener('click', () => this._closeCrop());
        this.container.querySelector('[data-fu="cropCancelBtn"]').addEventListener('click', () => this._closeCrop());
        this.container.querySelector('[data-fu="cropConfirmBtn"]').addEventListener('click', () => this._applyCrop());

        // Lightbox events
        this.container.querySelector('[data-fu="lightboxClose"]').addEventListener('click', () => this._closeLightbox());
        this.lightbox.addEventListener('click', (e) => { if (e.target === this.lightbox) this._closeLightbox(); });

        // Escape key
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') { this._closeCrop(); this._closeLightbox(); }
        });

        if (this.options.showGallery) this._bindGalleryEvents();
    }

    // ═════════════════════════════════════════
    //  افزودن فایل‌ها
    // ═════════════════════════════════════════

    addFiles(fileList) {
        const newFiles = Array.from(fileList);
        const pendingCount = this.files.filter(f => f.status === 'pending' || f.status === 'uploading').length;
        if (pendingCount + newFiles.length > this.options.maxFiles) {
            this.showMessage(this.options.messages.maxFilesExceeded.replace('{max}', this.options.maxFiles), 'error');
            return;
        }

        // مپ نوع فایل به پسوندها (برای ولیدیشن سمت کلاینت)
        const typeExtMap = { image: ['jpg','jpeg','png','gif','webp','bmp','svg'], video: ['mp4','avi','mkv','mov','wmv','flv','webm'], audio: ['mp3','wav','ogg','flac','aac'], document: ['pdf','doc','docx','xls','xlsx','ppt','pptx','txt','csv','rtf'], archive: ['zip','rar','7z','tar','gz'] };

        for (const file of newFiles) {
            const ext = file.name.split('.').pop().toLowerCase();

            // ── بررسی حجم ──
            if (file.size > this.options.maxFileSize) {
                this.showMessage(`${file.name}: حجم فایل (${this.formatBytes(file.size)}) بیش از حد مجاز است. حداکثر: ${this.formatBytes(this.options.maxFileSize)}`, 'error');
                continue;
            }

            // ── بررسی پسوند ──
            if (this.options.allowedExtensions.length && !this.options.allowedExtensions.includes(ext)) {
                this.showMessage(`${file.name}: فرمت .${ext} مجاز نیست. فرمت‌های مجاز: ${this.options.allowedExtensions.map(e => '.' + e).join(', ')}`, 'error');
                continue;
            }

            // ── بررسی نوع فایل ──
            if (this.options.allowedTypes.length) {
                const allowedExts = this.options.allowedTypes.flatMap(t => typeExtMap[t] || []);
                if (allowedExts.length && !allowedExts.includes(ext)) {
                    const typeLabels = { image: 'تصاویر', video: 'ویدیوها', audio: 'صداها', document: 'اسناد', archive: 'آرشیوها' };
                    const labels = this.options.allowedTypes.map(t => typeLabels[t] || t).join('، ');
                    this.showMessage(`${file.name}: فرمت .${ext} مجاز نیست. فقط ${labels} قابل آپلود هستند.`, 'error');
                    continue;
                }
            }

            const fileObj = {
                id: this._genId(), file, name: file.name, size: file.size,
                type: file.type, extension: ext, status: 'pending',
                progress: 0, preview: null, serverData: null,
                retries: 0, xhr: null, uploadId: null, croppedBlob: null,
            };

            this.files.push(fileObj);
            if (this.options.showPreview) this._createPreview(fileObj);
            if (typeof this.options.onSelect === 'function') this.options.onSelect(fileObj);
        }

        this._updateUI();
        if (this.options.autoUpload && this.files.some(f => f.status === 'pending')) this.uploadAll();
    }

    // ═════════════════════════════════════════
    //  پیش‌نمایش
    // ═════════════════════════════════════════

    _createPreview(fileObj) {
        const item = document.createElement('div');
        item.className = 'fu-preview-item';
        item.dataset.fileId = fileObj.id;
        const isImage = fileObj.type.startsWith('image/');
        const icon = this._fileIcon(fileObj.extension);

        item.innerHTML = `
            ${isImage ? `<img class="fu-preview-thumb" data-thumb>` : `<div class="fu-preview-icon-box"><i class="bi ${icon}"></i></div>`}
            <div class="fu-preview-info">
                <div class="fu-preview-name" title="${fileObj.name}">${fileObj.name}</div>
                <div class="fu-preview-size">${this.formatBytes(fileObj.size)}</div>
            </div>
            <div class="fu-preview-actions">
                ${isImage && this.options.enableCrop ? `<button type="button" class="fu-preview-action-btn fu-crop-btn" data-crop="${fileObj.id}" title="برش"><i class="bi bi-crop"></i></button>` : ''}
                <button type="button" class="fu-preview-action-btn fu-cancel-btn" data-cancel="${fileObj.id}" title="${this.options.messages.cancel}" style="display:none;"><i class="bi bi-x-circle"></i></button>
                <button type="button" class="fu-preview-action-btn fu-retry-btn" data-retry="${fileObj.id}" title="${this.options.messages.retry}" style="display:none;"><i class="bi bi-arrow-clockwise"></i></button>
                <button type="button" class="fu-preview-remove" data-remove="${fileObj.id}" title="حذف"><i class="bi bi-x"></i></button>
            </div>
            <div class="fu-progress-wrapper" style="display:none;" data-progress-wrapper>
                <div class="fu-progress"><div class="fu-progress-bar" data-progress-bar></div></div>
                <div class="fu-progress-text" data-progress-text>0%</div>
            </div>
        `;

        if (isImage) {
            const reader = new FileReader();
            reader.onload = (e) => {
                const img = item.querySelector('[data-thumb]');
                if (img) { img.src = e.target.result; img.addEventListener('click', () => this._openLightbox(e.target.result, fileObj.name)); }
                fileObj.preview = e.target.result;
            };
            reader.readAsDataURL(fileObj.file);
        }

        // رویدادها
        item.querySelector('[data-remove]')?.addEventListener('click', e => { e.stopPropagation(); this.removeFile(fileObj.id); });
        item.querySelector('[data-crop]')?.addEventListener('click', e => { e.stopPropagation(); this._openCrop(fileObj); });
        item.querySelector('[data-cancel]')?.addEventListener('click', e => { e.stopPropagation(); this.cancelUpload(fileObj.id); });
        item.querySelector('[data-retry]')?.addEventListener('click', e => { e.stopPropagation(); this.retryUpload(fileObj.id); });

        this.previewGrid.appendChild(item);
    }

    // ═════════════════════════════════════════
    //  آپلود
    // ═════════════════════════════════════════

    async uploadAll() {
        const pending = this.files.filter(f => f.status === 'pending');
        if (!pending.length) return;
        if (typeof this.options.onBeforeUpload === 'function' && this.options.onBeforeUpload(pending) === false) return;

        this.uploading = true;
        this.uploadBtn.disabled = true;
        this.globalProgress.classList.add('active');
        this.clearMessages();

        let completed = 0;
        const total = pending.length;

        for (const fileObj of pending) {
            try {
                const useChunk = this.options.chunkUpload && fileObj.file.size > this.options.chunkThreshold;
                if (useChunk) {
                    await this._chunkUpload(fileObj, p => this._updateGlobalProgress(Math.round(((completed + p/100) / total) * 100), completed, total));
                } else {
                    await this._singleUpload(fileObj, p => this._updateGlobalProgress(Math.round(((completed + p/100) / total) * 100), completed, total));
                }
            } catch (e) { /* handled in upload methods */ }
            completed++;
        }

        this.uploading = false;
        this.uploadBtn.disabled = false;

        const sc = this.files.filter(f => f.status === 'success').length;
        const ec = this.files.filter(f => f.status === 'error').length;
        if (sc > 0) this.showMessage(`${sc} فایل با موفقیت آپلود شد.`, 'success');
        if (ec > 0) this.showMessage(`${ec} فایل با خطا مواجه شد.`, 'error');

        // ── پاکسازی فایل‌های موفق و خطادار از لیست و پیش‌نمایش ──
        setTimeout(() => {
            const finished = this.files.filter(f => f.status === 'success' || f.status === 'error');
            finished.forEach(f => {
                const el = this.previewGrid.querySelector(`[data-file-id="${f.id}"]`);
                if (el) { el.style.transition = 'all 0.4s'; el.style.transform = 'scale(0)'; el.style.opacity = '0'; setTimeout(() => el.remove(), 400); }
            });
            this.files = this.files.filter(f => f.status !== 'success' && f.status !== 'error');
            setTimeout(() => this._updateUI(), 500);
            this.globalProgress.classList.remove('active');
        }, 2000);

        if (this.options.showGallery) this.loadGallery();
        if (typeof this.options.onUploadComplete === 'function') this.options.onUploadComplete(this.files);
    }

    // ── آپلود عادی (تک‌فایلی) ──
    _singleUpload(fileObj, onProgress) {
        return new Promise((resolve, reject) => {
            const formData = new FormData();
            formData.append('files', fileObj.croppedBlob || fileObj.file, fileObj.name);
            formData.append('action', 'upload');
            if (this.options.folder) formData.append('folder', this.options.folder);
            if (this.options.userId) formData.append('user_id', this.options.userId);
            if (this.options.allowedTypes.length) formData.append('allowed_types', this.options.allowedTypes.join(','));
            if (this.options.allowedExtensions.length) formData.append('allowed_extensions', this.options.allowedExtensions.join(','));
            if (this.options.maxFileSize) formData.append('max_size', this.options.maxFileSize);
            if (this.csrfToken) formData.append('csrf_token', this.csrfToken);

            const xhr = new XMLHttpRequest();
            fileObj.xhr = xhr;
            this.xhrMap.set(fileObj.id, xhr);
            this._setStatus(fileObj, 'uploading');

            xhr.upload.addEventListener('progress', e => {
                if (e.lengthComputable) {
                    const pct = Math.round((e.loaded / e.total) * 100);
                    fileObj.progress = pct;
                    this._updateItemProgress(fileObj.id, pct);
                    if (typeof onProgress === 'function') onProgress(pct);
                    if (typeof this.options.onProgress === 'function') this.options.onProgress(fileObj, pct);
                }
            });

            xhr.addEventListener('load', () => {
                this.xhrMap.delete(fileObj.id);
                fileObj.xhr = null;
                try {
                    const resp = JSON.parse(xhr.responseText);
                    if (resp.success) {
                        fileObj.status = 'success';
                        fileObj.serverData = resp.data || (resp.uploaded && resp.uploaded[0]);
                        this._showItemStatus(fileObj.id, 'success');
                        if (typeof this.options.onUploadSuccess === 'function') this.options.onUploadSuccess(fileObj, resp);
                        resolve(resp);
                    } else {
                        this._handleUploadError(fileObj, resp.message, reject);
                    }
                } catch (e) {
                        // نمایش محتوای واقعی پاسخ برای دیباگ
                        let errMsg = 'خطای پردازش پاسخ سرور';
                        const raw = xhr.responseText || '';
                        if (raw.length > 0 && raw.length < 300) {
                            errMsg += ': ' + raw.replace(/<[^>]+>/g, '').substring(0, 150);
                        } else if (raw.length >= 300) {
                            errMsg += ' (پاسخ HTML یا خطای PHP دریافت شد)';
                        }
                        console.error('Upload response parse error:', raw.substring(0, 500));
                        this._handleUploadError(fileObj, errMsg, reject);
                    }
            });

            xhr.addEventListener('error', () => { this.xhrMap.delete(fileObj.id); fileObj.xhr = null; this._handleUploadError(fileObj, 'خطای شبکه', reject); });
            xhr.addEventListener('abort', () => { this.xhrMap.delete(fileObj.id); fileObj.xhr = null; fileObj.status = 'cancelled'; this._showItemStatus(fileObj.id, 'cancelled'); reject('cancelled'); });

            xhr.open('POST', `${this.options.ajaxUrl}?action=upload`);
            if (this.csrfToken) xhr.setRequestHeader('X-CSRF-TOKEN', this.csrfToken);
            xhr.send(formData);
        });
    }

    // ── Chunk Upload ──
    async _chunkUpload(fileObj, onProgress) {
        const file = fileObj.croppedBlob || fileObj.file;
        const chunkSize = this.options.chunkSize;
        const totalChunks = Math.ceil(file.size / chunkSize);
        const uploadId = this._genId();
        fileObj.uploadId = uploadId;

        this._setStatus(fileObj, 'uploading');

        for (let i = 0; i < totalChunks; i++) {
            if (fileObj.status === 'cancelled') {
                // لغو شده — پاکسازی سمت سرور
                await fetch(`${this.options.ajaxUrl}?action=cancel_chunk`, {
                    method: 'POST',
                    headers: this.csrfToken ? { 'X-CSRF-TOKEN': this.csrfToken } : {},
                    body: new URLSearchParams({ upload_id: uploadId, csrf_token: this.csrfToken || '' }),
                });
                throw new Error('cancelled');
            }

            const start = i * chunkSize;
            const end = Math.min(start + chunkSize, file.size);
            const chunk = file.slice(start, end);

            const formData = new FormData();
            formData.append('chunk', chunk);
            formData.append('upload_id', uploadId);
            formData.append('chunk_index', i);
            formData.append('total_chunks', totalChunks);
            formData.append('file_name', fileObj.name);
            formData.append('total_size', file.size);
            if (this.options.folder) formData.append('folder', this.options.folder);
            if (this.options.userId) formData.append('user_id', this.options.userId);
            if (this.options.maxFileSize) formData.append('max_size', this.options.maxFileSize);
            if (this.csrfToken) formData.append('csrf_token', this.csrfToken);

            try {
                const resp = await this._sendChunk(fileObj, formData, i, totalChunks, onProgress);

                if (!resp.success) {
                    this._handleUploadError(fileObj, resp.message);
                    throw new Error(resp.message);
                }

                if (resp.completed) {
                    fileObj.status = 'success';
                    fileObj.serverData = resp.data;
                    this._showItemStatus(fileObj.id, 'success');
                    if (typeof this.options.onUploadSuccess === 'function') this.options.onUploadSuccess(fileObj, resp);
                    return resp;
                }
            } catch (e) {
                if (e.message === 'cancelled') throw e;
                // Retry logic for chunk
                if (fileObj.retries < this.options.maxRetries) {
                    fileObj.retries++;
                    i--; // retry same chunk
                    await this._delay(this.options.retryDelay);
                    continue;
                }
                this._handleUploadError(fileObj, e.message || 'خطای آپلود');
                throw e;
            }
        }
    }

    _sendChunk(fileObj, formData, chunkIndex, totalChunks, onProgress) {
        return new Promise((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            fileObj.xhr = xhr;
            this.xhrMap.set(fileObj.id, xhr);

            xhr.upload.addEventListener('progress', e => {
                if (e.lengthComputable) {
                    const chunkProgress = (e.loaded / e.total) * 100;
                    const overall = Math.round(((chunkIndex + chunkProgress / 100) / totalChunks) * 100);
                    fileObj.progress = overall;
                    this._updateItemProgress(fileObj.id, overall);
                    if (typeof onProgress === 'function') onProgress(overall);
                    if (typeof this.options.onProgress === 'function') this.options.onProgress(fileObj, overall);
                }
            });

            xhr.addEventListener('load', () => {
                this.xhrMap.delete(fileObj.id);
                try { resolve(JSON.parse(xhr.responseText)); }
                catch (e) {
                    const raw = xhr.responseText || '';
                    console.error('Chunk response parse error:', raw.substring(0, 500));
                    reject(new Error('خطای پاسخ سرور' + (raw.length < 200 ? ': ' + raw.replace(/<[^>]+>/g, '').substring(0, 100) : '')));
                }
            });

            xhr.addEventListener('error', () => { this.xhrMap.delete(fileObj.id); reject(new Error('Network error')); });
            xhr.addEventListener('abort', () => { this.xhrMap.delete(fileObj.id); fileObj.status = 'cancelled'; reject(new Error('cancelled')); });

            xhr.open('POST', `${this.options.ajaxUrl}?action=chunk_upload`);
            if (this.csrfToken) xhr.setRequestHeader('X-CSRF-TOKEN', this.csrfToken);
            xhr.send(formData);
        });
    }

    // ═════════════════════════════════════════
    //  Cancel Upload (لغو آپلود)
    // ═════════════════════════════════════════

    cancelUpload(fileId) {
        const fileObj = this.files.find(f => f.id === fileId);
        if (!fileObj) return;

        fileObj.status = 'cancelled';
        const xhr = this.xhrMap.get(fileId);
        if (xhr) { xhr.abort(); this.xhrMap.delete(fileId); }

        this._showItemStatus(fileId, 'cancelled');
    }

    cancelAll() {
        this.files.filter(f => f.status === 'uploading').forEach(f => this.cancelUpload(f.id));
    }

    // ═════════════════════════════════════════
    //  Retry (تلاش مجدد)
    // ═════════════════════════════════════════

    async retryUpload(fileId) {
        const fileObj = this.files.find(f => f.id === fileId);
        if (!fileObj || !['error', 'cancelled'].includes(fileObj.status)) return;

        fileObj.status = 'pending';
        fileObj.progress = 0;
        fileObj.retries = 0;

        // پاک کردن overlay
        const el = this.previewGrid.querySelector(`[data-file-id="${fileId}"]`);
        if (el) {
            const ov = el.querySelector('.fu-preview-overlay');
            if (ov) ov.remove();
            el.querySelector('.fu-retry-btn')?.style.setProperty('display', 'none');
        }

        this._updateUI();

        try {
            const useChunk = this.options.chunkUpload && fileObj.file.size > this.options.chunkThreshold;
            this.globalProgress.classList.add('active');
            if (useChunk) { await this._chunkUpload(fileObj, () => {}); }
            else { await this._singleUpload(fileObj, () => {}); }
        } catch (e) { /* handled */ }

        setTimeout(() => this.globalProgress.classList.remove('active'), 1500);
        if (this.options.showGallery) this.loadGallery();
    }

    // ═════════════════════════════════════════
    //  Image Crop (برش تصویر)
    // ═════════════════════════════════════════

    _openCrop(fileObj) {
        if (!fileObj.preview) return;

        this._cropFileObj = fileObj;
        this._cropImg = new Image();
        this._cropImg.onload = () => {
            const canvas = this.cropCanvas;
            const maxW = Math.min(600, window.innerWidth - 80);
            const maxH = Math.min(500, window.innerHeight - 200);
            const ratio = Math.min(maxW / this._cropImg.width, maxH / this._cropImg.height, 1);
            canvas.width = this._cropImg.width * ratio;
            canvas.height = this._cropImg.height * ratio;

            const ctx = canvas.getContext('2d');
            ctx.drawImage(this._cropImg, 0, 0, canvas.width, canvas.height);

            this._cropRatio = ratio;
            this._cropRect = { x: canvas.width * 0.1, y: canvas.height * 0.1, w: canvas.width * 0.8, h: canvas.height * 0.8 };

            if (this.options.cropAspectRatio) {
                const ar = this.options.cropAspectRatio;
                this._cropRect.h = this._cropRect.w / ar;
                if (this._cropRect.h > canvas.height * 0.8) {
                    this._cropRect.h = canvas.height * 0.8;
                    this._cropRect.w = this._cropRect.h * ar;
                }
            }

            this._drawCropOverlay();
            this._initCropDrag();
            this.cropOverlay.style.display = 'flex';
        };
        this._cropImg.src = fileObj.preview;
    }

    _drawCropOverlay() {
        const sel = this.cropSelection;
        const r = this._cropRect;
        sel.style.left = r.x + 'px';
        sel.style.top = r.y + 'px';
        sel.style.width = r.w + 'px';
        sel.style.height = r.h + 'px';
    }

    _initCropDrag() {
        const sel = this.cropSelection;
        let dragging = false, resizing = false, startX, startY, startRect;

        const onDown = (e) => {
            e.preventDefault();
            const t = e.touches ? e.touches[0] : e;
            startX = t.clientX; startY = t.clientY;
            startRect = { ...this._cropRect };

            const rect = sel.getBoundingClientRect();
            const edgeThreshold = 15;
            const relX = t.clientX - rect.left;
            const relY = t.clientY - rect.top;

            if (relX > rect.width - edgeThreshold && relY > rect.height - edgeThreshold) {
                resizing = true;
            } else {
                dragging = true;
            }
        };

        const onMove = (e) => {
            if (!dragging && !resizing) return;
            const t = e.touches ? e.touches[0] : e;
            const dx = t.clientX - startX;
            const dy = t.clientY - startY;

            if (dragging) {
                this._cropRect.x = Math.max(0, Math.min(this.cropCanvas.width - this._cropRect.w, startRect.x + dx));
                this._cropRect.y = Math.max(0, Math.min(this.cropCanvas.height - this._cropRect.h, startRect.y + dy));
            } else if (resizing) {
                let newW = Math.max(40, startRect.w + dx);
                let newH = Math.max(40, startRect.h + dy);

                if (this.options.cropAspectRatio) {
                    newH = newW / this.options.cropAspectRatio;
                }

                newW = Math.min(newW, this.cropCanvas.width - this._cropRect.x);
                newH = Math.min(newH, this.cropCanvas.height - this._cropRect.y);

                this._cropRect.w = newW;
                this._cropRect.h = newH;
            }
            this._drawCropOverlay();
        };

        const onUp = () => { dragging = false; resizing = false; };

        sel.addEventListener('mousedown', onDown);
        sel.addEventListener('touchstart', onDown, { passive: false });
        document.addEventListener('mousemove', onMove);
        document.addEventListener('touchmove', onMove, { passive: false });
        document.addEventListener('mouseup', onUp);
        document.addEventListener('touchend', onUp);

        this._cropCleanup = () => {
            sel.removeEventListener('mousedown', onDown);
            sel.removeEventListener('touchstart', onDown);
            document.removeEventListener('mousemove', onMove);
            document.removeEventListener('touchmove', onMove);
            document.removeEventListener('mouseup', onUp);
            document.removeEventListener('touchend', onUp);
        };
    }

    _applyCrop() {
        const r = this._cropRect;
        const ratio = this._cropRatio;

        // محاسبه مختصات اصلی
        const sx = r.x / ratio, sy = r.y / ratio;
        const sw = r.w / ratio, sh = r.h / ratio;

        const canvas = document.createElement('canvas');
        canvas.width = sw; canvas.height = sh;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(this._cropImg, sx, sy, sw, sh, 0, 0, sw, sh);

        canvas.toBlob((blob) => {
            if (!blob) return;
            this._cropFileObj.croppedBlob = blob;
            this._cropFileObj.size = blob.size;

            // آپدیت پیش‌نمایش
            const newUrl = URL.createObjectURL(blob);
            this._cropFileObj.preview = newUrl;
            const el = this.previewGrid.querySelector(`[data-file-id="${this._cropFileObj.id}"]`);
            if (el) {
                const img = el.querySelector('[data-thumb]');
                if (img) img.src = newUrl;
                const sizeEl = el.querySelector('.fu-preview-size');
                if (sizeEl) sizeEl.textContent = this.formatBytes(blob.size);
            }

            if (typeof this.options.onCrop === 'function') this.options.onCrop(this._cropFileObj, blob);
            this._closeCrop();
        }, this._cropFileObj.type || 'image/jpeg', 0.92);
    }

    _closeCrop() {
        this.cropOverlay.style.display = 'none';
        if (this._cropCleanup) { this._cropCleanup(); this._cropCleanup = null; }
        this._cropFileObj = null;
    }

    // ═════════════════════════════════════════
    //  Lightbox (پیش‌نمایش بزرگ)
    // ═════════════════════════════════════════

    _openLightbox(src, name) {
        this.lightboxImg.src = src;
        this.lightboxInfo.textContent = name || '';
        this.lightbox.style.display = 'flex';
        document.body.style.overflow = 'hidden';
    }

    _closeLightbox() {
        this.lightbox.style.display = 'none';
        this.lightboxImg.src = '';
        document.body.style.overflow = '';
    }

    // ═════════════════════════════════════════
    //  UI Helpers
    // ═════════════════════════════════════════

    _setStatus(fileObj, status) {
        fileObj.status = status;
        const el = this.previewGrid.querySelector(`[data-file-id="${fileObj.id}"]`);
        if (!el) return;
        const pw = el.querySelector('[data-progress-wrapper]');
        const cancelBtn = el.querySelector('.fu-cancel-btn');
        const retryBtn = el.querySelector('.fu-retry-btn');
        const removeBtn = el.querySelector('.fu-preview-remove');
        const cropBtn = el.querySelector('.fu-crop-btn');

        if (status === 'uploading') {
            if (pw) pw.style.display = 'block';
            if (cancelBtn) cancelBtn.style.display = 'flex';
            if (retryBtn) retryBtn.style.display = 'none';
            if (removeBtn) removeBtn.style.display = 'none';
            if (cropBtn) cropBtn.style.display = 'none';
        }
    }

    _updateItemProgress(id, pct) {
        const el = this.previewGrid.querySelector(`[data-file-id="${id}"]`);
        if (!el) return;
        const bar = el.querySelector('[data-progress-bar]');
        const txt = el.querySelector('[data-progress-text]');
        if (bar) bar.style.width = pct + '%';
        if (txt) txt.textContent = pct + '%';
    }

    _showItemStatus(id, status) {
        const el = this.previewGrid.querySelector(`[data-file-id="${id}"]`);
        if (!el) return;
        const pw = el.querySelector('[data-progress-wrapper]'); if (pw) pw.style.display = 'none';
        const cancelBtn = el.querySelector('.fu-cancel-btn'); if (cancelBtn) cancelBtn.style.display = 'none';
        const removeBtn = el.querySelector('.fu-preview-remove'); if (removeBtn) removeBtn.style.display = 'flex';
        const retryBtn = el.querySelector('.fu-retry-btn');
        const cropBtn = el.querySelector('.fu-crop-btn'); if (cropBtn) cropBtn.style.display = 'none';

        const existing = el.querySelector('.fu-preview-overlay'); if (existing) existing.remove();

        let iconClass, overlayClass;
        if (status === 'success') { iconClass = 'bi-check-circle-fill'; overlayClass = 'fu-success'; }
        else if (status === 'error') { iconClass = 'bi-exclamation-circle-fill'; overlayClass = 'fu-error'; if (retryBtn) retryBtn.style.display = 'flex'; }
        else if (status === 'cancelled') { iconClass = 'bi-dash-circle-fill'; overlayClass = 'fu-cancelled'; if (retryBtn) retryBtn.style.display = 'flex'; }
        else return;

        const ov = document.createElement('div');
        ov.className = `fu-preview-overlay ${overlayClass}`;
        ov.innerHTML = `<i class="bi ${iconClass} fu-status-icon ${overlayClass}"></i>`;
        el.appendChild(ov);

        if (status === 'success') setTimeout(() => ov.remove(), 2000);
    }

    _handleUploadError(fileObj, message, reject) {
        fileObj.status = 'error';
        fileObj.error = message;
        this._showItemStatus(fileObj.id, 'error');
        // نمایش علت خطا به کاربر
        this.showMessage(`${fileObj.name}: ${message}`, 'error');
        if (typeof this.options.onUploadError === 'function') this.options.onUploadError(fileObj, { message });
        if (typeof reject === 'function') reject({ message });
    }

    _updateGlobalProgress(pct, done, total) {
        this.globalProgressBar.style.width = pct + '%';
        this.progressPercent.textContent = pct + '%';
        this.progressText.textContent = `${done} از ${total} فایل آپلود شد`;
    }

    showMessage(text, type = 'info') {
        const icons = { success: 'bi-check-circle-fill', error: 'bi-exclamation-circle-fill', warning: 'bi-exclamation-triangle-fill', info: 'bi-info-circle-fill' };
        const msg = document.createElement('div');
        msg.className = `fu-message fu-message-${type}`;
        msg.innerHTML = `<i class="bi ${icons[type]}"></i> <span>${text}</span>`;
        this.messagesEl.appendChild(msg);
        setTimeout(() => { msg.style.opacity = '0'; msg.style.transform = 'translateY(-10px)'; setTimeout(() => msg.remove(), 300); }, 5000);
    }

    clearMessages() { this.messagesEl.innerHTML = ''; }

    removeFile(id) {
        const fileObj = this.files.find(f => f.id === id);
        if (fileObj && fileObj.status === 'uploading') this.cancelUpload(id);
        this.files = this.files.filter(f => f.id !== id);
        const el = this.previewGrid.querySelector(`[data-file-id="${id}"]`);
        if (el) { el.style.transition = 'all 0.3s'; el.style.transform = 'scale(0)'; el.style.opacity = '0'; setTimeout(() => el.remove(), 300); }
        this._updateUI();
        if (typeof this.options.onFileRemove === 'function') this.options.onFileRemove(id);
    }

    clearAll() { this.cancelAll(); this.files = []; this.previewGrid.innerHTML = ''; this._updateUI(); this.clearMessages(); }

    _updateUI() {
        const hasPending = this.files.some(f => f.status === 'pending');
        this.previewArea.style.display = this.files.length ? 'block' : 'none';
        this.actionsEl.style.display = this.files.length ? 'flex' : 'none';
        this.uploadBtn.style.display = hasPending ? 'inline-flex' : 'none';
    }

    // ═════════════════════════════════════════
    //  گالری رسانه
    // ═════════════════════════════════════════

    _bindGalleryEvents() {
        const filtersEl = this.container.querySelector('[data-fu="galleryFilters"]');
        if (filtersEl) {
            filtersEl.addEventListener('click', e => {
                const btn = e.target.closest('.fu-filter-btn'); if (!btn) return;
                filtersEl.querySelectorAll('.fu-filter-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.gallery.filter = btn.dataset.filter; this.gallery.page = 1; this.loadGallery();
            });
        }
        const searchEl = this.container.querySelector('[data-fu="gallerySearch"]');
        if (searchEl) {
            let timer;
            searchEl.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { this.gallery.search = searchEl.value; this.gallery.page = 1; this.loadGallery(); }, 400); });
        }
    }

    async loadGallery() {
        const grid = this.container.querySelector('[data-fu="galleryGrid"]');
        const pagination = this.container.querySelector('[data-fu="galleryPagination"]');
        if (!grid) return;

        const params = new URLSearchParams({ action: 'list', page: this.gallery.page, per_page: 24 });
        if (this.gallery.filter && this.gallery.filter !== 'all') params.set('type', this.gallery.filter);
        if (this.gallery.search) params.set('search', this.gallery.search);

        try {
            const resp = await fetch(`${this.options.ajaxUrl}?${params}`);
            const data = await resp.json();
            if (!data.success) return;

            this.gallery.files = data.files; this.gallery.pages = data.pages;
            grid.innerHTML = '';

            if (!data.files.length) {
                grid.innerHTML = `<div class="fu-empty" style="grid-column:1/-1;"><i class="bi bi-folder2-open"></i><p>${this.options.messages.noFiles}</p></div>`;
                if (pagination) pagination.innerHTML = '';
                return;
            }

            data.files.forEach(file => {
                const isImage = file.file_type === 'image';
                const el = document.createElement('div');
                el.className = 'fu-gallery-item'; el.dataset.id = file.id;
                el.innerHTML = `
                    ${isImage ? `<img class="fu-gallery-thumb" src="${file.file_url}" alt="${file.original_name}" loading="lazy">` : `<div class="fu-gallery-file-icon"><i class="bi ${this._fileIcon(file.file_extension)}"></i></div>`}
                    <div class="fu-gallery-item-info">
                        <div class="fu-gallery-item-name" title="${file.original_name}">${file.original_name}</div>
                        <div class="fu-gallery-item-meta"><span>${this.formatBytes(file.file_size)}</span><span>${file.file_extension.toUpperCase()}</span></div>
                    </div>
                    <div class="fu-gallery-item-actions">
                        <button class="fu-gallery-action-btn fu-gallery-btn-view" data-view-id="${file.id}" title="مشاهده"><i class="bi bi-eye"></i></button>
                        <a class="fu-gallery-action-btn fu-gallery-btn-download" href="${file.file_url}" download="${file.original_name}" title="دانلود"><i class="bi bi-download"></i></a>
                        <button class="fu-gallery-action-btn fu-gallery-btn-delete" data-delete-id="${file.id}" title="حذف"><i class="bi bi-trash3"></i></button>
                    </div>
                `;

                // Lightbox برای تصاویر گالری
                if (isImage) {
                    el.querySelector('.fu-gallery-thumb')?.addEventListener('click', (e) => {
                        e.stopPropagation();
                        this._openLightbox(file.file_url, file.original_name);
                    });
                }

                // دکمه مشاهده
                el.querySelector('.fu-gallery-btn-view')?.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if (isImage) {
                        this._openLightbox(file.file_url, file.original_name);
                    } else {
                        window.open(file.file_url, '_blank');
                    }
                });

                // دکمه دانلود - لینک <a> هست، نیاز به ایونت خاصی نداره
                el.querySelector('.fu-gallery-btn-download')?.addEventListener('click', (e) => {
                    e.stopPropagation();
                });

                el.addEventListener('click', (e) => {
                    if (e.target.closest('.fu-gallery-item-actions') || e.target.closest('.fu-gallery-thumb')) return;
                    el.classList.toggle('selected');
                    if (typeof this.options.onGallerySelect === 'function') this.options.onGallerySelect(file, el.classList.contains('selected'));
                });

                el.querySelector('.fu-gallery-btn-delete').addEventListener('click', async (e) => {
                    e.stopPropagation();
                    if (!confirm(this.options.messages.confirmDelete)) return;
                    await this._deleteGalleryItem(file.id, el);
                });

                grid.appendChild(el);
            });

            if (pagination && data.pages > 1) this._renderPagination(pagination, data.page, data.pages);
            else if (pagination) pagination.innerHTML = '';
        } catch (e) { console.error('Gallery load error:', e); }
    }

    async _deleteGalleryItem(id, el) {
        try {
            const body = new URLSearchParams({ action: 'delete', file_id: id });
            if (this.csrfToken) body.append('csrf_token', this.csrfToken);
            const resp = await fetch(`${this.options.ajaxUrl}?action=delete`, { method: 'POST', headers: this.csrfToken ? { 'X-CSRF-TOKEN': this.csrfToken } : {}, body });
            const data = await resp.json();
            if (data.success) { el.style.transform = 'scale(0)'; el.style.opacity = '0'; setTimeout(() => el.remove(), 300); this.showMessage(data.message, 'success'); }
            else this.showMessage(data.message, 'error');
        } catch (e) { this.showMessage('خطا در حذف فایل', 'error'); }
    }

    _renderPagination(container, current, total) {
        container.innerHTML = '';
        if (current > 1) this._addPageBtn(container, current - 1, '‹');
        const start = Math.max(1, current - 2), end = Math.min(total, current + 2);
        for (let i = start; i <= end; i++) this._addPageBtn(container, i, i, i === current);
        if (current < total) this._addPageBtn(container, current + 1, '›');
    }

    _addPageBtn(container, page, label, active = false) {
        const btn = document.createElement('button');
        btn.className = `fu-page-btn ${active ? 'active' : ''}`;
        btn.textContent = label;
        btn.addEventListener('click', () => { this.gallery.page = page; this.loadGallery(); });
        container.appendChild(btn);
    }

    // ═════════════════════════════════════════
    //  کمکی
    // ═════════════════════════════════════════

    _fileIcon(ext) {
        const m = {
            pdf:'bi-file-earmark-pdf text-danger', doc:'bi-file-earmark-word text-primary', docx:'bi-file-earmark-word text-primary',
            xls:'bi-file-earmark-excel text-success', xlsx:'bi-file-earmark-excel text-success',
            ppt:'bi-file-earmark-ppt text-warning', pptx:'bi-file-earmark-ppt text-warning',
            zip:'bi-file-earmark-zip text-secondary', rar:'bi-file-earmark-zip text-secondary',
            mp3:'bi-file-earmark-music text-info', wav:'bi-file-earmark-music text-info',
            mp4:'bi-file-earmark-play text-danger', avi:'bi-file-earmark-play text-danger',
            txt:'bi-file-earmark-text text-secondary', csv:'bi-file-earmark-spreadsheet text-success',
        };
        return m[ext] || 'bi-file-earmark text-secondary';
    }

    formatBytes(bytes, p = 1) {
        if (!bytes) return '0 بایت';
        const u = ['بایت','KB','MB','GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(1024));
        return parseFloat((bytes / Math.pow(1024, i)).toFixed(p)) + ' ' + u[i];
    }

    _genId() { return 'fu_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9); }
    _delay(ms) { return new Promise(r => setTimeout(r, ms)); }

    // ── API عمومی ──
    getFiles() { return this.files; }
    getUploadedFiles() { return this.files.filter(f => f.status === 'success'); }
    getPendingFiles() { return this.files.filter(f => f.status === 'pending'); }
    getServerData() { return this.files.filter(f => f.serverData).map(f => f.serverData); }
    isUploading() { return this.uploading; }
    setOption(k, v) { this.options[k] = v; }
    reset() { this.clearAll(); this.globalProgress.classList.remove('active'); }
    refreshGallery() { if (this.options.showGallery) this.loadGallery(); }
    destroy() { this.cancelAll(); this.container.innerHTML = ''; this.files = []; }
}

if (typeof module !== 'undefined' && module.exports) module.exports = FileUploaderJS;
