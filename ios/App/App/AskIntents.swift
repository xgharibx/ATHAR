import AppIntents
import Foundation

/**
 * «اسأل أثر» by voice: Siri, Shortcuts, Spotlight and the Action button. The
 * phrases are in AtharShortcuts (AtharIntents.swift), the Arabic ones in
 * ar.lproj/AppShortcuts.strings.
 *
 * A question is only carried to its page, and answered there with its sources.
 * What it can do is in one list (supabase/functions/athar2/phone.ts), so «شغّل
 * سورة الكهف» said here is done by the same hand as when it is written there.
 */
private enum Said {
    static var arabic: Bool { Locale.current.language.languageCode?.identifier == "ar" }

    static func dialog(_ ar: String, _ en: String) -> IntentDialog {
        IntentDialog(stringLiteral: arabic ? ar : en)
    }
}

struct AskAtharIntent: AppIntent {
    static let title: LocalizedStringResource = "Ask Athar"
    static let description: IntentDescription? = IntentDescription("Asks Athar, or tells it to do something. The answer opens in the app with its sources.")
    static let openAppWhenRun = true

    @Parameter(title: "Question")
    var question: String?

    @MainActor
    func perform() async throws -> some IntentResult {
        guard let said = question?.trimmingCharacters(in: .whitespacesAndNewlines), !said.isEmpty else {
            throw $question.needsValueError(Said.dialog("ما سؤالك؟", "What do you want to ask?"))
        }
        AskInbox.put(kind: "say", text: said)
        AppDelegate.deliverRoute("/ask")
        return .result()
    }
}

/// A prayer, for «سجّل صلاة العصر في أثر».
enum PrayerChoice: String, AppEnum {
    case fajr
    case dhuhr
    case asr
    case maghrib
    case isha

    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Prayer"
    static let caseDisplayRepresentations: [PrayerChoice: DisplayRepresentation] = [
        .fajr: DisplayRepresentation(title: "الفجر", subtitle: "Fajr"),
        .dhuhr: DisplayRepresentation(title: "الظهر", subtitle: "Dhuhr"),
        .asr: DisplayRepresentation(title: "العصر", subtitle: "Asr"),
        .maghrib: DisplayRepresentation(title: "المغرب", subtitle: "Maghrib"),
        .isha: DisplayRepresentation(title: "العشاء", subtitle: "Isha"),
    ]

    /// As the app keeps it: "Asr".
    var key: String { rawValue.prefix(1).uppercased() + rawValue.dropFirst() }

    var arabic: String {
        switch self {
        case .fajr: return "الفجر"
        case .dhuhr: return "الظهر"
        case .asr: return "العصر"
        case .maghrib: return "المغرب"
        case .isha: return "العشاء"
        }
    }
}

/// Records a prayer without opening Athar. The page of «اسأل أثر» tells of it, with a way back.
struct LogPrayerIntent: AppIntent {
    static let title: LocalizedStringResource = "Record a prayer"
    static let description: IntentDescription? = IntentDescription("Records a prayer you have prayed, without opening Athar.")
    static let openAppWhenRun = false

    @Parameter(title: "Prayer")
    var prayer: PrayerChoice

    func perform() async throws -> some IntentResult & ProvidesDialog {
        guard let board = PrayerLogStore.board() else {
            return .result(dialog: Said.dialog("افتح أثر مرة ليحمّل مواقيت الصلاة، ثم قلها لي مجددًا.", "Open Athar once so it can load your prayer times, then tell me again."))
        }
        guard board.hasCome(prayer.key) else {
            return .result(dialog: Said.dialog("لم يدخل وقت \(prayer.arabic) بعد.", "It is not time for \(prayer.key) yet."))
        }
        guard !board.done.contains(prayer.key) else {
            return .result(dialog: Said.dialog("صلاة \(prayer.arabic) مسجّلة من قبل.", "\(prayer.key) is already recorded."))
        }
        guard PrayerLogStore.set(prayer.key, day: board.day, done: true, from: "siri") else {
            return .result(dialog: Said.dialog("تعذّر تسجيلها الآن.", "I couldn't record it now."))
        }
        return .result(dialog: Said.dialog("سُجّلت صلاة \(prayer.arabic). تقبّل الله.", "\(prayer.key) is recorded."))
    }
}
