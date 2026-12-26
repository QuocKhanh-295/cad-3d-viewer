# cad-3d-viewer

Interactive 3D exploded view web app for engineering projects.

Mở mô hình `.glb`/`.gltf`, phân rã cụm lắp, cắt mặt cắt, gắn chú thích cho từng chi tiết, rồi xuất **một file HTML duy nhất** để nộp bài. Người nhận chỉ cần trình duyệt: không cần mạng, không cần phần mềm CAD.

HTML, CSS và ES Modules thuần. Không có bước build, không cần Node.

## Chạy thử

1. Mở thư mục này bằng VS Code, cài extension **Live Server** (Ritwick Dey).
2. Bấm chuột phải vào `index.html`, chọn **Open with Live Server**.

Trang soạn thảo cần mạng để tải Three.js và font từ jsDelivr. Bấm đúp vào `index.html` sẽ không chạy, vì trình duyệt chặn ES Modules trên `file://`.

Hãy lưu file xuất ra **ngoài** thư mục dự án. Live Server tự tải lại trang mỗi khi có file mới trong thư mục, và phần đang sửa sẽ mất nếu chưa lưu `.json`.

**Đưa lên GitHub Pages:** Settings → Pages → Deploy from a branch → `main`, thư mục `/ (root)`.

## Kiểm tra từng tính năng

| # | Thao tác | Kết quả đúng |
|---|---|---|
| 1 | Mở trang | Bơm ly tâm mẫu 12 chi tiết ở góc nhìn trục đo, có nhãn tên |
| 2 | Kéo thả một file `.glb` vào trang, hoặc bấm **Mở file** | Mô hình tự căn giữa và đưa về cùng kích thước. File hỏng thì có thông báo, mô hình cũ vẫn còn |
| 3 | Bấm **Trục đo / Trước / Trên / Phải**, **Song song**, **Toàn cảnh** | Camera bay tới góc nhìn, đổi phép chiếu, quay về toàn cụm |
| 4 | Bấm **Phân rã**, kéo thanh trượt 0–100% | Chi tiết tách theo trục lắp, có đường dóng nét đứt |
| 5 | Bấm một chi tiết hoặc nhãn của nó | Chi tiết sáng lên, phần còn lại mờ đi, camera bay tới, hiện thẻ thông tin |
| 6 | **Chỉnh sửa** → bấm chi tiết → tab **Chú thích** | Sửa tên, vật liệu, thông số, chức năng. Tiêu đề và mô tả sửa ngay ở góc dưới trái |
| 7 | **Chỉnh sửa** → tab **Hướng phân rã** | Kéo mũi tên X/Y/Z trên mô hình hoặc chỉnh thanh trượt. Có thể chọn thuật toán khác cho cả cụm |
| 8 | **Mặt cắt** → chọn X/Y/Z, kéo thanh vị trí | Cụm bị cắt, mặt cắt có gạch chéo. Nút mũi tên đổi phía được giữ lại |
| 9 | **Lưu và xuất** → **Lưu .json**, rồi mở lại file đó | Tiêu đề, chú thích và hướng phân rã trở lại như cũ |
| 10 | **Lưu và xuất** → **Xuất .html**, tắt mạng, bấm đúp file vừa tải | Bản chỉ xem chạy đầy đủ các mục 3, 4, 5, 8 |

Phím tắt: `E` phân rã, `L` nhãn, `C` mặt cắt, `←` `→` chi tiết kế bên, `Esc` bỏ chọn.

## Chuẩn bị mô hình

- **Một node có mesh trong glTF là một chi tiết.** Nếu cả cụm bị gộp thành một mesh thì không phân rã được: hãy xuất dạng assembly, đừng gộp.
- Đặt tên chi tiết trong phần mềm CAD hoặc Blender. Mesh không tên sẽ thành "Chi tiết 1", "Chi tiết 2"…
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
  scene/                viewer (vòng vẽ), cameraRig, assembly (chi tiết + chuẩn hoá), partAppearance
  features/             explode + explodeStrategies + explodeEditor, annotations, clipping, selection
  exporters/            exporterRegistry, projectFile (.json), htmlExporter + moduleInliner (.html)
  ui/                   panels/ (dùng chung) và editor/ (chỉ trang soạn thảo)
  app/                  viewerApp (lõi chỉ xem), editorApp (bọc thêm phần soạn thảo), standalone* (điểm vào của file xuất)
```

```
file .glb/.gltf ─► adapter ─► LoadedModel ─► Assembly ─► Viewer (vẽ khi có thay đổi)
                                  │              ▲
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
| `.STEP`, `.IGES` (OpenCascade WASM) | `registerAdapter()`, trả về cùng cấu trúc `LoadedModel` |
| Phân rã theo quan hệ lắp ghép | `registerExplodeStrategy()`, hàm thuần nhận danh sách hộp bao và trả về offset |
| Xuất hình chiếu, mặt cắt 2D, PDF | `registerExporter()`, hộp thoại **Lưu và xuất** tự có thêm lựa chọn |
| Cloud, watermark, khoá link | Dùng `ViewerApp` làm lõi mở, viết lớp bọc riêng như `EditorApp` |

## Giới hạn hiện tại

- Chưa đọc GLB nén Draco và texture KTX2. App báo rõ khi gặp hai loại này.
- Animation trong glTF không được phát; mô hình có xương hiển thị ở tư thế gốc.
- Phân rã tự động tính theo hộp bao, chưa hiểu quan hệ lắp ghép, nên cụm phức tạp thường phải chỉnh tay vài chi tiết.
- Mặt cắt chỉ được tô gạch chéo đúng khi mesh kín.
- File xuất nặng khoảng 1,6 MB cộng 4/3 dung lượng GLB. App cảnh báo khi vượt 25 MB và 100 MB.
- File xuất cần trình duyệt có import map (Chrome/Edge 96, Firefox 108, Safari 16.4 trở lên). Trình duyệt cũ hơn sẽ thấy thông báo yêu cầu cập nhật.
