import ActivityKit
import SwiftUI
import WidgetKit

struct AIPulseLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: AIPulseActivityAttributes.self) { context in
            // Lock Screen Live Activity — exact Bybit matte card with horizontal checkpoints
            LockScreenBybitCardView(context: context)
                .activityBackgroundTint(BybitPalette.surface)
                .activitySystemActionForegroundColor(BybitPalette.amber)
        } dynamicIsland: { context in
            let accent = BybitPalette.statusColor(context.state.status)

            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    VStack(alignment: .leading, spacing: 1) {
                        Text("Задача")
                            .font(.system(size: 10))
                            .foregroundStyle(BybitPalette.textMuted)
                        Text(context.state.projectName)
                            .font(.system(size: 13, weight: .semibold))
                            .foregroundStyle(BybitPalette.textPrimary)
                            .lineLimit(1)
                    }
                    .padding(.leading, 4)
                }

                DynamicIslandExpandedRegion(.trailing) {
                    VStack(alignment: .trailing, spacing: 1) {
                        Text(context.state.status == "done" ? "Агент" : "Осталось")
                            .font(.system(size: 10))
                            .foregroundStyle(BybitPalette.textMuted)
                        if let etaDate = context.state.etaDate, context.state.status == "working" {
                            Text(timerInterval: Date()...etaDate, countsDown: true)
                                .font(.system(size: 12.5, weight: .bold, design: .monospaced))
                                .monospacedDigit()
                                .foregroundStyle(BybitPalette.amber)
                        } else {
                            Text("\(Int(round(context.state.progress * 100)))%")
                                .font(.system(size: 12.5, weight: .bold, design: .monospaced))
                                .monospacedDigit()
                                .foregroundStyle(accent)
                        }
                    }
                    .padding(.trailing, 4)
                }

                DynamicIslandExpandedRegion(.bottom) {
                    VStack(alignment: .leading, spacing: 7) {
                        HorizontalCheckpointView(
                            total: context.state.stageCount,
                            completed: context.state.completedStages,
                            progress: context.state.progress,
                            status: context.state.status
                        )

                        HStack(spacing: 6) {
                            Image(systemName: BybitPalette.statusIcon(context.state.status))
                                .font(.system(size: 14, weight: .semibold))
                                .foregroundStyle(accent)
                            Text(context.state.statusTitleRu)
                                .font(.system(size: 13.5, weight: .bold))
                                .foregroundStyle(accent)
                            Spacer()
                            Text(context.state.stageTitle)
                                .font(.system(size: 11))
                                .foregroundStyle(BybitPalette.textMuted)
                                .lineLimit(1)
                        }
                    }
                    .padding(.horizontal, 6)
                    .padding(.top, 4)
                }
            } compactLeading: {
                Image(systemName: BybitPalette.statusIcon(context.state.status))
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(accent)
                    .padding(.leading, 2)
            } compactTrailing: {
                HStack(spacing: 4) {
                    Gauge(value: min(1, max(0, context.state.progress))) {
                        EmptyView()
                    }
                    .gaugeStyle(.accessoryCircularCapacity)
                    .tint(accent)
                    .frame(width: 15, height: 15)

                    Text(context.state.shortEtaLabel)
                        .font(.system(size: 11, weight: .bold, design: .monospaced))
                        .monospacedDigit()
                        .foregroundStyle(BybitPalette.textPrimary)
                }
                .padding(.trailing, 2)
            } minimal: {
                Gauge(value: min(1, max(0, context.state.progress))) {
                    EmptyView()
                }
                .gaugeStyle(.accessoryCircularCapacity)
                .tint(accent)
                .frame(width: 18, height: 18)
            }
        }
    }
}

private struct HorizontalCheckpointView: View {
    let total: Int
    let completed: Int
    let progress: Double
    let status: String

