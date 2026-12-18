# YNMap V9.16

Khi bắt đầu dẫn đường hoặc chạy thử, lớp biển báo được bật lại và cập nhật theo khung nhìn. Nút 🚦 bật hoặc ẩn điểm trên bản đồ. Điểm xung quanh chỉ hiện khi chọn hiển thị cả khu vực và zoom từ 14. Cảnh báo bằng giọng nói vẫn lọc theo tuyến.

Mỗi mã trong danh mục có khung hình riêng. Chọn hình để xem lớn. Trên bản đồ, nhãn Mẫu đánh dấu hình có thông số hoặc bố trí minh họa. Biển giới hạn chưa có trị số sẽ hiện dấu hỏi. Không suy ra quy tắc từ hình minh họa.

Biển tốc độ dạng SVG trên bản đồ, danh sách, cảnh báo sắp tới và thanh dẫn đường. Nhãn OSM dưới ghim chỉ dữ liệu đoạn đường. Khung xanh dành cho ngưỡng cá nhân.

Trong Thông số xe, nhập ngưỡng nhắc tốc độ cho từng phương tiện khi đường thiếu dữ liệu. Để trống để tắt. Khung xanh Tự đặt là ngưỡng cá nhân, không phải giới hạn pháp lý. Dấu hỏi nghĩa là chưa có mức phù hợp. Khi các làn khác nhau, ứng dụng hiển thị khoảng giá trị để nhắc kiểm tra biển đúng làn. Không lấy mức cao nhất làm giới hạn chung. Khung giờ đơn giản tính theo giờ Việt Nam.


Khi dẫn đường hoặc chạy thử, vòng tròn có nhãn OSM cho biết tốc độ tham khảo của đoạn khớp với tuyến. Khi tốc độ hiển thị lớn hơn mức này, vòng tròn chuyển đỏ và ứng dụng yêu cầu phát cảnh báo nếu giọng nói được bật. Mỗi mức cảnh báo lặp lại sau tối thiểu 20 giây nếu vẫn vượt và mức không đổi. Biển sắp tới được thông báo riêng. Không tự áp tốc độ camera hoặc biển ghim cho cả đoạn.

Dữ liệu rules/speed gồm 45.406 đối tượng đường từ bản OSM Việt Nam 16/12/2026. Dùng chiều hình học và loại xe khi có thông số riêng, nếu không có dùng giá trị chung. Không suy đoán khi dữ liệu mâu thuẫn, chưa tải xong, đường không khớp hoặc lệch tuyến trên 12 m. Có thể thiếu hoặc nhầm dữ liệu trên đường song song hay chồng tầng, GPS kém, giới hạn theo làn hoặc điều kiện riêng. Không thay thế biển thực tế.

GitHub Actions chạy scripts/speeds.py trong cùng lượt cập nhật giao thông. Triển khai đầy đủ rules/speed, js/speed.js và .github/workflows/roads.yml cùng các tệp khác. Vercel chỉ chạy npm run build.

Chọn phương tiện, mở **Thông số xe · Lịch ngày lễ** rồi nhập khối lượng thực tế gồm xe và hàng, tải trọng trục lớn nhất theo tấn và kích thước thực tế theo mét. Ứng dụng lưu riêng cho từng phương tiện trên trình duyệt. Nếu để trống thông số, ứng dụng bỏ qua phép so sánh đó. Ô tô vẫn dùng định tuyến ô tô con. Không dùng làm bộ định tuyến chuyên dụng cho xe tải hoặc xe chở hàng nguy hiểm.

Dữ liệu OSM Việt Nam ngày 16/12/2026 có 298.462 bản ghi quy tắc, gồm 48.629 giới hạn theo đoạn và chiều trên 3.632 đối tượng đường, cùng 70 vị trí có thông số giới hạn. Không coi các vị trí đó là biển đã khảo sát thực địa. Đã thêm 620 quy tắc có ngày tháng cụ thể theo định dạng OSM. Hỗ trợ so sánh số đơn giản, lịch lặp hàng tuần hoặc theo ngày tháng, ngoại lệ ngày lễ và giờ qua đêm. Bỏ qua biểu thức chưa phân tích được. Không tự suy luận ý nghĩa của mọi tổ hợp biển phụ.

