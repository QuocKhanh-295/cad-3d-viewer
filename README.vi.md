[English](README.md) | Tiếng Việt

# cad-3d-viewer

Interactive 3D exploded view web app for engineering projects.

Mở mô hình CAD (`.step`, `.iges`, `.obj`, `.glb`), phân rã cụm lắp, cắt mặt cắt, gắn chú thích cho từng chi tiết, rồi xuất **một file HTML duy nhất** để nộp bài. Người nhận chỉ cần trình duyệt: không cần mạng, không cần phần mềm CAD.

HTML, CSS và ES Modules thuần. Không có bước build, không cần Node. Giao diện dùng tiếng Anh, tên nút dưới đây ghi đúng như trên màn hình.

## Chạy thử

1. Mở thư mục này bằng VS Code, cài extension **Live Server** (Ritwick Dey).
2. Bấm chuột phải vào `index.html`, chọn **Open with Live Server**.

Trang soạn thảo cần mạng để tải Three.js và font từ jsDelivr. Bấm đúp vào `index.html` sẽ không chạy, vì trình duyệt chặn ES Modules trên `file://`.

Hãy lưu file xuất ra **ngoài** thư mục dự án. Live Server tự tải lại trang mỗi khi có file mới trong thư mục, và phần đang sửa sẽ mất nếu chưa lưu `.json`.

**Đưa lên GitHub Pages:** Settings → Pages → Deploy from a branch → `main`, thư mục `/ (root)`.

## Định dạng hỗ trợ

| Định dạng | File | Ghi chú |
|---|---|---|
| STEP | `.step`, `.stp` | Nên dùng cho cụm lắp CAD. Giữ tên và màu chi tiết |
| IGES | `.iges`, `.igs` | Dùng khi phần mềm không xuất được STEP. Các mặt rời chạm nhau được gộp thành một chi tiết |
| Wavefront OBJ | `.obj`, kèm `.mtl` và ảnh nếu có | Mỗi object hoặc group là một chi tiết. Chọn tất cả file cùng lúc |
| glTF | `.glb`, `.gltf` kèm `.bin` và ảnh | Mở nhanh nhất |
| Dự án | `.json` | File do app này lưu |

`.dwg`, `.sldprt`, `.sldasm`, `.ipt`, `.iam` là định dạng độc quyền, trình duyệt không đọc được. Hãy xuất ra trước:

- **SolidWorks:** mở cụm lắp, chọn **File → Save As → STEP**. Chọn **AP214** để giữ màu, và lưu thành một file duy nhất, không tách mỗi chi tiết một file.
- **AutoCAD 3D:** gõ lệnh `IGESEXPORT` rồi chọn các khối. `OBJ` cũng dùng được nếu phiên bản hoặc plug-in của bạn có hỗ trợ.

