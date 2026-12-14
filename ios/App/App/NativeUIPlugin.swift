import Capacitor
import UIKit
import WebKit

/**
 * The iPhone's own controls where the app used web ones:
 *
 *   setBackSwipe({ enabled })            edge swipe to go back (follows the
 *                                        layout direction: from the right in Arabic)
 *   copyText({ text })                   the system pasteboard
 *   pickDate({ value?, min?, max? })     the system calendar  → { value: "yyyy-MM-dd" }
 *   pickTime({ value? })                 the system time wheel → { value: "HH:mm" }
 *   confirm({ title, message?, confirmLabel?, cancelLabel?, danger? })
 *                                        the system alert → { ok }
 *   prompt({ title, value?, placeholder?, confirmLabel? })
 *                                        the system alert with a text field
 *                                        → { value } or { cancelled }
 *   actionSheet({ title?, actions: [{ label, destructive? }] })
 *                                        the system action sheet → { index } (-1: none)
 *   setPullToRefresh({ enabled })        the system refresh spinner; fires "pullToRefresh"
 *   endPullToRefresh()
 *   setCanvasColor({ color })            the colour behind the page ("#rrggbb")
 *   vaultWrite({ key, value }) / vaultRemove({ key }) / vaultClear()
 *                                        a copy of the app's saved data in Application
 *                                        Support, which iOS does not clear the way it
 *                                        may clear a web view's storage
 *
 * A picker the person closes without choosing rejects with "cancelled".
 */
