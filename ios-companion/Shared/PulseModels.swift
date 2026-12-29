import Foundation

public struct PulseStage: Codable, Identifiable, Hashable {
    public let id: String
    public let title: String
    public let status: String // "pending" | "working" | "waiting_for_user" | "done" | "error"
    public let progress: Double
    public let startedAt: Double?
    public let finishedAt: Double?
    public let durationMs: Double?
    public let etaSeconds: Double?
    public let note: String?
}

public struct PulseProject: Codable, Identifiable, Hashable {
    public let id: String
    public let name: String
    public let agent: String
    public let source: String?
    public let status: String // "working" | "waiting_for_user" | "done" | "error" | "idle"
    public let progress: Double
    public let currentStageIndex: Int
    public let stages: [PulseStage]
    public let lastAction: String
    public let startedAt: Double
    public let updatedAt: Double
    public let completedAt: Double?
    public let etaSeconds: Double?
    public let needsConfirmationPrompt: String?

    public var currentStageTitle: String {
        guard stages.indices.contains(currentStageIndex) else { return lastAction }
        return stages[currentStageIndex].title
    }

    public var completedStageCount: Int {
        stages.filter { $0.status == "done" }.count
    }

    public var etaEpochSeconds: Double? {
        guard let etaSeconds, status == "working" || status == "waiting_for_user" else { return nil }
        return (updatedAt / 1000.0) + etaSeconds
    }

    public func liveRemainingSeconds(now: Date) -> Int? {
        guard let etaSeconds, status == "working" || status == "waiting_for_user" else { return nil }
        let elapsedSinceUpdate = max(0, now.timeIntervalSince1970 - (updatedAt / 1000.0))
        return max(0, Int(etaSeconds - elapsedSinceUpdate))
    }

    public func totalElapsedSeconds(now: Date) -> Int {
        let endSec = (completedAt ?? (now.timeIntervalSince1970 * 1000.0)) / 1000.0
        return max(0, Int(endSec - (startedAt / 1000.0)))
    }
}

public struct PulseSnapshot: Codable {
    public let projects: [PulseProject]
    public let primaryProjectId: String?
    public let demoRunning: Bool
}

public struct PulseWidgetSummary: Codable {
    public struct PrimaryItem: Codable {
        public let id: String
        public let name: String
        public let agent: String
        public let status: String
        public let progress: Double
        public let currentStage: String
        public let stageCount: Int
        public let completedStages: Int
        public let etaSeconds: Double?
        public let elapsedSeconds: Double
        public let lastAction: String
        public let updatedAt: Double
    }

    public let serverTime: Double
    public let activeCount: Int
    public let waitingCount: Int
    public let doneCount: Int
    public let errorCount: Int
    public let primary: PrimaryItem?
}

public struct PulseWireEnvelope: Codable {
    public let type: String
}

public struct PulseChatMessage: Codable, Identifiable, Hashable {
    public let id: String
    public let role: String // "user" | "assistant" | "system"
    public let text: String
    public let timestamp: Double
    public let authorLabel: String?
}

public struct PulseChatResponse: Codable {
    public let ok: Bool
    public let projectId: String?
    public let title: String?
    public let isThinking: Bool?
    public let messages: [PulseChatMessage]?
    public let error: String?
}

public struct PulseChatSummary: Codable, Identifiable, Hashable {
    public let id: String
    public let title: String
    public let provider: String
    public let lastMessage: String
    public let messageCount: Int
    public let isThinking: Bool
    public let updatedAt: Double
}

public struct PulseChatListResponse: Codable {
    public let ok: Bool
    public let chats: [PulseChatSummary]?
}

public struct PulseEventPayload: Codable {
    public let id: String
    public let projectId: String
    public let type: String // "done" | "waiting_for_user" | "error" | ...
    public let title: String
    public let message: String
}

public struct PulseChatUpdatePayload: Codable {
    public let projectId: String
    public let title: String?
    public let isThinking: Bool?
    public let messages: [PulseChatMessage]
}

public struct PulsePCProvider: Codable, Identifiable, Hashable {
    public let id: String // "antigravity" | "claude" | "gemini" | "codex" | "chatgpt" | "grok"
    public let name: String
    public let installed: Bool
    public let connectionType: String
    public let binaryPath: String?
    public let detail: String
    public let canRunLocally: Bool
    public let hasApiKey: Bool?

    public var isReady: Bool {
        installed || (hasApiKey == true)
    }
}

public struct PulsePCProvidersResponse: Codable {
    public let ok: Bool
    public let providers: [PulsePCProvider]?
}

public enum PulseDefaults {
    public static let defaultServerURL = "__AI_PULSE_URL__"
    public static let fallbackLanURL = "http://192.168.1.100:4789"
    public static let fallbackTailscaleURL = ""
    public static let defaultAuthToken = "__AI_PULSE_TOKEN__"
    public static let appGroupId = "group.com.aipulse.companion"

    public static func formatShortEta(_ seconds: Int?) -> String {
        guard let seconds else { return "—" }
        let s = max(0, seconds)
        let h = s / 3600
        let m = (s % 3600) / 60
        let rem = s % 60
        if h > 0 { return String(format: "%dч %02dм", h, m) }
        if m > 0 { return String(format: "~%dм %02dс", m, rem) }
        return String(format: "~%dс", rem)
    }

    public static func formatClock(_ seconds: Int) -> String {
        let s = max(0, seconds)
        let h = s / 3600
        let m = (s % 3600) / 60
        let rem = s % 60
        if h > 0 { return String(format: "%02d:%02d:%02d", h, m, rem) }
        return String(format: "%02d:%02d", m, rem)
    }
}