Bộ đọc CAD ([occt-import-js](https://github.com/kovacsv/occt-import-js), OpenCascade biên dịch sang WebAssembly, giấy phép LGPL-2.1) nặng khoảng 7,6 MB. Trang soạn thảo chỉ tải nó khi bạn mở file STEP hoặc IGES đầu tiên. Mô hình STEP, IGES, OBJ được chuyển sang GLB ngay khi mở, nên file HTML xuất ra chỉ chứa GLB dạng base64, không có WebAssembly và chạy được khi không có mạng.

Các file này không ghi trục nào hướng lên. STEP và IGES được hiểu là trục Z hướng lên, riêng file từ SolidWorks, Inventor, Creo là trục Y. OBJ là trục Y. Nếu mô hình bị nằm nghiêng, hãy xoay lại trước khi xuất.

## Kiểm tra từng tính năng

| # | Thao tác | Kết quả đúng |
|---|---|---|
| 1 | Mở trang | Bơm ly tâm mẫu 12 chi tiết ở góc nhìn trục đo, có nhãn tên |
| 2 | Kéo thả một file `.step`, `.iges`, `.obj` hoặc `.glb` vào trang, hoặc bấm **Open file** | Mô hình tự căn giữa và đưa về cùng kích thước. File hỏng thì có thông báo, mô hình cũ vẫn còn |
| 3 | Bấm **Isometric / Front / Top / Right**, **Parallel**, **Fit all** | Camera bay tới góc nhìn, đổi phép chiếu, quay về toàn cụm |
| 4 | Bấm **Explode**, kéo thanh trượt 0–100% | Chi tiết tách theo trục lắp, có đường dóng nét đứt |
| 5 | Bấm một chi tiết hoặc nhãn của nó | Chi tiết sáng lên, phần còn lại mờ đi, camera bay tới, hiện thẻ thông tin |
| 6 | **Edit** → bấm chi tiết → tab **Annotation** | Sửa tên, vật liệu, thông số, chức năng. Tiêu đề và mô tả sửa ngay ở góc dưới trái |
| 7 | **Edit** → tab **Explode direction** | Kéo mũi tên X/Y/Z trên mô hình hoặc chỉnh thanh trượt. Có thể chọn thuật toán khác cho cả cụm |
| 8 | **Section** → chọn X/Y/Z, kéo thanh vị trí | Cụm bị cắt, mặt cắt có gạch chéo. Nút mũi tên đổi phía được giữ lại |
| 9 | **Save & export** → **Save .json**, rồi mở lại file đó | Tiêu đề, chú thích và hướng phân rã trở lại như cũ |
| 10 | **Save & export** → **Export .html**, tắt mạng, bấm đúp file vừa tải | Bản chỉ xem chạy đầy đủ các mục 3, 4, 5, 8 |
| 11 | Mở trang hoặc file đã xuất trên điện thoại cầm dọc | Hiện lời nhắc xoay ngang máy. Lời nhắc tự ẩn khi xoay, hoặc bấm **Continue in portrait mode** để tắt trong phiên đó |

Phím tắt: `E` phân rã, `L` nhãn, `C` mặt cắt, `←` `→` chi tiết kế bên, `Esc` bỏ chọn.

## Chuẩn bị mô hình

- **Một khối đặc, một object OBJ hoặc một node có mesh trong glTF là một chi tiết.** Nếu cả cụm bị gộp thành một khối thì không phân rã được: hãy xuất dạng assembly, đừng gộp.
- Đặt tên chi tiết trong phần mềm CAD hoặc Blender. Mesh không tên sẽ thành "Part 1", "Part 2"…
- Khi xuất từ Blender, tắt **Compression** (Draco).
- File `.gltf` cần chọn hoặc kéo thả cùng lúc với `.bin` và ảnh đi kèm.

## Kiến trúc

```
index.html              trang soạn thảo + importmap khoá phiên bản Three.js
styles/                 viewer.css, fonts.css (nhúng vào file xuất), editor.css (chỉ trang soạn thảo)
src/
  config.js             hằng số dùng chung
  core/                 dữ liệu dự án (JSON thuần), animator, emitter, xử lý byte
  loaders/              modelLoaderAdapter (danh bạ định dạng), gltfAdapter, gltfPacker, mô hình mẫu
    editor/             occtAdapter + occtWorker (STEP, IGES), objAdapter, scenePacker (chuyển sang GLB)
  scene/                viewer (vòng vẽ), cameraRig, assembly (chi tiết + chuẩn hoá), partAppearance
  features/             explode + explodeStrategies + explodeEditor, annotations, clipping, selection
  exporters/            exporterRegistry, projectFile (.json), htmlExporter + moduleInliner (.html)
  ui/                   panels/ (dùng chung) và editor/ (chỉ trang soạn thảo)
  app/                  viewerApp (lõi chỉ xem), editorApp (bọc thêm phần soạn thảo), standalone* (điểm vào của file xuất)
```

```
file mô hình ─► adapter ─► LoadedModel ─► Assembly ─► Viewer (vẽ khi có thay đổi)
                (→ GLB)           │              ▲
                                  ▼              │ explode · clipping · annotations · selection
file .json ─────────────────► Project ◄──────────┘
                              (tiêu đề, chú thích, offset)
                                  │
                                  ├─► projectFile   ─► .json
                                  └─► htmlExporter  ─► .html = viewerApp + Three.js + font + GLB base64
```

`Project` là nguồn dữ liệu duy nhất của tiêu đề, chú thích và hướng phân rã, không chứa đối tượng Three.js. Offset lưu theo tỉ lệ: 1 bằng cạnh dài nhất của cụm.

`viewerApp` không được import mã soạn thảo, và mã nằm trong file xuất không dùng `import()` hay `import.meta`. Nhờ vậy `htmlExporter` nhúng được toàn bộ module vào một file, và Viewer có thể tách riêng khỏi Editor.

### Điểm mở rộng

| Nâng cấp | Chỗ gắn vào |
|---|---|
| Định dạng mô hình khác | `registerAdapter()` trong `editorApp`. Dựng group Three.js, đưa qua `packScene()`, trả về `loadGlb()` |
| Phân rã theo quan hệ lắp ghép | `registerExplodeStrategy()`, hàm thuần nhận danh sách hộp bao và trả về offset |
| Xuất hình chiếu, mặt cắt 2D, PDF | `registerExporter()`, hộp thoại **Save & export** tự có thêm lựa chọn |
| Cloud, watermark, khoá link | Dùng `ViewerApp` làm lõi mở, viết lớp bọc riêng như `EditorApp` |

## Giới hạn hiện tại

- File CAD lớn cần thời gian để chia lưới trong trình duyệt. Trên laptop, file STEP 0,4 MB gồm 18 chi tiết mất khoảng 1,5 giây, file 15 MB gồm 211 chi tiết mất gần 2 phút. Cụm rất lớn có thể hết bộ nhớ: hãy xuất ít chi tiết hơn hoặc dùng GLB.
- Bộ đọc CAD chỉ liệt kê chi tiết trong cụm con, không giữ cây của cụm con. Phần lớn file vẫn cho tên riêng từng chi tiết, nhưng một số file (chi tiết nhiều khối, file Pro/ENGINEER cũ) sẽ lấy tên của cụm con. Bạn có thể đổi tên trong **Edit**.
- Chưa mở được file STEP chỉ tham chiếu tới các file chi tiết bên ngoài. Hãy xuất cả cụm thành một file.
- OBJ không có cây lắp ráp, chỉ có danh sách chi tiết. Đường cong và điểm bị bỏ qua.
- Chưa đọc GLB nén Draco và texture KTX2. App báo rõ khi gặp hai loại này.
- Animation trong glTF không được phát; mô hình có xương hiển thị ở tư thế gốc.
- Phân rã tự động tính theo hộp bao, chưa hiểu quan hệ lắp ghép, nên cụm phức tạp thường phải chỉnh tay vài chi tiết.
- Mặt cắt chỉ được tô gạch chéo đúng khi mesh kín. File IGES gồm các mặt hở có thể bị thiếu gạch.
- File xuất nặng khoảng 1,8 MB cộng 4/3 dung lượng GLB. App cảnh báo khi vượt 25 MB và 100 MB.
- File xuất cần trình duyệt có import map (Chrome/Edge 96, Firefox 108, Safari 16.4 trở lên). Trình duyệt cũ hơn sẽ thấy thông báo yêu cầu cập nhật.
