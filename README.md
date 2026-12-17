# YNMap V9.1

## Dữ liệu và lọc tuyến

Bản trích xuất [Geofabrik Việt Nam ngày 16/12/2026](https://download.geofabrik.de/asia/vietnam/vietnam-261216.osm.pbf) thuộc [OpenStreetMap và cộng tác viên, ODbL 1.0](https://www.openstreetmap.org/copyright). Các tệp road-vn.json và rules/ là dữ liệu dẫn xuất theo ODbL 1.0. Không cần Python trên Vercel.

Bật 🚦 và phóng tới mức 16. Nhấn nhãn tím OSM ↱ để xem quy tắc ở nút giao, phương tiện và hướng tiếp cận gần đúng. Nhãn OSM kèm số là tốc độ tham khảo của đoạn đường. Dấu hỏi là điểm chưa rõ loại biển. Đây không phải vị trí biển đã khảo sát. Điểm có tọa độ chưa đủ thông tin sẽ không tự chặn tuyến.

Trước khi xếp hạng, ứng dụng tải dữ liệu theo ô địa lý của các tuyến và lọc ứng viên khớp hướng đi, phương tiện, đoạn đường cấm hoặc quan hệ hạn chế rẽ qua một nút. Bao gồm tuyến ghé trạm và tìm lại đường. Khi tất cả ứng viên bị loại, ứng dụng báo lỗi. Khi không tải được dữ liệu, bộ định tuyến gốc vẫn hoạt động và phần tóm tắt chính báo thiếu dữ liệu đối chiếu.

Có thể bỏ sót đường cấm khi hình học tuyến khác OSM, mất đỉnh, rẽ qua nhiều đoạn, đường rất ngắn, biển theo giờ, giới hạn tải trọng, loại xe đặc biệt hoặc ngoại lệ. Có thể khớp nhầm đường chồng tầng. Các lệnh bắt buộc rẽ dùng hướng đoạn ra để phát hiện sai lệch rõ rệt. Kết quả không bảo đảm hợp lệ ngoài thực địa. Không suy ra lệnh cấm đi từ biển cấm dừng, cấm đỗ hay cấm còi.

Workflow .github/workflows/roads.yml chạy lúc 03 giờ 30 Việt Nam trên nhánh mặc định nếu GitHub Actions được bật và được phép ghi. Tải OSM một lần, chạy scripts/restrictions.py và scripts/roads.py, kiểm thử và build trước khi ghi thay đổi. Chạy thủ công mặc định chỉ thử. Các tệp hiện hành được thay thế, lịch sử Git vẫn tăng. Ngày ghi trên tệp khi tự động cập nhật là ngày xử lý UTC khi nội dung đổi. Triển khai bằng npm run build, đầu ra dist.

## Tra cứu biển báo

Nhấn ⛔ trên bản đồ để tra cứu bằng mã hoặc tên không dấu, lọc nhóm và xem hình lớn. Để ghim, nhấn giữ hoặc nhấp chuột phải tại vị trí đã xác minh rồi chọn “Tra cứu và ghim biển báo”. Biển cá nhân lưu trên trình duyệt. Với P.127, chọn trị số thực tế. Các con số trên hình mẫu không phải dữ liệu của tuyến.

Danh mục trong js/sign-data.js có 392 mục gồm 64 biển cấm và hết cấm, 83 cảnh báo, 72 hiệu lệnh, 93 chỉ dẫn thông thường, 48 chỉ dẫn trên cao tốc, 32 biển phụ. Đây là cách đếm của ứng dụng. Tách hậu tố có mẫu riêng, kể cả DP.127a–c, R.415a–b, I.428a–c, IE.453c và bổ sung I.437 theo phụ lục. Không tính riêng từng trị số, tên địa phương, tổ hợp biến đổi hoặc cách viết khác của cùng mã. Dùng R.412i–p cho nhóm kết thúc làn, nhận cả R.413i–p khi nhập. Một số mẫu chung một hình. Mã thay cho hình trên bản đồ khi hình ghép hoặc chứa thông số minh họa.

Nguồn mã, hình và bản vẽ kỹ thuật trong icons/signs là [QCVN 41:2024/BGTVT](https://cdn.thuvienphapluat.vn/uploads/DOC2HTM/TC_921296.htm) kèm Thông tư 51/2024/TT-BGTVT. Tên tệp giữ số hình của bản HTML. Tên biển trong ứng dụng có thể được viết gọn. Tra cứu theo nhóm tại các điều 22, 28, 32, 36, 41 và phần cao tốc, đối chiếu phụ lục B–F, M, P.

Dữ liệu vị trí độc lập với danh mục. Ứng dụng chỉ đánh dấu khi có tọa độ trong dữ liệu hoặc do người dùng ghim. Chưa xác định đầy đủ hướng, giờ, làn, đối tượng áp dụng và phạm vi hiệu lực. Không tự áp dụng tất cả biển gần tuyến làm điều kiện cấm đi. Luôn theo biển thực địa.


Nhấn giữ hoặc nhấp chuột phải tại vị trí đã xác minh. Chọn từng biển hoặc “Ghim cả 3 biển” để lưu giới hạn 60 km/h, cấm dừng và đỗ xe, cấm sử dụng còi trên thiết bị. Chạm từng biển cá nhân để xóa. Dữ liệu OSM có thể thiếu biển hoặc khác chiều đi.

V8.3 gom điểm đèn trong bán kính 52 m quanh tâm vòng xuyến thành một biểu tượng. Khi dịch vụ định tuyến trả số lối ra, nhãn ghi số lối của tuyến đang chọn. Chạm biểu tượng để xem chi tiết. Tâm vòng xuyến được ước tính từ hình học đường OSM, không phải tọa độ biển báo thực tế. Khi thiếu ảnh vệ tinh, ứng dụng thử ảnh mức thu phóng thấp hơn, sau đó thử bản đồ đường phố. Chi tiết ảnh có thể giảm khi phóng to.

## Tuyến xe máy dài

Khi Valhalla báo DistanceExceeded, YNMap lấy hình dạng tuyến ô tô hạn chế đường cao tốc để chọn các điểm chia chặng. Ứng dụng tính lại từng chặng bằng motor_scooter và chỉ vẽ hình học xe máy. Khi không thể nối chặng hoặc thiếu dữ liệu, ứng dụng báo lỗi để thử lại. Tính đường dài có thể mất nhiều thời gian và chỉ trả về một phương án. Quãng đường và thời gian là ước tính, chưa gồm nghỉ dọc đường. Điểm chia chặng tự động có thể làm tuyến dài hơn. Không dùng hướng dẫn thay cho biển báo thực tế.


Khi xem tuyến, phóng to từ mức 16 để hiện các điểm trong khu vực. Bấm Trong khung hình để chuyển qua Chỉ dọc tuyến. Các con số là điểm dữ liệu, có thể gồm nhiều điểm ở cùng giao lộ. Biểu tượng đèn ba màu chỉ đánh dấu vị trí. Cảnh báo giọng nói vẫn lọc theo tuyến.

Bản nâng cấp từ version182/ynmap tại commit 96c5260. Cài bằng npm ci, kiểm tra với npm test và chạy npm run build. Vercel dùng thư mục dist và các hàm trong api. Giữ cameras-hcm.json, CAMERA-NOTICES.md, road-vn.json và stations-vn.json ở thư mục gốc. Không cần tải dữ liệu ngoài khi build.

## Cảnh báo giao thông

Bật 🚦 khi xem bản đồ ở mức zoom từ 14. Sau khi tìm đường, mở dòng thống kê camera và đèn để xem danh sách theo chiều đi. Chọn một dòng để xem vị trí. Nút ẩn điểm chỉ điều khiển dấu trên bản đồ. Cảnh báo giọng nói dùng cài đặt âm thanh dẫn đường.

Dữ liệu road-vn.json trích từ [Geofabrik Việt Nam](https://download.geofabrik.de/asia/vietnam.html) ngày 16/12/2026, © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Tệp chứa các điểm có nhãn giao thông, không phải danh sách chính thức hay đầy đủ. 45 điểm camera tốc độ và 20 điểm camera giao thông không cho biết thiết bị có đang hoạt động hay không. Đèn chỉ có vị trí.

Bản phát hành bổ sung 783 vị trí từ [danh mục TP.HCM](https://github.com/MeoPaoo/camera-giao-thong-data) ngày 10/12/2026 sau khi gộp cùng tọa độ. Xem CAMERA-NOTICES.md. Ứng dụng chỉ dùng tọa độ và tên điểm. Không suy đoán camera xử phạt từ camera giao thông. Số liệu đèn là điểm gắn nhãn, có thể có nhiều điểm ở một giao lộ. Giữ trên bản đồ hoặc nhấp chuột phải để chọn một trong 59 loại ghim cá nhân, kể cả các loại chưa có nguồn dữ liệu toàn quốc. Ghim cá nhân lưu trên thiết bị.

Khi cập nhật GitHub cần đưa cả .github/workflows/stations.yml vào repo. Lịch chạy mỗi ngày lúc 02 giờ Việt Nam. GitHub Actions cập nhật cây xăng toàn quốc và tải bản PBF Việt Nam từ Geofabrik để trích xuất camera, biển báo, đèn tín hiệu bằng scripts/roads.py với osmium. Danh mục TP.HCM bổ sung cho dữ liệu toàn quốc. Mỗi nguồn được xử lý độc lập. Nếu thiếu nguồn toàn quốc, workflow báo lỗi sau khi lưu các thay đổi hợp lệ của nguồn khác. Vercel và trình duyệt không chạy Python. Khi tải lỗi, các bước cập nhật giao thông giữ dữ liệu cũ. Nếu chạy thủ công, bỏ chọn preview để lưu. Chỉ ghi vào nhánh mặc định nếu kiểm thử và build đạt.

Ứng dụng lọc điểm cách tuyến tối đa 22 m, riêng camera 40 m. Có thể nhầm đường song song, chiều ngược lại hoặc đường trên cao. Khoảng cách cảnh báo dựa trên vị trí GPS chiếu lên tuyến. Khi thiếu tệp, ứng dụng thử truy vấn Overpass dọc tuyến, có thể bỏ sót một số đoạn. Luôn theo biển thực tế.

## Chọn đường

Chọn Xe máy hoặc Ô tô rồi tìm đích. Vuốt ngang các thẻ tuyến để so sánh. Chọn thẻ hoặc chạm đoạn đường màu khác tách khỏi tuyến xanh. Tuyến xanh có dấu chọn trên thẻ tương ứng. Hãy chọn trước khi bấm Bắt đầu. Khi thêm trạm dừng, ứng dụng tính đường riêng qua trạm. Bỏ trạm để so sánh lại. Nếu lệch đường, ứng dụng tính lại từ GPS theo tiêu chí hiện có, dùng Ngắn hợp lý cho lựa chọn thủ công.

Ngắn hợp lý ưu tiên quãng đường trong các phương án do dịch vụ trả về. Mức thời gian cộng thêm tối đa bằng 25% thời gian tuyến nhanh nhất, với mức sàn 45 giây và trần 10 phút. Trong nhóm cách tuyến ngắn nhất còn lại tối đa 10% và không quá 350 m, ứng dụng ưu tiên ít quay đầu, ít rẽ liên tiếp và ít rẽ vào đường có tên hẻm, kiệt, ngõ, ngách. Đây là quy tắc xếp hạng, không xác nhận biển cấm hay độ rộng đường. Thời gian không phản ánh ùn tắc trực tiếp.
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

Mặc định dùng Xe máy với Valhalla motor_scooter trên toàn Việt Nam. Ô tô dùng Valhalla auto, dự phòng OSRM driving. Đổi phương tiện sẽ bỏ điểm ghé và tính lại tuyến. Xe máy chỉ tính đường ghé khi chọn trạm. Máy chủ Valhalla công cộng có thể giới hạn yêu cầu. Khi triển khai quy mô lớn, đặt VALHALLA_URL thành địa chỉ gốc máy chủ riêng, không kèm /route.

Chọn Ngắn hợp lý hoặc Ít thời gian hơn để so sánh các phương án dịch vụ định tuyến trả về. Thời gian là ước tính. Nếu chỉ có một phương án, hai lựa chọn sẽ cho cùng kết quả. Danh sách và bản đồ hiển thị các trạm cách tuyến đang xem tối đa 500 m ở cả hai bên. Số trên bản đồ khớp với số trong danh sách theo chiều đi. Khi đổi đường hoặc ghé trạm, số thứ tự được tính lại. Các dấu ở gần nhau được tách ra và nối về vị trí thật. Chọn Tất cả và Toàn tuyến để xem lại các trạm. Chọn một trạm để xem chi tiết, bấm Ghé trạm để tính một tuyến qua điểm dừng. Bỏ điểm dừng khôi phục tuyến chính.

Mở Hướng rẽ và làn đường, chọn một bước để phóng to giao lộ. Làn xếp từ trái qua phải, màu xanh là làn phù hợp khi dịch vụ cung cấp dữ liệu làn. Dấu ✓ là làn phù hợp chưa có ký hiệu hướng cụ thể. Mũi tên trắng trên tuyến thể hiện chiều di chuyển. Đây là bản xem trước lộ trình, không định vị xe ở làn cụ thể. Tuân theo biển báo và vạch kẻ thực tế.

Khi dịch vụ ô tô thiếu phương án, ứng dụng có thể thử hai điểm trung gian. Điểm này không phải điểm dừng. Không bảo đảm mọi hành trình đều có nhiều phương án hoặc luôn tìm được tuyến ngắn nhất tuyệt đối.
