import ActivityKit
import BackgroundTasks
import Foundation
import UserNotifications
import WidgetKit

@MainActor
final class PulseClient: ObservableObject {
    static let shared = PulseClient()
    static let bgRefreshIdentifier = "com.aipulse.companion.refresh"

    private static let prevStatusesKey = "ai_pulse_prev_statuses_v1"
    private static let savedMessagesKey = "ai_pulse_saved_chat_msgs_v1"
    private static let savedChatsKey = "ai_pulse_saved_chat_list_v1"

    @Published var serverURL: String {
        didSet { UserDefaults.standard.set(serverURL, forKey: "ai_pulse_server_url") }
    }
    @Published var authToken: String {
        didSet { UserDefaults.standard.set(authToken, forKey: "ai_pulse_auth_token") }
    }
    @Published var autoStartLiveActivity: Bool {
        didSet { UserDefaults.standard.set(autoStartLiveActivity, forKey: "ai_pulse_auto_live") }
    }
    @Published var connected = false
    @Published var activeEndpointLabel: String = ""
    @Published var projects: [PulseProject] = []
    @Published var liveActivityActive = false
    @Published var statusNote: String = "Подключение…"
    @Published var notificationStatusText: String = "Проверка…"

    // Persistent on-phone chat storage (survives app restarts & offline mode)
    @Published var savedChats: [PulseChatSummary] = []
    @Published var chatMessages: [String: [PulseChatMessage]] = [:]
    @Published var thinkingChats: Set<String> = []
    @Published var pcProviders: [PulsePCProvider] = []
    @Published var sendingPrompt = false
    @Published var chatError: String? = nil

    private var activeBaseURL: String
    private var wsTask: URLSessionWebSocketTask?
    private var wsConnected = false
    private var pingTask: Task<Void, Never>?
    private var pollTask: Task<Void, Never>?
    private var currentActivity: Activity<AIPulseActivityAttributes>?
    private var tokenObservationTask: Task<Void, Never>?
    private var previousStatuses: [String: String] = [:]
    private var hasSeededStatuses = false
    private var notifiedTransitions: Set<String> = []
    private var isConnecting = false

    init() {
        let savedUrl = UserDefaults.standard.string(forKey: "ai_pulse_server_url")
        let savedToken = UserDefaults.standard.string(forKey: "ai_pulse_auth_token")
        let initialUrl = (savedUrl?.isEmpty == false ? savedUrl! : PulseDefaults.defaultServerURL)
        self.serverURL = initialUrl
        self.activeBaseURL = initialUrl.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        self.authToken = (savedToken?.isEmpty == false ? savedToken! : PulseDefaults.defaultAuthToken)
        if UserDefaults.standard.object(forKey: "ai_pulse_auto_live") == nil {
            self.autoStartLiveActivity = true
        } else {
            self.autoStartLiveActivity = UserDefaults.standard.bool(forKey: "ai_pulse_auto_live")
        }

        // Restore persisted previous task statuses so background/restart completions STILL trigger notifications!
        if let dict = UserDefaults.standard.dictionary(forKey: Self.prevStatusesKey) as? [String: String], !dict.isEmpty {
            self.previousStatuses = dict
            self.hasSeededStatuses = true
        }

        // Restore persisted chat history & thread list right on phone
        if let data = UserDefaults.standard.data(forKey: Self.savedMessagesKey),
           let decoded = try? JSONDecoder().decode([String: [PulseChatMessage]].self, from: data) {
            self.chatMessages = decoded
        }
        if let data = UserDefaults.standard.data(forKey: Self.savedChatsKey),
           let decoded = try? JSONDecoder().decode([PulseChatSummary].self, from: data) {
            self.savedChats = decoded
        }

        if let existing = Activity<AIPulseActivityAttributes>.activities.first {
            self.currentActivity = existing
            self.liveActivityActive = true
        }
    }

    private func persistChatCache() {
        if let data = try? JSONEncoder().encode(chatMessages) {
            UserDefaults.standard.set(data, forKey: Self.savedMessagesKey)
        }
        if let data = try? JSONEncoder().encode(savedChats) {
            UserDefaults.standard.set(data, forKey: Self.savedChatsKey)
        }
    }

