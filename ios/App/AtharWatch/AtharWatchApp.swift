//
//  AtharWatchApp.swift
//  أثر on the Apple Watch: the next prayer with today's times, and a tasbeeh
//  counted by tapping or turning the Digital Crown. The prayer times come from
//  the iPhone app; tasbeeh counts go back to it.
//

import SwiftUI
import WatchKit

@main
struct AtharWatchApp: App {
    @StateObject private var link = PhoneLink.shared
    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            TabView {
                PrayerScreen()
                TasbeehScreen()
            }
            .tabViewStyle(.verticalPage)
            .environmentObject(link)
            .environment(\.layoutDirection, .rightToLeft)
        }
        .onChange(of: scenePhase) { _, phase in
            if phase != .active { link.flushTasbeeh() }
        }
    }
}

private let gold = Color(red: 1.0, green: 0.91, blue: 0.69)

struct PrayerScreen: View {
    @EnvironmentObject private var link: PhoneLink

    var body: some View {
        TimelineView(.everyMinute) { context in
            let now = context.date
            let slots = WatchPrayer.slots(on: now)
            let next = WatchPrayer.next(after: now)
            ScrollView {
                VStack(spacing: 6) {
                    if let next {
                        Text("الصلاة القادمة")
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                        Text(next.nameAr)
                            .font(.title2.bold())
                            .foregroundStyle(gold)
                        Text(next.date, style: .timer)
                            .font(.title3.monospacedDigit())
                        Divider().padding(.vertical, 2)
                        ForEach(slots) { slot in
                            HStack {
                                Text(slot.nameAr)
                                Spacer()
                                Text(slot.date, format: .dateTime.hour().minute())
                                    .monospacedDigit()
                            }
                            .font(.footnote)
                            .foregroundStyle(slot.date == next.date ? gold : (slot.date < now ? Color.secondary : Color.primary))
                        }
                    } else {
                        Image(systemName: "iphone")
                            .font(.title2)
                            .foregroundStyle(gold)
                        Text("افتح «أثر» على الآيفون لتصل مواقيت الصلاة إلى الساعة.")
                            .font(.footnote)
                            .multilineTextAlignment(.center)
                    }
                }
                .padding(.horizontal, 4)
                // Redraw when the iPhone sends new times.
                .id(link.prayersUpdated)
            }
        }
    }
}

struct TasbeehScreen: View {
    @EnvironmentObject private var link: PhoneLink
    @State private var state = WatchTasbeeh.load()
    @State private var crown = 0.0

    var body: some View {
        NavigationStack {
            VStack(spacing: 4) {
                Text(state.phrase)
                    .font(.headline)
                    .lineLimit(2)
                    .minimumScaleFactor(0.6)
                    .multilineTextAlignment(.center)
                ZStack {
                    Circle()
                        .stroke(Color.white.opacity(0.15), lineWidth: 6)
                    Circle()
                        .trim(from: 0, to: CGFloat(state.count) / CGFloat(max(1, state.target)))
                        .stroke(gold, style: StrokeStyle(lineWidth: 6, lineCap: .round))
                        .rotationEffect(.degrees(-90))
                        .animation(.easeOut(duration: 0.15), value: state.count)
                    VStack(spacing: 0) {
                        Text("\(state.count)")
                            .font(.system(size: 34, weight: .bold, design: .rounded))
                            .monospacedDigit()
                        Text("من \(state.target)")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }
                }
                .padding(4)
                .contentShape(Circle())
                .onTapGesture(perform: count)
                .accessibilityElement(children: .combine)
                .accessibilityLabel("\(state.phrase)، \(state.count) من \(state.target)")
                .accessibilityAddTraits(.isButton)
                .accessibilityAction(named: "سبّح", count)
            }
            .focusable()
            .digitalCrownRotation($crown, from: 0, through: 100_000, by: 1, sensitivity: .low, isContinuous: false, isHapticFeedbackEnabled: false)
            .onChange(of: crown) { old, new in
                if Int(new) > Int(old) { count() }
            }
            .toolbar {
                ToolbarItemGroup(placement: .bottomBar) {
                    Button {
                        state.count = 0
                        WatchTasbeeh.save(state)
                    } label: {
                        Image(systemName: "arrow.counterclockwise")
                    }
                    .accessibilityLabel("إعادة العدّ")
                    Spacer()
                    Button {
                        state.index = (state.index + 1) % WatchTasbeeh.phrases.count
                        state.count = 0
                        WatchTasbeeh.save(state)
                    } label: {
                        Image(systemName: "forward.end")
                    }
                    .accessibilityLabel("الذكر التالي")
                }
            }
        }
        .onAppear { state = WatchTasbeeh.load() }
    }

    private func count() {
        let phrase = state.phrase
        let completed = WatchTasbeeh.increment(&state)
        WatchTasbeeh.save(state)
        link.recordTasbeeh(phrase, day: WatchTasbeeh.today())
        WKInterfaceDevice.current().play(completed ? .success : .click)
        if completed { link.flushTasbeeh() }
    }
}
