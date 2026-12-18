# Topic MQTT

Tiền tố `irrigation` (`MQTT_BASE` trong firmware, `TOPICS` trong `dashboard/js/config.js`). QoS 0.

| Topic | Hướng | Retain | Nội dung |
|---|---|---|---|
| `irrigation/status` | thiết bị → dashboard | có | `online` khi kết nối; `offline` do broker phát (Last Will) khi mất kết nối |
| `irrigation/readings` | thiết bị → dashboard | có | JSON số liệu, gửi mỗi `MQTT_PUB_EVERY` tick (mặc định 20 tick = 5 s mô phỏng) |
| `irrigation/events` | thiết bị → dashboard | không | JSON sự kiện dạng văn bản |
| `irrigation/cmd` | dashboard → thiết bị | không | JSON lệnh điều khiển |

## `irrigation/readings`

```json
{"run":3,"t":125.0,"state":"RUNNING","zone":0,
 "soil":[35.2,58.0,61.4],"soil4":50.0,"water":72.0,"light":55.0,
 "temp":28.5,"band":"normal","night":0,"harsh":0,"defer":[0,0,0],"thr":[40.0,60.0],
 "pump":1,"valves":[1,0,0],"mode":"auto"}
```

| Trường | Ý nghĩa |
|---|---|
| `run` | số thứ tự lần chạy (khóa chính bảng `runs` trong SQLite) |
| `t` | giây mô phỏng của Proteus, không phải giờ thật |
| `state`, `zone` | trạng thái máy trạng thái (IDLE/OPENING/RUNNING/CLOSING) và vùng đang tưới (`null` nếu không có) |
| `soil` | độ ẩm 3 vùng, thang 0–100; `null` nếu cảm biến lỗi |
| `soil4` | kênh RV4, không tham gia điều khiển |
| `water`, `light`, `temp` | mực nước (0–100), ánh sáng (0–100), nhiệt độ (°C, `null` nếu chưa nối LM35) |
| `band` | dải nhiệt: `normal`, `hot`, `cool` |
| `night`, `harsh` | 1 nếu đang ban đêm / nắng gắt |
| `defer` | vùng nào đang bị hoãn tưới vì nắng gắt |
| `thr` | ngưỡng [bắt đầu, dừng] đang áp dụng (đã hiệu chỉnh theo nhiệt độ) |
| `pump`, `valves` | trạng thái relay bơm và 3 van |
| `mode` | `auto` hoặc `manual` |
| `zcfg` | cấu hình riêng từng vùng theo loại cây: `[[bắt đầu, dừng, phút] hoặc null] × 3` (`null` = dùng ngưỡng chung). Dashboard so với bảng loại cây để biết thiết bị đã áp dụng đúng chưa |
| `zthr` | ngưỡng hiệu lực từng vùng `[[bắt đầu, dừng] × 3]`, đã cộng độ dời theo nhiệt độ. Vùng không có `zcfg` thì bằng `thr` |

## `irrigation/events`

```json
{"run":3,"t":125.00,"text":"STATE OPENING -> RUNNING zone=0 t=125.0"}
```

`text` là chuỗi do firmware sinh ra, dashboard phân tích trong `dashboard/js/state/parser.js`
(`STATE`, `WATER`, `TEMP`, `NIGHT`, `HARSH`, `DEFER`, `MODE`, `MANUAL`, `STOP`, `THR`, `CMD rejected`).
Nếu thêm loại sự kiện mới ở firmware, cần thêm mẫu tương ứng trong `parser.js`.

## `irrigation/cmd`

| Lệnh | JSON |
|---|---|
| Đổi chế độ | `{"cmd":"mode","value":"auto"}` hoặc `{"cmd":"mode","value":"manual"}` |
| Mở/đóng van (chỉ ở chế độ thủ công) | `{"cmd":"zone","z":0,"on":1}` (z = 0, 1, 2) |
| Bật/tắt bơm (chỉ ở chế độ thủ công) | `{"cmd":"pump","on":1}` hoặc `{"cmd":"pump","on":0}` |
| Đổi ngưỡng | `{"cmd":"thr","start":40,"stop":60}` |
| Dừng khẩn cấp | `{"cmd":"stop"}` |
| Cấu hình theo loại cây cho một vùng | `{"cmd":"zcfg","z":0,"start":35,"stop":50,"run":5}` (`run` = thời gian tưới tối đa, phút) |
| Bỏ cấu hình loại cây của vùng | `{"cmd":"zcfg","z":0,"default":1}` (vùng quay về ngưỡng chung `thr`) |

