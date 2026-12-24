import ImageIO
import UIKit
import UniformTypeIdentifiers

/**
 * «أثر» in the share sheet: it takes a text or a picture from another app and puts it where
 * «اسأل أثر» finds it (AskInbox in App/AskDoors.swift). A share sheet's part
 * may not open its app, so it says to open Athar, which then opens on it.
 * Nothing is sent anywhere, and nothing is asked before the person says what.
 */
final class ShareViewController: UIViewController {
    private static let group = "group.com.athar.adhkar"
    private static let key = "athar_ask_inbox_v1"
    private static let most = 6000

    private let heading = UILabel()
    private let shown = UILabel()
    private let what = UILabel()

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        view.semanticContentAttribute = .forceRightToLeft

        heading.font = .preferredFont(forTextStyle: .title2)
        shown.font = .preferredFont(forTextStyle: .body)
        shown.textColor = .secondaryLabel
        shown.numberOfLines = 6
        what.font = .preferredFont(forTextStyle: .body)
        what.numberOfLines = 0
        for label in [heading, shown, what] {
            label.textAlignment = .right
            label.adjustsFontForContentSizeCategory = true
        }

        var style = UIButton.Configuration.filled()
        style.title = "تم"
        style.buttonSize = .large
        let done = UIButton(configuration: style, primaryAction: UIAction { [weak self] _ in
            self?.extensionContext?.completeRequest(returningItems: nil)
        })

        let column = UIStackView(arrangedSubviews: [heading, shown, what, done])
        column.axis = .vertical
        column.spacing = 16
        column.semanticContentAttribute = .forceRightToLeft
        column.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(column)
        NSLayoutConstraint.activate([
            column.leadingAnchor.constraint(equalTo: view.layoutMarginsGuide.leadingAnchor),
            column.trailingAnchor.constraint(equalTo: view.layoutMarginsGuide.trailingAnchor),
            column.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 28),
        ])

        Task { await receive() }
    }

    private func receive() async {
        let said = await text().trimmingCharacters(in: .whitespacesAndNewlines)
        if let picture = await picture(), let file = Self.pictureFile, (try? picture.write(to: file, options: [.atomic, .completeFileProtection])) != nil {
            keep("picture", said)
            heading.text = "وصلت الصورة إلى أثر"
            what.text = "افتح أثر، ثم اختر الجزء الذي فيه الكلام. لم تُرسل إلى أي مكان."
            return
        }
        guard !said.isEmpty else {
            heading.text = "لم يصل نص"
            what.text = "يستقبل أثر نصًّا أو صورة. انسخ الكلام نفسه، ثم شاركه."
            return
        }
        keep("share", said)
        heading.text = "وصل النص إلى أثر"
        shown.text = said
        what.text = "افتح أثر، ثم اختر ما تسأل عنه. لم يُرسل شيء إلى أي مكان."
    }

    private func keep(_ kind: String, _ said: String) {
        UserDefaults(suiteName: Self.group)?.set(
            ["kind": kind, "text": String(said.prefix(Self.most)), "cut": said.count > Self.most, "at": Date().timeIntervalSince1970] as [String: Any],
            forKey: Self.key
        )
    }

    private static var pictureFile: URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)?.appendingPathComponent("athar-ask-picture.jpg")
    }

    /// The first picture among what was shared, made small. This part of the app has little memory, so the picture is never opened whole; drawn anew, it no longer says where it was taken.
    private func picture() async -> Data? {
        for item in (extensionContext?.inputItems as? [NSExtensionItem]) ?? [] {
            for one in item.attachments ?? [] where one.hasItemConformingToTypeIdentifier(UTType.image.identifier) {
                let loaded = try? await one.loadItem(forTypeIdentifier: UTType.image.identifier)
                if let url = loaded as? URL, let small = Self.small(CGImageSourceCreateWithURL(url as CFURL, nil)) { return small }
                let data = loaded as? Data ?? (loaded as? UIImage)?.jpegData(compressionQuality: 0.9)
                if let data, let small = Self.small(CGImageSourceCreateWithData(data as CFData, nil)) { return small }
            }
        }
        return nil
    }

    private static func small(_ source: CGImageSource?) -> Data? {
        let how: [CFString: Any] = [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: 1600]
        guard let source, let image = CGImageSourceCreateThumbnailAtIndex(source, 0, how as CFDictionary) else { return nil }
        return UIImage(cgImage: image).jpegData(compressionQuality: 0.86)
    }

    /// The first text among what was shared.
    private func text() async -> String {
        for item in (extensionContext?.inputItems as? [NSExtensionItem]) ?? [] {
            for one in item.attachments ?? [] where one.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) {
                let loaded = try? await one.loadItem(forTypeIdentifier: UTType.plainText.identifier)
                if let text = loaded as? String { return text }
                if let data = loaded as? Data, let text = String(data: data, encoding: .utf8) { return text }
            }
            if let text = item.attributedContentText?.string, !text.isEmpty { return text }
        }
        return ""
    }
}
