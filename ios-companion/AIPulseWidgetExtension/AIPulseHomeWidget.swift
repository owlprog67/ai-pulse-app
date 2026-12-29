import SwiftUI
import WidgetKit

struct PulseWidgetEntry: TimelineEntry {
    let date: Date
    let summary: PulseWidgetSummary?
}

struct PulseWidgetProvider: TimelineProvider {
    func placeholder(in context: Context) -> PulseWidgetEntry {
        PulseWidgetEntry(date: Date(), summary: nil)
    }

    func getSnapshot(in context: Context, completion: @escaping (PulseWidgetEntry) -> Void) {
        Task {
            let summary = await fetchSummary()
            completion(PulseWidgetEntry(date: Date(), summary: summary))
        }
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<PulseWidgetEntry>) -> Void) {
        Task {
            let summary = await fetchSummary()
            let now = Date()
            let nextRefresh = Calendar.current.date(byAdding: .minute, value: 5, to: now) ?? now.addingTimeInterval(300)
            let entry = PulseWidgetEntry(date: now, summary: summary)
            completion(Timeline(entries: [entry], policy: .after(nextRefresh)))
        }
    }

    private func fetchSummary() async -> PulseWidgetSummary? {
        let base = PulseDefaults.defaultServerURL.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        guard let url = URL(string: "\(base)/api/widget/summary?_t=\(Int(Date().timeIntervalSince1970))") else {
            return nil
        }
        var req = URLRequest(url: url)
        req.timeoutInterval = 8
        req.cachePolicy = .reloadIgnoringLocalCacheData
        req.setValue("Bearer \(PulseDefaults.defaultAuthToken)", forHTTPHeaderField: "Authorization")
        do {
            let (data, _) = try await URLSession.shared.data(for: req)
            return try JSONDecoder().decode(PulseWidgetSummary.self, from: data)
        } catch {
            return nil
        }
    }
}

struct AIPulseHomeWidget: Widget {
    let kind: String = "AIPulseHomeWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: PulseWidgetProvider()) { entry in
            AIPulseHomeWidgetView(entry: entry)
        }
        .configurationDisplayName("AI Pulse")
        .description("Прогресс, чекпоинты и ETA ваших нейросетей в стиле Bybit.")
        .supportedFamilies([.accessoryRectangular, .systemSmall, .systemMedium, .systemLarge])
    }
}

