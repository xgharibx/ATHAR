import UIKit
import XCTest

/// The iPhone's ways back, on the app as it is installed: the swipe from the
/// edge and the arrow on the page, over screens that a widget's link opened and
/// over those the person opened. src/lib/appHistory.ts says where each leads. And
/// what the app remembers: a page left open in a tab, and the one that was open
/// when iOS closed it in the background.
///
/// The page writes where it is for this check, as a picture's description
/// («place:/explore y:640 words:…»): iphone.sh adds that to the copy it installs.
final class BackCheck: XCTestCase {
    private let app = XCUIApplication(bundleIdentifier: "com.athar.adhkar")
    /// The phone in Arabic reads from right to left, and its swipe back starts at the right edge; in English at the left.
    private var inEnglish = false

    override func setUp() {
        continueAfterFailure = false
    }

    private var mark: XCUIElement {
        app.images.matching(NSPredicate(format: "label BEGINSWITH 'place:'")).firstMatch
    }

    /// Where the page is, and how far down: «place:/explore y:640».
    private func place() -> String {
        mark.exists ? mark.label.components(separatedBy: " words:")[0] : "nowhere"
    }

    /// The words that stand on the screen, once it stands still.
    private func words() -> String {
        for _ in 0..<20 {
            if mark.exists, let said = mark.label.components(separatedBy: " words:").last, !said.isEmpty { return said }
            pause(0.5)
        }
        return ""
    }

    /// (Not `sleep`, while something is to be heard of the app: that comes by the run loop.)
    private func pause(_ seconds: TimeInterval) {
        RunLoop.current.run(until: Date(timeIntervalSinceNow: seconds))
    }

    /// Waits for `path`, and tells how far the page is scrolled there.
    @discardableResult
    private func at(_ path: String, _ what: String, seconds: TimeInterval = 20) -> Int {
        let here = app.images.matching(NSPredicate(format: "label BEGINSWITH %@", "place:\(path) ")).firstMatch
        XCTAssertTrue(here.waitForExistence(timeout: seconds), "\(what): \(place()), not \(path)")
        sleep(1)
        let label = here.label
        XCTAssertFalse(label.contains(" moving "), "\(what): the page before has still not left: \(label)")
        print("BACKCHECK ✓ \(what): \(label)")
        let y = label.components(separatedBy: " y:").last?.components(separatedBy: " ").first ?? ""
        return Int(y) ?? -1
    }

    private func openApp(inEnglish english: Bool = false) {
        inEnglish = english
        app.terminate()
        app.launchArguments = english ? ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"] : []
        app.launch()
        at("/", "opened\(english ? " in English" : "")", seconds: 60)
        sleep(1)
    }

    /// As a widget opens a screen: a link of the app's own.
    private func widget(_ path: String) {
        app.open(URL(string: "app.athar://open\(path)")!)
    }

    /// How light the screen is, from 0 to 1.
    private func light() -> Double {
        guard let screen = XCUIScreen.main.screenshot().image.cgImage else { return 0 }
        var pixels = [UInt8](repeating: 0, count: 8 * 16)
        pixels.withUnsafeMutableBytes { raw in
            let small = CGContext(data: raw.baseAddress, width: 8, height: 16, bitsPerComponent: 8, bytesPerRow: 8,
                                  space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue)
            small?.draw(screen, in: CGRect(x: 0, y: 0, width: 8, height: 16))
        }
        return Double(pixels.reduce(0) { $0 + Int($1) }) / Double(pixels.count * 255)
    }

    /// One swipe back, and how light the screen became. The app is dark here: a
    /// screen that turns light while the page slides away is a white sheet, or the
    /// launch screen, in place of the page beneath.
    private func flick(lightest allowed: Double) {
        let w = app.frame.width
        let y = app.frame.height * 0.45
        let edge = CGPoint(x: inEnglish ? 1 : w - 1, y: y)
        let across = CGPoint(x: inEnglish ? w * 0.8 : w * 0.2, y: y)
        if let trouble = Finger.flick(from: edge, to: across, seconds: 0.22) {
            XCTFail("the finger: \(trouble)")
        }
        var lightest = 0.0
        for _ in 0..<5 { lightest = max(lightest, light()) }
        print("BACKCHECK   the screen's light while it slid: \((lightest * 100).rounded()) in 100")
        XCTAssertLessThan(lightest, allowed, "not the page beneath, under the swipe")
    }