    var activeProjects: [PulseProject] {
        let nowMs = Date().timeIntervalSince1970 * 1000
        return projects.filter { p in
            if p.status == "done" {
                if let completedAt = p.completedAt, nowMs - completedAt < 6000 {
                    return true
                }
                return false
            }
            return true
        }
    }

    var historyProjects: [PulseProject] {
        let nowMs = Date().timeIntervalSince1970 * 1000
        return projects.filter { p in
            guard p.status == "done" else { return false }
            if let completedAt = p.completedAt, nowMs - completedAt < 6000 {
                return false
            }
            return true
        }
    }

    var primaryProject: PulseProject? {
        projects.first(where: { $0.status == "waiting_for_user" || $0.status == "working" || $0.status == "error" })
    }

    var activeCount: Int {
        projects.filter { $0.status == "working" || $0.status == "waiting_for_user" }.count
    }

    func requestNotificationPermission() {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { granted, _ in
            Task { @MainActor in
                self.notificationStatusText = granted ? "Разрешены ✓" : "Выключены в настройках iOS"
            }
        }
    }

    func sendTestNotification() {
        fireLocalNotification(
            title: "Задача выполнена ✓",
            body: "Тестовое уведомление AI Pulse — всё работает отлично!"
        )
    }

    /// Tries primary HTTPS URL, then home Wi-Fi LAN IP, then Tailscale private IP.
    /// Keeps a reliable 3.5s HTTP polling fallback if a VPN blocks WebSocket upgrades.
    func connect() {
        guard !isConnecting else { return }
        isConnecting = true
        statusNote = "Поиск сервера…"

        Task {
            defer { isConnecting = false }
            let ok = await discoverAndSyncState()
            if ok {
                await fetchChatList()
                await fetchPCProviders()
                openWebSocket(baseURL: activeBaseURL)
            }
            startHttpFallbackLoop()
        }
    }

    func disconnect() {
        pollTask?.cancel()
        pingTask?.cancel()
        wsTask?.cancel(with: .goingAway, reason: nil)
        wsTask = nil
        wsConnected = false
        connected = false
        statusNote = "Отключено"
    }

    private func candidateBaseURLs() -> [String] {
        var list: [String] = []
        let primary = serverURL.trimmingCharacters(in: .whitespacesAndNewlines).trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        if !primary.isEmpty && !primary.contains("__AI_PULSE") {
            list.append(primary)
        }
        for fallback in [PulseDefaults.fallbackLanURL, PulseDefaults.fallbackTailscaleURL] {
            if !list.contains(fallback) {
                list.append(fallback)
            }
        }
        return list
    }

    @discardableResult
    func discoverAndSyncState() async -> Bool {
        var lastErr = "Сервер не отвечает"
        for base in candidateBaseURLs() {
            if let snap = await fetchStateFrom(base: base, timeout: 4.0) {
                activeBaseURL = base
                activeEndpointLabel = base.contains("192.168.") ? "Wi-Fi" : base.contains("100.") ? "Tailscale IP" : "HTTPS"
                applyProjects(snap.projects)
                connected = true
                statusNote = "Подключено · \(activeEndpointLabel)"
                return true
            } else {
                lastErr = "Недоступен: \(base)"
            }
        }
        connected = false
        statusNote = lastErr
        return false
    }

    func fetchStateOnce() async {
        if let snap = await fetchStateFrom(base: activeBaseURL, timeout: 5.0) {
            applyProjects(snap.projects)
            connected = true
            if activeEndpointLabel.isEmpty {
                activeEndpointLabel = activeBaseURL.contains("192.168.") ? "Wi-Fi" : "HTTPS"
            }
            statusNote = "Подключено · \(activeEndpointLabel)"
            return
        }
        _ = await discoverAndSyncState()
    }

    private func fetchStateFrom(base: String, timeout: TimeInterval) async -> PulseSnapshot? {
        guard let url = URL(string: "\(base)/api/state?_t=\(Int(Date().timeIntervalSince1970))") else { return nil }
        var req = URLRequest(url: url)
        req.timeoutInterval = timeout
        req.cachePolicy = .reloadIgnoringLocalCacheData
        if !authToken.isEmpty {
            req.setValue("Bearer \(authToken)", forHTTPHeaderField: "Authorization")
        }
        do {
            let (data, response) = try await URLSession.shared.data(for: req)
            guard let http = response as? HTTPURLResponse, http.statusCode == 200 else { return nil }
            return try JSONDecoder().decode(PulseSnapshot.self, from: data)
        } catch {
            return nil
        }
    }