    var body: some View {
        let count = max(2, min(8, total))
        let accent = BybitPalette.statusColor(status)
        let ratio: Double = {
            if status == "done" || completed >= count { return 1.0 }
            let segments = Double(count - 1)
            let pos = min(segments, max(0, completed > 0 ? Double(completed) - 0.35 : progress * segments))
            return min(1, max(0, pos / segments))
        }()

        GeometryReader { geo in
            let w = geo.size.width
            let r: CGFloat = 6.5
            let span = max(1, w - r * 2)

            ZStack(alignment: .leading) {
                Capsule()
                    .fill(Color.white.opacity(0.14))
                    .frame(width: span, height: 3)
                    .offset(x: r)

                Capsule()
                    .fill(accent)
                    .frame(width: span * ratio, height: 3)
                    .offset(x: r)

                ForEach(0..<count, id: \.self) { idx in
                    let isDone = status == "done" || idx < completed
                    let isActive = !isDone && idx == completed
                    let x = r + (span * CGFloat(idx)) / CGFloat(count - 1)

                    ZStack {
                        Circle()
                            .fill(isDone ? accent : BybitPalette.surface)
                            .frame(width: r * 2, height: r * 2)
                            .overlay(
                                Circle().stroke(
                                    isDone || isActive ? accent : Color.white.opacity(0.24),
                                    lineWidth: isActive ? 2 : 1.5
                                )
                            )
                        if isDone {
                            Image(systemName: "checkmark")
                                .font(.system(size: 7.5, weight: .black))
                                .foregroundStyle(BybitPalette.canvas)
                        } else if isActive {
                            Circle()
                                .fill(accent)
                                .frame(width: 4.5, height: 4.5)
                        }
                    }
                    .position(x: x, y: geo.size.height / 2)
                }
            }
        }
        .frame(height: 16)
    }
}

private struct LockScreenBybitCardView: View {
    let context: ActivityViewContext<AIPulseActivityAttributes>

    var body: some View {
        let accent = BybitPalette.statusColor(context.state.status)

        VStack(alignment: .leading, spacing: 11) {
            // Top row: Task + Title | AI PULSE wordmark
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Задача")
                        .font(.system(size: 11))
                        .foregroundStyle(BybitPalette.textMuted)
                    Text(context.state.projectName)
                        .font(.system(size: 14.5, weight: .semibold))
                        .foregroundStyle(BybitPalette.textPrimary)
                        .lineLimit(1)
                }
                Spacer()
                Text("AI PULSE")
                    .font(.system(size: 12, weight: .bold))
                    .foregroundStyle(BybitPalette.amber)
            }

            // Middle row: % + Stages | Agent / ETA
            HStack {
                HStack(spacing: 6) {
                    Text("\(Int(round(context.state.progress * 100)))%")
                        .font(.system(size: 15, weight: .bold, design: .monospaced))
                        .monospacedDigit()
                        .foregroundStyle(BybitPalette.textPrimary)
                    Text("\(context.state.completedStages)/\(context.state.stageCount) этапов")
                        .font(.system(size: 13))
                        .foregroundStyle(BybitPalette.textMuted)
                }
                Spacer()
                VStack(alignment: .trailing, spacing: 1) {
                    Text(context.state.status == "done" ? "Агент" : "Осталось")
                        .font(.system(size: 10.5))
                        .foregroundStyle(BybitPalette.textMuted)
                    if let etaDate = context.state.etaDate, context.state.status == "working" {
                        Text(timerInterval: Date()...etaDate, countsDown: true)
                            .font(.system(size: 12.5, weight: .semibold, design: .monospaced))
                            .monospacedDigit()
                            .foregroundStyle(BybitPalette.textPrimary)
                    } else {
                        Text(context.attributes.agentName)
                            .font(.system(size: 12.5, weight: .medium))
                            .foregroundStyle(BybitPalette.textPrimary)
                    }
                }
            }

            // Horizontal checkpoint track
            HorizontalCheckpointView(
                total: context.state.stageCount,
                completed: context.state.completedStages,
                progress: context.state.progress,
                status: context.state.status
            )

            // Bottom signature status row (matches Bybit screenshot)
            HStack(spacing: 7) {
                Image(systemName: BybitPalette.statusIcon(context.state.status))
                    .font(.system(size: 17, weight: .semibold))
                    .foregroundStyle(accent)
                Text(context.state.statusTitleRu)
                    .font(.system(size: 16, weight: .bold))
                    .foregroundStyle(accent)
                Spacer()
                Text(context.state.stageTitle)
                    .font(.system(size: 11.5))
                    .foregroundStyle(BybitPalette.textMuted)
                    .lineLimit(1)
            }
        }
        .padding(16)
        .background(BybitPalette.surface)
    }
}
