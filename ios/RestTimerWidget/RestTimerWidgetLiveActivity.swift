import ActivityKit
import SwiftUI
import WidgetKit

/// What the rest countdown shows. Keep identical to the copy in ios/App/App/SceneDelegate.swift:
/// iOS matches the two by name.
struct RestTimerAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        var startedAt: Date
        var endsAt: Date
        /// "Bench Press · set 3"
        var next: String
    }

    var workoutName: String
}

private let lime = Color(red: 195 / 255, green: 237 / 255, blue: 137 / 255)
private let ink = Color(red: 19 / 255, green: 20 / 255, blue: 22 / 255)
private let muted = Color(red: 154 / 255, green: 160 / 255, blue: 166 / 255)

/// The countdown, drawn and ticked by iOS itself (nothing runs in the app while it counts).
private func countdown(_ state: RestTimerAttributes.ContentState) -> Text {
    Text(timerInterval: state.startedAt...max(state.startedAt, state.endsAt), countsDown: true)
}

struct RestTimerWidgetLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: RestTimerAttributes.self) { context in
            LockScreenView(context: context)
                .activityBackgroundTint(ink)
                .activitySystemActionForegroundColor(lime)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Label(context.isStale ? "Rest over" : "Rest", systemImage: "timer")
                        .font(.headline)
                        .foregroundColor(lime)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    if context.isStale {
                        Text("Go 💪").font(.title2.bold()).foregroundColor(lime)
                    } else {
                        countdown(context.state)
                            .font(.title2.bold().monospacedDigit())
                            .multilineTextAlignment(.trailing)
                            .foregroundColor(.white)
                    }
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(alignment: .leading, spacing: 6) {
                        Text("Next: \(context.state.next)")
                            .font(.subheadline.weight(.semibold))
                            .foregroundColor(.white)
                            .lineLimit(1)
                        if !context.isStale {
                            ProgressView(timerInterval: context.state.startedAt...max(context.state.startedAt, context.state.endsAt), countsDown: true) {
                                EmptyView()
                            } currentValueLabel: {
                                EmptyView()
                            }
                            .tint(lime)
                        }
                    }
                }
            } compactLeading: {
                Image(systemName: "timer").foregroundColor(lime)
            } compactTrailing: {
                if context.isStale {
                    Text("Go").font(.caption.bold()).foregroundColor(lime)
                } else {
                    countdown(context.state)
                        .font(.caption.bold().monospacedDigit())
                        .multilineTextAlignment(.trailing)
                        .frame(maxWidth: 44)
                        .foregroundColor(lime)
                }
            } minimal: {
                Image(systemName: "timer").foregroundColor(lime)
            }
            .keylineTint(lime)
        }
    }
}

private struct LockScreenView: View {
    let context: ActivityViewContext<RestTimerAttributes>

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .firstTextBaseline) {
                Text(context.isStale ? "REST OVER" : "REST")
                    .font(.caption.weight(.heavy))
                    .tracking(1.5)
                    .foregroundColor(lime)
                Spacer()
                Text(context.attributes.workoutName)
                    .font(.caption.weight(.semibold))
                    .foregroundColor(muted)
                    .lineLimit(1)
            }
            HStack(alignment: .center) {
                if context.isStale {
                    Text("Next set 💪")
                        .font(.system(size: 34, weight: .heavy))
                        .foregroundColor(.white)
                        .lineLimit(1)
                        .minimumScaleFactor(0.6)
                } else {
                    countdown(context.state)
                        .font(.system(size: 44, weight: .heavy).monospacedDigit())
                        .foregroundColor(.white)
                }
                Spacer()
                Text("setmodo.")
                    .font(.headline.weight(.heavy))
                    .foregroundColor(.white.opacity(0.85))
            }
            if !context.isStale {
                ProgressView(timerInterval: context.state.startedAt...max(context.state.startedAt, context.state.endsAt), countsDown: true) {
                    EmptyView()
                } currentValueLabel: {
                    EmptyView()
                }
                .tint(lime)
            }
            Text("Next: \(context.state.next)")
                .font(.subheadline.weight(.semibold))
                .foregroundColor(.white)
                .lineLimit(1)
        }
        .padding(16)
    }
}
