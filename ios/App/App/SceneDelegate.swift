import UIKit
import Capacitor
import HealthKit
import ActivityKit
import StoreKit

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = SetmodoViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}

/// The app's web view, plus Setmodo's own native plugins (kept in this file so the Xcode
/// project needs no new files).
class SetmodoViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(HealthWorkoutsPlugin())
        bridge?.registerPluginInstance(RestActivityPlugin())
        bridge?.registerPluginInstance(AppReviewPlugin())
    }
}

/// Saves finished workouts to Apple Health as Traditional Strength Training, with estimated active
/// calories when the app sends them (1.3+). Write-only: it asks to save workouts and active energy,
/// and never reads anything from Health. Used by src/lib/native-health.ts.
@objc(HealthWorkoutsPlugin)
public class HealthWorkoutsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "HealthWorkoutsPlugin"
    public let jsName = "HealthWorkouts"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestAuthorization", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveWorkout", returnType: CAPPluginReturnPromise),
    ]

    private let store = HKHealthStore()
    private let energyType = HKQuantityType.quantityType(forIdentifier: .activeEnergyBurned)!

    private func status(for type: HKObjectType) -> String {
        switch store.authorizationStatus(for: type) {
        case .sharingAuthorized: return "granted"
        case .sharingDenied: return "denied"
        default: return "unknown"
        }
    }

    private func shareStatus() -> String { status(for: HKObjectType.workoutType()) }

    @objc func isAvailable(_ call: CAPPluginCall) {
        call.resolve(["available": HKHealthStore.isHealthDataAvailable(), "calories": true])
    }

    @objc func requestAuthorization(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            call.resolve(["status": "unavailable"])
            return
        }
        store.requestAuthorization(toShare: [HKObjectType.workoutType(), energyType], read: nil) { _, _ in
            call.resolve(["status": self.shareStatus(), "calories": self.status(for: self.energyType)])
        }
    }

    @objc func saveWorkout(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable(), shareStatus() == "granted" else {
            call.resolve(["saved": false])
            return
        }
        guard let startMs = call.getDouble("start"), let endMs = call.getDouble("end"), endMs > startMs else {
            call.reject("invalid_range")
            return
        }
        let start = Date(timeIntervalSince1970: startMs / 1000)
        let end = Date(timeIntervalSince1970: endMs / 1000)
        var metadata: [String: Any] = [HKMetadataKeyWorkoutBrandName: "Setmodo"]
        if let id = call.getString("id") { metadata[HKMetadataKeyExternalUUID] = id }
        let kcal = call.getDouble("kcal") ?? 0
        let energyType = self.energyType
        let addCalories = kcal > 0 && store.authorizationStatus(for: energyType) == .sharingAuthorized

        let configuration = HKWorkoutConfiguration()
        configuration.activityType = .traditionalStrengthTraining
        let builder = HKWorkoutBuilder(healthStore: store, configuration: configuration, device: .local())
        builder.beginCollection(withStart: start) { began, _ in
            guard began else {
                call.resolve(["saved": false])
                return
            }
            builder.addMetadata(metadata) { _, _ in
                let finish = {
                    builder.endCollection(withEnd: end) { ended, _ in
                        guard ended else {
                            call.resolve(["saved": false])
                            return
                        }
                        builder.finishWorkout { workout, _ in
                            call.resolve(["saved": workout != nil])
                        }
                    }
                }
                guard addCalories else {
                    finish()
                    return
                }
                // One estimated active-energy sample spanning the workout; Health shows it as the
                // workout's calories (and counts it towards the Move ring).
                let energy = HKQuantitySample(
                    type: energyType,
                    quantity: HKQuantity(unit: .kilocalorie(), doubleValue: kcal),
                    start: start,
                    end: end,
                    metadata: [HKMetadataKeyWasUserEntered: false]
                )
                builder.add([energy]) { _, _ in finish() }
            }
        }
    }
}

/// What the rest countdown on the lock screen shows. Keep identical to the copy in
/// ios/RestTimerWidget/RestTimerWidgetLiveActivity.swift: iOS matches the two by name.
struct RestTimerAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        var startedAt: Date
        var endsAt: Date
        /// "Bench Press · set 3"
        var next: String
    }

    var workoutName: String
}

/// The rest countdown on the lock screen and in the Dynamic Island (a Live Activity, iOS 16.2+),
/// from app 1.4. iOS counts down by itself, so nothing runs while the phone is locked. The site
/// starts it, moves it when the rest changes and ends it (src/lib/native-rest-activity.ts).
@objc(RestActivityPlugin)
public class RestActivityPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "RestActivityPlugin"
    public let jsName = "RestActivity"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "show", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "end", returnType: CAPPluginReturnPromise),
    ]

    @objc func show(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else {
            call.resolve(["shown": false])
            return
        }
        guard ActivityAuthorizationInfo().areActivitiesEnabled,
              let startedMs = call.getDouble("startedAt"),
              let endsMs = call.getDouble("endsAt"),
              endsMs > startedMs
        else {
            call.resolve(["shown": false])
            return
        }
        let startedAt = Date(timeIntervalSince1970: startedMs / 1000)
        let endsAt = Date(timeIntervalSince1970: endsMs / 1000)
        let workoutName = String((call.getString("workoutName") ?? "Workout").prefix(60))
        let next = String((call.getString("next") ?? "").prefix(80))
        let state = RestTimerAttributes.ContentState(startedAt: startedAt, endsAt: endsAt, next: next)
        // From endsAt it shows "Rest over" (the widget reads isStale).
        let content = ActivityContent(state: state, staleDate: endsAt)

        Task {
            let running = Activity<RestTimerAttributes>.activities
            if let current = running.first(where: { $0.attributes.workoutName == workoutName }) {
                await current.update(content)
                for other in running where other.id != current.id {
                    await other.end(nil, dismissalPolicy: .immediate)
                }
                call.resolve(["shown": true])
                return
            }
            for other in running {
                await other.end(nil, dismissalPolicy: .immediate)
            }
            do {
                _ = try Activity.request(attributes: RestTimerAttributes(workoutName: workoutName), content: content, pushType: nil)
                call.resolve(["shown": true])
            } catch {
                call.resolve(["shown": false])
            }
        }
    }

    @objc func end(_ call: CAPPluginCall) {
        guard #available(iOS 16.2, *) else {
            call.resolve()
            return
        }
        Task {
            for activity in Activity<RestTimerAttributes>.activities {
                await activity.end(nil, dismissalPolicy: .immediate)
            }
            call.resolve()
        }
    }
}

/// Apple's own "Enjoying Setmodo?" App Store rating sheet, from app 1.4. The site decides when to
/// ask (after a finished workout, from the 5th one: src/lib/native-review.ts); iOS decides whether
/// the sheet actually appears and shows it at most 3 times a year.
@objc(AppReviewPlugin)
public class AppReviewPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AppReviewPlugin"
    public let jsName = "AppReview"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "request", returnType: CAPPluginReturnPromise),
    ]

    @objc func request(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let scene = UIApplication.shared.connectedScenes
                .first(where: { $0.activationState == .foregroundActive }) as? UIWindowScene
            else {
                call.resolve(["requested": false])
                return
            }
            if #available(iOS 16.0, *) {
                AppStore.requestReview(in: scene)
            } else {
                SKStoreReviewController.requestReview(in: scene)
            }
            call.resolve(["requested": true])
        }
    }
}
