// ==UserScript==
// @name         Image Scanner
// @namespace    http://tampermonkey.net/
// @version      1.0
// @description  Auto scan link image in web.
// @author       Oibanoi874
// @match        *://*/*
// @grant        GM_setClipboard
// @grant        GM_addStyle
// @grant        GM_getValue
// @grant        GM_setValue
// @run-at       document-idle
// ==/UserScript==

(function() {
    'use strict';

    // ------------------------------------------
    // CẤU HÌNH (CONFIG)
    // ------------------------------------------

    // THỜI GIAN CHỜ GIỮA CÁC LẦN CUỘN TỰ ĐỘNG (tính bằng giây)
    const SCROLL_DELAY_SECONDS = 5;

    // ------------------------------------------
    // KHAI BÁO BIẾN TOÀN CỤC
    // ------------------------------------------

    let autoScrollEnabled = false;
    const BLACKLIST_KEY = 'ImageScannerBlacklist';

    // Biến cho Scanning & DOM
    let panel;
    let blacklistListDiv;
    let totalLinkCounter;
    let currentImageURLs = new Set();
    let currentURLsArray = [];

    // Biến cho Auto-Scroll và Countdown
    let scrollTimer = null;
    let remainingScrollTime = 0;

    // ------------------------------------------
    // Z. HÀM TIỆN ÍCH DÙNG CHUNG
    // ------------------------------------------

    /**
     * Tự động tạo tên file dựa trên URL của trang web hiện tại.
     * Ví dụ: www.google.com -> www_google_com.txt
     */
    function getFilenameFromURL() {
        // Lấy hostname (ví dụ: www.example.com)
        let hostname = window.location.hostname;

        // Thay thế các ký tự không an toàn trong tên file (như dấu chấm) bằng dấu gạch dưới
        let safeFilename = hostname.replace(/[^a-z0-9]/gi, '_');

        // Giới hạn chiều dài tên file nếu quá dài (tùy chọn)
        if (safeFilename.length > 50) {
            safeFilename = safeFilename.substring(0, 50);
        }

        // Trả về tên file hoàn chỉnh
        return safeFilename + '.txt';
    }

    // ------------------------------------------
    // A. CHỨC NĂNG BLACKLIST VÀ LƯU TRỮ
    // ------------------------------------------

    function getBlacklist() {
        try {
            const list = GM_getValue(BLACKLIST_KEY, '[]');
            return JSON.parse(list);
        } catch (e) {
            console.error('Lỗi khi tải Blacklist:', e);
            return [];
        }
    }

    function saveBlacklist(list) {
        GM_setValue(BLACKLIST_KEY, JSON.stringify(list));
    }

    function addToBlacklist(url) {
        const list = getBlacklist();
        if (!list.includes(url)) {
            list.push(url);
            saveBlacklist(list);
            return true;
        }
        return false;
    }

    function removeFromBlacklist(url) {
        let list = getBlacklist();
        const initialLength = list.length;
        list = list.filter(item => item !== url);
        if (list.length < initialLength) {
            saveBlacklist(list);
            return true;
        }
        return false;
    }

    // ------------------------------------------
    // B. LOGIC QUÉT VÀ CẬP NHẬT LIÊN TỤC
    // ------------------------------------------

    /**
     * Kiểm tra xem URL có phải là SVG không.
     */
    function isSVG(url) {
        return url.toLowerCase().match(/\.svg([?&]|$)/);
    }

    /**
     * Thực hiện quét URL ảnh, tự động Blacklist SVG, và cập nhật bộ đếm.
     */
    function performScanAndCount() {
        const allFoundURLs = new Set();
        const blacklist = getBlacklist();
        let blacklistUpdated = false;

        document.querySelectorAll('img').forEach(img => {
            const urls = [img.src, img.dataset.src].filter(u => u && u.startsWith('http'));
            urls.forEach(url => allFoundURLs.add(url));
        });

        document.querySelectorAll('*').forEach(el => {
            const style = window.getComputedStyle(el).backgroundImage;
            if (style && style !== 'none') {
                const match = style.match(/url\(['"]?(.*?)['"]?\)/);
                if (match && match[1] && match[1].startsWith('http')) {
                    allFoundURLs.add(match[1].replace(/['"]/g, ''));
                }
            }
        });

        const totalFoundCount = allFoundURLs.size;
        const filteredURLs = new Set();
        let filteredCount = 0;

        allFoundURLs.forEach(url => {
            if (isSVG(url)) {
                if (!blacklist.includes(url)) {
                    if (addToBlacklist(url)) blacklistUpdated = true;
                }
            } else if (!blacklist.includes(url)) {
                filteredURLs.add(url);
                filteredCount++;
            }
        });

        const urlsChanged = filteredURLs.size !== currentImageURLs.size;
        currentImageURLs = filteredURLs;
        currentURLsArray = Array.from(currentImageURLs);

        // Cập nhật bộ đếm Footer (Hiển thị cả 2 giá trị)
        if (totalLinkCounter) {
            if (autoScrollEnabled) {
                // Hiển thị đếm ngược VÀ số lượng link
                totalLinkCounter.textContent =
                    `Tự động cuộn đang BẬT. Cuộn tiếp theo: ${remainingScrollTime}s | Tổng URL đã lọc: ${filteredCount}`;
            } else {
                // Hiển thị số lượng link thông thường
                totalLinkCounter.textContent =
                    `Tổng số URL ảnh được quét: ${totalFoundCount} (Đã lọc Blacklist & SVG: ${filteredCount})`;
            }
        }

        // Cập nhật Panel nếu Blacklist hoặc danh sách ảnh thay đổi
        if (panel && panel.style.display === 'block') {
             const imageListDiv = document.getElementById('image_list');
             const header = document.getElementById('scan_header');

             if (imageListDiv && header) {
                 header.textContent = `[+] Found ${totalFoundCount} Image URLs [+]`;

                 if (urlsChanged) {
                    displayScanResults(currentURLsArray, imageListDiv, getBlacklist());
                 }

                 if (blacklistUpdated && blacklistListDiv) {
                    displayBlacklist(getBlacklist(), blacklistListDiv);
                 }
             }
        }
    }

    // ------------------------------------------
    // C. LOGIC CUỘN TỰ ĐỘNG (CHẾ ĐỘ LIÊN TỤC)
    // ------------------------------------------

    /**
     * Cập nhật văn bản và màu sắc của nút cuộn.
     */
    function updateScrollButton(remainingTime) {
        const toggleScrollBtn = document.getElementById('toggle_scroll_btn');
        if (toggleScrollBtn) {
            if (autoScrollEnabled) {
                 // Nút sẽ luôn hiển thị thời gian chờ (trừ 1s đầu)
                 toggleScrollBtn.textContent = `TẮT CUỘN (Lần cuộn tiếp: ${remainingTime}s)`;
                 toggleScrollBtn.style.backgroundColor = '#f39c12'; // Màu cam/vàng neon
                 toggleScrollBtn.style.boxShadow = '0 0 5px #f39c12, 0 0 10px #f39c12';
            } else {
                 toggleScrollBtn.textContent = 'BẬT Tự Động Cuộn';
                 toggleScrollBtn.style.backgroundColor = '#00ffff'; // Xanh cyan neon
                 toggleScrollBtn.style.boxShadow = '0 0 5px #00ffff, 0 0 10px #00ffff';
            }
        }
    }

    /**
     * Dừng chế độ cuộn tự động.
     */
    function stopAutoScroll() {
        autoScrollEnabled = false;
        if (scrollTimer) {
            clearInterval(scrollTimer);
            clearTimeout(scrollTimer);
        }
        scrollTimer = null;
        remainingScrollTime = 0;
        updateScrollButton(0);
        performScanAndCount(); // Cập nhật footer về trạng thái số lượng link
    }

    /**
     * Bắt đầu cuộn xuống và lặp lại.
     */
    function startAutoScroll() {
        if (autoScrollEnabled) return;
        autoScrollEnabled = true;

        // Ẩn khung giao diện nếu đang mở
        if (panel && panel.style.display === 'block') {
             panel.style.display = 'none';
        }

        // Hàm cuộn xuống và lên lịch cho lần cuộn tiếp theo
        function scheduleScroll() {
            if (!autoScrollEnabled) return;

            // 1. Cuộn xuống ngay lập tức
            window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });

            // 2. Thiết lập thời gian chờ
            remainingScrollTime = SCROLL_DELAY_SECONDS;
            updateScrollButton(remainingScrollTime);

            // 3. Bắt đầu đếm ngược trên nút
            function countdownLoop() {
                remainingScrollTime--;
                updateScrollButton(remainingScrollTime);
                performScanAndCount(); // Cập nhật footer

                if (remainingScrollTime > 0) {
                    scrollTimer = setTimeout(countdownLoop, 1000);
                } else {
                    // Lên lịch cuộn tiếp theo (loop)
                    scrollTimer = setTimeout(scheduleScroll, 50);
                }
            }

            // Bắt đầu đếm ngược sau 1 giây
            scrollTimer = setTimeout(countdownLoop, 1000);
        }

        // Bắt đầu chu kỳ cuộn đầu tiên
        scheduleScroll();
    }


    // ------------------------------------------
    // D. CSS STYLES (Chế độ Full Width, Neon và Opacity)
    // ------------------------------------------

    GM_addStyle(`
        /* Khung Giao Diện "Hacker" - Full Width và Opacity Nền */
        #image_scanner_panel {
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background-color: rgba(0, 0, 0, 0.95);
            opacity: 0.95; /* OPACITY NỀN */
            color: #00ff00; /* Xanh lá neon */
            font-family: 'Consolas', 'Monospace', monospace;
            padding: 20px;
            z-index: 9999998;
            display: none;
            overflow-y: hidden;
            box-sizing: border-box;
            line-height: 1.5;
            border-bottom: 3px solid #00ff00;
            box-shadow: 0 0 20px rgba(0, 255, 0, 0.6); /* Đổ bóng neon */
        }

        /* Cấu trúc thanh điều khiển trên cùng */
        #top_controls {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            margin-bottom: 20px;
            border-bottom: 2px solid #00ff00;
            padding-bottom: 10px;
        }

        /* Tiêu đề và Nút ẩn khung */
        #header_group {
            display: flex;
            align-items: center;
            flex-grow: 1;
            justify-content: space-between;
            padding-right: 10px;
        }
        #image_scanner_panel h2 {
            color: #00ffff; /* Xanh cyan neon */
            margin: 0;
            text-shadow: 0 0 5px #00ffff; /* Text shadow neon */
        }

        /* Hệ thống Tab */
        #tab_headers { display: flex; margin-bottom: 5px; }
        .tab-btn {
            padding: 8px 15px;
            background: #003300;
            color: #00ff00;
            border: 1px solid #00ff00;
            border-bottom: none;
            cursor: pointer;
            margin-right: 5px;
            font-weight: bold;
            transition: all 0.2s;
            opacity: 1 !important; /* Đảm bảo nút không bị mờ */
        }
        .tab-btn:hover { background: #004d00; }
        .tab-btn.active {
            background: #00ff00;
            color: #000000;
            box-shadow: 0 0 8px #00ff00;
            border: 1px solid #00ff00;
        }
        .tab-pane {
            display: none;
            height: calc(100vh - 150px);
            overflow-y: auto;
            padding: 10px 0;
        }
        .tab-pane.active { display: block; }

        /* Danh sách Scan & Blacklist Item */
        .scanner-item {
            position: relative;
            display: flex;
            align-items: center;
            margin-bottom: 8px;
            padding: 5px 0;
            border-bottom: 1px dashed #003300;
            color: #00ff00;
        }
        .blacklist-item span {
            color: #ff00ff; /* Đánh dấu link Blacklist (Magenta Neon) */
        }

        /* THUMBNAIL HOVER */
        .scanner-item img {
            width: 30px;
            height: 30px;
            object-fit: cover;
            margin: 0 15px 0 5px;
            border: 1px solid #00ff00;
            cursor: pointer;
            transition: all 0.2s;
            opacity: 1 !important; /* Đảm bảo hình ảnh không bị mờ */
        }

        .scanner-item img:hover {
            position: absolute;
            width: 200px;
            height: auto;
            max-height: 200px;
            z-index: 10;
            background: #000;
            border: 3px solid #ff00ff; /* Magenta Border */
            box-shadow: 0 0 15px #ff00ff;
            transform: scale(1.05);
            top: -10px;
            left: 5px;
            object-fit: contain;
        }

        /* Nút TỔNG QUÁT - Giao diện Neon */
        .scanner-btn, #top_controls button {
            background: #004d4d; /* Dark Teal */
            color: #ffffff;
            border: 1px solid #00ffff;
            padding: 6px 12px;
            margin-left: 8px;
            cursor: pointer;
            font-family: monospace;
            border-radius: 5px;
            transition: all 0.2s;
            text-shadow: none;
            box-shadow: 0 0 5px rgba(0, 255, 255, 0.4);
            opacity: 1 !important; /* Đảm bảo nút không bị mờ */
        }
        .scanner-btn:hover, #top_controls button:hover {
            opacity: 0.9;
            box-shadow: 0 0 10px #00ffff;
        }

        /* Nút Toggle Block (Màu Đỏ Neon) */
        .block-btn {
            background: #800000 !important;
            border-color: #ff0000 !important;
            box-shadow: 0 0 5px rgba(255, 0, 0, 0.6) !important;
        }
        .block-btn:hover { box-shadow: 0 0 10px #ff0000 !important; }

        /* Nút Toggle Unblock (Màu Xanh lá Neon) */
        .unblock-btn {
            background: #004d00 !important;
            border-color: #00ff00 !important;
            box-shadow: 0 0 5px rgba(0, 255, 0, 0.6) !important;
        }
        .unblock-btn:hover { box-shadow: 0 0 10px #00ff00 !important; }

        /* Nút Minimize */
        .minimize-btn {
            background: #804d00 !important; /* Vàng đậm */
            border-color: #f39c12 !important;
            box-shadow: 0 0 5px rgba(243, 156, 18, 0.6) !important;
            padding: 5px 12px;
            font-size: 18px;
        }
        .minimize-btn:hover { box-shadow: 0 0 10px #f39c12 !important; }

        /* Footer (Bộ đếm Link) - Opacity Nền Footer */
        #scanner_footer {
            position: fixed;
            bottom: 0;
            left: 0;
            width: 100%;
            padding: 5px 20px;
            background-color: #001100;
            opacity: 0.9; /* OPACITY NỀN FOOTER */
            color: #00ffff; /* Xanh Cyan */
            font-size: 14px;
            border-top: 2px solid #00ff00;
            box-shadow: 0 0 10px rgba(0, 255, 0, 0.5); /* Đổ bóng neon */
            z-index: 9999999;
            text-align: left;
            font-family: 'Consolas', 'Monospace', monospace;
        }
        #scanner_footer_content {
            display: flex;
            justify-content: space-between;
            align-items: center;
        }
        #toggle_panel_footer_btn {
            /* Nút mở/đóng ở footer */
            background: #004d4d;
            color: #ffffff;
            border: 1px solid #00ffff;
            padding: 5px 10px;
            cursor: pointer;
            font-family: monospace;
            border-radius: 3px;
            transition: background 0.1s;
            font-size: 14px;
            line-height: 1;
            box-shadow: 0 0 5px rgba(0, 255, 255, 0.4);
            opacity: 1 !important; /* Đảm bảo nút không bị mờ */
        }
        #toggle_panel_footer_btn:hover { box-shadow: 0 0 10px #00ffff; }
    `);

    // ------------------------------------------
    // E. LOGIC GIAO DIỆN VÀ CHỨC NĂNG CHÍNH
    // ------------------------------------------

    // Tạo DOM cho Panel
    panel = document.createElement('div');
    panel.id = 'image_scanner_panel';
    document.body.appendChild(panel);

    // --- Tạo Footer và các thành phần con ---
    const footer = document.createElement('div');
    footer.id = 'scanner_footer';
    document.body.appendChild(footer);

    // Container chứa nội dung footer (để căn chỉnh trái/phải)
    const footerContent = document.createElement('div');
    footerContent.id = 'scanner_footer_content';
    footer.appendChild(footerContent);

    // Bộ đếm link (Bên trái)
    totalLinkCounter = document.createElement('span');
    totalLinkCounter.id = 'total_link_counter';
    footerContent.appendChild(totalLinkCounter);

    // Nút mở Panel (Bên phải)
    const togglePanelBtn = document.createElement('button');
    togglePanelBtn.id = 'toggle_panel_footer_btn';
    togglePanelBtn.textContent = '👁️ MỞ KHUNG QUÉT'; // Icon ban đầu là Mở
    footerContent.appendChild(togglePanelBtn);

    // Xử lý Sự kiện Click Nút Footer
    togglePanelBtn.addEventListener('click', togglePanel);
    // -----------------------------------------


    // --- Hàm chuyển đổi trạng thái Khung Giao Diện ---
    function togglePanel() {
        const togglePanelBtn = document.getElementById('toggle_panel_footer_btn');
        const isHidden = panel.style.display === 'none';
        if (isHidden) {
            panel.style.display = 'block';
            if (togglePanelBtn) togglePanelBtn.textContent = '❌ ĐÓNG KHUNG QUÉT';
            scanAndDisplayImages(panel);

        } else {
            panel.style.display = 'none';
            if (togglePanelBtn) togglePanelBtn.textContent = '👁️ MỞ KHUNG QUÉT';
            // KHÔNG dừng cuộn tự động nếu đóng khung, trừ khi nút 'TẮT CUỘN' được nhấn bên trong
        }
    }


    // --- Hàm chuyển đổi Tab (Không thay đổi) ---
    function switchTab(tabId) {
        setTimeout(() => {
            document.querySelectorAll('#tab_content .tab-pane').forEach(pane => pane.classList.remove('active'));
            document.querySelectorAll('#tab_headers .tab-btn').forEach(btn => btn.classList.remove('active'));

            const targetPane = document.getElementById(tabId + '_tab');
            const targetBtn = document.querySelector(`#tab_headers .tab-btn[data-tab="${tabId}"]`);

            if (targetPane && targetBtn) {
                targetPane.classList.add('active');
                targetBtn.classList.add('active');

                if (!autoScrollEnabled) {
                    targetPane.scrollTo(0, 0);
                }
            } else {
                 console.error(`[Scanner] Tab switch failed: Target ID or button not found for: ${tabId}`);
            }
        }, 50);
    }

    // --- Hàm Quét và Hiển thị Ảnh (Tạo lại toàn bộ giao diện) ---
    function scanAndDisplayImages(panel, initialTab = 'scan') {
        const blacklist = getBlacklist();

        // Cấu trúc HTML
        panel.innerHTML = `
            <div id="top_controls">
                <div id="header_group">
                    <h2 id="scan_header">[+] Scanning Network for Image URLs...</h2>
                    <button id="minimize_btn" class="scanner-btn minimize-btn" title="Ẩn Khung (Minimize)">—</button>
                </div>
                <div id="action_buttons">
                    <button id="toggle_scroll_btn"></button>
                    <button id="copy_list_btn" class="scanner-btn" style="background-color:#00ff00; color:#000000; font-weight:bold; border-color:#00ff00; box-shadow:0 0 10px #00ff00;">COPY Danh Sách Đã Lọc</button>
                    <button id="download_btn" class="scanner-btn block-btn" style="background-color:#ff00ff; border-color:#ff00ff; box-shadow:0 0 10px #ff00ff;">Tải về (${getFilenameFromURL()})</button>
                </div>
            </div>
            <div id="tab_headers">
                <button class="tab-btn ${initialTab === 'scan' ? 'active' : ''}" data-tab="scan">SCAN RESULTS</button>
                <button class="tab-btn ${initialTab === 'blacklist' ? 'active' : ''}" data-tab="blacklist">BLACKLIST (${blacklist.length})</button>
            </div>
            <div id="tab_content">
                <div id="scan_tab" class="tab-pane ${initialTab === 'scan' ? 'active' : ''}">
                    <div id="image_list"></div>
                </div>
                <div id="blacklist_tab" class="tab-pane ${initialTab === 'blacklist' ? 'active' : ''}">
                    <p style="color:#00ffff; margin-bottom: 10px;">Nhấn **[✓ Unblock]** để gỡ khỏi Blacklist. <button id="clear_blacklist_btn" class="scanner-btn block-btn" style="margin-left: 10px;">Xóa Toàn Bộ Blacklist</button></p>
                    <div id="blacklist_list"></div>
                </div>
            </div>
        `;

        blacklistListDiv = document.getElementById('blacklist_list');

        document.querySelectorAll('#tab_headers .tab-btn').forEach(btn => {
            btn.addEventListener('click', (e) => switchTab(e.target.dataset.tab));
        });

        setupControls(panel, blacklist);

        displayScanResults(currentURLsArray, document.getElementById('image_list'), blacklist);
        displayBlacklist(blacklist, blacklistListDiv);

        if (initialTab !== 'scan') {
            switchTab(initialTab);
        }

        document.getElementById('scan_header').textContent = `[+] Found ${currentURLsArray.length} Image URLs [+]`;
        updateScrollButton(remainingScrollTime > 0 ? remainingScrollTime : SCROLL_DELAY_SECONDS);
    }

    // --- Gắn Sự kiện cho các Nút Điều khiển Chung ---
    function setupControls(panel, blacklist) {
        const minimizeBtn = panel.querySelector('#minimize_btn');
        const toggleScrollBtn = panel.querySelector('#toggle_scroll_btn');
        const clearBlacklistBtn = panel.querySelector('#clear_blacklist_btn');
        const copyAllBtn = panel.querySelector('#copy_list_btn');
        const downloadBtn = panel.querySelector('#download_btn');
        const imageListDiv = panel.querySelector('#image_list');

        // Nút Minimize giờ gọi togglePanel để đóng khung
        minimizeBtn.addEventListener('click', togglePanel);

        toggleScrollBtn.addEventListener('click', () => {
            if (autoScrollEnabled) {
                stopAutoScroll();
            } else {
                startAutoScroll();
            }
        });
        updateScrollButton(remainingScrollTime > 0 ? remainingScrollTime : SCROLL_DELAY_SECONDS);

        clearBlacklistBtn.addEventListener('click', () => {
            if (confirm(`Bạn có chắc muốn xóa toàn bộ ${blacklist.length} URL khỏi Blacklist không?`)) {
                saveBlacklist([]);
                alert('Blacklist đã được xóa. Khung quét sẽ được làm mới.');
                performScanAndCount();
                scanAndDisplayImages(panel, 'blacklist');
            }
        });

        copyAllBtn.addEventListener('click', () => {
            const filteredLinks = getFilteredLinks(imageListDiv);
            const count = filteredLinks.trim().split('\n').filter(Boolean).length;
            GM_setClipboard(filteredLinks);
            alert(`Đã sao chép ${count} URL (đã lọc) vào clipboard!`);
        });

        downloadBtn.addEventListener('click', () => {
            const filteredLinks = getFilteredLinks(imageListDiv);
            // SỬ DỤNG TÊN FILE ĐỘNG TỪ URL HIỆN TẠI
            const dynamicFilename = getFilenameFromURL();
            downloadTextFile(filteredLinks, dynamicFilename);
        });
    }

    // --- Hiển thị kết quả Scan & Blacklist (Không thay đổi logic) ---
    function displayScanResults(urls, imageListDiv, blacklist) {
        imageListDiv.innerHTML = '';
        if (urls.length === 0) {
             imageListDiv.innerHTML = '<p style="color:#f39c12;">[!] Không tìm thấy URL ảnh nào HOẶC tất cả đã bị Blacklist/là SVG.</p>';
        }

        urls.forEach(url => {
            const item = document.createElement('div');
            item.className = 'scanner-item';
            item.dataset.url = url;

            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.title = 'Bỏ qua link này';
            checkbox.addEventListener('change', () => {
                item.classList.toggle('ignored', checkbox.checked);
            });
            item.appendChild(checkbox);

            const thumbnail = document.createElement('img');
            thumbnail.src = url;
            thumbnail.alt = '[IMG]';
            item.appendChild(thumbnail);

            const urlText = document.createElement('span');
            const shortUrl = url.length > 80 ? url.substring(0, 77) + '...' : url;
            urlText.textContent = shortUrl;
            urlText.title = url;
            item.appendChild(urlText);

            const blacklistBtn = document.createElement('button');
            blacklistBtn.textContent = '[X Block]';
            blacklistBtn.className = `scanner-btn block-btn`;

            blacklistBtn.onclick = () => {
                if (addToBlacklist(url)) {
                    performScanAndCount();
                    scanAndDisplayImages(panel, 'scan');
                }
            };
            item.appendChild(blacklistBtn);

            const copyBtn = document.createElement('button');
            copyBtn.textContent = 'COPY';
            copyBtn.className = 'scanner-btn';
            copyBtn.onclick = () => {
                GM_setClipboard(url);
                copyBtn.textContent = 'COPIED!';
                setTimeout(() => copyBtn.textContent = 'COPY', 1000);
            };
            item.appendChild(copyBtn);

            imageListDiv.appendChild(item);
        });
    }

    function displayBlacklist(blacklist, blacklistListDiv) {
        blacklistListDiv.innerHTML = '';

        const blacklistTabButton = document.querySelector(`.tab-btn[data-tab="blacklist"]`);
        if (blacklistTabButton) {
            blacklistTabButton.textContent = `BLACKLIST (${blacklist.length})`;
        }

        if (blacklist.length === 0) {
            blacklistListDiv.innerHTML = '<p style="color:#f39c12;">[!] Blacklist hiện đang trống.</p>';
            return;
        }

        blacklist.forEach(url => {
            const item = document.createElement('div');
            item.className = 'scanner-item blacklist-item';

            const removeBtn = document.createElement('button');
            removeBtn.textContent = '[✓ Unblock]';
            removeBtn.className = 'scanner-btn unblock-btn';
            removeBtn.onclick = () => {
                if (removeFromBlacklist(url)) {
                    alert('Đã xóa link khỏi Blacklist. Khung quét sẽ được làm mới.');
                    performScanAndCount();
                    scanAndDisplayImages(panel, 'blacklist');
                }
            };
            item.appendChild(removeBtn);

            const thumbnail = document.createElement('img');
            thumbnail.src = url;
            thumbnail.alt = '[IMG]';
            item.appendChild(thumbnail);

            const urlText = document.createElement('span');
            const shortUrl = url.length > 100 ? url.substring(0, 97) + '...' : url;
            urlText.textContent = shortUrl;
            urlText.title = url;
            item.appendChild(urlText);

            const copyBtn = document.createElement('button');
            copyBtn.textContent = 'COPY';
            copyBtn.className = 'scanner-btn';
            copyBtn.onclick = () => {
                GM_setClipboard(url);
                copyBtn.textContent = 'COPIED!';
                setTimeout(() => copyBtn.textContent = 'COPY', 1000);
            };
            item.appendChild(copyBtn);

            blacklistListDiv.appendChild(item);
        });
    }

    // --- Utility Functions (Không thay đổi) ---
    function getFilteredLinks(imageListDiv) {
        const items = imageListDiv.querySelectorAll('.scanner-item:not(.ignored)');
        let links = '';
        items.forEach(item => {
            links += item.dataset.url + '\n';
        });
        return links;
    }

    function downloadTextFile(text, filename) {
        const blob = new Blob([text], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }

    // ------------------------------------------
    // KHỞI TẠO
    // ------------------------------------------

    // Bắt đầu quá trình quét và cập nhật bộ đếm liên tục mỗi 1 giây
    setInterval(performScanAndCount, 1000);

    // Chạy lần đầu để hiển thị bộ đếm ngay lập tức
    performScanAndCount();

})();