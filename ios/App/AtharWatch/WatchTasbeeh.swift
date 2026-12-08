//
//  WatchTasbeeh.swift
//  The tasbeeh on the watch: the same four phrases and targets as the iPhone
//  and Android widgets and the Wear OS app, moving to the next phrase at its
//  target and starting again each day.
//

import Foundation

enum WatchTasbeeh {
    /// Exactly the widgets' phrases: the app credits counts by this text.
    static let phrases = ["سُبْحَانَ اللَّهِ", "الحَمْدُ لِلَّهِ", "اللَّهُ أَكْبَر", "لا إِلَهَ إِلَّا اللَّه"]
    static let targets = [33, 33, 33, 100]

    struct State: Equatable {
        var index: Int
        var count: Int
        var phrase: String { phrases[index] }
        var target: Int { targets[index] }
    }

    private static let indexKey = "athar_watch_tasbeeh_index"
    private static let countKey = "athar_watch_tasbeeh_count"
    private static let dayKey = "athar_watch_tasbeeh_day"
    private static var defaults: UserDefaults { .standard }

    static func today(_ date: Date = Date()) -> String {
        let parts = Calendar.current.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
    }

    static func load() -> State {
        guard defaults.string(forKey: dayKey) == today() else { return State(index: 0, count: 0) }
        let index = defaults.integer(forKey: indexKey)
        return State(index: phrases.indices.contains(index) ? index : 0, count: max(0, defaults.integer(forKey: countKey)))
    }

    static func save(_ state: State) {
        defaults.set(today(), forKey: dayKey)
        defaults.set(state.index, forKey: indexKey)
        defaults.set(state.count, forKey: countKey)
    }

    /// Counts one; returns true when that completed the phrase's target.
    static func increment(_ state: inout State) -> Bool {
        state.count += 1
        guard state.count >= state.target else { return false }
        state.index = (state.index + 1) % phrases.count
        state.count = 0
        return true
    }
}
