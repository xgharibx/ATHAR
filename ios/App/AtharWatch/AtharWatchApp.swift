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
    /// The page shown first: the prayers, or the tasbeeh when the screenshot
    /// workflow asks for it (-AtharTasbeeh).
    @State private var page = ProcessInfo.processInfo.arguments.contains("-AtharTasbeeh") ? 1 : 0

    init() {
        // Sample prayer times for the screenshot workflow's simulator
        // (.github/workflows/watch-design.yml), which has no iPhone to send them.
        if ProcessInfo.processInfo.arguments.contains("-AtharDemo") {
            WatchPrayer.save(json: #"{"prayers":[{"name":"Fajr","nameAr":"الفجر","time":"05:12"},{"name":"Dhuhr","nameAr":"الظهر","time":"11:58"},{"name":"Asr","nameAr":"العصر","time":"14:52"},{"name":"Maghrib","nameAr":"المغرب","time":"17:14"},{"name":"Isha","nameAr":"العشاء","time":"18:35"}]}"#)
        }
    }

    var body: some Scene {
        WindowGroup {
            TabView(selection: $page) {
                PrayerScreen().tag(0)
                TasbeehScreen().tag(1)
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

/// The night sky behind the watch's screens, as in the phone app's «أفق»:
/// stars that twinkle and drift slowly to the side, a few warm ones among
/// them, and now and then a shooting star. The same sky as the Wear OS app
/// (StarsView.java).
///
/// Battery: about 30 frames a second while the screen is lit; when the wrist
/// is down (the dimmed always-on screen) or with Reduce Motion, the stars
/// stay still.
struct StarSky: View {
    @Environment(\.isLuminanceReduced) private var dimmed
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private struct Star {
        let x, y, radius, alpha, period, phase, speed: Double
        let warm: Bool
    }

    /// The same sky every time: placed by a fixed seed.
    private static let stars: [Star] = {
        var seed: UInt64 = 29
        func next() -> Double {
            seed = seed &* 6364136223846793005 &+ 1442695040888963407
            return Double(seed >> 11) / Double(1 << 53)
        }
        return (0..<56).map { _ in
            let size = next()
            return Star(
                x: next(), y: next(),
                radius: 0.45 + size * size * 1.25,
                alpha: 0.35 + next() * 0.6,
                period: 2.4 + next() * 3.8,
                phase: next() * .pi * 2,
                // The larger, the nearer: they drift faster (2 to 6 points a second).
                speed: 2 + size * 4,
                warm: next() < 0.22
            )
        }
    }()

    private static let shootEvery = 14.0
    private static let shootFor = 0.9

    var body: some View {
        let still = dimmed || reduceMotion
        TimelineView(.animation(minimumInterval: 1.0 / 30.0, paused: still)) { context in
            Canvas { canvas, size in
                let t = still ? 0 : context.date.timeIntervalSinceReferenceDate
                for star in Self.stars {
                    // Drifts to the side and comes back in from the other edge.
                    let x = (star.x * size.width + star.speed * t).truncatingRemainder(dividingBy: size.width + 4) - 2
                    let y = star.y * size.height
                    let twinkle = still ? 0.4 : sin(t * .pi * 2 / star.period + star.phase)
                    let alpha = star.alpha * (0.55 + 0.45 * twinkle) * (dimmed ? 0.5 : 1)
                    let color = star.warm ? Color(red: 1.0, green: 0.91, blue: 0.69) : .white
                    if star.radius > 1.2 {
                        // A soft halo: light at the centre, nothing at the edge.
                        let r = star.radius * 3.2
                        canvas.fill(
                            Path(ellipseIn: CGRect(x: x - r, y: y - r, width: r * 2, height: r * 2)),
                            with: .radialGradient(Gradient(colors: [color.opacity(max(0, min(1, alpha)) * 0.6), color.opacity(0)]), center: CGPoint(x: x, y: y), startRadius: 0, endRadius: r)
                        )
                    }
                    let r = star.radius
                    canvas.fill(Path(ellipseIn: CGRect(x: x - r, y: y - r, width: r * 2, height: r * 2)), with: .color(color.opacity(max(0, min(1, alpha)))))
                }
                if !still { Self.shootingStar(in: &canvas, size: size, t: t) }
            }
        }
        .background(
            RadialGradient(
                colors: [Color(red: 0.10, green: 0.16, blue: 0.30), Color(red: 0.04, green: 0.07, blue: 0.15), .black],
                center: UnitPoint(x: 0.5, y: -0.15),
                startRadius: 0,
                endRadius: 260
            )
        )
        .ignoresSafeArea()
        .accessibilityHidden(true)
    }

    /// Now and then a shooting star crosses the upper sky, fading as it goes.
    private static func shootingStar(in canvas: inout GraphicsContext, size: CGSize, t: Double) {
        let cycle = Int(t / shootEvery)
        let into = t - Double(cycle) * shootEvery
        guard into < shootFor else { return }
        // Where this one starts and its angle, the same for the whole crossing.
        var seed = UInt64(truncatingIfNeeded: cycle) &* 2654435761 &+ 1447
        func next() -> Double {
            seed = seed &* 6364136223846793005 &+ 1442695040888963407
            return Double(seed >> 11) / Double(1 << 53)
        }
        let progress = into / shootFor
        let startX = size.width * (0.15 + next() * 0.7)
        let startY = size.height * (0.08 + next() * 0.3)
        let angle = (150 + next() * 25) * .pi / 180
        let travel = size.width * 0.45
        let head = CGPoint(x: startX + cos(angle) * travel * progress, y: startY + sin(angle) * travel * progress)
        let length = size.width * 0.18
        let tail = CGPoint(x: head.x - cos(angle) * length, y: head.y - sin(angle) * length)
        let fade = progress < 0.2 ? progress / 0.2 : 1 - (progress - 0.2) / 0.8
        var line = Path()
        line.move(to: head)
        line.addLine(to: tail)
        let warm = Color(red: 1.0, green: 0.96, blue: 0.84)
        canvas.stroke(
            line,
            with: .linearGradient(Gradient(colors: [warm.opacity(fade), warm.opacity(0)]), startPoint: head, endPoint: tail),
            style: StrokeStyle(lineWidth: 1.4, lineCap: .round)
        )
    }
}

struct PrayerScreen: View {
    @EnvironmentObject private var link: PhoneLink

    var body: some View {
        TimelineView(.everyMinute) { context in
            let now = context.date
            let slots = WatchPrayer.slots(on: now)
            let next = WatchPrayer.next(after: now)
            ZStack {
            // The sky stays put behind the list as it scrolls.
            StarSky()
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
                            let row = HStack {
                                Text(slot.nameAr)
                                Spacer()
                                Text(slot.date, format: .dateTime.hour().minute())
                                    .monospacedDigit()
                            }
                            .font(.footnote)
                            .foregroundStyle(slot.date == next.date ? gold : (slot.date < now ? Color.secondary : Color.primary))
                            PrayerLogRow(slot: slot, slots: slots, now: now) { row }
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
}

/// A prayer of the day that a touch records and a second touch takes back, once the iPhone has said which are recorded. Before that, only its time.
struct PrayerLogRow<Row: View>: View {
    @EnvironmentObject private var link: PhoneLink
    let slot: WatchPrayer.Slot
    let slots: [WatchPrayer.Slot]
    let now: Date
    @ViewBuilder let row: () -> Row

    var body: some View {
        if let log = WatchPrayerLog.load(), log.on {
            let day = WatchPrayerLog.day(slots, now: now)
            let done = log.day == day && log.done.contains(slot.name)
            let come = WatchPrayerLog.hasCome(slot, in: slots, now: now)
            Button {
                link.recordPrayer(slot.name, day: day, done: !done)
                WKInterfaceDevice.current().play(done ? .click : .success)
            } label: {
                HStack(spacing: 8) {
                    Image(systemName: done ? "checkmark.circle.fill" : "circle")
                        .foregroundStyle(done || come ? gold : Color.secondary)
                        .opacity(done || come ? 1 : 0.4)
                    row()
                }
                .frame(minHeight: 38)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .disabled(!done && !come)
            .accessibilityLabel(Text(slot.nameAr))
            .accessibilityValue(Text(done ? "سُجّلت" : come ? "لم تُسجَّل" : "لم يحن وقتها"))
        } else {
            row()
        }
    }
}

struct TasbeehScreen: View {
    @EnvironmentObject private var link: PhoneLink
    @State private var state = WatchTasbeeh.load()
    @State private var crown = 0.0

    var body: some View {
        NavigationStack {
            ZStack {
            StarSky()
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
