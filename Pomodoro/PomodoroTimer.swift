import Foundation
import Observation
import SwiftUI

enum Phase: String, CaseIterable, Identifiable {
    case focus, shortBreak, longBreak

    var id: String { rawValue }

    var title: String {
        switch self {
        case .focus: "专注"
        case .shortBreak: "短休息"
        case .longBreak: "长休息"
        }
    }

    var color: Color {
        switch self {
        case .focus: Color(red: 0.91, green: 0.30, blue: 0.24)
        case .shortBreak: Color(red: 0.18, green: 0.65, blue: 0.55)
        case .longBreak: Color(red: 0.25, green: 0.47, blue: 0.85)
        }
    }

    var finishedTitle: String {
        switch self {
        case .focus: "番茄完成！"
        case .shortBreak, .longBreak: "休息结束"
        }
    }

    var finishedBody: String {
        switch self {
        case .focus: "干得好，起来活动一下吧。"
        case .shortBreak, .longBreak: "准备好开始下一个番茄了吗？"
        }
    }
}

@Observable
final class PomodoroTimer {
    struct Scheduler {
        var schedule: (Phase, Date) -> Void
        var cancel: () -> Void

        static let live = Scheduler(schedule: Notifier.schedule, cancel: Notifier.cancel)
        static let none = Scheduler(schedule: { _, _ in }, cancel: {})
    }

    private enum Key {
        static let focusMinutes = "focusMinutes"
        static let shortBreakMinutes = "shortBreakMinutes"
        static let longBreakMinutes = "longBreakMinutes"
        static let roundsBeforeLongBreak = "roundsBeforeLongBreak"
        static let autoStartNext = "autoStartNext"
        static let phase = "phase"
        static let endDate = "endDate"
        static let pausedRemaining = "pausedRemaining"
        static let completedInCycle = "completedInCycle"
        static let todayCount = "todayCount"
        static let todayDate = "todayDate"
    }

    var focusMinutes: Int { didSet { settingChanged(Key.focusMinutes, focusMinutes) } }
    var shortBreakMinutes: Int { didSet { settingChanged(Key.shortBreakMinutes, shortBreakMinutes) } }
    var longBreakMinutes: Int { didSet { settingChanged(Key.longBreakMinutes, longBreakMinutes) } }
    var roundsBeforeLongBreak: Int { didSet { settingChanged(Key.roundsBeforeLongBreak, roundsBeforeLongBreak) } }
    var autoStartNext: Bool { didSet { defaults.set(autoStartNext, forKey: Key.autoStartNext) } }

    private(set) var phase: Phase
    private(set) var endDate: Date?
    private(set) var pausedRemaining: TimeInterval?
    private(set) var completedInCycle: Int
    private var storedTodayCount: Int
    private var todayDate: Date

    private let defaults: UserDefaults
    private let scheduler: Scheduler
    private let calendar: Calendar

    init(
        defaults: UserDefaults = .standard,
        scheduler: Scheduler = .live,
        calendar: Calendar = .current,
        now: Date = .now
    ) {
        self.defaults = defaults
        self.scheduler = scheduler
        self.calendar = calendar

        func int(_ key: String, _ fallback: Int) -> Int {
            defaults.object(forKey: key) as? Int ?? fallback
        }

        focusMinutes = int(Key.focusMinutes, 25)
        shortBreakMinutes = int(Key.shortBreakMinutes, 5)
        longBreakMinutes = int(Key.longBreakMinutes, 15)
        roundsBeforeLongBreak = int(Key.roundsBeforeLongBreak, 4)
        autoStartNext = defaults.bool(forKey: Key.autoStartNext)
        phase = defaults.string(forKey: Key.phase).flatMap(Phase.init(rawValue:)) ?? .focus
        endDate = defaults.object(forKey: Key.endDate) as? Date
        pausedRemaining = defaults.object(forKey: Key.pausedRemaining) as? TimeInterval
        completedInCycle = int(Key.completedInCycle, 0)
        storedTodayCount = int(Key.todayCount, 0)
        todayDate = defaults.object(forKey: Key.todayDate) as? Date ?? now

        tick(now: now)
    }

