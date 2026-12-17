# YNMap V3.2

Vercel chạy node scripts/build.mjs, xuất dist và không tải dữ liệu khi build. Đưa toàn bộ mã nguồn vào thư mục gốc của dự án. Giữ thư mục api và vercel.json. Không đưa thư mục tests/fixture.zip vào làm dữ liệu thật.

## Dùng dữ liệu toàn quốc

Trên Windows có Node.js 22 trở lên, giải nén rồi chạy update-data.cmd. Trên hệ điều hành khác chạy npm run update-data. Chờ thông báo đã lưu số trạm. Nếu Overpass không phản hồi, chương trình sẽ thử Geofabrik, có thể tải hàng trăm MB. Nếu không lấy được dữ liệu, bản đã lưu trước đó được giữ lại.

Đưa stations-vn.json vừa tạo lên cùng cấp với package.json trước khi triển khai. Sau khi build, log có YNMAP V3.2 và số trạm. Muốn cập nhật thì chạy lại bước tạo dữ liệu và triển khai tệp mới. Trạm từ Geofabrik có thể thiếu giờ mở cửa.

## Không có tệp toàn quốc

Log hiện YNMAP V3.2 · API theo vùng. Trang gọi Overpass khi tra cứu. Khi dịch vụ lỗi, trang có thể dùng những vùng đã tải trong 7 ngày trên trình duyệt này nếu bao phủ đầy đủ vùng cần tìm. Chưa có dữ liệu lưu thì vẫn cần dịch vụ phản hồi. Tìm địa điểm, chỉ đường và nền bản đồ cần kết nối mạng.

Kiểm thử bằng npm test. Dữ liệu thử chỉ nằm trong thư mục tạm khi chạy kiểm thử.
Dữ liệu © OpenStreetMap contributors, ODbL 1.0 https://www.openstreetmap.org/copyright
Nguồn dự phòng https://download.geofabrik.de/asia/vietnam/
