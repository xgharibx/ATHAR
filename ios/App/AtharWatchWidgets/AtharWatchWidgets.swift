//
//  AtharWatchWidgets.swift
//  Watch-face complications: the next prayer and its time, from the prayer
//  times the watch app keeps (WatchPrayer.swift). The timeline holds an entry
//  for each prayer, so the complication moves on to the next one by itself.
//

import SwiftUI
import WidgetKit

private let gold = Color(red: 1.0, green: 0.91, blue: 0.69)

struct NextPrayerEntry: TimelineEntry {
    let date: Date
    let next: WatchPrayer.Slot?
}

struct NextPrayerProvider: TimelineProvider {
    func placeholder(in context: Context) -> NextPrayerEntry {
        NextPrayerEntry(date: Date(), next: WatchPrayer.Slot(name: "Maghrib", nameAr: "المغرب", date: Date().addingTimeInterval(3600)))
    }

    func getSnapshot(in context: Context, completion: @escaping (NextPrayerEntry) -> Void) {
        let now = Date()
        completion(NextPrayerEntry(date: now, next: WatchPrayer.next(after: now) ?? placeholder(in: context).next))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<NextPrayerEntry>) -> Void) {
        let now = Date()
        var entries = [NextPrayerEntry(date: now, next: WatchPrayer.next(after: now))]
        let tomorrow = Calendar.current.date(byAdding: .day, value: 1, to: now) ?? now
        let changes = (WatchPrayer.slots(on: now) + WatchPrayer.slots(on: tomorrow))
            .map(\.date)
            .filter { $0 > now }
        for date in changes.prefix(8) {
            entries.append(NextPrayerEntry(date: date, next: WatchPrayer.next(after: date)))
        }
        // With no times yet, look again in an hour; otherwise after the last change.
        let policy: TimelineReloadPolicy = entries.count > 1 ? .atEnd : .after(now.addingTimeInterval(3600))
        completion(Timeline(entries: entries, policy: policy))
    }
}

struct NextPrayerComplication: View {
    @Environment(\.widgetFamily) private var family
    let entry: NextPrayerEntry

    var body: some View {
        content.containerBackground(Color.clear, for: .widget)
    }

    @ViewBuilder
    private var content: some View {
        if let next = entry.next {
            switch family {
            case .accessoryInline:
                Text(next.nameAr + " ") + Text(next.date, style: .time)
            case .accessoryCircular:
                VStack(spacing: 0) {
                    Text(next.nameAr)
                        .font(.system(size: 11, weight: .semibold))
                        .minimumScaleFactor(0.6)
                    Text(next.date, format: .dateTime.hour().minute())
                        .font(.system(size: 13, weight: .bold).monospacedDigit())
                        .minimumScaleFactor(0.6)
                }
                .widgetAccentable()
            case .accessoryCorner:
                Text(next.date, format: .dateTime.hour().minute())
                    .font(.system(size: 14, weight: .bold).monospacedDigit())
                    .widgetLabel { Text(next.nameAr) }
            default:
                VStack(alignment: .leading, spacing: 1) {
                    Text("الصلاة القادمة")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                    Text(next.nameAr)
                        .font(.headline)
                        .foregroundStyle(gold)
                        .widgetAccentable()
                    HStack(spacing: 4) {
                        Text(next.date, format: .dateTime.hour().minute())
                        Text("·")
                        Text(next.date, style: .relative)
                    }
                    .font(.caption2.monospacedDigit())
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        } else {
            switch family {
            case .accessoryInline:
                Text("أثر")
            default:
                Image(systemName: "moon.stars")
                    .widgetAccentable()
            }
        }
    }
}

@main
struct AtharWatchWidgets: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "AtharWatchNextPrayer", provider: NextPrayerProvider()) { entry in
            NextPrayerComplication(entry: entry)
                .environment(\.layoutDirection, .rightToLeft)
        }
        .configurationDisplayName("الصلاة القادمة")
        .description("اسم الصلاة القادمة ووقتها من أثر.")
        .supportedFamilies([.accessoryCircular, .accessoryRectangular, .accessoryInline, .accessoryCorner])
    }
}
