import os
import sys
import time
import random
import requests
import threading
import zipfile 
from colorama import Fore, Style, init

# Khởi tạo colorama
init(autoreset=True)

# Giá trị mặc định
DEFAULT_THREAD_COUNT = 10 

# Khởi tạo Lock cho việc in log, đảm bảo log không bị lộn xộn khi đa luồng
print_lock = threading.Lock() 

# --- CÁC HÀM TIỆN ÍCH ---

def clear_terminal():
    """Xóa màn hình terminal."""
    os.system('cls' if os.name == 'nt' else 'clear')

def hacker_print(text, color=Fore.GREEN, delay=0.005):
    """In chữ với hiệu ứng "hacker" (chạy từng ký tự)."""
    for char in text:
        sys.stdout.write(color + char + Style.RESET_ALL)
        sys.stdout.flush()
        time.sleep(delay)
    print() 

def hacker_log(message, status="INFO"):
    """In log ra terminal với màu sắc."""
    with print_lock: 
        colors = {
            "INFO": Fore.CYAN,
            "SUCCESS": Fore.GREEN,
            "ERROR": Fore.RED,
            "WARNING": Fore.YELLOW
        }
        color = colors.get(status.upper(), Fore.WHITE)
        timestamp = time.strftime("[%H:%M:%S]")
        print(f"{Fore.MAGENTA}{timestamp} {Style.BRIGHT}{color}[{status.upper()}] {Style.RESET_ALL}{Fore.WHITE}{message}")

def find_txt_files():
    """Tìm tất cả các file .txt trong thư mục hiện tại."""
    return [f for f in os.listdir('.') if f.endswith('.txt') and os.path.isfile(f)]

def get_filename_from_url(url):
    """Trích xuất tên file từ URL (đơn giản)."""
    name = url.split('/')[-1].split('?')[0]
    if not name:
        name = "downloaded_file"
    return "".join(c if c.isalnum() or c in ('.', '_', '-') else '_' for c in name)

def download_file(url, save_dir, link_index, total_links, downloaded_files):
    """Hàm tải xuống một file đơn lẻ."""
    file_name = get_filename_from_url(url)
    save_path = os.path.join(save_dir, file_name)
    
    hacker_log(f"[{link_index}/{total_links}] Khởi động tải: {url}", "INFO")
    
    try:
        response = requests.get(url, stream=True, timeout=15)
        response.raise_for_status() 

        total_size = int(response.headers.get('content-length', 0))
        block_size = 1024 
        
        with open(save_path, 'wb') as file:
            for data in response.iter_content(block_size):
                file.write(data)
                
        hacker_log(f"[{link_index}/{total_links}] Tải thành công! Đã lưu: {file_name}", "SUCCESS")
        
        downloaded_files.append(save_path)

    except requests.exceptions.RequestException as e:
        hacker_log(f"[{link_index}/{total_links}] LỖI khi tải {url}: {e}", "ERROR")
    except Exception as e:
        hacker_log(f"[{link_index}/{total_links}] LỖI không xác định: {e}", "ERROR")

def zip_files(file_list, zip_filename):
    """Nén các file đã tải về thành file ZIP (KHÔNG MẬT KHẨU)."""
    hacker_log(f"Bắt đầu nén các file vào {zip_filename}...", "INFO")
    
    try:
        # Mở file zip để ghi
        with zipfile.ZipFile(zip_filename, 'w', zipfile.ZIP_DEFLATED) as zf:
            for file_path in file_list:
                if os.path.exists(file_path):
                    file_name = os.path.basename(file_path) 
                    
                    # Gọi zf.write() không có tham số mật khẩu
                    zf.write(file_path, file_name)
                    
                    hacker_log(f"Đã nén: {file_name}", "INFO")

        hacker_log(f"Nén thành công! File ZIP được tạo tại: {zip_filename}", "SUCCESS")
        return True
    except Exception as e:
        hacker_log(f"LỖI trong quá trình nén ZIP: {e}", "ERROR")
        return False


