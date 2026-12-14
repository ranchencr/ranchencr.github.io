import SwiftUI
import Capacitor
import PhotosUI
import ImageIO
import UniformTypeIdentifiers

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        AppBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

// 注册本地插件（放在这个文件里，免得改 Xcode 工程）
class AppBridgeViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(PhotoPickPlugin())
    }
}

/// 从相册选照片，保留拍摄时间和位置。
/// 网页里的 <input type=file> 在 iPhone 上会去掉 GPS；这里用系统的 PHPicker 拿原文件，
/// 自己读出 EXIF 的时间、经纬度、海拔，再转成 JPEG（最长边 2048）交给网页。
/// 不需要相册权限：PHPicker 只给用户选中的那几张。
@objc(PhotoPickPlugin)
public class PhotoPickPlugin: CAPPlugin, CAPBridgedPlugin, PHPickerViewControllerDelegate {
    public let identifier = "PhotoPickPlugin"
    public let jsName = "PhotoPick"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "pick", returnType: CAPPluginReturnPromise)
    ]
    private var call: CAPPluginCall?

    @objc func pick(_ call: CAPPluginCall) {
        self.call = call
        DispatchQueue.main.async {
            var cfg = PHPickerConfiguration()
            cfg.filter = .images
            cfg.selectionLimit = 0
            cfg.preferredAssetRepresentationMode = .current
            let vc = PHPickerViewController(configuration: cfg)
            vc.delegate = self
            self.bridge?.viewController?.present(vc, animated: true)
        }
    }

    public func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
        picker.dismiss(animated: true)
        guard let call = call else { return }
        self.call = nil
        if results.isEmpty { call.resolve(["photos": []]); return }
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("pick", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        var out = [[String: Any]](repeating: [:], count: results.count)
        let group = DispatchGroup()
        for (i, r) in results.enumerated() {
            group.enter()
            r.itemProvider.loadFileRepresentation(forTypeIdentifier: UTType.image.identifier) { url, _ in
                defer { group.leave() }
                guard let url = url, let src = CGImageSourceCreateWithURL(url as CFURL, nil) else { return }
                var item: [String: Any] = ["name": url.lastPathComponent]
                let props = CGImageSourceCopyPropertiesAtIndex(src, 0, nil) as? [CFString: Any] ?? [:]
                if let gps = props[kCGImagePropertyGPSDictionary] as? [CFString: Any],
                   var lat = gps[kCGImagePropertyGPSLatitude] as? Double,
                   var lon = gps[kCGImagePropertyGPSLongitude] as? Double {
                    if (gps[kCGImagePropertyGPSLatitudeRef] as? String) == "S" { lat = -lat }
                    if (gps[kCGImagePropertyGPSLongitudeRef] as? String) == "W" { lon = -lon }
                    item["lat"] = lat; item["lon"] = lon
                    if let alt = gps[kCGImagePropertyGPSAltitude] as? Double { item["alt"] = alt }
                }
                if let exif = props[kCGImagePropertyExifDictionary] as? [CFString: Any],
                   let d = (exif[kCGImagePropertyExifDateTimeOriginal] ?? exif[kCGImagePropertyExifDateTimeDigitized]) as? String {
                    item["date"] = d  // "2026:05:10 18:00:00"，拍摄地当地时间
                }
                let opts: [CFString: Any] = [
                    kCGImageSourceCreateThumbnailFromImageAlways: true,
                    kCGImageSourceCreateThumbnailWithTransform: true,
                    kCGImageSourceThumbnailMaxPixelSize: 2048
                ]
                guard let cg = CGImageSourceCreateThumbnailAtIndex(src, 0, opts as CFDictionary),
                      let data = UIImage(cgImage: cg).jpegData(compressionQuality: 0.88) else { return }
                let dst = dir.appendingPathComponent(UUID().uuidString + ".jpg")
                do { try data.write(to: dst) } catch { return }
                item["path"] = dst.absoluteString
                out[i] = item
            }
        }
        group.notify(queue: .main) {
            call.resolve(["photos": out.filter { $0["path"] != nil }])
        }
    }
}
