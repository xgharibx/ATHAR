import AppIntents
import Foundation
import SwiftUI
#if canImport(AlarmKit)
import ActivityKit
import AlarmKit
#endif

/**
 * «صحّني» (src/lib/wakeAlarm.ts): the reminders the person asked to be woken by,
 * and no others. From iOS 26 they ring with the system's own alarm, through
 * silent mode and Focus, until they are stopped. The same as WakeAlarms.java.
 *
 *   { title, clock: "04:30", days?: [0..6] }        every day, or on days of the week (Sunday is 0)
 *   { title, clock: "04:30", date: "2026-12-24" }   once
 *   { title, at: [ms, …], zone: "Africa/Cairo" }    by a prayer: moments worked out where the phone was
 */
enum WakeAlarmKit {
    private static let wakesKey = "athar_wakes_v1"

    /// The whole list, in place of the one before it.
    static func save(_ wakes: [[String: Any]]) async {
        if let data = try? JSONSerialization.data(withJSONObject: wakes) { UserDefaults.standard.set(data, forKey: wakesKey) }
        await renew()
    }

    /// Sets them again from the list: iOS keeps the repeating ones by itself, and the next days of those that follow a prayer.
    static func renew() async {
        #if canImport(AlarmKit)
        if #available(iOS 26.0, *) {
            guard let data = UserDefaults.standard.data(forKey: wakesKey),
                  let wakes = (try? JSONSerialization.jsonObject(with: data)) as? [[String: Any]] else { return }
            await Wakes.set(wakes)
        }
        #endif
    }
}

#if canImport(AlarmKit)
@available(iOS 26.0, *)
struct WakeMetadata: AlarmMetadata {
    var title: String
}

/// «خمس دقائق أخرى»: stops what is ringing, and rings once more in five minutes.
@available(iOS 26.0, *)
struct SnoozeWakeIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "خمس دقائق أخرى"
    static let isDiscoverable = false

    @Parameter(title: "Alarm")
    var alarm: String

    @Parameter(title: "Title")
    var name: String

    init() {
        alarm = ""
        name = ""
    }

    init(alarm: String, name: String) {
        self.alarm = alarm
        self.name = name
    }

    func perform() async throws -> some IntentResult {
        if let id = UUID(uuidString: alarm) { try? AlarmManager.shared.stop(id: id) }
        try await Wakes.schedule(.fixed(Date().addingTimeInterval(5 * 60)), title: name)
        return .result()
    }
}

@available(iOS 26.0, *)
enum Wakes {
    private static let idsKey = "athar_wake_ids_v1"
    /// iOS gives each app only so many alarms: the next days of a reminder that follows a prayer. They are renewed with the prayer plan.
    private static let mostMoments = 7
    private static let week: [Locale.Weekday] = [.sunday, .monday, .tuesday, .wednesday, .thursday, .friday, .saturday]

    static func set(_ wakes: [[String: Any]]) async {
        // Never while one of them rings: setting them again would silence it.
        guard !((try? AlarmManager.shared.alarms) ?? []).contains(where: { $0.state == .alerting }) else { return }
        for raw in UserDefaults.standard.stringArray(forKey: idsKey) ?? [] {
            if let id = UUID(uuidString: raw) { try? AlarmManager.shared.cancel(id: id) }
        }
        UserDefaults.standard.removeObject(forKey: idsKey)
        guard AdhanAlarmKit.authorized else { return }
        var ids: [String] = []
        for wake in wakes {
            let title = wake["title"] as? String ?? "منبّه"
            for when in schedules(wake) {
                if let id = try? await schedule(when, title: title) { ids.append(id.uuidString) }
            }
        }
        UserDefaults.standard.set(ids, forKey: idsKey)
    }

    private static func schedules(_ wake: [String: Any], now: Date = Date()) -> [Alarm.Schedule] {
        if let moments = wake["at"] as? [Double] {
            // In another time zone these are another city's: none until the app works them out again.
            if let zone = wake["zone"] as? String, !zone.isEmpty, zone != TimeZone.current.identifier { return [] }
            return moments.map { Date(timeIntervalSince1970: $0 / 1000) }.filter { $0 > now }.sorted().prefix(mostMoments).map { .fixed($0) }
        }
        let clock = (wake["clock"] as? String ?? "").split(separator: ":").compactMap { Int($0) }
        guard clock.count == 2, (0..<24).contains(clock[0]), (0..<60).contains(clock[1]) else { return [] }
        if let dateISO = wake["date"] as? String {
            let day = dateISO.split(separator: "-").compactMap { Int($0) }
            guard day.count == 3,
                  let date = Calendar(identifier: .gregorian).date(from: DateComponents(year: day[0], month: day[1], day: day[2], hour: clock[0], minute: clock[1])),
                  date > now else { return [] }
            return [.fixed(date)]
        }
        let chosen = (wake["days"] as? [Int] ?? []).filter { week.indices.contains($0) }.map { week[$0] }
        return [.relative(.init(time: .init(hour: clock[0], minute: clock[1]), repeats: .weekly(chosen.isEmpty ? week : chosen)))]
    }

    @discardableResult
    static func schedule(_ when: Alarm.Schedule, title: String) async throws -> UUID {
        let id = UUID()
        let alert = AlarmPresentation.Alert(
            title: LocalizedStringResource(String.LocalizationValue(title)),
            stopButton: AlarmButton(text: "استيقظتُ", textColor: .white, systemImageName: "sun.max"),
            secondaryButton: AlarmButton(text: "خمس دقائق أخرى", textColor: .white, systemImageName: "zzz"),
            secondaryButtonBehavior: .custom
        )
        let attributes = AlarmAttributes<WakeMetadata>(
            presentation: AlarmPresentation(alert: alert),
            metadata: WakeMetadata(title: title),
            tintColor: Color(red: 0.85, green: 0.71, blue: 0.42)
        )
        let configuration = AlarmManager.AlarmConfiguration<WakeMetadata>.alarm(
            schedule: when,
            attributes: attributes,
            stopIntent: nil,
            secondaryIntent: SnoozeWakeIntent(alarm: id.uuidString, name: title),
            sound: .default
        )
        _ = try await AlarmManager.shared.schedule(id: id, configuration: configuration)
        return id
    }
}
#endif
