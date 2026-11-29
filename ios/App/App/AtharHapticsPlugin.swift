import AudioToolbox
import Capacitor
import QuartzCore
import UIKit

/**
 * The vibration of a count (a dhikr or a tasbeeh), the only one in Athar.
 *
 * - Its strength is the user's choice (light, medium, strong): a Taptic Engine
 *   impact at that intensity. A pulse of two or three taps (every 33rd count,
 *   a target reached) keeps an even rhythm.
 * - Never while the iPhone is on silent (the Ring/Silent switch, or silent
 *   mode on the Action button). iOS gives apps no way to read the switch;
 *   the known way is a short silent system sound: system sounds obey the
 *   switch, so on silent iOS ends it at once, and otherwise only after its
 *   length. It is checked when Athar comes on screen, when a counter opens,
 *   and while counting (at most once a second, after the count), so it
 *   never delays a count.
 *
 * JS side (src/lib/haptics.ts):
 *   registerPlugin("AtharHaptics").pulse({ intensities: [0.45], gapMs: 100 })
 *   registerPlugin("AtharHaptics").prepare()
 */
@objc(AtharHapticsPlugin)
public class AtharHapticsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AtharHapticsPlugin"
    public let jsName = "AtharHaptics"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "pulse", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "prepare", returnType: CAPPluginReturnPromise),
    ]

    private let silentSwitch = SilentSwitch()
    private var generator: UIImpactFeedbackGenerator?

    override public func load() {
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(appBecameActive),
            name: UIApplication.didBecomeActiveNotification,
            object: nil
        )
        DispatchQueue.main.async { self.silentSwitch.refresh() }
    }

    deinit {
        NotificationCenter.default.removeObserver(self)
    }

    @objc private func appBecameActive() {
        DispatchQueue.main.async { self.silentSwitch.refresh() }
    }

    @objc func prepare(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.silentSwitch.refresh()
            self.impactGenerator().prepare()
            call.resolve()
        }
    }

    @objc func pulse(_ call: CAPPluginCall) {
        let taps = (call.getArray("intensities") ?? [])
            .prefix(4)
            .compactMap { ($0 as? NSNumber)?.doubleValue }
            .map { min(1, max(0.05, $0)) }
        let gap = min(0.4, max(0.04, (call.getDouble("gapMs") ?? 100) / 1000))
        call.resolve()
        guard !taps.isEmpty else { return }
        DispatchQueue.main.async {
            switch self.silentSwitch.isSilent {
            case .some(true):
                if !self.silentSwitch.isFresh { self.silentSwitch.refresh() }
            case .some(false):
                self.play(taps, gap: gap)
                if !self.silentSwitch.isFresh { self.silentSwitch.refresh() }
            case .none:
                // Not known yet (the first count right after launch): find out, then count.
                self.silentSwitch.refresh { silent in
                    if !silent { self.play(taps, gap: gap) }
                }
            }
        }
    }

    private func impactGenerator() -> UIImpactFeedbackGenerator {
        if let generator { return generator }
        let made = UIImpactFeedbackGenerator(style: .medium)
        generator = made
        return made
    }

    private func play(_ taps: [Double], gap: Double) {
        let generator = impactGenerator()
        for (index, intensity) in taps.enumerated() {
            let fire = {
                generator.impactOccurred(intensity: CGFloat(intensity))
                generator.prepare()
            }
            if index == 0 {
                fire()
            } else {
                DispatchQueue.main.asyncAfter(deadline: .now() + gap * Double(index), execute: fire)
            }
        }
    }
}

/// Whether the iPhone is on silent, learnt from how long a silent system sound takes. Main thread only.
final class SilentSwitch {
    /// nil until the first reading.
    private(set) var isSilent: Bool?
    private var lastCheck: CFTimeInterval = 0
    private var checking = false
    private var waiting: [(Bool) -> Void] = []
    private var soundID: SystemSoundID = 0
    /// A reading of «silent» right after «not silent» is checked once more before it is believed.
    private var confirmingSilent = false

    private static let soundSeconds = 0.3

    var isFresh: Bool { CACurrentMediaTime() - lastCheck < 1 }

    func refresh(then done: ((Bool) -> Void)? = nil) {
        if let done { waiting.append(done) }
        if checking { return }
        guard let id = sound() else {
            // Without the sound there is no way to tell: count as not silent.
            finish(silent: false)
            return
        }
        checking = true
        let started = CACurrentMediaTime()
        AudioServicesPlaySystemSoundWithCompletion(id) { [weak self] in
            let elapsed = CACurrentMediaTime() - started
            DispatchQueue.main.async {
                guard let self else { return }
                self.checking = false
                let silent = elapsed < Self.soundSeconds / 2
                if silent && self.isSilent != true && !self.confirmingSilent {
                    self.confirmingSilent = true
                    self.refresh()
                    return
                }
                self.confirmingSilent = false
                self.finish(silent: silent)
            }
        }
    }

    private func finish(silent: Bool) {
        isSilent = silent
        lastCheck = CACurrentMediaTime()
        let callbacks = waiting
        waiting = []
        callbacks.forEach { $0(silent) }
    }

    /// A short silent WAV in the app's caches, made once (and again if the system cleared it).
    private func sound() -> SystemSoundID? {
        guard let folder = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first else { return nil }
        let url = folder.appendingPathComponent("athar-silent-check.wav")
        if !FileManager.default.fileExists(atPath: url.path) {
            if soundID != 0 {
                AudioServicesDisposeSystemSoundID(soundID)
                soundID = 0
            }
            do {
                try Self.silentWav(seconds: Self.soundSeconds).write(to: url, options: .atomic)
            } catch {
                return nil
            }
        }
        if soundID != 0 { return soundID }
        var id: SystemSoundID = 0
        guard AudioServicesCreateSystemSoundID(url as CFURL, &id) == kAudioServicesNoError else { return nil }
        soundID = id
        return id
    }

    private static func silentWav(seconds: Double) -> Data {
        let rate: UInt32 = 8000
        let bytes = UInt32(Double(rate) * seconds) * 2
        var data = Data()
        func text(_ value: String) { data.append(contentsOf: Array(value.utf8)) }
        func u32(_ value: UInt32) { withUnsafeBytes(of: value.littleEndian) { data.append(contentsOf: $0) } }
        func u16(_ value: UInt16) { withUnsafeBytes(of: value.littleEndian) { data.append(contentsOf: $0) } }
        text("RIFF"); u32(36 + bytes); text("WAVE")
        text("fmt "); u32(16); u16(1); u16(1); u32(rate); u32(rate * 2); u16(2); u16(16)
        text("data"); u32(bytes)
        data.append(Data(count: Int(bytes)))
        return data
    }
}
