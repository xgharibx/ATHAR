import UIKit
import XCTest

/// The iPhone's ways back, on the app as it is installed: the swipe from the
/// edge and the arrow on the page, over screens that a widget's link opened and
/// over those the person opened. src/lib/appHistory.ts says where each leads.
///
/// The page writes where it is for this check, as a picture's description
/// («place:/explore y:640»): iphone.sh adds that to the copy it installs.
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

    private func place() -> String {
        mark.exists ? mark.label : "nowhere"
    }

    /// Waits for `path`, and tells how far the page is scrolled there.
    @discardableResult
    private func at(_ path: String, _ what: String, seconds: TimeInterval = 20) -> Int {
        let here = app.images.matching(NSPredicate(format: "label BEGINSWITH %@", "place:\(path) ")).firstMatch
        XCTAssertTrue(here.waitForExistence(timeout: seconds), "\(what): \(place()), not \(path)")
        sleep(1)
        let y = here.label.components(separatedBy: " y:").last ?? ""
        print("BACKCHECK ✓ \(what): \(here.label)")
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
        if let trouble = Finger.flick(from: edge, to: across, seconds: 0.34) {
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
        for attempt in 1...3 {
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
}