    /// Swipes back to `path`. A busy simulator can miss a flick whole: the page has
    /// not moved then, which is told, and the finger tries again. A swipe that led
    /// anywhere else is a wrong answer, and is not tried again.
    @discardableResult
    private func swipeBack(to path: String, _ what: String, lightest: Double = 0.6) -> Int {
        let before = place()
        for attempt in 1...4 {
            flick(lightest: lightest)
            let there = app.images.matching(NSPredicate(format: "label BEGINSWITH %@", "place:\(path) ")).firstMatch
            if there.waitForExistence(timeout: 4) || place() != before { break }
            print("BACKCHECK   (missed: the page did not move; attempt \(attempt))")
        }
        return at(path, what, seconds: 4)
    }

    /// Swipes where the app has the swipe off, or nothing lies beneath: twice, for one may be missed.
    private func swipeStays(at path: String, _ what: String) {
        flick(lightest: 0.6)
        flick(lightest: 0.6)
        at(path, what)
    }

    private func tab(_ name: String) {
        let tab = app.links.matching(NSPredicate(format: "label BEGINSWITH %@", name)).firstMatch
        XCTAssertTrue(tab.waitForExistence(timeout: 20), "the tab \(name)")
        tab.tap()
    }

    /// With a sheet open the swipe is the sheet's: it closes, and the page under it stays where it is.
    func testTheSwipeClosesASheetFirst() {
        openApp()
        tab("اكتشف")
        app.swipeUp()
        sleep(1)
        // A little back up: the quick tasbeeh had stepped aside.
        app.swipeDown(velocity: .slow)
        sleep(2)
        let y = at("/explore", "scrolled down")
        let heard = app.images.matching(NSPredicate(format: "label BEGINSWITH 'heard '")).firstMatch
        // (A button that says it opens a dialog is no "button" to iOS.)
        let tasbeeh = app.descendants(matching: .any).matching(NSPredicate(format: "label == %@", "تسبيح سريع")).firstMatch
        XCTAssertTrue(tasbeeh.waitForExistence(timeout: 10), "the quick tasbeeh's button")
        tasbeeh.tap()
        // (While it is open iOS tells of nothing behind it, nor of the mark that says where the page is.)
        // (Its big button, by a whole word: iOS takes a letter with its shadda for another letter.)
        let sheet = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "اضغط ")).firstMatch
        XCTAssertTrue(sheet.waitForExistence(timeout: 10), "the quick tasbeeh did not open")
        sleep(1)
        for attempt in 1...4 {
            flick(lightest: 0.6)
            sleep(2)
            if !sheet.exists { break }
            print("BACKCHECK   (missed: the sheet did not move; attempt \(attempt))")
        }
        if sheet.exists {
            app.buttons["إغلاق"].firstMatch.tap()
            sleep(2)
            XCTFail("the swipe did not close the sheet; \(heard.label)")
        }
        print("BACKCHECK   the page \(heard.label)")
        XCTAssertEqual(at("/explore", "the sheet closed, and its page stayed"), y)
        swipeBack(to: "/", "the next swipe is the page's again")
    }

    /// The app closed, then opened on a widget's screen: up through the screens above it.
    func testWidgetOpensTheClosedApp() {
        app.terminate()
        widget("/quran/hifz")
        at("/quran/hifz", "a widget opened the closed app", seconds: 60)
        // Never on the screen yet: a sheet of the app's own colour, and not a picture of the launch screen.
        swipeBack(to: "/quran", "swiped back to the screen above", lightest: 0.22)
        swipeBack(to: "/", "and to the home")
        swipeStays(at: "/", "where the swipe rests")
    }

    /// A widget touched while a page is being read: back to that page, where it was.
    private func overAPage() {
        tab("اكتشف")
        at("/explore", "a tab")
        app.swipeUp()
        app.swipeUp()
        sleep(2)
        let left = at("/explore", "scrolled down")
        XCTAssertGreaterThan(left, 200, "the page did not scroll")
        widget("/qadaa")
        at("/qadaa", "a widget opened another page over it")
        let back = swipeBack(to: "/explore", "swiped back")
        XCTAssertLessThanOrEqual(abs(back - left), 4, "left at \(left), found at \(back)")
        swipeBack(to: "/", "and to the home")
        tab("اكتشف")
        let again = at("/explore", "the tab once more")
        XCTAssertLessThanOrEqual(abs(again - left), 4, "left at \(left), opened at \(again)")
    }

    func testWidgetOverAPage() {
        openApp()
        overAPage()
    }

    func testWidgetOverAPageInEnglish() {
        openApp(inEnglish: true)
        overAPage()
    }

    /// The tabs stand side by side, and the arrow on a page is the same way back.
    func testTabsAndTheArrow() {
        openApp()
        for (name, path) in [("القرآن", "/quran"), ("الصلاة", "/prayer-times"), ("اكتشف", "/explore")] {
            tab(name)
            at(path, "the tab \(name)")
        }
        app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "أسماء الله الحسنى")).firstMatch.tap()
        at("/asma", "a page of it")
        app.buttons["رجوع"].firstMatch.tap()
        at("/explore", "the page's arrow")
        swipeBack(to: "/", "one swipe from any tab is the home")
    }

    /// The reader turns the swipe off: it stays there, and yet is shown beneath the page opened over it.
    func testOverAPageWithoutTheSwipe() {
        openApp()
        tab("القرآن")
        at("/quran", "a tab")
        widget("/quran/read/2")
        at("/quran/read/2", "the reader")
        swipeStays(at: "/quran/read/2", "where the swipe is off")
        widget("/qadaa")
        at("/qadaa", "a widget opened another page over it")
        swipeBack(to: "/quran/read/2", "swiped back to the reader")
    }

    /// Each place of the bar keeps what is open in it. (The film of the screen begins a
    /// while after the first test, by name: not this one, whose first swipe is worth a look.)
    /// (By its name alone: one that can be on or off is a switch to iOS, and one of a row of places a tab.)
    private func control(_ name: String) -> XCUIElement {
        let it = app.descendants(matching: .any).matching(NSPredicate(format: "label BEGINSWITH %@", name)).firstMatch
        XCTAssertTrue(it.waitForExistence(timeout: 10), "the control «\(name)»")
        return it
    }

    /// A control with no press of its own is seen to be pressed, and a tap a little beside a small one is its own.
    func testAFingerOnAControl() {
        let felt = app.images.matching(NSPredicate(format: "label BEGINSWITH 'felt:'")).firstMatch
        let middle = CGVector(dx: 0.5, dy: 0.5)
        openApp()
        widget("/asma")
        at("/asma", "a page with a control that had no press of its own")
        control("محفوظة").coordinate(withNormalizedOffset: middle).press(forDuration: 1)
        sleep(1)
        print("BACKCHECK   held: \(felt.label)")
        XCTAssertTrue(felt.label.contains("opacity(0.62)"), "the control does not show that it is pressed: \(felt.label)")
        widget("/seerah")
        at("/seerah", "a page with small controls")
        let chip = control("الولادة")
        let high = chip.frame.height
        chip.coordinate(withNormalizedOffset: middle).withOffset(CGVector(dx: 0, dy: -high / 2 - 6)).tap()
        sleep(1)
        print("BACKCHECK   tapped 6 points above a control \(Int(high)) high: \(felt.label)")
        XCTAssertTrue(felt.label.contains("hit:الولادة"), "a tap 6 points above it went elsewhere: \(felt.label)")
    }

    /// The key of the keyboard is that of a search, and puts the keyboard away.
    func testTheKeyOfASearch() {
        openApp()
        widget("/asma")
        at("/asma", "a page with a search")
        let box = app.webViews.descendants(matching: .any).matching(NSPredicate(format: "label == %@", "بحث في أسماء الله الحسنى")).firstMatch
        XCTAssertTrue(box.waitForExistence(timeout: 10), "the search")
        box.tap()
        let keyboard = app.keyboards.firstMatch
        guard keyboard.waitForExistence(timeout: 10) else {
            // A simulator with the Mac's keyboard joined to it shows none.
            print("BACKCHECK   (no keyboard on the screen: its key was not tried)")
            return
        }
        sleep(1)
        let keys = keyboard.buttons.allElementsBoundByIndex.map { $0.label.isEmpty ? $0.identifier : $0.label }
        print("BACKCHECK   the keys beside the letters: \(keys.joined(separator: ", "))")
        let search = keyboard.buttons.matching(NSPredicate(format: "label ==[c] 'search' OR label == %@ OR identifier ==[c] 'search'", "بحث")).firstMatch
        XCTAssertTrue(search.exists, "no key for a search among: \(keys)")
        search.tap()
        sleep(2)
        XCTAssertFalse(keyboard.exists, "the keyboard is still there")
        at("/asma", "the keyboard was put away")
    }

    func testTheTabKeepsItsPage() {
        openApp()
        tab("القرآن")
        at("/quran", "a tab")
        app.links["البحث في القرآن"].firstMatch.tap()
        at("/quran/search", "a page of it")
        tab("الصلاة")
        at("/prayer-times", "another tab")
        tab("القرآن")
        at("/quran/search", "the first one again, with what was open in it")
        // Laid in the history without having been on the screen: a sheet of the app's own colour, and no picture of another page.
        swipeBack(to: "/quran", "swiped back to its first screen", lightest: 0.22)
        swipeBack(to: "/", "and to the home")
    }

    private let homeScreen = XCUIApplication(bundleIdentifier: "com.apple.springboard")

    private func openByItsIcon() {
        XCUIDevice.shared.press(.home)
        sleep(1)
        let icon = homeScreen.icons["Athar"].firstMatch
        for _ in 0..<4 where !icon.isHittable { homeScreen.swipeLeft() }
        XCTAssertTrue(icon.isHittable, "the app's icon")
        icon.tap()
    }

    /// A page read down, and the words it was left at.
    private func readAPage() -> String {
        openApp()
        tab("اكتشف")
        at("/explore", "a tab")
        app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "أسماء الله الحسنى")).firstMatch.tap()
        at("/asma", "a page of it")
        app.swipeUp()
        app.swipeUp()
        sleep(2)
        XCTAssertGreaterThan(at("/asma", "read down"), 400)
        let left = words()
        XCTAssertFalse(left.isEmpty, "no words on the screen to compare")
        return left
    }

    /// iOS closes an app that is out of sight when it needs the memory: opened again, it is where it was.
    func testIOSClosedIt() {
        let left = readAPage()
        XCUIDevice.shared.press(.home)
        // Time for its saved state, and for the page's storage.
        sleep(8)
        print("BACKCHECK-HOST close the app")
        fflush(stdout)
        XCTAssertTrue(app.wait(for: .notRunning, timeout: 60), "the app was not closed")
        openByItsIcon()
        at("/asma", "opened again by its icon", seconds: 90)
        // The page itself may be a moment behind the app on a simulator.
        let same = app.images.matching(NSPredicate(format: "label BEGINSWITH 'place:/asma ' AND label ENDSWITH %@", " words:\(left)")).firstMatch
        XCTAssertTrue(same.waitForExistence(timeout: 30), "left at «\(left)», now \(mark.exists ? mark.label : "nowhere")")
        print("BACKCHECK ✓ at the same words: \(same.label)")
        swipeBack(to: "/explore", "swiped back to what lay beneath")
        swipeBack(to: "/", "and to the home")
    }

    /// Closed by the person, in the app switcher, it starts at the home.
    func testThePersonClosedIt() {
        _ = readAPage()
        let point = { (x: Double, y: Double) in self.homeScreen.coordinate(withNormalizedOffset: CGVector(dx: x, dy: y)) }
        point(0.5, 0.998).press(forDuration: 0.05, thenDragTo: point(0.5, 0.55), withVelocity: .slow, thenHoldForDuration: 1.5)
        sleep(1)
        point(0.5, 0.45).press(forDuration: 0.05, thenDragTo: point(0.5, 0.01), withVelocity: .fast, thenHoldForDuration: 0)
        XCTAssertTrue(app.wait(for: .notRunning, timeout: 60), "the app was not closed in the switcher")
        openByItsIcon()
        at("/", "opened again by its icon", seconds: 90)
    }
}
