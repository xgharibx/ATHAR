import Capacitor
import ContactsUI
import UIKit
import Vision

/**
 * What came to «اسأل أثر» from outside its page, until the page takes it
 * (src/athar2/outside.ts): a text or a picture from the share sheet (AtharShare),
 * a question said to Siri, or only the wish to ask. The newest replaces what was
 * not taken.
 * It lies in the App Group, where the share sheet's part can write it.
 */
enum AskInbox {
    static let arrived = Notification.Name("AtharAskArrived")
    private static let key = "athar_ask_inbox_v1"
    private static let most = 6000
    /// A text that waited longer than this is no longer what the person has in mind.
    private static let fresh: TimeInterval = 6 * 3600

    private static var shared: UserDefaults? { UserDefaults(suiteName: AppDelegate.widgetAppGroup) }
    /// The picture lies beside, in a file: the share sheet's part writes it, and it is gone once it is taken.
    private static var pictureFile: URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: AppDelegate.widgetAppGroup)?.appendingPathComponent("athar-ask-picture.jpg")
    }

    static func put(kind: String, text: String = "") {
        let said = text.trimmingCharacters(in: .whitespacesAndNewlines)
        shared?.set(["kind": kind, "text": String(said.prefix(most)), "cut": said.count > most, "at": Date().timeIntervalSince1970] as [String: Any], forKey: key)
        NotificationCenter.default.post(name: arrived, object: nil)
    }

    /// Whether a text or a picture from another app waits, so that Athar opens on it.
    static var hasShared: Bool {
        guard let item = shared?.dictionary(forKey: key), let at = item["at"] as? Double else { return false }
        return ["share", "picture"].contains(item["kind"] as? String ?? "") && Date().timeIntervalSince1970 - at < fresh
    }

    /// Hands it over once.
    static func take() -> [String: Any] {
        guard let item = shared?.dictionary(forKey: key) else { return [:] }
        shared?.removeObject(forKey: key)
        var picture: Data?
        if let file = pictureFile {
            picture = try? Data(contentsOf: file)
            try? FileManager.default.removeItem(at: file)
        }
        guard let kind = item["kind"] as? String, let at = item["at"] as? Double, Date().timeIntervalSince1970 - at < fresh else { return [:] }
        var found: [String: Any] = ["kind": kind, "text": item["text"] as? String ?? "", "cut": item["cut"] as? Bool ?? false]
        if kind == "picture", let picture { found["picture"] = picture.base64EncodedString() }
        return found
    }
}

/**
 * The words in a picture, read by the iPhone itself: nothing leaves it. Arabic
 * came to Apple's reader with iOS 18; an older iPhone says that it can't, and
 * the page then offers the server instead.
 */
enum PictureText {
    static let arabic: String? = {
        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        return (try? request.supportedRecognitionLanguages())?.first { $0 == "ar" || $0.hasPrefix("ar-") }
    }()

    static func read(_ picture: Data, done: @escaping ([String: Any]?) -> Void) {
        guard let language = arabic else { return done(nil) }
        DispatchQueue.global(qos: .userInitiated).async {
            let request = VNRecognizeTextRequest()
            request.recognitionLevel = .accurate
            request.recognitionLanguages = [language, "en-US"]
            // A mistake in the message is what the person is looking for: nothing is put right.
            request.usesLanguageCorrection = false
            do { try VNImageRequestHandler(data: picture).perform([request]) } catch { return done(nil) }
            let lines = (request.results ?? []).compactMap { $0.topCandidates(1).first }
            done(["text": lines.map(\.string).joined(separator: "\n"), "unsure": lines.contains { $0.confidence < 0.5 }])
        }
    }
}

/**
 * The doors of «اسأل أثر» on the iPhone (src/athar2/outside.ts).
 *
 *   ready() → nothing to set here: Siri and the share sheet know their part from the build
 *   take() → { kind?: "ask" | "say" | "share" | "picture", text?, cut?, picture? }, once; event "arrived"
 *   paste() → { text? }: what the person last copied; the system asks them first
 *   reads() → { arabic }, readPicture({ data }) → { text, unsure }: a picture read on the phone itself
 *   callSomeone() → the phone's own list of people; the number chosen is called
 */
@objc(AskDoorsPlugin)
public class AskDoorsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AskDoorsPlugin"
    public let jsName = "AskDoors"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "ready", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "take", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "keyboard", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "paste", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "reads", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readPicture", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "callSomeone", returnType: CAPPluginReturnPromise),
    ]

    override public func load() {
        NotificationCenter.default.addObserver(forName: AskInbox.arrived, object: nil, queue: .main) { [weak self] _ in
            self?.notifyListeners("arrived", data: [:])
        }
    }

    @objc func ready(_ call: CAPPluginCall) {
        call.resolve()
    }

    @objc func take(_ call: CAPPluginCall) {
        call.resolve(AskInbox.take())
    }

    /// The page has put the cursor in its box: Capacitor lets the keyboard follow it without a touch.
    @objc func keyboard(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.bridge?.webView?.becomeFirstResponder()
            call.resolve()
        }
    }

    @objc func paste(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let copied = UIPasteboard.general.hasStrings ? UIPasteboard.general.string : nil
            call.resolve(copied.map { ["text": String($0.prefix(12000))] } ?? [:])
        }
    }

    @objc func reads(_ call: CAPPluginCall) {
        call.resolve(["arabic": PictureText.arabic != nil])
    }

    @objc func readPicture(_ call: CAPPluginCall) {
        guard let picture = call.getString("data").flatMap({ Data(base64Encoded: $0) }) else { return call.reject("no picture") }
        PictureText.read(picture) { found in
            if let found { call.resolve(found) } else { call.reject("this iPhone could not read it") }
        }
    }

    @objc func callSomeone(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let people = CNContactPickerViewController()
            people.displayedPropertyKeys = [CNContactPhoneNumbersKey]
            people.predicateForEnablingContact = NSPredicate(format: "phoneNumbers.@count > 0")
            people.delegate = self
            self.bridge?.viewController?.present(people, animated: true)
            call.resolve()
        }
    }
}

/// The list is the system's: Athar learns only the number that was chosen, and keeps nothing.
extension AskDoorsPlugin: CNContactPickerDelegate {
    public func contactPicker(_ picker: CNContactPickerViewController, didSelect contactProperty: CNContactProperty) {
        guard let number = (contactProperty.value as? CNPhoneNumber)?.stringValue else { return }
        let digits = number.unicodeScalars.filter { ("0"..."9").contains($0) || $0 == "+" }
        guard !digits.isEmpty, let url = URL(string: "tel:" + String(String.UnicodeScalarView(digits))) else { return }
        UIApplication.shared.open(url)
    }
}
