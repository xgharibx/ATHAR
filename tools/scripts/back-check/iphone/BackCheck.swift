import XCTest

/// The iPhone's ways back, on the app as it is installed: the swipe from the
/// edge and the arrow on the page, over screens that a widget's link opened and
/// over those the person opened. src/lib/appHistory.ts says where each leads.
///
/// The page writes where it is for this check, as a picture's description
/// («place:/explore y:640»): iphone.sh adds that to the copy it installs.
final class BackCheck: XCTestCase {
    private let app = XCUIApplication(bundleIdentifier: "com.athar.adhkar")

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

    /// As a widget opens a screen: a link of the app's own.
    private func widget(_ path: String) {
        app.open(URL(string: "app.athar://open\(path)")!)
    }

    /// Back with a swipe from the right edge: the app reads from right to left.
    private func swipeBack() {
        let edge = app.coordinate(withNormalizedOffset: CGVector(dx: 0.998, dy: 0.45))
        let across = app.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: 0.45))
        edge.press(forDuration: 0.05, thenDragTo: across, withVelocity: .default, thenHoldForDuration: 0)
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
    func testWidgetOverAPage() {
        app.terminate()
        app.launch()
        at("/", "opened", seconds: 60)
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
        sleep(2)
        let back = at("/explore", "swiped back")
        XCTAssertLessThanOrEqual(abs(back - left), 4, "left at \(left), found at \(back)")
        swipeBack()
        at("/", "and to the home")
    }

    /// The tabs stand side by side, and the arrow on a page is the same way back.
    func testTabsAndTheArrow() {
        app.terminate()
        app.launch()
        at("/", "opened", seconds: 60)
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
}