@objc(NativeUIPlugin)
public class NativeUIPlugin: CAPPlugin, CAPBridgedPlugin, UIAdaptivePresentationControllerDelegate {
    public let identifier = "NativeUIPlugin"
    public let jsName = "NativeUI"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setBackSwipe", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "copyText", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pickDate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pickTime", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setPullToRefresh", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "endPullToRefresh", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "vaultWrite", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "vaultRemove", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "vaultClear", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setCanvasColor", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "confirm", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "prompt", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "actionSheet", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pickOne", returnType: CAPPluginReturnPromise),
    ]

    /// A choice of actions (a track's ⋯): the iPhone's own action sheet, with
    /// «إلغاء» at the bottom and a destructive action in red.
    @objc func actionSheet(_ call: CAPPluginCall) {
        let title = call.getString("title")
        let actions = call.getArray("actions", JSObject.self) ?? []
        DispatchQueue.main.async {
            guard let host = self.bridge?.viewController else {
                call.reject("unavailable")
                return
            }
            let sheet = UIAlertController(title: title?.isEmpty == false ? title : nil, message: nil, preferredStyle: .actionSheet)
            for (index, action) in actions.enumerated() {
                let label = action["label"] as? String ?? ""
                let destructive = action["destructive"] as? Bool ?? false
                sheet.addAction(UIAlertAction(title: label, style: destructive ? .destructive : .default) { _ in
                    call.resolve(["index": index])
                })
            }
            sheet.addAction(UIAlertAction(title: "إلغاء", style: .cancel) { _ in call.resolve(["index": -1]) })
            // On an iPad an action sheet is a popover and needs a place to point at.
            if let popover = sheet.popoverPresentationController {
                popover.sourceView = host.view
                popover.sourceRect = CGRect(x: host.view.bounds.midX, y: host.view.bounds.maxY - 80, width: 0, height: 0)
                popover.permittedArrowDirections = []
            }
            (host.presentedViewController ?? host).present(sheet, animated: true)
        }
    }

    /// A drop-down list as the iPhone's own: a list in a sheet, the current
    /// choice ticked, as Settings shows its choices. Resolves { index }, -1
    /// when closed without a choice.
    @objc func pickOne(_ call: CAPPluginCall) {
        let title = call.getString("title") ?? ""
        let options = (call.getArray("options", String.self) ?? [])
        let selected = call.getInt("selected") ?? -1
        DispatchQueue.main.async {
            guard let host = self.bridge?.viewController else {
                call.reject("unavailable")
                return
            }
            let list = PickOneList(title: title, options: options, selected: selected) { index in
                call.resolve(["index": index])
            }
            let nav = UINavigationController(rootViewController: list)
            nav.view.semanticContentAttribute = .forceRightToLeft
            nav.navigationBar.semanticContentAttribute = .forceRightToLeft
            if let sheet = nav.sheetPresentationController {
                sheet.detents = options.count > 8 ? [.medium(), .large()] : [.medium()]
                sheet.prefersGrabberVisible = true
            }
            nav.presentationController?.delegate = list
            (host.presentedViewController ?? host).present(nav, animated: true)
        }
    }

    // MARK: Questions

    /// The iPhone's own alert, in the phone's look. The page asks through
    /// askConfirm and askText (src/lib/appDialogs.ts); a browser keeps the
    /// app's own sheet.
    @objc func confirm(_ call: CAPPluginCall) {
        let title = call.getString("title") ?? ""
        let message = call.getString("message")
        let ok = call.getString("confirmLabel") ?? "تم"
        let cancel = call.getString("cancelLabel") ?? "إلغاء"
        let danger = call.getBool("danger") ?? false
        DispatchQueue.main.async {
            guard let host = self.bridge?.viewController else {
                call.reject("unavailable")
                return
            }
            let alert = UIAlertController(title: title, message: message?.isEmpty == false ? message : nil, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: cancel, style: .cancel) { _ in call.resolve(["ok": false]) })
            alert.addAction(UIAlertAction(title: ok, style: danger ? .destructive : .default) { _ in call.resolve(["ok": true]) })
            (host.presentedViewController ?? host).present(alert, animated: true)
        }
    }

    @objc func prompt(_ call: CAPPluginCall) {
        let title = call.getString("title") ?? ""
        let value = call.getString("value") ?? ""
        let placeholder = call.getString("placeholder")
        let ok = call.getString("confirmLabel") ?? "تم"
        DispatchQueue.main.async {
            guard let host = self.bridge?.viewController else {
                call.reject("unavailable")
                return
            }
            let alert = UIAlertController(title: title, message: nil, preferredStyle: .alert)
            alert.addTextField { field in
                field.text = value
                field.placeholder = placeholder
                field.textAlignment = .right
                field.clearButtonMode = .whileEditing
            }
            alert.addAction(UIAlertAction(title: "إلغاء", style: .cancel) { _ in call.resolve(["cancelled": true]) })
            alert.addAction(UIAlertAction(title: ok, style: .default) { _ in
                call.resolve(["value": alert.textFields?.first?.text ?? ""])
            })
            (host.presentedViewController ?? host).present(alert, animated: true)
        }
    }

    // MARK: Canvas colour

    /// The colour behind the page. It is what shows for a moment wherever the
    /// page is not drawn yet (a quick fling, a screen sliding in), so it follows
    /// the theme: that moment is then the page's own colour, not the near-black
    /// launch colour from capacitor.config.
    @objc func setCanvasColor(_ call: CAPPluginCall) {
        guard let color = InAppBrowserPlugin.color(hex: call.getString("color") ?? "") else {
            call.reject("bad colour")
            return
        }
        DispatchQueue.main.async {
            if let webView = self.bridge?.webView {
                webView.backgroundColor = color
                webView.scrollView.backgroundColor = color
            }
            self.bridge?.viewController?.view.backgroundColor = color
            call.resolve()
        }
    }

    // MARK: Back swipe

    @objc func setBackSwipe(_ call: CAPPluginCall) {
        let enabled = call.getBool("enabled") ?? true
        DispatchQueue.main.async {
            self.bridge?.webView?.allowsBackForwardNavigationGestures = enabled
            call.resolve()
        }
    }

    // MARK: Copy

    @objc func copyText(_ call: CAPPluginCall) {
        let text = call.getString("text") ?? ""
        DispatchQueue.main.async {
            UIPasteboard.general.string = text
            // iOS shows no confirmation of its own, so the app keeps its message.
            call.resolve(["systemConfirms": false])
        }
    }

    // MARK: Date and time pickers

    private var pickerCall: CAPPluginCall?

    private static let dayFormat: DateFormatter = {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone.current
        f.dateFormat = "yyyy-MM-dd"
        return f
    }()

    private static let timeFormat: DateFormatter = {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone.current
        f.dateFormat = "HH:mm"
        return f
    }()

    @objc func pickDate(_ call: CAPPluginCall) {
        let initial = call.getString("value").flatMap { Self.dayFormat.date(from: $0) } ?? Date()
        let minimum = call.getString("min").flatMap { Self.dayFormat.date(from: $0) }
        let maximum = call.getString("max").flatMap { Self.dayFormat.date(from: $0) }
        let clearable = call.getBool("clearable") ?? false
        DispatchQueue.main.async {
            self.presentPicker(call: call, mode: .date, initial: initial, minimum: minimum, maximum: maximum, clearable: clearable) { date in
                Self.dayFormat.string(from: date)
            }
        }
    }

    @objc func pickTime(_ call: CAPPluginCall) {
        var initial = Date()
        if let value = call.getString("value"), let parsed = Self.timeFormat.date(from: value) {
            let parts = Calendar.current.dateComponents([.hour, .minute], from: parsed)
            initial = Calendar.current.date(bySettingHour: parts.hour ?? 0, minute: parts.minute ?? 0, second: 0, of: Date()) ?? Date()
        }
        DispatchQueue.main.async {
            self.presentPicker(call: call, mode: .time, initial: initial, minimum: nil, maximum: nil, clearable: false) { date in
                Self.timeFormat.string(from: date)
            }
        }
    }

    private func presentPicker(
        call: CAPPluginCall,
        mode: UIDatePicker.Mode,
        initial: Date,
        minimum: Date?,
        maximum: Date?,
        clearable: Bool,
        format: @escaping (Date) -> String
    ) {
        guard let host = bridge?.viewController, pickerCall == nil else {
            call.reject("busy")
            return
        }
        pickerCall = call

        let sheet = DatePickerSheet(mode: mode, initial: initial, minimum: minimum, maximum: maximum, clearable: clearable)
        sheet.onDone = { [weak self] date in
            self?.finishPicker(value: format(date))
        }
        sheet.onCancel = { [weak self] in
            self?.finishPicker(value: nil)
        }
        sheet.onClear = { [weak self] in
            self?.finishPicker(value: "")
        }
        // Light or dark as the phone is set, in the system's colours.
        sheet.modalPresentationStyle = .pageSheet
        if let presentation = sheet.sheetPresentationController {
            let height: CGFloat = mode == .date ? 470 : 320
            presentation.detents = [.custom { _ in height }]
            presentation.prefersGrabberVisible = true
        }
        sheet.presentationController?.delegate = self
        (host.presentedViewController ?? host).present(sheet, animated: true)
    }

    private func finishPicker(value: String?) {
        guard let call = pickerCall else { return }
        pickerCall = nil
        if let value {
            call.resolve(["value": value])
        } else {
            call.reject("cancelled")
        }
    }

    /// Swiped down without choosing.
    public func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
        finishPicker(value: nil)
    }

    // MARK: Pull to refresh

    private var refreshControl: UIRefreshControl?
    private var savedBounce: (Bool, Bool)?

    @objc func setPullToRefresh(_ call: CAPPluginCall) {
        let enabled = call.getBool("enabled") ?? false
        DispatchQueue.main.async {
            guard let scrollView = self.bridge?.webView?.scrollView else {
                call.resolve()
                return
            }
            if enabled {
                if self.refreshControl == nil {
                    let control = UIRefreshControl()
                    control.addTarget(self, action: #selector(self.didPull), for: .valueChanged)
                    self.refreshControl = control
                }
                if self.savedBounce == nil {
                    self.savedBounce = (scrollView.bounces, scrollView.alwaysBounceVertical)
                }
                // Capacitor turns bouncing off; the spinner needs it while it is in use.
                scrollView.bounces = true
                scrollView.alwaysBounceVertical = true
                scrollView.refreshControl = self.refreshControl
            } else {
                self.refreshControl?.endRefreshing()
                if scrollView.refreshControl === self.refreshControl {
                    scrollView.refreshControl = nil
                }
                if let saved = self.savedBounce {
                    scrollView.bounces = saved.0
                    scrollView.alwaysBounceVertical = saved.1
                    self.savedBounce = nil
                }
            }
            call.resolve()
        }
    }

    @objc private func didPull() {
        notifyListeners("pullToRefresh", data: [:])
    }

    @objc func endPullToRefresh(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.refreshControl?.endRefreshing()
            call.resolve()
        }
    }

    // MARK: Saved-data copy

    @objc func vaultWrite(_ call: CAPPluginCall) {
        guard let key = call.getString("key"), let value = call.getString("value") else {
            call.reject("key and value are required")
            return
        }
        DispatchQueue.global(qos: .utility).async {
            do {
                try NativeVault.write(key: key, value: value)
                call.resolve()
            } catch {
                call.reject("write failed")
            }
        }
    }

    @objc func vaultRemove(_ call: CAPPluginCall) {
        let key = call.getString("key") ?? ""
        DispatchQueue.global(qos: .utility).async {
            NativeVault.remove(key: key)
            call.resolve()
        }
    }

    @objc func vaultClear(_ call: CAPPluginCall) {
        DispatchQueue.global(qos: .utility).async {
            NativeVault.clear()
            call.resolve()
        }
    }
}

