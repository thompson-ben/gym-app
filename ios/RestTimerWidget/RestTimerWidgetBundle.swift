import SwiftUI
import WidgetKit

/// Setmodo's widget extension: only the rest countdown on the lock screen and in the Dynamic
/// Island. No home-screen widgets.
@main
struct RestTimerWidgetBundle: WidgetBundle {
    var body: some Widget {
        RestTimerWidgetLiveActivity()
    }
}