Thiết bị phản hồi bằng một bản tin trên `irrigation/events`; lệnh sai bị từ chối với `CMD rejected: ...`.

### Loại cây: ngưỡng và thời gian tưới riêng từng vùng

Bảng loại cây (tên, bắt đầu %, dừng %, thời gian tưới phút) và loại cây của từng vùng được lưu trên máy chủ dashboard
(`data/plants.json`, API `GET/POST /api/plants`, cần đăng nhập). Thiết bị **không** lưu tên cây, chỉ nhận số qua `zcfg`
và lưu trong RAM, nên khởi động lại là mất. Dashboard so `readings.zcfg` với bảng và tự gửi lại `zcfg` khi lệch
(chỉ gửi lại sau khi có bản tin readings mới hơn, tối đa 4 lần cho mỗi lần đổi).

| Quy tắc | Chi tiết |
|---|---|
| Vùng có `zcfg` | bắt đầu tưới khi đất `< start`, dừng khi đất `≥ stop`, giữa hai mức giữ nguyên trạng thái |
| Vùng không có `zcfg` | dùng ngưỡng chung `thr` (mặc định 40/60, đổi bằng lệnh `thr`) |
| Thời gian tưới `run` | thời gian tưới liên tục của **riêng vùng đó**, tính từ lúc van vùng vào `RUNNING`, **chỉ ở chế độ Tự động**. Hết giờ: van vùng đóng (bơm chỉ tắt khi không còn vùng nào đang tưới), lý do `run_time`, vùng nghỉ `cooldown_s` rồi mới tưới lại. Các vùng khác không bị ảnh hưởng |
| Giới hạn bơm | **Không còn** cắt chung theo bơm (`pump_max_run_s = 0`). Mỗi vùng tự đếm giờ, nên bơm có thể chạy liên tục lâu hơn thời gian của từng vùng. `run` nhận 0,5 đến 120 phút (`zone_run_cap_s`, chỉ là trần chống nhập nhầm). Vùng chưa chọn loại cây vẫn dùng `max_run_s` = 300 s mặc định |
| Độ dời theo nhiệt độ | vẫn cộng ±`temp_shift` vào ngưỡng của vùng khi nóng/mát; `zthr` cho biết giá trị hiệu lực |
| Lệnh bị từ chối | `CMD rejected: nguong khong hop le` (cần `0 ≤ start < stop ≤ 100`, cách nhau ≥ 10), `CMD rejected: thoi gian tuoi 0.5-120 phut`, `CMD rejected: vung khong hop le` |

Sự kiện mới: `ZCFG zone=N start stop run`, `ZCFG zone=N default`, lý do kết thúc tưới `run_time`
(đã thêm mẫu tương ứng trong `parser.js`).

### Quy trình thủ công: van và bơm

Ở chế độ thủ công, van và bơm do người dùng điều khiển riêng, firmware ép đúng thứ tự (dashboard cũng chặn trước và báo lỗi):

1. Mở van (`zone on`) → 2. Bật bơm (`pump on`) → 3. Tắt bơm (`pump off`) → 4. Đóng van (`zone off`).

| Lệnh bị từ chối | Lý do |
|---|---|
| `pump on` khi chưa có van mở | `CMD rejected: chua mo van` (bơm chạy khô) |
| `zone off` cho van cuối cùng khi bơm còn bật | `CMD rejected: tat bom truoc khi dong van` |
| `pump on` / `zone on` khi nước bể thấp | `CMD rejected: water_low` |
| `pump on` khi bơm đang nghỉ sau `max_run` | `CMD rejected: bom dang nghi N s` |
| `pump` / `zone` ở chế độ tự động | `CMD rejected: can che do thu cong` |

Tự bảo vệ (không cần lệnh): nước thấp hoặc cảm biến lỗi thì bơm tắt trước, van đóng sau `valve_lag_s`. Ở chế độ thủ công, mỗi vùng vẫn có giới hạn mặc định `max_run_s` (300 s) như bản cũ.
Dừng khẩn cấp (`stop`) tắt bơm và mọi van cùng lúc rồi chuyển sang thủ công.

Sự kiện mới: `MANUAL pump on|off` (người dùng), `MANUAL pump off auto` (bơm tự tắt),
`STATE RUNNING -> OPENING zone=N ... pump_off` (bơm tắt, van còn mở), lý do đóng van `manual_off`.
