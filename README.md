# YNMap V4.2

Giải nén và đưa nội dung vào thư mục gốc dự án GitHub. Giữ stations-vn.json cùng cấp với vercel.json và package.json. Vercel chạy node scripts/build.mjs, xuất dist và dùng thư mục api cho các hàm máy chủ. Không cần tải dữ liệu trước khi triển khai. Kiểm tra log YNMAP V4.2 và cuối bảng bản đồ.

## Tra cứu

Lần đầu mở trang, trình duyệt đọc stations-vn.json của chính website và lưu vào IndexedDB. Khi nội dung tệp thay đổi, bản build mới dùng mã phiên bản mới. Nếu IndexedDB bị khóa, dữ liệu vẫn dùng được trong bộ nhớ phiên. Nếu cả tệp và bộ nhớ đều không khả dụng, ứng dụng thử dịch vụ trực tuyến. Nền bản đồ, tìm địa điểm và chỉ đường vẫn cần kết nối mạng.

Phóng to từ mức 12 để hiển thị trạm theo vùng. Khi tìm đường, hệ thống lọc các trạm cách tuyến tối đa 500 m theo khoảng cách hình học. Khoảng cách đi đường thực tế có thể lớn hơn.

## Dữ liệu

© OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright
Cơ sở dữ liệu đã xử lý được cung cấp theo ODbL 1.0 https://opendatacommons.org/licenses/odbl/1-0/
Nguồn Geofabrik https://download.geofabrik.de/asia/vietnam/vietnam-261216.osm.pbf
MD5 của tệp nguồn aaf74f5d08effd2d339c665270e5a56d

Bản ngày 16/12/2026 có 5.037 bản ghi. Đã chọn amenity=fuel, lấy điểm đại diện trong vùng trạm, loại access=private và gộp các điểm nằm trong vùng trạm. Dữ liệu cộng đồng có thể trùng hoặc thiếu. 2.791 bản ghi có tên, 88 có opening_hours. Bộ lọc theo giờ chỉ dùng được khi có thông tin giờ phù hợp. Không có giờ không đồng nghĩa với đóng cửa.

## Bảo trì tùy chọn

Dùng Node.js 22 trở lên. npm test chạy các thử nghiệm với dữ liệu mô phỏng trong thư mục tạm. npm run build dùng dữ liệu thật đi kèm. Khi muốn thay bộ dữ liệu, sao lưu tệp hiện có rồi chạy npm run update-data hoặc update-data.cmd trên Windows. Kiểm tra bản mới trước khi đưa lên GitHub vì nguồn dự phòng có thể thiếu thông tin và có cách gộp trạm khác. Trang không tự động thay đổi bộ dữ liệu khi chưa triển khai bản mới.

## Hướng dẫn tuyến ô tô

Chọn Ít km hơn hoặc Ít thời gian hơn để so sánh các phương án OSRM trả về. Thời gian là ước tính. Nếu chỉ có một phương án, hai lựa chọn sẽ cho cùng kết quả. Danh sách và bản đồ hiển thị các trạm cách tuyến đang xem tối đa 500 m ở cả hai bên. Số trên bản đồ khớp với số trong danh sách theo chiều đi. Khi đổi đường hoặc ghé trạm, số thứ tự được tính lại. Các dấu ở gần nhau được tách ra và nối về vị trí thật. Chọn Tất cả và Toàn tuyến để xem lại các trạm. Chọn một trạm để xem chi tiết, bấm Ghé trạm để tính một tuyến qua điểm dừng. Bỏ điểm dừng khôi phục tuyến chính.

Mở Hướng rẽ và làn đường, chọn một bước để phóng to giao lộ. Làn xếp từ trái qua phải, màu xanh là làn phù hợp theo dữ liệu OSRM. Dấu ✓ là làn phù hợp chưa có ký hiệu hướng cụ thể. Mũi tên trắng trên tuyến thể hiện chiều di chuyển. Đây là bản xem trước lộ trình ô tô, không định vị xe ở làn cụ thể. Tuân theo biển báo và vạch kẻ thực tế.