private struct AIPulseHomeWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: PulseWidgetEntry

    var body: some View {
        Group {
            switch family {
            case .accessoryRectangular:
                lockScreenRectangular
            default:
                homeCard
            }
        }
        .modifier(WidgetContainerBgCompat())
    }

    private var lockScreenRectangular: some View {
        ZStack {
            AccessoryWidgetBackground()
            if let p = entry.summary?.primary {
                VStack(alignment: .leading, spacing: 4) {
                    HStack {
                        Text(p.name)
                            .font(.system(size: 13, weight: .bold))
                            .lineLimit(1)
                        Spacer()
                        Text("\(Int(round(p.progress)))%")
                            .font(.system(size: 13, weight: .heavy, design: .monospaced))
                            .monospacedDigit()
                    }
                    WidgetCheckpointBar(
                        total: p.stageCount,
                        completed: p.completedStages,
                        progress: p.progress / 100.0,
                        accent: .white
                    )
                    HStack {
                        Text(p.currentStage)
                            .font(.system(size: 10.5, weight: .semibold))
                            .lineLimit(1)
                        Spacer()
                        Text(PulseDefaults.formatShortEta(p.etaSeconds.map { Int($0) }))
                            .font(.system(size: 11, weight: .bold, design: .monospaced))
                            .monospacedDigit()
                    }
                }
                .padding(.horizontal, 8)
                .padding(.vertical, 5)
            } else {
                VStack(alignment: .leading, spacing: 3) {
                    Text("AI PULSE · Свободно")
                        .font(.system(size: 12.5, weight: .bold))
                    Text("История: \(entry.summary?.doneCount ?? 0)")
                        .font(.system(size: 11, weight: .medium))
                }
                .padding(.horizontal, 8)
            }
        }
    }

    private var homeCard: some View {
        let primary = entry.summary?.primary
        let accent = primary.map { BybitPalette.statusColor($0.status) } ?? BybitPalette.emerald

        return VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("AI PULSE")
                    .font(.system(size: 11.5, weight: .heavy))
                    .foregroundStyle(BybitPalette.amber)
                Spacer()
                Text(entry.date, style: .time)
                    .font(.system(size: 10.5, weight: .semibold, design: .monospaced))
                    .foregroundStyle(BybitPalette.textMuted)
            }

            if let p = primary {
                Text(p.name)
                    .font(.system(size: family == .systemLarge ? 17 : 14.5, weight: .bold))
                    .foregroundStyle(BybitPalette.textPrimary)
                    .lineLimit(family == .systemLarge ? 2 : 1)

                HStack(alignment: .firstTextBaseline) {
                    Text("\(Int(round(p.progress)))%")
                        .font(.system(size: family == .systemLarge ? 24 : 18, weight: .heavy, design: .monospaced))
                        .monospacedDigit()
                        .foregroundStyle(accent)
                    Spacer()
                    Text(PulseDefaults.formatShortEta(p.etaSeconds.map { Int($0) }))
                        .font(.system(size: 13, weight: .bold, design: .monospaced))
                        .monospacedDigit()
                        .foregroundStyle(BybitPalette.textPrimary)
                }

                WidgetCheckpointBar(
                    total: p.stageCount,
                    completed: p.completedStages,
                    progress: p.progress / 100.0,
                    accent: accent
                )

                Text(p.currentStage)
                    .font(.system(size: 11.5, weight: .medium))
                    .foregroundStyle(BybitPalette.textMuted)
                    .lineLimit(1)

                Spacer(minLength: 0)

                HStack(spacing: 6) {
                    Image(systemName: BybitPalette.statusIcon(p.status))
                        .foregroundStyle(accent)
                    Text(p.status == "waiting_for_user" ? "Ждёт ответа" : p.status == "working" ? "В работе" : "Завершено")
                        .font(.system(size: 14, weight: .bold))
                        .foregroundStyle(accent)
                    Spacer()
                    Text("История: \(entry.summary?.doneCount ?? 0)")
                        .font(.system(size: 10.5, design: .monospaced))
                        .foregroundStyle(BybitPalette.textMuted)
                }
            } else {
                Spacer(minLength: 0)
                Text("Нет активных задач")
                    .font(.system(size: 15, weight: .bold))
                    .foregroundStyle(BybitPalette.textPrimary)
                Text("Завершено в истории: \(entry.summary?.doneCount ?? 0)")
                    .font(.system(size: 12))
                    .foregroundStyle(BybitPalette.textMuted)
                Spacer(minLength: 0)
            }
        }
        .padding(14)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(
            LinearGradient(
                colors: [Color(red: 31/255, green: 36/255, blue: 50/255), Color(red: 19/255, green: 23/255, blue: 34/255)],
                startPoint: .top,
                endPoint: .bottom
            )
        )
        .overlay(
            RoundedRectangle(cornerRadius: 20)
                .stroke(accent.opacity(0.85), lineWidth: 2)
        )
    }
}

private struct WidgetCheckpointBar: View {
    let total: Int
    let completed: Int
    let progress: Double
    let accent: Color

    var body: some View {
        let count = max(2, min(8, total))
        let ratio: Double = {
            if completed >= count { return 1.0 }
            let seg = Double(count - 1)
            let pos = min(seg, max(0, completed > 0 ? Double(completed) - 0.3 : progress * seg))
            return min(1, max(0, pos / seg))
        }()

        GeometryReader { geo in
            let w = geo.size.width
            let r: CGFloat = 6
            let span = max(1, w - r * 2)
            ZStack(alignment: .leading) {
                Capsule()
                    .fill(Color.white.opacity(0.22))
                    .frame(width: span, height: 3.5)
                    .offset(x: r)
                Capsule()
                    .fill(accent)
                    .frame(width: span * ratio, height: 3.5)
                    .offset(x: r)
                ForEach(0..<count, id: \.self) { idx in
                    let done = idx < completed
                    let active = !done && idx == completed
                    let x = r + (span * CGFloat(idx)) / CGFloat(count - 1)
                    Circle()
                        .fill(done ? accent : Color(red: 19/255, green: 23/255, blue: 34/255))
                        .frame(width: r * 2, height: r * 2)
                        .overlay(
                            Circle().stroke(done || active ? accent : Color.white.opacity(0.35), lineWidth: active ? 2 : 1.5)
                        )
                        .position(x: x, y: geo.size.height / 2)
                }
            }
        }
        .frame(height: 14)
    }
}

private struct WidgetContainerBgCompat: ViewModifier {
    func body(content: Content) -> some View {
        if #available(iOS 17.0, *) {
            content.containerBackground(for: .widget) {
                Color.clear
            }
        } else {
            content
        }
    }
}
