import SwiftUI
import UserNotifications

@main
struct PomodoroApp: App {
    @State private var timer = PomodoroTimer()
    @Environment(\.scenePhase) private var scenePhase

    init() {
        UNUserNotificationCenter.current().delegate = NotificationDelegate.shared
    }

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environment(timer)
                .task { await Notifier.requestAuthorization() }
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { timer.tick() }
        }
    }
}

final class NotificationDelegate: NSObject, UNUserNotificationCenterDelegate {
    static let shared = NotificationDelegate()

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification
    ) async -> UNNotificationPresentationOptions {
        [.banner, .sound]
    }
}
