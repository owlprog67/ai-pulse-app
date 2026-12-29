import ActivityKit
import SwiftUI

public struct AIPulseActivityAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        public var projectName: String
        public var stageTitle: String
        public var status: String // "working" | "waiting_for_user" | "done" | "error" | "idle"
        public var progress: Double // 0.0 ... 1.0
        public var stageCount: Int
        public var completedStages: Int
        public var etaEpoch: Double?
        public var lastAction: String
        public var activeCount: Int

        public init(
            projectName: String,
            stageTitle: String,
            status: String,
            progress: Double,
            stageCount: Int = 4,
            completedStages: Int = 0,
            etaEpoch: Double?,
            lastAction: String,
            activeCount: Int
        ) {
            self.projectName = projectName
            self.stageTitle = stageTitle
            self.status = status
            self.progress = progress
            self.stageCount = max(2, stageCount)
            self.completedStages = max(0, completedStages)
            self.etaEpoch = etaEpoch
            self.lastAction = lastAction
            self.activeCount = activeCount
        }

        public var etaDate: Date? {
            guard let etaEpoch else { return nil }
            let date = Date(timeIntervalSince1970: etaEpoch)
            return date > Date() ? date : nil
        }

        public var shortEtaLabel: String {
            if status == "done" { return "OK" }
            if status == "waiting_for_user" { return "!" }
            if status == "error" { return "ERR" }
            guard let etaDate else { return "\(Int(round(progress * 100)))%" }
            let remaining = max(0, Int(etaDate.timeIntervalSinceNow))
            if remaining >= 3600 { return "\(remaining / 3600)h" }
            if remaining >= 60 { return "\(remaining / 60)m" }
            return "\(remaining)s"
        }

        public var statusTitleRu: String {
            switch status {
            case "done": return "Завершено"
            case "error": return "Ошибка"
            case "waiting_for_user": return "Ждёт ответа"
            case "working": return "В работе"
            default: return "Пауза"
            }
        }
    }

    public var projectId: String
    public var agentName: String

    public init(projectId: String, agentName: String) {
        self.projectId = projectId
        self.agentName = agentName
    }
}

public enum BybitPalette {
    public static let canvas = Color(red: 9/255, green: 10/255, blue: 12/255)        // #090A0C
    public static let surface = Color(red: 17/255, green: 18/255, blue: 21/255)     // #111215
    public static let elevated = Color(red: 24/255, green: 26/255, blue: 31/255)    // #181A1F
    public static let amber = Color(red: 247/255, green: 166/255, blue: 0/255)      // #F7A600
    public static let emerald = Color(red: 22/255, green: 199/255, blue: 132/255)   // #16C784
    public static let crimson = Color(red: 246/255, green: 70/255, blue: 93/255)    // #F6465D
    public static let cobalt = Color(red: 59/255, green: 130/255, blue: 246/255)    // #3B82F6
    public static let textPrimary = Color(red: 243/255, green: 244/255, blue: 246/255)
    public static let textMuted = Color(red: 123/255, green: 130/255, blue: 142/255)
    public static let hairline = Color.white.opacity(0.08)

    public static func statusColor(_ status: String) -> Color {
        switch status {
        case "done": return emerald
        case "error": return crimson
        case "waiting_for_user": return cobalt
        case "working": return amber
        default: return textMuted
        }
    }

    public static func statusIcon(_ status: String) -> String {
        switch status {
        case "done": return "checkmark.circle.fill"
        case "error": return "xmark.circle.fill"
        case "waiting_for_user": return "exclamationmark.circle.fill"
        case "working": return "waveform.path.ecg"
        default: return "pause.circle.fill"
        }
    }
}