/// The copy of the web view's saved data: one file per key, written atomically.
enum NativeVault {
    private static var directory: URL? {
        guard let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first else { return nil }
        let dir = base.appendingPathComponent("athar-vault", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }

    /// Keys are turned into safe file names; the real key is stored with the value.
    private static func fileURL(for key: String) -> URL? {
        let safe = Data(key.utf8).base64EncodedString()
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "+", with: "-")
        return directory?.appendingPathComponent(safe + ".json")
    }

    static func write(key: String, value: String) throws {
        guard let url = fileURL(for: key) else { return }
        let payload = try JSONSerialization.data(withJSONObject: ["k": key, "v": value])
        try payload.write(to: url, options: .atomic)
    }

    static func remove(key: String) {
        guard let url = fileURL(for: key) else { return }
        try? FileManager.default.removeItem(at: url)
    }

    static func clear() {
        guard let dir = directory else { return }
        try? FileManager.default.removeItem(at: dir)
    }

    /// Every saved key and value, for the page to restore what the web view lost.
    static func readAll() -> [String: String] {
        guard let dir = directory,
              let files = try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil)
        else { return [:] }
        var out: [String: String] = [:]
        for file in files where file.pathExtension == "json" {
            guard let data = try? Data(contentsOf: file),
                  let obj = try? JSONSerialization.jsonObject(with: data) as? [String: String],
                  let k = obj["k"], let v = obj["v"]
            else { continue }
            out[k] = v
        }
        return out
    }

    /// A script that hands the copy to the page before any of its code runs.
    static func restoreScript() -> WKUserScript? {
        let all = readAll()
        guard !all.isEmpty,
              let data = try? JSONSerialization.data(withJSONObject: all),
              let json = String(data: data, encoding: .utf8)
        else { return nil }
        return WKUserScript(source: "window.__atharVault = \(json);", injectionTime: .atDocumentStart, forMainFrameOnly: true)
    }
}