# --- CHƯƠNG TRÌNH CHÍNH ---

def main():
    clear_terminal()
    hacker_print(">>> KHỞI ĐỘNG HỆ THỐNG TẢI VÀ NÉN DỮ LIỆU ĐA LUỒNG... <<<", Fore.GREEN)
    hacker_log("Trạng thái: Đang tìm kiếm các tập tin chứa URL...", "INFO")
    
    txt_files = find_txt_files()

    if not txt_files:
        hacker_log("LỖI: Không tìm thấy bất kỳ file .txt nào trong thư mục hiện tại.", "ERROR")
        time.sleep(2)
        sys.exit()

    # --- BƯỚC 1: HIỂN THỊ DS FILE VÀ CHỌN FILE ---
    hacker_print(f"\n# CHỌN TỆP TIN CHỨA DANH SÁCH URL #", Fore.YELLOW, 0.01)
    for i, file in enumerate(txt_files):
        hacker_print(f"[{i + 1}] {file}", Fore.CYAN, 0.001)

    while True:
        try:
            choice = input(f"\n{Fore.GREEN}Nhập STT của file cần tải (hoặc 'q' để thoát): {Style.RESET_ALL}")
            if choice.lower() == 'q':
                hacker_log("Hệ thống đã thoát.", "WARNING")
                sys.exit()
            
            file_index = int(choice) - 1
            if 0 <= file_index < len(txt_files):
                selected_file = txt_files[file_index]
                hacker_log(f"Đã chọn: {selected_file}", "INFO")
                break
            else:
                hacker_log("LỖI: STT không hợp lệ.", "ERROR")
        except ValueError:
            hacker_log("LỖI: Vui lòng nhập một số hoặc 'q'.", "ERROR")

    # --- BƯỚC 2: ĐỌC URL VÀ CHỌN SỐ LƯỢNG TẢI (Bỏ trống = Tải ALL) ---
    try:
        with open(selected_file, 'r', encoding='utf-8') as f:
            all_links = [line.strip() for line in f if line.strip()]
    except Exception as e:
        hacker_log(f"LỖI khi đọc file {selected_file}: {e}", "ERROR")
        sys.exit()

    total_links = len(all_links)
    hacker_log(f"Tìm thấy tổng cộng {total_links} liên kết trong file.", "INFO")

    while True:
        try:
            hacker_print(f"\n# CHỌN SỐ LƯỢNG LINK CẦN TẢI (Max: {total_links}) #", Fore.YELLOW, 0.01)
            num_input = input(f"{Fore.GREEN}Nhập số lượng link (Bỏ trống = TẢI TẤT CẢ): {Style.RESET_ALL}")
            
            if not num_input:
                num_to_download = total_links  
                hacker_log(f"Số lượng tải: TẤT CẢ ({total_links} liên kết).", "INFO")
                break
            else:
                num_to_download = int(num_input)

            if num_to_download < 1:
                hacker_log("LỖI: Số lượng phải lớn hơn 0.", "ERROR")
                continue
            
            num_to_download = min(num_to_download, total_links)
            links_to_download = all_links[:num_to_download]
            hacker_log(f"Chuẩn bị tải {num_to_download} liên kết.", "INFO")
            break
            
        except ValueError:
            hacker_log("LỖI: Vui lòng nhập một số nguyên.", "ERROR")
            
    links_to_download = all_links[:num_to_download] 

    # --- BƯỚC 3: CHỌN SỐ LƯỢNG LUỒNG CHẠY ---
    while True:
        try:
            hacker_print(f"\n# CHỌN SỐ LƯỢNG LUỒNG ĐỒNG THỜI #", Fore.YELLOW, 0.01)
            thread_input = input(f"{Fore.GREEN}Nhập số luồng chạy (Mặc định: {DEFAULT_THREAD_COUNT} nếu bỏ trống): {Style.RESET_ALL}")
            
            if not thread_input:
                num_threads = DEFAULT_THREAD_COUNT
            else:
                num_threads = int(thread_input)
            
            if num_threads < 1:
                hacker_log("LỖI: Số luồng phải lớn hơn 0.", "ERROR")
                continue
            
            num_threads = min(num_threads, num_to_download)
            hacker_log(f"Số luồng đồng thời được sử dụng: {num_threads}", "WARNING")
            break
            
        except ValueError:
            hacker_log("LỖI: Vui lòng nhập một số nguyên.", "ERROR")


    # --- BƯỚC 4: CÀI ĐẶT TÙY CHỌN NÉN ZIP ---
    
    zip_choice = input(f"\n{Fore.YELLOW}Bạn có muốn nén (ZIP) các file đã tải về không? (y/N - Mặc định N): {Style.RESET_ALL}").lower()
    should_zip = (zip_choice == 'y')
    should_delete_source = False 
    
    if should_zip:
        hacker_log("Chức năng nén ZIP được kích hoạt.", "WARNING")
        
        delete_choice = input(f"{Fore.YELLOW}Sau khi nén, bạn có muốn XÓA file gốc đã tải về không? (y/N - Mặc định N): {Style.RESET_ALL}").lower()
        should_delete_source = (delete_choice == 'y')
        if should_delete_source:
            hacker_log("CẢNH BÁO: File gốc sẽ bị xóa sau khi nén thành công!", "WARNING")
    
    # --- BƯỚC 5: XỬ LÝ TẢI VỀ ĐA LUỒNG ---
    
    base_file_name = os.path.splitext(selected_file)[0]
    new_dir_name = base_file_name + "_downloads"
    os.makedirs(new_dir_name, exist_ok=True)
    hacker_log(f"Các file tải về sẽ được lưu trong thư mục: {new_dir_name}", "INFO")

    downloaded_files = [] 
    
    hacker_print("\n>>> BẮT ĐẦU QUÁ TRÌNH TẢI XUỐNG ĐA LUỒNG <<<", Fore.MAGENTA)
    
    threads = []
    
    for i, url in enumerate(links_to_download):
        link_index = i + 1
        
        while len(threads) >= num_threads:
            threads = [t for t in threads if t.is_alive()]
            time.sleep(0.5) 

        thread = threading.Thread(
            target=download_file, 
            args=(url, new_dir_name, link_index, num_to_download, downloaded_files)
        )
        threads.append(thread)
        thread.start()

    for thread in threads:
        thread.join()

    hacker_log("Quá trình tải xuống đã hoàn thành.", "INFO")
    
    # --- BƯỚC 6: XỬ LÝ NÉN VÀ DỌN DẸP ---
    
    if should_zip and downloaded_files:
        zip_filename = os.path.join(os.path.dirname(new_dir_name), f"{base_file_name}.zip")
        
        zip_success = zip_files(downloaded_files, zip_filename)
        
        if zip_success and should_delete_source:
            hacker_log("Bắt đầu xóa các file gốc đã tải về...", "WARNING")
            for file_path in downloaded_files:
                try:
                    os.remove(file_path)
                    hacker_log(f"Đã xóa file: {os.path.basename(file_path)}", "INFO")
                except Exception as e:
                    hacker_log(f"LỖI khi xóa file {os.path.basename(file_path)}: {e}", "ERROR")
            
            try:
                os.rmdir(new_dir_name)
                hacker_log(f"Đã xóa thư mục rỗng: {new_dir_name}", "INFO")
            except OSError:
                # Bỏ qua nếu thư mục không rỗng
                pass 
                
    elif should_zip and not downloaded_files:
        hacker_log("Không có file nào được tải thành công, bỏ qua bước nén ZIP.", "WARNING")

    hacker_print("\n>>> TẤT CẢ TÁC VỤ ĐÃ HOÀN THÀNH. HỆ THỐNG TẮT. <<<", Fore.GREEN)

if __name__ == "__main__":
    main()
