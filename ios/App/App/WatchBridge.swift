//
//  WatchBridge.swift
//  The iPhone's side of the Apple Watch app (ios/App/AtharWatch).
//
//  Sends the day's prayer times (the payload the widgets read,
//  noor_widget_prayer_v2) whenever they change, and receives the tasbeeh
//  counts made on the watch. Those go into the same per-account, per-day
//  ledger the Home Screen tasbeeh widget keeps (noor_widget_tasbeeh_totals_v1),
//  which the app merges into its statistics (src/lib/tasbeehWidgetSync.ts),
//  just as the Wear OS counts do on Android.
//

import Foundation
import WatchConnectivity

final class WatchBridge: NSObject, WCSessionDelegate {
    static let shared = WatchBridge()

    private static let prayerKey = "noor_widget_prayer_v2"
    private static let sentKey = "athar_watch_prayer_sent_v1"
    private static let totalsKey = "noor_widget_tasbeeh_totals_v1"
    private static let ownerKey = "noor_widget_tasbeeh_owner_v1"

    private var shared: UserDefaults? { UserDefaults(suiteName: AppDelegate.widgetAppGroup) }

    func activate() {
        guard WCSession.isSupported() else { return }
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    // MARK: Prayer times to the watch

    /// The part of the payload that matters to the watch; the rest (such as
    /// its write time) changes on every save and would resend for nothing.
    private struct Signature: Decodable {
        struct Prayer: Decodable { let name: String; let time: String }
        let dateKey: String?
        let prayers: [Prayer]
        var text: String { (dateKey ?? "") + "|" + prayers.map { "\($0.name)=\($0.time)" }.joined(separator: ",") }
    }

    func sendPrayers() {
        guard WCSession.isSupported() else { return }
        let session = WCSession.default
        guard session.activationState == .activated, session.isPaired, session.isWatchAppInstalled,
              let json = shared?.string(forKey: Self.prayerKey),
              let data = json.data(using: .utf8),
              let signature = try? JSONDecoder().decode(Signature.self, from: data)
        else { return }
        let log = Self.prayerLog()
        guard UserDefaults.standard.string(forKey: Self.sentKey) != signature.text + log.text else { return }
        do {
            try session.updateApplicationContext([Self.prayerKey: json].merging(log.context) { $1 })
            // Wakes the watch so a complication on the face changes now, not
            // the next time the watch app opens (Apple allows 50 a day).
            if session.isComplicationEnabled, session.remainingComplicationUserInfoTransfers > 0 {
                session.transferCurrentComplicationUserInfo([Self.prayerKey: json])
            }
            UserDefaults.standard.set(signature.text + log.text, forKey: Self.sentKey)
        } catch {
            // Tried again the next time the widget data is saved.
        }
    }

    /// Which prayers are recorded, for the watch to show and to change.
    private static func prayerLog() -> (text: String, context: [String: String]) {
        if let log = PrayerLogStore.forWatch() { return ("|" + log, [PrayerLogStore.watchKey: log]) }
        return ("", [:])
    }

    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        if activationState == .activated { sendPrayers() }
    }

    /// The watch app was just installed, or the watch changed: send the times again.
    func sessionWatchStateDidChange(_ session: WCSession) {
        UserDefaults.standard.removeObject(forKey: Self.sentKey)
        sendPrayers()
    }

    func sessionDidBecomeInactive(_ session: WCSession) {}

    func sessionDidDeactivate(_ session: WCSession) {
        // Switching to another paired watch: activate again for the new one.
        session.activate()
    }

    // MARK: Tasbeeh counts from the watch

    func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any]) {
        // A prayer recorded on the watch, or taken back there; the watch is told how the day stands now.
        if let press = userInfo["prayed"] as? [String: Any],
           let day = press["day"] as? String, let prayer = press["prayer"] as? String, let done = press["done"] as? Bool {
            PrayerLogStore.set(prayer, day: day, done: done, from: "watch")
            UserDefaults.standard.removeObject(forKey: Self.sentKey)
            sendPrayers()
            return
        }
        guard let counts = userInfo["tasbeeh"] as? [String: Int], let day = userInfo["day"] as? String else { return }
        addToLedger(counts, day: day)
    }

    /// { "version": 2, "owners": { owner: { "YYYY-MM-DD": { "counts": { phrase: n }, "total": n } } } }
    private func addToLedger(_ counts: [String: Int], day: String) {
        guard let defaults = shared else { return }
        var payload = (defaults.string(forKey: Self.totalsKey)?.data(using: .utf8))
            .flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] } ?? [:]
        var owners = payload["owners"] as? [String: Any] ?? [:]
        let owner = defaults.string(forKey: Self.ownerKey).flatMap { $0.isEmpty ? nil : $0 } ?? "local"
        var days = owners[owner] as? [String: Any] ?? [:]
        var entry = days[day] as? [String: Any] ?? [:]
        var phrases = entry["counts"] as? [String: Any] ?? [:]
        var total = (entry["total"] as? Int) ?? 0
        for (phrase, n) in counts where n > 0 {
            phrases[phrase] = ((phrases[phrase] as? Int) ?? 0) + n
            total += n
        }
        entry["counts"] = phrases
        entry["total"] = total
        days[day] = entry
        owners[owner] = days
        payload["owners"] = owners
        payload["version"] = 2
        if let data = try? JSONSerialization.data(withJSONObject: payload),
           let json = String(data: data, encoding: .utf8) {
            defaults.set(json, forKey: Self.totalsKey)
        }
    }
}