/// A sheet holding the system date or time picker, with «إلغاء» and «تم».
final class DatePickerSheet: UIViewController {
    var onDone: ((Date) -> Void)?
    var onCancel: (() -> Void)?
    var onClear: (() -> Void)?

    private let picker = UIDatePicker()
    private let mode: UIDatePicker.Mode
    private let clearable: Bool

    init(mode: UIDatePicker.Mode, initial: Date, minimum: Date?, maximum: Date?, clearable: Bool = false) {
        self.mode = mode
        self.clearable = clearable
        super.init(nibName: nil, bundle: nil)
        picker.datePickerMode = mode
        picker.preferredDatePickerStyle = mode == .date ? .inline : .wheels
        picker.calendar = Calendar(identifier: .gregorian)
        picker.minimumDate = minimum
        picker.maximumDate = maximum
        picker.date = initial
        if mode == .time { picker.minuteInterval = 1 }
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground

        let cancel = UIButton(type: .system)
        cancel.setTitle("إلغاء", for: .normal)
        cancel.titleLabel?.font = .preferredFont(forTextStyle: .body)
        cancel.addTarget(self, action: #selector(cancelTapped), for: .touchUpInside)

        let done = UIButton(type: .system)
        done.setTitle("تم", for: .normal)
        done.titleLabel?.font = .preferredFont(forTextStyle: .headline)
        done.addTarget(self, action: #selector(doneTapped), for: .touchUpInside)

        var items: [UIView] = [cancel, UIView()]
        if clearable {
            let clear = UIButton(type: .system)
            clear.setTitle("مسح", for: .normal)
            clear.titleLabel?.font = .preferredFont(forTextStyle: .body)
            clear.addTarget(self, action: #selector(clearTapped), for: .touchUpInside)
            items.append(clear)
            items.append(UIView())
        }
        items.append(done)
        let bar = UIStackView(arrangedSubviews: items)
        bar.distribution = .equalCentering
        bar.axis = .horizontal
        bar.alignment = .center

        let stack = UIStackView(arrangedSubviews: [bar, picker])
        stack.axis = .vertical
        stack.spacing = 8
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 16),
            stack.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 16),
            stack.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -16),
        ])
    }

    @objc private func clearTapped() {
        let handler = onClear
        onClear = nil
        onCancel = nil
        onDone = nil
        dismiss(animated: true) { handler?() }
    }

    @objc private func cancelTapped() {
        let handler = onCancel
        onCancel = nil
        onClear = nil
        onDone = nil
        dismiss(animated: true) { handler?() }
    }

    @objc private func doneTapped() {
        let handler = onDone
        let value = picker.date
        onCancel = nil
        onClear = nil
        onDone = nil
        dismiss(animated: true) { handler?(value) }
    }
}

