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

    private func swipeBack() {
        let w = app.frame.width
        let y = app.frame.height * 0.45
        let edge = CGPoint(x: inEnglish ? 1 : w - 1, y: y)
        let across = CGPoint(x: inEnglish ? w * 0.8 : w * 0.2, y: y)
        if let trouble = Finger.flick(from: edge, to: across, seconds: 0.22) {
            XCTFail("the finger: \(trouble)")
        }
        sleep(1)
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
        swipeBack()
        at("/quran", "swiped back to the screen above")
        swipeBack()
        at("/", "and to the home")
        swipeBack()
        at("/", "where the swipe rests")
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
        swipeBack()
        let back = at("/explore", "swiped back")
        XCTAssertLessThanOrEqual(abs(back - left), 4, "left at \(left), found at \(back)")
        swipeBack()
        at("/", "and to the home")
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
        swipeBack()
        at("/", "one swipe from any tab is the home")
    }

    // ── A closer look (to be taken out again): the finger, told and not judged ──

    private func told(_ screen: XCUIApplication, seconds: TimeInterval = 10) -> String {
        let mark = screen.images.matching(NSPredicate(format: "label BEGINSWITH 'place:'")).firstMatch
        return mark.waitForExistence(timeout: seconds) ? mark.label : "nowhere"
    }

    private func flicks(_ name: String, on screen: XCUIApplication, fromRight: Bool, before: () -> Void) {
        for (seconds, reach) in [(0.12, 0.6), (0.22, 0.8), (0.35, 0.8), (0.6, 0.9)] {
            before()
            let was = told(screen)
            let w = screen.frame.width
            let y = screen.frame.height * 0.45
            let far = w * CGFloat(reach)
            let from = CGPoint(x: fromRight ? w - 1 : 1, y: y)
            let to = CGPoint(x: fromRight ? w - far : far, y: y)
            let trouble = Finger.flick(from: from, to: to, seconds: seconds)
            sleep(2)
            print("BACKCHECK trial \(name) | \(reach) of the way in \(seconds) s | \(was) → \(told(screen)) \(trouble ?? "")")
        }
    }

    func testTrialArabic() {
        openApp()
        tab("اكتشف")
        sleep(1)
        app.swipeUp()
        flicks("arabic", on: app, fromRight: true) { widget("/qadaa"); sleep(3) }
    }

    func testTrialEnglish() {
        openApp(inEnglish: true)
        tab("اكتشف")
        sleep(1)
        app.swipeUp()
        flicks("english", on: app, fromRight: false) { widget("/qadaa"); sleep(3) }
    }

    func testTrialInSafari() {
        let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari")
        safari.terminate()
        safari.open(URL(string: "http://localhost:8123/")!)
        print("BACKCHECK trial safari: opened \(told(safari, seconds: 60))")
        let next = safari.buttons["next"].firstMatch
        guard next.waitForExistence(timeout: 20) else { return }
        flicks("safari", on: safari, fromRight: true) { next.tap(); sleep(1); next.tap(); sleep(1) }
    }
}