Trong mục ghim, chọn P.115–P.119 để nhập giới hạn thực tế, hướng đi, loại xe, ngày và giờ. Với biển có ngoại lệ, chọn “Trừ ngày lễ” hoặc “Chỉ ngày lễ”. Khi chọn cả ngày, khoảng tính từ 00 giờ tới hết ngày. Lịch dùng múi giờ Việt Nam. Lịch gợi ý một số mốc 2026–2027, không đại diện toàn bộ kỳ nghỉ. Thêm hoặc xóa ngày theo quy định áp dụng, đặc biệt các kỳ nghỉ kéo dài, nghỉ bù và năm khác. Quy tắc theo ngày tháng cố định hoạt động độc lập với lịch này. Lịch và hồ sơ xe lưu cục bộ, chưa nằm trong bản sao lưu ghim. Tham khảo [lịch năm 2027](https://xaydungchinhsach.chinhphu.vn/lich-nghi-tet-nghi-le-2027-119261115134738791.htm).

Cần cập nhật đồng thời mã nguồn, rules/, road-vn.json và .github/workflows/roads.yml. Chạy npm test và npm run build. Không cần chạy Python trên Vercel.

## Lịch tuần đã có từ V9.2

## Lịch cấm và ghim cá nhân

Bản 16/12/2026 chứa 3.544 quy tắc có lịch, gồm 1.060 quy tắc tại nút giao và 2.484 quy tắc trên đoạn đường theo chiều và phương tiện. Đây là số quy tắc xử lý từ OSM, không phải số biển vật lý. Dữ liệu điểm thực địa của bản 9.1 được giữ nguyên.

Bật 🚦 và phóng tới mức 16. Chạm ◷ ↱ để xem lịch Việt Nam. Màu xám biểu thị ngoài giờ lúc vẽ bản đồ. Khi tính tuyến và khi nhấn Bắt đầu, ứng dụng kiểm tra thời gian dự kiến đến điểm theo tỷ lệ chiều dài tuyến và tổng thời gian di chuyển, chưa tính ùn tắc hay thời gian dừng. Mốc kết thúc không thuộc giờ cấm. Lịch qua đêm tính theo ngày bắt đầu. Xem phần V9.3 về ngoại lệ và giới hạn hỗ trợ.

Nhấn giữ bản đồ ngay trên đường bị hạn chế hoặc tâm nút giao. Mở “Tra cứu và ghim biển báo”, chọn biển cấm có hỗ trợ rồi chọn hướng xe chạy khi đến điểm, loại xe, thứ và khung giờ. Lựa chọn mặc định chỉ cảnh báo. Lưu trên thiết bị và có thể đưa vào bản sao lưu. Không ghim sát lề để chặn tuyến, vì ứng dụng đối chiếu đường chạy trong khoảng 5 m hoặc đỉnh rẽ trong khoảng 6 m. Không dùng cho đường chồng tầng hoặc khi chưa xác minh chính xác. Để bỏ hạn chế, chạm vào ghim, xác nhận xóa rồi tìm lại đường.

Hỗ trợ ghim hạn chế theo mã P.101, P.102, P.103a–c, P.104, P.105, P.123a–b, P.124a–f và P.136–139. Đây là bộ lọc các phương án do dịch vụ định tuyến trả về. Các mã khác vẫn dùng để tra cứu hoặc cảnh báo.

## Dữ liệu và lọc tuyến

Bản trích xuất [Geofabrik Việt Nam ngày 16/12/2026](https://download.geofabrik.de/asia/vietnam/vietnam-261216.osm.pbf) thuộc [OpenStreetMap và cộng tác viên, ODbL 1.0](https://www.openstreetmap.org/copyright). Các tệp road-vn.json và rules/ là dữ liệu dẫn xuất theo ODbL 1.0. Không cần Python trên Vercel.

Bật 🚦 và phóng tới mức 16. Nhấn nhãn tím OSM ↱ để xem quy tắc ở nút giao, phương tiện và hướng tiếp cận gần đúng. Nhãn OSM kèm số là tốc độ tham khảo của đoạn đường. Dấu hỏi là điểm chưa rõ loại biển. Đây không phải vị trí biển đã khảo sát. Điểm có tọa độ chưa đủ thông tin sẽ không tự chặn tuyến.

Trước khi xếp hạng, ứng dụng tải dữ liệu theo ô địa lý của các tuyến và lọc ứng viên khớp hướng đi, phương tiện, đoạn đường cấm hoặc quan hệ hạn chế rẽ qua một nút. Bao gồm tuyến ghé trạm và tìm lại đường. Khi tất cả ứng viên bị loại, ứng dụng báo lỗi. Khi không tải được dữ liệu, bộ định tuyến gốc vẫn hoạt động và phần tóm tắt chính báo thiếu dữ liệu đối chiếu.

Có thể bỏ sót đường cấm khi hình học tuyến khác OSM, mất đỉnh, rẽ qua nhiều đoạn, đường rất ngắn, biển theo giờ, giới hạn tải trọng, loại xe đặc biệt hoặc ngoại lệ. Có thể khớp nhầm đường chồng tầng. Các lệnh bắt buộc rẽ dùng hướng đoạn ra để phát hiện sai lệch rõ rệt. Kết quả không bảo đảm hợp lệ ngoài thực địa. Không suy ra lệnh cấm đi từ biển cấm dừng, cấm đỗ hay cấm còi.

Workflow .github/workflows/roads.yml chạy lúc 03 giờ 30 Việt Nam trên nhánh mặc định nếu GitHub Actions được bật và được phép ghi. Tải OSM một lần, chạy scripts/restrictions.py và scripts/roads.py, kiểm thử và build trước khi ghi thay đổi. Chạy thủ công mặc định chỉ thử. Các tệp hiện hành được thay thế, lịch sử Git vẫn tăng. Ngày ghi trên tệp khi tự động cập nhật là ngày xử lý UTC khi nội dung đổi. Triển khai bằng npm run build, đầu ra dist.

## Tra cứu biển báo

Nhấn ⛔ trên bản đồ để tra cứu bằng mã hoặc tên không dấu, lọc nhóm và xem hình lớn. Để ghim, nhấn giữ hoặc nhấp chuột phải tại vị trí đã xác minh rồi chọn “Tra cứu và ghim biển báo”. Biển cá nhân lưu trên trình duyệt. Với P.127, chọn trị số thực tế. Các con số trên hình mẫu không phải dữ liệu của tuyến.

Danh mục trong js/sign-data.js có 392 mục gồm 64 biển cấm và hết cấm, 83 cảnh báo, 72 hiệu lệnh, 93 chỉ dẫn thông thường, 48 chỉ dẫn trên cao tốc, 32 biển phụ. Đây là cách đếm của ứng dụng. Tách hậu tố có mẫu riêng, kể cả DP.127a–c, R.415a–b, I.428a–c, IE.453c và bổ sung I.437 theo phụ lục. Không tính riêng từng trị số, tên địa phương, tổ hợp biến đổi hoặc cách viết khác của cùng mã. Dùng R.412i–p cho nhóm kết thúc làn, nhận cả R.413i–p khi nhập. Các hình ghép được hiển thị theo vùng tương ứng với từng mã.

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

## Đồng hồ và HUD web V9.16

Cho phép vị trí trên HTTPS. Khi bản đồ mở và tab đang hiển thị, ứng dụng theo dõi GPS. Khi bắt đầu điều hướng, đồng hồ chuyển sang dùng dữ liệu của bộ dẫn đường. Khi dừng, ứng dụng quay lại chế độ theo dõi tự do. Dấu – cho biết thiếu số đo, dấu ? là chưa xác định giới hạn. OSM chỉ để tham khảo. Tự đặt là ngưỡng cá nhân. Hãy kiểm tra biển tại đường, đặc biệt ở đường song song, nút giao và đoạn có biển phụ.

Chạm HUD để xem thông số lớn và hướng rẽ, Lật gương để đảo theo chiều dọc. Chế độ này chạy trên màn hình web, chưa truyền thông tin đến xe. Lớp đường nhỏ chỉ thay đổi ở bản đồ vector tương thích. Ảnh vệ tinh giữ nguyên.

Chạy npm ci, npm test và npm run build. Thư mục xuất bản là dist.

## Kiểm tra độ phủ biển báo V9.16

GitHub Actions chạy scripts/sign-audit.mjs sau khi nhập dữ liệu. Tệp rules/sign-audit.json thống kê các bản ghi có thẻ traffic_sign, các mã khớp và các giá trị chưa xác định. Số trong danh mục chỉ tính thẻ biển khớp mã, không bao gồm quy định dừng đỗ, dữ liệu tốc độ theo đoạn, hạn chế rẽ, ghim cá nhân hay đặc điểm mặt đường. Một bản ghi có thể chứa nhiều mã. Chưa khớp không có nghĩa là ngoài đường không có biển.

## Định tuyến xe máy V9.16

Khi lỗi kết nối hoặc máy chủ tạm thời, ứng dụng thử lại một lần với một tuyến. Khi máy chủ giới hạn lượt gọi, ứng dụng dừng thử. Chặng dài có thể dùng tuyến tham chiếu ô tô để chọn điểm chia, nhưng hình học dẫn đường chỉ lấy từ motor_scooter. Các đoạn nối cách nhau quá 4 m bị loại. Khi gặp hạn chế OSM, ứng dụng thử tránh điểm bị chặn và kiểm tra lại kết quả. Tối đa 4 điểm tránh mỗi chặng và 6 lần tính lại trên một hành trình chia chặng. Dữ liệu thiếu, mất mạng hoặc dịch vụ gián đoạn có thể khiến việc kiểm tra hoặc tìm đường không hoàn tất.

Kiểm tra bằng npm test và npm run build. Triển khai cả api và mã web cùng phiên bản.

## Theo dõi GPS V9.16

Chạy node tests/tracking.mjs để kiểm tra tiến độ khi thiếu Turf, chuyển hướng ở góc đường, camera Đà Nẵng khi tệp quốc gia lỗi, dữ liệu đèn đến muộn và trạng thái sau khi đi qua. GPS trong bài thử là mô phỏng. Dữ liệu biển tốc độ tại điểm và giới hạn tham khảo trên đoạn đường là hai nguồn khác nhau. Tệp nào tải lỗi sẽ được thử lại khi gọi lại sau 15 giây hoặc nhấn tải lại. Tín hiệu ngược hướng và sai số lớn có thể khiến cảnh báo bị ẩn.