/// The list pickOne shows: one row per choice, the current one ticked.
final class PickOneList: UITableViewController, UIAdaptivePresentationControllerDelegate {
    private let options: [String]
    private let selected: Int
    private var done: ((Int) -> Void)?

    init(title: String, options: [String], selected: Int, done: @escaping (Int) -> Void) {
        self.options = options
        self.selected = selected
        self.done = done
        super.init(style: .insetGrouped)
        self.title = title
    }

    required init?(coder: NSCoder) { fatalError("not used") }

    override func viewDidLoad() {
        super.viewDidLoad()
        tableView.semanticContentAttribute = .forceRightToLeft
        tableView.register(UITableViewCell.self, forCellReuseIdentifier: "row")
        navigationItem.rightBarButtonItem = UIBarButtonItem(systemItem: .cancel, primaryAction: UIAction { [weak self] _ in
            self?.finish(-1)
        })
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        if selected >= 0 && selected < options.count {
            tableView.scrollToRow(at: IndexPath(row: selected, section: 0), at: .middle, animated: false)
        }
    }

    override func tableView(_ tableView: UITableView, numberOfRowsInSection section: Int) -> Int { options.count }

    override func tableView(_ tableView: UITableView, cellForRowAt indexPath: IndexPath) -> UITableViewCell {
        let cell = tableView.dequeueReusableCell(withIdentifier: "row", for: indexPath)
        var content = cell.defaultContentConfiguration()
        content.text = options[indexPath.row]
        content.textProperties.alignment = .natural
        cell.contentConfiguration = content
        cell.semanticContentAttribute = .forceRightToLeft
        cell.accessoryType = indexPath.row == selected ? .checkmark : .none
        return cell
    }

    override func tableView(_ tableView: UITableView, didSelectRowAt indexPath: IndexPath) {
        finish(indexPath.row)
    }

    /// Swiped down to close.
    func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
        report(-1)
    }

    private func finish(_ index: Int) {
        report(index)
        dismiss(animated: true)
    }

    private func report(_ index: Int) {
        done?(index)
        done = nil
    }
}