    // MARK: - Derived state

    var isRunning: Bool { endDate != nil }

    func duration(of phase: Phase) -> TimeInterval {
        let minutes = switch phase {
        case .focus: focusMinutes
        case .shortBreak: shortBreakMinutes
        case .longBreak: longBreakMinutes
        }
        return TimeInterval(minutes * 60)
    }

    func remaining(at now: Date = .now) -> TimeInterval {
        if let endDate { return max(0, endDate.timeIntervalSince(now)) }
        return pausedRemaining ?? duration(of: phase)
    }

    func progress(at now: Date = .now) -> Double {
        let total = duration(of: phase)
        guard total > 0 else { return 0 }
        return min(1, max(0, 1 - remaining(at: now) / total))
    }

    func todayCount(at now: Date = .now) -> Int {
        calendar.isDate(todayDate, inSameDayAs: now) ? storedTodayCount : 0
    }

    /// Position of the current focus session within the cycle, 1-based.
    var currentRound: Int { completedInCycle % roundsBeforeLongBreak + 1 }

    // MARK: - Actions

    func start(now: Date = .now) {
        guard !isRunning else { return }
        let end = now.addingTimeInterval(remaining(at: now))
        endDate = end
        pausedRemaining = nil
        scheduler.schedule(phase, end)
        persistRunState()
    }

    func pause(now: Date = .now) {
        guard isRunning else { return }
        pausedRemaining = remaining(at: now)
        endDate = nil
        scheduler.cancel()
        persistRunState()
    }

    func toggle(now: Date = .now) {
        isRunning ? pause(now: now) : start(now: now)
    }

    func reset() {
        endDate = nil
        pausedRemaining = nil
        scheduler.cancel()
        persistRunState()
    }

    /// Ends the current phase early without counting it as a completed focus session.
    func skip(now: Date = .now) {
        scheduler.cancel()
        advance(countFocus: false, now: now, autoStart: false)
    }

    func select(_ newPhase: Phase) {
        guard newPhase != phase else { return }
        phase = newPhase
        reset()
    }

    func resetToday() {
        storedTodayCount = 0
        completedInCycle = 0
        persistStats()
    }

    /// Returns true when a phase finished during this call.
    @discardableResult
    func tick(now: Date = .now) -> Bool {
        var finished = false
        // With auto-start on, several phases may have elapsed while the app was suspended.
        for _ in 0..<100 {
            guard let endDate, now >= endDate else { break }
            advance(countFocus: true, now: endDate, autoStart: autoStartNext)
            finished = true
        }
        return finished
    }

    // MARK: - Private

    private func advance(countFocus: Bool, now: Date, autoStart: Bool) {
        if phase == .focus {
            if countFocus {
                if !calendar.isDate(todayDate, inSameDayAs: now) {
                    storedTodayCount = 0
                }
                todayDate = now
                storedTodayCount += 1
            }
            completedInCycle += 1
            phase = completedInCycle % roundsBeforeLongBreak == 0 ? .longBreak : .shortBreak
        } else {
            if phase == .longBreak { completedInCycle = 0 }
            phase = .focus
        }
        endDate = nil
        pausedRemaining = nil
        persistStats()
        persistRunState()
        if autoStart { start(now: now) }
    }

    private func settingChanged(_ key: String, _ value: Int) {
        defaults.set(value, forKey: key)
        if !isRunning { pausedRemaining = nil; persistRunState() }
    }

    private func persistRunState() {
        defaults.set(phase.rawValue, forKey: Key.phase)
        defaults.set(endDate, forKey: Key.endDate)
        defaults.set(pausedRemaining, forKey: Key.pausedRemaining)
    }

    private func persistStats() {
        defaults.set(completedInCycle, forKey: Key.completedInCycle)
        defaults.set(storedTodayCount, forKey: Key.todayCount)
        defaults.set(todayDate, forKey: Key.todayDate)
    }
}
