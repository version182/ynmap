# YNMap V4.6

Giải nén và đưa nội dung vào thư mục gốc dự án GitHub. Giữ stations-vn.json cùng cấp với vercel.json và package.json. Vercel chạy node scripts/build.mjs, xuất dist và dùng thư mục api cho các hàm máy chủ. Không cần tải dữ liệu trước khi triển khai. Kiểm tra log YNMAP V4.6 và cuối bảng bản đồ.

## Tra cứu

Lần đầu mở trang, trình duyệt đọc stations-vn.json của chính website và lưu vào IndexedDB. Khi nội dung tệp thay đổi, bản build mới dùng mã phiên bản mới. Nếu IndexedDB bị khóa, dữ liệu vẫn dùng được trong bộ nhớ phiên. Nếu cả tệp và bộ nhớ đều không khả dụng, ứng dụng thử dịch vụ trực tuyến. Nền bản đồ, tìm địa điểm và chỉ đường vẫn cần kết nối mạng.

Phóng to từ mức 12 để hiển thị trạm theo vùng. Khi tìm đường, hệ thống lọc các trạm cách tuyến tối đa 500 m theo khoảng cách hình học. Khoảng cách đi đường thực tế có thể lớn hơn.

## Dữ liệu

© OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright
Phần dữ liệu OpenStreetMap đã xử lý được cung cấp theo ODbL 1.0 https://opendatacommons.org/licenses/odbl/1-0/
Nguồn Geofabrik https://download.geofabrik.de/asia/vietnam/vietnam-261216.osm.pbf
MD5 của tệp nguồn aaf74f5d08effd2d339c665270e5a56d

Ngày 17/12/2026 đã đối chiếu 5.037 trạm OSM với các nguồn dưới đây. Dữ liệu tổng hợp gồm 7.557 vị trí, trong đó 2.254 bản ghi có thông tin giờ mở cửa. Giờ bán có thể thay đổi. Nguồn được hiển thị trong chi tiết trạm. Các nguồn bổ sung có điều kiện sử dụng riêng.

| Nguồn | Thêm | Bổ sung vào trạm cũ |
|---|---:|---:|
| [Petrolimex](https://www.petrolimex.com.vn/stations.html) | 1.731 | 924 |
| [Danh bạ PVOIL của Bizmap](https://bizmap.live/thuong-hieu/pvoil) | 735 | 265 |
| [Saigon Petro](https://saigonpetro.com.vn/dai-ly-xang-dau) | 57 | 12 |

Dữ liệu PVOIL lấy từ danh bạ bên thứ ba. Một số trạm là đại lý. Đã loại các mục thiếu tọa độ hợp lệ, kho, văn phòng và điểm chỉ bán gas nhận dạng được. Kiểm tra khoảng cách tới trạm gần nhất, gộp cùng thương hiệu dưới 100 m hoặc dưới 40 m với trạm chưa rõ thương hiệu có tên chung hoặc cùng số cửa hàng. Không gộp khi số cửa hàng mâu thuẫn. Bỏ qua 101 bản ghi lặp từ các nguồn bổ sung. Gộp thêm ba bản ghi OSM trùng tọa độ tuyệt đối vào hai điểm hiện có. Giữ mã cũ ở coincidentIds và các tên không thống nhất ở conflictingOperators. Đã tách riêng 277 trường hợp gần nhau chưa đủ căn cứ trong review.json, không hiển thị trên bản đồ. Chưa xác minh tại thực địa, có thể còn thiếu, trùng hoặc nhầm trạm.

## Bảo trì

Dùng Node.js 22 trở lên. npm test kiểm tra mã và dữ liệu. npm run build dùng tệp tổng hợp đi kèm. npm run update-data hoặc update-data.cmd chỉ tạo bản OSM riêng trong osm-update. Không thay thế tệp tổng hợp bằng tệp OSM này nếu chưa đối chiếu lại dữ liệu các hãng.

## Hướng dẫn tìm đường

Mặc định dùng Xe máy với Valhalla motor_scooter trên toàn Việt Nam. Đổi sang Ô tô để dùng OSRM. Đổi phương tiện sẽ bỏ điểm ghé và tính lại tuyến. Xe máy chỉ tính đường ghé khi chọn trạm. Máy chủ Valhalla công cộng có thể giới hạn yêu cầu. Khi triển khai quy mô lớn, đặt VALHALLA_URL thành địa chỉ gốc máy chủ riêng, không kèm /route.

Chọn Ít km hơn hoặc Ít thời gian hơn để so sánh các phương án dịch vụ định tuyến trả về. Thời gian là ước tính. Nếu chỉ có một phương án, hai lựa chọn sẽ cho cùng kết quả. Danh sách và bản đồ hiển thị các trạm cách tuyến đang xem tối đa 500 m ở cả hai bên. Số trên bản đồ khớp với số trong danh sách theo chiều đi. Khi đổi đường hoặc ghé trạm, số thứ tự được tính lại. Các dấu ở gần nhau được tách ra và nối về vị trí thật. Chọn Tất cả và Toàn tuyến để xem lại các trạm. Chọn một trạm để xem chi tiết, bấm Ghé trạm để tính một tuyến qua điểm dừng. Bỏ điểm dừng khôi phục tuyến chính.

Mở Hướng rẽ và làn đường, chọn một bước để phóng to giao lộ. Làn xếp từ trái qua phải, màu xanh là làn phù hợp khi dịch vụ cung cấp dữ liệu làn. Dấu ✓ là làn phù hợp chưa có ký hiệu hướng cụ thể. Mũi tên trắng trên tuyến thể hiện chiều di chuyển. Đây là bản xem trước lộ trình, không định vị xe ở làn cụ thể. Tuân theo biển báo và vạch kẻ thực tế.

V4.6 thử thêm hai hướng cho mọi cặp điểm đi và đến khác nhau khi tính tuyến ô tô chính. Áp dụng trên toàn quốc, không giới hạn cự ly hay tỷ lệ đi vòng. Điểm định hình tuyến không phải điểm dừng. Nếu các yêu cầu bổ sung gặp lỗi hoặc không cải thiện kết quả, ứng dụng giữ tuyến ban đầu. Không bảo đảm tìm được đường ngắn nhất tuyệt đối. Thời gian là ước tính của OSRM. Khi chọn ghé trạm, tuyến qua điểm dừng vẫn dùng một yêu cầu riêng.
