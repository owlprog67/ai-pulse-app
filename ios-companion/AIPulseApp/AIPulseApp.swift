import BackgroundTasks
import SwiftUI
import UserNotifications

final class PulseNotificationDelegate: NSObject, UNUserNotificationCenterDelegate {
    static let shared = PulseNotificationDelegate()

    // Ensure banners + sound ALWAYS appear even while the app is open on screen!
    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        completionHandler([.banner, .list, .sound, .badge])
    }
}

@main
struct AIPulseApp: App {
    @Environment(\.scenePhase) private var scenePhase
    @StateObject private var client = PulseClient.shared

    init() {
        UNUserNotificationCenter.current().delegate = PulseNotificationDelegate.shared

        BGTaskScheduler.shared.register(
            forTaskWithIdentifier: PulseClient.bgRefreshIdentifier,
            using: nil
        ) { task in
            guard let refreshTask = task as? BGAppRefreshTask else {
                task.setTaskCompleted(success: false)
                return
            }
            PulseClient.scheduleBackgroundRefresh()
            let op = Task {
                await PulseClient.shared.handleBackgroundRefresh()
                refreshTask.setTaskCompleted(success: true)
            }
            refreshTask.expirationHandler = {
                op.cancel()
            }
        }
    }

    var body: some Scene {
        WindowGroup {
            ContentView(client: client)
                .onAppear {
                    client.requestNotificationPermission()
                    client.connect()
                }
                .onChange(of: scenePhase) { newPhase in
                    switch newPhase {
                    case .active:
                        client.connect()
                    case .background:
                        PulseClient.scheduleBackgroundRefresh()
                    default:
                        break
                    }
                }
        }
    }
}
