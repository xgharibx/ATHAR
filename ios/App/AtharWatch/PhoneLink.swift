//
//  PhoneLink.swift
//  The watch's side of the link with the iPhone (WatchBridge.swift there):
//  receives the day's prayer times, and sends the tasbeeh counts made on the
//  watch so they join the app's tasbeeh statistics.
//

import Foundation
import WatchConnectivity
import WidgetKit

final class PhoneLink: NSObject, ObservableObject, WCSessionDelegate {
    static let shared = PhoneLink()

    /// Changes whenever new prayer times arrive, so the screens redraw.
    @Published private(set) var prayersUpdated = Date()

    private static let pendingKey = "athar_watch_tasbeeh_pending"

    override init() {
        super.init()
        guard WCSession.isSupported() else { return }
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    // MARK: Prayer times from the iPhone

    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        guard activationState == .activated else { return }
        take(session.receivedApplicationContext)
        flushTasbeeh()
        flushPrayers()
    }

    func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
        take(applicationContext)
    }

    /// Also how a complication update sent with transferCurrentComplicationUserInfo arrives.
    func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any]) {
        take(userInfo)
    }

    private func take(_ message: [String: Any]) {
        if let log = message[WatchPrayerLog.key] as? String {
            WatchPrayerLog.save(json: log)
            DispatchQueue.main.async { self.prayersUpdated = Date() }
        }
        guard let json = message[WatchPrayer.key] as? String, !json.isEmpty else { return }
        WatchPrayer.save(json: json)
        WidgetCenter.shared.reloadAllTimelines()
        DispatchQueue.main.async { self.prayersUpdated = Date() }
    }

    // MARK: Prayers recorded here, to the iPhone

    private static let prayedKey = "athar_watch_prayed_pending"

    /// Records a prayer, or takes it back. It shows at once, and goes to the iPhone even if that is out of reach now.
    func recordPrayer(_ prayer: String, day: String, done: Bool) {
        WatchPrayerLog.mark(prayer, day: day, done: done)
        prayersUpdated = Date()
        var waiting = UserDefaults.standard.array(forKey: Self.prayedKey) as? [[String: Any]] ?? []
        waiting.append(["day": day, "prayer": prayer, "done": done])
        UserDefaults.standard.set(waiting, forKey: Self.prayedKey)
        flushPrayers()
    }

    func flushPrayers() {
        guard WCSession.isSupported(), WCSession.default.activationState == .activated else { return }
        for press in UserDefaults.standard.array(forKey: Self.prayedKey) as? [[String: Any]] ?? [] {
            WCSession.default.transferUserInfo(["prayed": press])
        }
        UserDefaults.standard.removeObject(forKey: Self.prayedKey)
    }

    // MARK: Tasbeeh counts to the iPhone

    /// One tap of `phrase` today, kept until it can be sent.
    func recordTasbeeh(_ phrase: String, day: String) {
        let defaults = UserDefaults.standard
        var pending = defaults.dictionary(forKey: Self.pendingKey) as? [String: [String: Int]] ?? [:]
        var counts = pending[day] ?? [:]
        counts[phrase, default: 0] += 1
        pending[day] = counts
        defaults.set(pending, forKey: Self.pendingKey)
    }

    /// Hands the counts kept so far to WatchConnectivity, which delivers them
    /// to the iPhone even if it is out of reach right now.
    func flushTasbeeh() {
        guard WCSession.isSupported(), WCSession.default.activationState == .activated else { return }
        let defaults = UserDefaults.standard
        guard let pending = defaults.dictionary(forKey: Self.pendingKey) as? [String: [String: Int]], !pending.isEmpty else { return }
        for (day, counts) in pending where !counts.isEmpty {
            WCSession.default.transferUserInfo(["tasbeeh": counts, "day": day])
        }
        defaults.removeObject(forKey: Self.pendingKey)
    }
}
