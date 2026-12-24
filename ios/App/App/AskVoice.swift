import AVFoundation
import Capacitor
import Speech

/**
 * The ear of «اسأل أثر» on the iPhone (src/athar2/askVoice.ts). It hears one
 * question with Apple's recogniser. It only hears: the answer is written on the
 * page, and no voice of the iPhone reads it. What is heard of it is its ayahs,
 * which the page plays from a reciter's recording.
 *
 * The sound of the question is kept nowhere. Only when the page asks for it
 * (keepSound, for the server's ear, which is shut: src/athar2/ear.ts) is it
 * handed over once with its words. The same names as on Android
 * (AskVoicePlugin.java):
 *
 *   can() → { hears }
 *   listen({ locale, hints?, keepSound? }) → when it listens
 *     events: "heard" { text, others, final, sound? }, "level" { level 0–1 }, "ear" { state }
 *   hush() → finishes what it is hearing; drop() → forgets it
 */
@objc(AskVoicePlugin)
public class AskVoicePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AskVoicePlugin"
    public let jsName = "AskVoice"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "can", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "listen", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "hush", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "drop", returnType: CAPPluginReturnPromise),
    ]

    /// How long a silence ends a question, how long the first word is waited for, and the longest question, in seconds.
    private static let still = 1.5, patience = 7.0, longest = 30.0

    private let engine = AVAudioEngine()
    private let lock = NSLock()
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private var tape: AVAudioFile?
    /// Told apart from an earlier one, whose last words may still arrive.
    private var hearing = 0
    private var listening = false
    private var began = Date(), changed = Date(), levelAt = Date.distantPast
    private var words = "", others: [String] = []
    private var clock: Timer?

    override public func load() {
        // A call, or an alarm: what was heard until then is finished with.
        NotificationCenter.default.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] note in
            guard let self, self.listening, (note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt) == AVAudioSession.InterruptionType.began.rawValue else { return }
            self.over(state: "interrupted")
        }
    }

    // MARK: - What this iPhone can do

    /// The dialect they chose where Apple has it, else the Arabic it has.
    private static func recognizer(_ wanted: String) -> SFSpeechRecognizer? {
        for name in [wanted, "ar-SA", "ar-AE"] {
            if let one = SFSpeechRecognizer(locale: Locale(identifier: name)) { return one }
        }
        return nil
    }

    @objc func can(_ call: CAPPluginCall) {
        call.resolve(["hears": Self.recognizer("ar-SA") != nil])
    }

    // MARK: - The ear

    @objc func listen(_ call: CAPPluginCall) {
        SFSpeechRecognizer.requestAuthorization { status in
            guard status == .authorized else { return self.refuse(call, "denied") }
            AVAudioSession.sharedInstance().requestRecordPermission { granted in
                guard granted else { return self.refuse(call, "denied") }
                DispatchQueue.main.async {
                    do {
                        try self.begin(locale: call.getString("locale") ?? "ar-SA", hints: (call.getArray("hints") as? [String]) ?? [], keepSound: call.getBool("keepSound") ?? false)
                        call.resolve()
                    } catch {
                        self.letGo()
                        self.refuse(call, "unavailable")
                    }
                }
            }
        }
    }

    private func refuse(_ call: CAPPluginCall, _ why: String) {
        DispatchQueue.main.async {
            if why == "denied" { self.notifyListeners("ear", data: ["state": "denied"]) }
            call.reject(why)
        }
    }

    private static func tapeFile() -> URL { FileManager.default.temporaryDirectory.appendingPathComponent("athar-question.m4a") }

    private func begin(locale: String, hints: [String], keepSound: Bool) throws {
        letGo()
        guard let recognizer = Self.recognizer(locale), recognizer.isAvailable else { throw NSError(domain: "AskVoice", code: 1) }
        let session = AVAudioSession.sharedInstance()
        try session.setCategory(.playAndRecord, mode: .measurement, options: [.defaultToSpeaker, .allowBluetooth])
        try? session.setAllowHapticsAndSystemSoundsDuringRecording(true)
        try session.setActive(true, options: .notifyOthersOnDeactivation)

        hearing += 1
        let mine = hearing
        words = ""
        others = []
        began = Date()
        changed = began
        let next = SFSpeechAudioBufferRecognitionRequest()
        next.shouldReportPartialResults = true
        next.contextualStrings = Array(hints.prefix(100))
        next.addsPunctuation = false
        if recognizer.supportsOnDeviceRecognition { next.requiresOnDeviceRecognition = true }

        let input = engine.inputNode, format = input.outputFormat(forBus: 0)
        guard format.sampleRate > 0 else { throw NSError(domain: "AskVoice", code: 2) }
        try? FileManager.default.removeItem(at: Self.tapeFile())
        lock.lock()
        request = next
        // Kept only when it was asked for, and only until the question is written down.
        tape = !keepSound ? nil : try? AVAudioFile(forWriting: Self.tapeFile(), settings: [
            AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: format.sampleRate, AVNumberOfChannelsKey: Int(format.channelCount), AVEncoderBitRateKey: 32000 * Int(format.channelCount),
        ])
        lock.unlock()
        input.removeTap(onBus: 0)
        input.installTap(onBus: 0, bufferSize: 1024, format: format) { [weak self] buffer, _ in
            guard let self else { return }
            self.lock.lock()
            self.request?.append(buffer)
            try? self.tape?.write(from: buffer)
            self.lock.unlock()
            self.loudness(of: buffer)
        }
        engine.prepare()
        try engine.start()
        listening = true

        task = recognizer.recognitionTask(with: next) { [weak self] result, error in
            DispatchQueue.main.async {
                guard let self, self.listening, mine == self.hearing else { return }
                if let result {
                    let text = result.bestTranscription.formattedString
                    if !text.isEmpty, text != self.words {
                        self.words = text
                        self.changed = Date()
                        if !result.isFinal { self.notifyListeners("heard", data: ["text": text, "others": [], "final": false]) }
                    }
                    if result.isFinal {
                        self.others = Array(result.transcriptions.map(\.formattedString).filter { $0 != self.words && !$0.isEmpty }.prefix(4))
                        return self.over(state: nil)
                    }
                }
                // It lost its way after hearing something: what it heard is not thrown away.
                if error != nil { self.over(state: self.words.isEmpty ? "silence" : nil) }
            }
        }
        notifyListeners("ear", data: ["state": "listening"])
        clock = Timer.scheduledTimer(withTimeInterval: 0.2, repeats: true) { [weak self] _ in self?.look() }
    }

    /// Apple's recogniser waits for more: the end of a question is told here.
    private func look() {
        guard listening else { return }
        let now = Date()
        if words.isEmpty {
            if now.timeIntervalSince(began) > Self.patience { over(state: "silence") }
        } else if now.timeIntervalSince(changed) > Self.still || now.timeIntervalSince(began) > Self.longest {
            finish()
        }
    }

    /// No more sound: the last words come after it, or are taken as they stand.
    private func finish() {
        clock?.invalidate()
        clock = nil
        lock.lock()
        request?.endAudio()
        lock.unlock()
        let mine = hearing
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.2) { [weak self] in
            guard let self, self.listening, mine == self.hearing else { return }
            self.over(state: self.words.isEmpty ? "silence" : nil)
        }
    }

    /// `state`: why nothing was heard, or nil when there are words.
    private func over(state: String?) {
        let text = words, guesses = others
        letGo()
        if let state, text.isEmpty { return notifyListeners("ear", data: ["state": state]) }
        var said: [String: Any] = ["text": text, "others": guesses, "final": true]
        if let sound = try? Data(contentsOf: Self.tapeFile()), sound.count > 400, sound.count < 850_000 { said["sound"] = ["type": "audio/mp4", "data": sound.base64EncodedString()] }
        try? FileManager.default.removeItem(at: Self.tapeFile())
        notifyListeners("heard", data: said)
        notifyListeners("ear", data: ["state": "ended"])
    }

    private func loudness(of buffer: AVAudioPCMBuffer) {
        let now = Date()
        guard now.timeIntervalSince(levelAt) > 0.08, let samples = buffer.floatChannelData?[0], buffer.frameLength > 0 else { return }
        levelAt = now
        var sum: Float = 0
        for i in 0..<Int(buffer.frameLength) { sum += samples[i] * samples[i] }
        let level = min(1, (sum / Float(buffer.frameLength)).squareRoot() * 7)
        DispatchQueue.main.async { if self.listening { self.notifyListeners("level", data: ["level": Double(level)]) } }
    }

    @objc func hush(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if self.listening { self.finish() }
            call.resolve()
        }
    }

    @objc func drop(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.letGo()
            try? FileManager.default.removeItem(at: Self.tapeFile())
            call.resolve()
        }
    }

    private func letGo() {
        let was = listening
        listening = false
        hearing += 1
        clock?.invalidate()
        clock = nil
        task?.cancel()
        task = nil
        if engine.isRunning { engine.stop() }
        engine.inputNode.removeTap(onBus: 0)
        lock.lock()
        request?.endAudio()
        request = nil
        // Letting the file go writes its end.
        tape = nil
        lock.unlock()
        guard was else { return }
        // What is played after it, a reciter or the radio, is heard as everywhere else in the app.
        let session = AVAudioSession.sharedInstance()
        try? session.setActive(false, options: .notifyOthersOnDeactivation)
        try? session.setCategory(.playback, mode: .default)
    }

    deinit {
        clock?.invalidate()
        task?.cancel()
        if engine.isRunning { engine.stop() }
    }
}
