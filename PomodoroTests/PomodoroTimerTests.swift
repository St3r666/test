import XCTest
@testable import Pomodoro

final class PomodoroTimerTests: XCTestCase {
    private let suiteName = "PomodoroTimerTests"
    private var defaults: UserDefaults!
    private let start = Date(timeIntervalSince1970: 1_800_000_000)

    override func setUp() {
        defaults = UserDefaults(suiteName: suiteName)
        defaults.removePersistentDomain(forName: suiteName)
    }

    private func makeTimer(now: Date? = nil) -> PomodoroTimer {
        PomodoroTimer(defaults: defaults, scheduler: .none, now: now ?? start)
    }

    func testDefaults() {
        let timer = makeTimer()
        XCTAssertEqual(timer.phase, .focus)
        XCTAssertEqual(timer.remaining(at: start), 25 * 60)
        XCTAssertFalse(timer.isRunning)
    }

    func testPauseAndResumeKeepsRemainingTime() {
        let timer = makeTimer()
        timer.start(now: start)
        timer.pause(now: start + 60)
        XCTAssertEqual(timer.remaining(at: start + 600), 24 * 60)
        timer.start(now: start + 600)
        XCTAssertEqual(timer.remaining(at: start + 660), 23 * 60)
    }

    func testFocusCompletionAdvancesToShortBreakAndCounts() {
        let timer = makeTimer()
        timer.start(now: start)
        XCTAssertTrue(timer.tick(now: start + 25 * 60))
        XCTAssertEqual(timer.phase, .shortBreak)
        XCTAssertEqual(timer.todayCount(at: start + 25 * 60), 1)
        XCTAssertFalse(timer.isRunning)
    }

    func testLongBreakAfterConfiguredRounds() {
        let timer = makeTimer()
        timer.focusMinutes = 1
        timer.shortBreakMinutes = 1
        var now = start
        for round in 1...4 {
            XCTAssertEqual(timer.phase, .focus)
            timer.start(now: now); now += 60; timer.tick(now: now)
            if round < 4 {
                XCTAssertEqual(timer.phase, .shortBreak)
                timer.start(now: now); now += 60; timer.tick(now: now)
            }
        }
        XCTAssertEqual(timer.phase, .longBreak)
        XCTAssertEqual(timer.todayCount(at: now), 4)
        timer.skip(now: now)
        XCTAssertEqual(timer.phase, .focus)
        XCTAssertEqual(timer.completedInCycle, 0)
    }

    func testSkipDoesNotCountFocus() {
        let timer = makeTimer()
        timer.start(now: start)
        timer.skip(now: start + 10)
        XCTAssertEqual(timer.phase, .shortBreak)
        XCTAssertEqual(timer.todayCount(at: start), 0)
    }

    func testAutoStartChainsElapsedPhases() {
        let timer = makeTimer()
        timer.autoStartNext = true
        timer.start(now: start)
        timer.tick(now: start + 31 * 60)
        XCTAssertEqual(timer.phase, .focus)
        XCTAssertTrue(timer.isRunning)
        XCTAssertEqual(timer.remaining(at: start + 31 * 60), 24 * 60)
    }

    func testRunningStateSurvivesRelaunch() {
        let timer = makeTimer()
        timer.start(now: start)
        let relaunched = makeTimer(now: start + 300)
        XCTAssertTrue(relaunched.isRunning)
        XCTAssertEqual(relaunched.remaining(at: start + 300), 20 * 60)
    }

    func testTodayCountResetsOnNewDay() {
        let timer = makeTimer()
        timer.start(now: start)
        timer.tick(now: start + 25 * 60)
        XCTAssertEqual(timer.todayCount(at: start + 2 * 86_400), 0)
    }
}
