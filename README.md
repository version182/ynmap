# YNMap V3.1

Đưa nội dung ZIP vào thư mục gốc dự án, nơi có vercel.json, scripts, api, js và index.html. Không chồng lên thư mục scripts cũ có stations.py. Vercel chạy node scripts/build.mjs và xuất dist. Kiểm tra trong Build Logs có YNMAP V3.1 và số trạm. Chỉ bản build thành công mới có dữ liệu nhúng. Dữ liệu được cập nhật khi build lại.

Sau khi triển khai, mở trang và phóng to từ mức 12. Cuối bảng có V3.1, số trạm toàn quốc và ngày tạo dữ liệu. Kiểm tra /stations-vn.json để xác nhận nguồn và ngày. Tìm địa điểm và chỉ đường vẫn cần mạng.

Dùng Node.js 22 trở lên. npm test chạy mô phỏng trong thư mục tạm. npm run build tải dữ liệu thật từ Overpass hoặc Geofabrik. Nếu cả hai lỗi, build dừng để tránh phát hành bản thiếu dữ liệu. Geofabrik chỉ bổ sung tên và vị trí, có thể thiếu giờ mở cửa. Dữ liệu do cộng đồng đóng góp, có thể thiếu trạm.

Dữ liệu © OpenStreetMap contributors, ODbL 1.0 https://www.openstreetmap.org/copyright
Nguồn dự phòng https://download.geofabrik.de/asia/vietnam/