    private func startHttpFallbackLoop() {
        pollTask?.cancel()
        pollTask = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 3_500_000_000)
                guard !Task.isCancelled, let self else { break }
                if !self.wsConnected {
                    await self.fetchStateOnce()
                    if self.connected && !self.wsConnected {
                        self.openWebSocket(baseURL: self.activeBaseURL)
                    }
                }
                // Also keep any thinking Antigravity chats fresh even over HTTP
                for cid in self.thinkingChats {
                    await self.fetchMessages(for: cid)
                }
            }
        }
    }

    private func openWebSocket(baseURL: String) {
        pingTask?.cancel()
        wsTask?.cancel(with: .goingAway, reason: nil)
        wsTask = nil
        wsConnected = false

        let wsScheme = baseURL
            .replacingOccurrences(of: "https://", with: "wss://")
            .replacingOccurrences(of: "http://", with: "ws://")

        guard var components = URLComponents(string: "\(wsScheme)/ws") else { return }
        if !authToken.isEmpty {
            components.queryItems = [URLQueryItem(name: "token", value: authToken)]
        }
        guard let url = components.url else { return }

        let task = URLSession.shared.webSocketTask(with: url)
        self.wsTask = task
        task.resume()
        receiveLoop(task)
        startPingLoop(task)
    }

    // MARK: - Persistent Chat & Live Antigravity Replies

    func fetchPCProviders(force: Bool = false) async {
        let q = force ? "refresh=1&_t=\(Int(Date().timeIntervalSince1970))" : "_t=\(Int(Date().timeIntervalSince1970))"
        guard let url = URL(string: "\(activeBaseURL)/api/pc/providers?\(q)") else { return }
        var req = URLRequest(url: url)
        req.timeoutInterval = 8
        req.cachePolicy = .reloadIgnoringLocalCacheData
        if !authToken.isEmpty {
            req.setValue("Bearer \(authToken)", forHTTPHeaderField: "Authorization")
        }
        if let (data, resp) = try? await URLSession.shared.data(for: req),
           let http = resp as? HTTPURLResponse, http.statusCode == 200,
           let decoded = try? JSONDecoder().decode(PulsePCProvidersResponse.self, from: data),
           let list = decoded.providers {
            self.pcProviders = list
        }
    }

    func saveProviderApiKey(provider: String, apiKey: String) async -> Bool {
        guard let url = URL(string: "\(activeBaseURL)/api/pc/provider-key") else { return false }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.timeoutInterval = 10
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if !authToken.isEmpty {
            req.setValue("Bearer \(authToken)", forHTTPHeaderField: "Authorization")
        }
        req.httpBody = try? JSONSerialization.data(withJSONObject: ["provider": provider, "apiKey": apiKey])
        guard let (_, resp) = try? await URLSession.shared.data(for: req),
              let http = resp as? HTTPURLResponse, http.statusCode == 200 else { return false }
        await fetchPCProviders(force: true)
        return true
    }

    func installHookOnPC(provider: String) async -> String {
        guard let url = URL(string: "\(activeBaseURL)/api/pc/install-hook/\(provider)") else { return "Неверный адрес сервера" }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.timeoutInterval = 10
        if !authToken.isEmpty {
            req.setValue("Bearer \(authToken)", forHTTPHeaderField: "Authorization")
        }
        struct HookResp: Codable { let ok: Bool; let message: String? }
        if let (data, _) = try? await URLSession.shared.data(for: req),
           let decoded = try? JSONDecoder().decode(HookResp.self, from: data) {
            await fetchPCProviders(force: true)
            return decoded.message ?? (decoded.ok ? "Хук записан на ПК ✓" : "Не удалось записать хук")
        }
        return "Нет связи с ПК"
    }

    func fetchChatList() async {
        guard let url = URL(string: "\(activeBaseURL)/api/chats?_t=\(Int(Date().timeIntervalSince1970))") else { return }
        var req = URLRequest(url: url)
        req.timeoutInterval = 6
        req.cachePolicy = .reloadIgnoringLocalCacheData
        if !authToken.isEmpty {
            req.setValue("Bearer \(authToken)", forHTTPHeaderField: "Authorization")
        }
        if let (data, resp) = try? await URLSession.shared.data(for: req),
           let http = resp as? HTTPURLResponse, http.statusCode == 200,
           let decoded = try? JSONDecoder().decode(PulseChatListResponse.self, from: data),
           let list = decoded.chats {
            self.savedChats = list
            for item in list {
                if item.isThinking { thinkingChats.insert(item.id) }
                else { thinkingChats.remove(item.id) }
            }
            persistChatCache()
        }
    }

    func fetchMessages(for projectId: String) async {
        let encodedId = projectId.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? projectId
        guard let url = URL(string: "\(activeBaseURL)/api/chat/\(encodedId)/messages?_t=\(Int(Date().timeIntervalSince1970))") else { return }
        var req = URLRequest(url: url)
        req.timeoutInterval = 8
        req.cachePolicy = .reloadIgnoringLocalCacheData
        if !authToken.isEmpty {
            req.setValue("Bearer \(authToken)", forHTTPHeaderField: "Authorization")
        }
        if let (data, resp) = try? await URLSession.shared.data(for: req),
           let http = resp as? HTTPURLResponse, http.statusCode == 200,
           let decoded = try? JSONDecoder().decode(PulseChatResponse.self, from: data),
           let msgs = decoded.messages {
            let prevCount = chatMessages[projectId]?.filter { $0.role == "assistant" }.count ?? 0
            let nextCount = msgs.filter { $0.role == "assistant" }.count
            chatMessages[projectId] = msgs
            if decoded.isThinking == true {
                thinkingChats.insert(projectId)
            } else {
                thinkingChats.remove(projectId)
            }
            if nextCount > prevCount && prevCount >= 0 && thinkingChats.contains(projectId) == false {
                // Keep saved chats summary synced with latest reply
                updateLocalChatSummary(projectId: projectId, title: decoded.title, messages: msgs, isThinking: false)
            }
            persistChatCache()
        }
    }

    private func updateLocalChatSummary(projectId: String, title: String?, messages: [PulseChatMessage], isThinking: Bool) {
        let resolvedTitle = title ?? savedChats.first(where: { $0.id == projectId })?.title ?? projects.first(where: { $0.id == projectId })?.name ?? messages.first?.text.prefix(44).description ?? "Чат"
        let lastText = messages.last?.text ?? "Нет сообщений"
        let summary = PulseChatSummary(
            id: projectId,
            title: resolvedTitle,
            provider: projectId.hasPrefix("ag-") ? "antigravity" : "ai",
            lastMessage: String(lastText.prefix(110)),
            messageCount: messages.count,
            isThinking: isThinking,
            updatedAt: Date().timeIntervalSince1970 * 1000
        )
        savedChats.removeAll { $0.id == projectId }
        savedChats.insert(summary, at: 0)
        persistChatCache()
    }

    func sendPrompt(projectId: String?, title: String?, prompt: String, provider: String = "antigravity") async -> String? {
        let trimmed = prompt.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return projectId }

        sendingPrompt = true
        chatError = nil
        defer { sendingPrompt = false }

        let endpoint: String
        if let projectId {
            let encodedId = projectId.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? projectId
            endpoint = "\(activeBaseURL)/api/chat/\(encodedId)/send"
        } else {
            endpoint = "\(activeBaseURL)/api/chat/create"
        }

        guard let url = URL(string: endpoint) else { return projectId }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.timeoutInterval = 30
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if !authToken.isEmpty {
            req.setValue("Bearer \(authToken)", forHTTPHeaderField: "Authorization")
        }

        var body: [String: Any] = ["provider": provider, "prompt": trimmed]
        if let title, !title.isEmpty { body["title"] = title }
        req.httpBody = try? JSONSerialization.data(withJSONObject: body)

        do {
            let (data, resp) = try await URLSession.shared.data(for: req)
            guard let http = resp as? HTTPURLResponse, http.statusCode < 500 else {
                chatError = "Сервер вернул ошибку"
                return projectId
            }
            let decoded = try JSONDecoder().decode(PulseChatResponse.self, from: data)
            if !decoded.ok {
                chatError = decoded.error ?? "Не удалось отправить промпт"
                return projectId
            }
            let finalId = decoded.projectId ?? projectId
            if let finalId {
                if let msgs = decoded.messages {
                    chatMessages[finalId] = msgs
                }
                if decoded.isThinking == true {
                    thinkingChats.insert(finalId)
                }
                updateLocalChatSummary(
                    projectId: finalId,
                    title: title ?? decoded.title,
                    messages: chatMessages[finalId] ?? [],
                    isThinking: decoded.isThinking == true
                )
            }
            await fetchStateOnce()
            await fetchChatList()
            return finalId
        } catch {
            chatError = error.localizedDescription
            return projectId
        }
    }

    func confirmProject(id: String) async {
        guard let url = URL(string: "\(activeBaseURL)/api/projects/\(id)/confirm") else { return }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        if !authToken.isEmpty {
            req.setValue("Bearer \(authToken)", forHTTPHeaderField: "Authorization")
        }
        _ = try? await URLSession.shared.data(for: req)
        await fetchStateOnce()
    }

    func toggleDemo() async {
        guard let url = URL(string: "\(activeBaseURL)/api/demo/toggle") else { return }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if !authToken.isEmpty {
            req.setValue("Bearer \(authToken)", forHTTPHeaderField: "Authorization")
        }
        req.httpBody = "{}".data(using: .utf8)
        _ = try? await URLSession.shared.data(for: req)
        await fetchStateOnce()
    }

    // MARK: - Live Activity (Dynamic Island + Lock Screen)

    func startLiveActivity() {
        guard ActivityAuthorizationInfo().areActivitiesEnabled else {
            statusNote = "Включите «Эфир активности» в настройках iOS для AI Pulse"
            return
        }

        if let existing = currentActivity {
            Task { await updateActivity(existing) }
            liveActivityActive = true
            return
        }

        let project = primaryProject ?? projects.first
        let attrs = AIPulseActivityAttributes(
            projectId: project?.id ?? "idle",
            agentName: project?.agent ?? "Antigravity"
        )
        let state = makeContentState(from: project)
        let content = ActivityContent(state: state, staleDate: Date().addingTimeInterval(300))

        do {
            let activity = try Activity.request(attributes: attrs, content: content, pushType: .token)
            currentActivity = activity
            liveActivityActive = true
            observePushToken(for: activity)
        } catch {
            do {
                let activity = try Activity.request(attributes: attrs, content: content, pushType: nil)
                currentActivity = activity
                liveActivityActive = true
            } catch {
                statusNote = "Ошибка Live Activity: \(error.localizedDescription)"
            }
        }
    }

    func stopLiveActivity() {
        tokenObservationTask?.cancel()
        tokenObservationTask = nil
        let activities = Activity<AIPulseActivityAttributes>.activities
        currentActivity = nil
        liveActivityActive = false

        Task {
            for act in activities {
                await act.end(nil, dismissalPolicy: .immediate)
                await unregisterPushToken(activityId: act.id)
            }
        }
    }

    nonisolated static func scheduleBackgroundRefresh() {
        let request = BGAppRefreshTaskRequest(identifier: bgRefreshIdentifier)
        request.earliestBeginDate = Date(timeIntervalSinceNow: 60 * 3)
        try? BGTaskScheduler.shared.submit(request)
    }

    func handleBackgroundRefresh() async {
        await fetchStateOnce()
        await fetchChatList()
        if let act = currentActivity {
            await updateActivity(act)
        }
        WidgetCenter.shared.reloadAllTimelines()
    }

    private func startPingLoop(_ task: URLSessionWebSocketTask) {
        pingTask?.cancel()
        pingTask = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 15_000_000_000)
                guard !Task.isCancelled else { break }
                task.sendPing { error in
                    if error != nil {
                        Task { @MainActor [weak self] in
                            self?.wsConnected = false
                        }
                    }
                }
            }
        }
    }

    private func receiveLoop(_ task: URLSessionWebSocketTask) {
        task.receive { [weak self] result in
            guard let self else { return }
            Task { @MainActor in
                switch result {
                case .success(let message):
                    self.wsConnected = true
                    self.connected = true
                    self.statusNote = "Live · \(self.activeEndpointLabel)"
                    if case .string(let text) = message {
                        self.handleIncomingJSON(text)
                    }
                    self.receiveLoop(task)
                case .failure:
                    self.wsConnected = false
                }
            }
        }
    }

    private func handleIncomingJSON(_ text: String) {
        guard let data = text.data(using: .utf8),
              let envelope = try? JSONDecoder().decode(PulseWireEnvelope.self, from: data) else { return }

        struct SnapshotMsg: Codable { let payload: PulseSnapshot }
        struct ProjectMsg: Codable { let payload: PulseProject }
        struct DeleteMsg: Codable { struct P: Codable { let id: String }; let payload: P }
        struct EventMsg: Codable { let payload: PulseEventPayload }
        struct ChatUpdateMsg: Codable { let payload: PulseChatUpdatePayload }

        if envelope.type == "snapshot", let decoded = try? JSONDecoder().decode(SnapshotMsg.self, from: data) {
            applyProjects(decoded.payload.projects)
        } else if envelope.type == "project_upsert", let decoded = try? JSONDecoder().decode(ProjectMsg.self, from: data) {
            var next = projects.filter { $0.id != decoded.payload.id }
            next.append(decoded.payload)
            applyProjects(next)
        } else if envelope.type == "project_delete", let decoded = try? JSONDecoder().decode(DeleteMsg.self, from: data) {
            let next = projects.filter { $0.id != decoded.payload.id }
            applyProjects(next)
        } else if envelope.type == "event", let decoded = try? JSONDecoder().decode(EventMsg.self, from: data) {
            let ev = decoded.payload
            let dedupKey = "ev-\(ev.projectId)-\(ev.type)-\(Int(Date().timeIntervalSince1970 / 15))"
            if !notifiedTransitions.contains(dedupKey) {
                notifiedTransitions.insert(dedupKey)
                if ev.type == "done" {
                    fireLocalNotification(title: "Задача выполнена ✓", body: "\(ev.title) — всё готово")
                } else if ev.type == "waiting_for_user" {
                    fireLocalNotification(title: "Ждёт вашего ответа", body: ev.message.isEmpty ? ev.title : ev.message)
                } else if ev.type == "error" {
                    fireLocalNotification(title: "Ошибка в задаче", body: "\(ev.title): \(ev.message)")
                }
            }
        } else if envelope.type == "chat_update", let decoded = try? JSONDecoder().decode(ChatUpdateMsg.self, from: data) {
            let upd = decoded.payload
            let prevAssistantCount = chatMessages[upd.projectId]?.filter { $0.role == "assistant" }.count ?? 0
            let nextAssistantCount = upd.messages.filter { $0.role == "assistant" }.count
            chatMessages[upd.projectId] = upd.messages
            if upd.isThinking == true {
                thinkingChats.insert(upd.projectId)
            } else {
                thinkingChats.remove(upd.projectId)
            }
            updateLocalChatSummary(
                projectId: upd.projectId,
                title: upd.title,
                messages: upd.messages,
                isThinking: upd.isThinking == true
            )
            if nextAssistantCount > prevAssistantCount, let reply = upd.messages.last(where: { $0.role == "assistant" }) {
                fireLocalNotification(
                    title: "Ответ в чате · \(upd.title ?? "Antigravity")",
                    body: String(reply.text.prefix(120))
                )
            }
        }
    }

    private func applyProjects(_ incoming: [PulseProject]) {
        let priority: [String: Int] = [
            "waiting_for_user": 0,
            "working": 1,
            "error": 2,
            "idle": 3,
            "done": 4,
        ]
        let sorted = incoming.sorted { a, b in
            let pa = priority[a.status] ?? 5
            let pb = priority[b.status] ?? 5
            if pa != pb { return pa < pb }
            if a.status == "done" {
                return (b.completedAt ?? b.updatedAt) < (a.completedAt ?? a.updatedAt)
            }
            return a.startedAt > b.startedAt
        }

        if hasSeededStatuses {
            for p in sorted {
                if let prev = previousStatuses[p.id], prev != p.status {
                    let dedupKey = "ev-\(p.id)-\(p.status)-\(Int(Date().timeIntervalSince1970 / 15))"
                    if !notifiedTransitions.contains(dedupKey) {
                        notifiedTransitions.insert(dedupKey)
                        if p.status == "done" {
                            fireLocalNotification(title: "Задача выполнена ✓", body: "\(p.name) — всё готово")
                        } else if p.status == "waiting_for_user" {
                            fireLocalNotification(title: "Ждёт вашего ответа", body: p.needsConfirmationPrompt ?? p.name)
                        } else if p.status == "error" {
                            fireLocalNotification(title: "Ошибка в задаче", body: "\(p.name): \(p.lastAction)")
                        }
                    }
                }
            }
        } else {
            hasSeededStatuses = true
        }

        let nextStatuses = Dictionary(uniqueKeysWithValues: sorted.map { ($0.id, $0.status) })
        previousStatuses = nextStatuses
        UserDefaults.standard.set(nextStatuses, forKey: Self.prevStatusesKey)
        self.projects = sorted

        if let activity = currentActivity {
            Task { await updateActivity(activity) }
        } else if autoStartLiveActivity && primaryProject != nil {
            startLiveActivity()
        }
        WidgetCenter.shared.reloadAllTimelines()
    }

    private func updateActivity(_ activity: Activity<AIPulseActivityAttributes>) async {
        let state = makeContentState(from: primaryProject)
        await activity.update(ActivityContent(state: state, staleDate: Date().addingTimeInterval(300)))
    }

    private func makeContentState(from project: PulseProject?) -> AIPulseActivityAttributes.ContentState {
        guard let project else {
            return AIPulseActivityAttributes.ContentState(
                projectName: "Нет активных задач",
                stageTitle: "Все задачи завершены · История: \(historyProjects.count)",
                status: "done",
                progress: 1.0,
                stageCount: 4,
                completedStages: 4,
                etaEpoch: nil,
                lastAction: "Ожидание новой задачи в Antigravity",
                activeCount: 0
            )
        }
        return AIPulseActivityAttributes.ContentState(
            projectName: project.name,
            stageTitle: project.currentStageTitle,
            status: project.status,
            progress: min(1, max(0, project.progress / 100.0)),
            stageCount: max(2, project.stages.count),
            completedStages: project.completedStageCount,
            etaEpoch: project.etaEpochSeconds,
            lastAction: project.lastAction,
            activeCount: activeCount
        )
    }

    private func fireLocalNotification(title: String, body: String) {
        let content = UNMutableNotificationContent()
        content.title = "AI Pulse · \(title)"
        content.body = body
        content.sound = .default
        content.interruptionLevel = .timeSensitive
        let req = UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil)
        UNUserNotificationCenter.current().add(req)
    }

    private func observePushToken(for activity: Activity<AIPulseActivityAttributes>) {
        tokenObservationTask?.cancel()
        tokenObservationTask = Task {
            for await tokenData in activity.pushTokenUpdates {
                let hex = tokenData.map { String(format: "%02x", $0) }.joined()
                await registerPushToken(activityId: activity.id, pushToken: hex)
            }
        }
    }

    private func registerPushToken(activityId: String, pushToken: String) async {
        guard let url = URL(string: "\(activeBaseURL)/api/ios/live-activity-token") else { return }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if !authToken.isEmpty {
            req.setValue("Bearer \(authToken)", forHTTPHeaderField: "Authorization")
        }
        let body: [String: Any] = [
            "activityId": activityId,
            "pushToken": pushToken,
            "bundleId": Bundle.main.bundleIdentifier ?? "com.aipulse.companion",
            "sandbox": false
        ]
        req.httpBody = try? JSONSerialization.data(withJSONObject: body)
        _ = try? await URLSession.shared.data(for: req)
    }

    private func unregisterPushToken(activityId: String) async {
        guard let url = URL(string: "\(activeBaseURL)/api/ios/live-activity-token/\(activityId)") else { return }
        var req = URLRequest(url: url)
        req.httpMethod = "DELETE"
        if !authToken.isEmpty {
            req.setValue("Bearer \(authToken)", forHTTPHeaderField: "Authorization")
        }
        _ = try? await URLSession.shared.data(for: req)
    }
}
