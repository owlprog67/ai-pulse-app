import SwiftUI

struct ContentView: View {
    @ObservedObject var client: PulseClient
    @State private var selectedTab: Int = 0 // 0 = Активные, 1 = Чаты, 2 = Нейросети, 3 = История
    @State private var expandedIds: Set<String> = []
    @State private var showSettings = false
    @State private var showChatSheet = false
    @State private var activeChatId: String? = nil
    @State private var activeChatTitle: String = "Новый чат"
    @State private var activeChatProvider: String = "antigravity"
    @State private var connectingProvider: PulsePCProvider? = nil

    var body: some View {
        TimelineView(.periodic(from: .now, by: 1)) { timeline in
            ZStack {
                BybitPalette.canvas.ignoresSafeArea()

                VStack(spacing: 0) {
                    topBar
                    Divider().overlay(BybitPalette.hairline)

                    ScrollView {
                        VStack(spacing: 14) {
                            if selectedTab != 2 {
                                liveActivityBanner
                            }

                            if selectedTab == 0 {
                                activeTabContent(now: timeline.date)
                            } else if selectedTab == 1 {
                                chatsTabContent
                            } else if selectedTab == 2 {
                                neuralNetworksTabContent
                            } else {
                                historyTabContent(now: timeline.date)
                            }
                        }
                        .padding(.horizontal, 16)
                        .padding(.top, 14)
                        .padding(.bottom, 32)
                    }
                    .refreshable {
                        await client.fetchStateOnce()
                        await client.fetchChatList()
                        await client.fetchPCProviders(force: true)
                    }
                }
            }
            .preferredColorScheme(.dark)
            .sheet(isPresented: $showSettings) {
                SettingsSheet(client: client)
            }
            .sheet(isPresented: $showChatSheet) {
                MobileChatSheet(
                    client: client,
                    initialProjectId: activeChatId,
                    initialTitle: activeChatTitle,
                    initialProvider: activeChatProvider
                )
            }
            .sheet(item: $connectingProvider) { prov in
                ProviderConnectSheet(
                    client: client,
                    provider: prov,
                    onStartChat: { pid in
                        connectingProvider = nil
                        openChat(id: nil, title: "Чат · \(prov.name)", provider: pid)
                    }
                )
            }
        }
    }

    private func openChat(id: String?, title: String, provider: String = "antigravity") {
        activeChatId = id
        activeChatTitle = title
        activeChatProvider = provider
        showChatSheet = true
    }

    // Clean top bar WITHOUT redundant app logo inside the app
    private var topBar: some View {
        VStack(spacing: 10) {
            HStack(spacing: 10) {
                HStack(spacing: 8) {
                    Circle()
                        .fill(client.connected ? BybitPalette.emerald : BybitPalette.crimson)
                        .frame(width: 8, height: 8)

                    VStack(alignment: .leading, spacing: 1) {
                        HStack(spacing: 0) {
                            Text("AI PULS")
                                .foregroundStyle(BybitPalette.textPrimary)
                            Text("E")
                                .foregroundStyle(BybitPalette.amber)
                        }
                        .font(.system(size: 16, weight: .bold))
                        .tracking(0.8)

                        Text(client.connected ? "Онлайн · \(client.activeEndpointLabel)" : "Подключение…")
                            .font(.system(size: 10.5))
                            .foregroundStyle(client.connected ? BybitPalette.emerald : BybitPalette.textMuted)
                    }
                }

                Spacer()

                HStack(spacing: 8) {
                    Button(action: { openChat(id: nil, title: "Новый чат", provider: "antigravity") }) {
                        Image(systemName: "plus")
                            .font(.system(size: 15, weight: .bold))
                            .foregroundStyle(BybitPalette.canvas)
                            .frame(width: 34, height: 34)
                            .background(BybitPalette.amber)
                            .clipShape(RoundedRectangle(cornerRadius: 10))
                    }

                    Button(action: { showSettings = true }) {
                        Image(systemName: "slider.horizontal.3")
                            .font(.system(size: 15, weight: .semibold))
                            .foregroundStyle(BybitPalette.textPrimary)
                            .frame(width: 34, height: 34)
                            .background(Color(red: 20/255, green: 22/255, blue: 27/255))
                            .clipShape(RoundedRectangle(cornerRadius: 10))
                            .overlay(RoundedRectangle(cornerRadius: 10).stroke(BybitPalette.hairline, lineWidth: 1))
                    }
                }
            }

            // 4-tab switch: Активные | Чаты | Нейросети | История
            HStack(spacing: 2) {
                tabButton(title: "Задачи", count: client.activeProjects.count, index: 0, highlightCount: true)
                tabButton(title: "Чаты", count: client.savedChats.count, index: 1, highlightCount: true)
                tabButton(
                    title: "Нейросети",
                    count: client.pcProviders.filter { $0.isReady }.count,
                    index: 2,
                    highlightCount: true
                )
                tabButton(title: "История", count: client.historyProjects.count, index: 3, highlightCount: false)
            }
            .padding(3)
            .background(Color(red: 20/255, green: 22/255, blue: 27/255))
            .clipShape(RoundedRectangle(cornerRadius: 11))
            .overlay(RoundedRectangle(cornerRadius: 11).stroke(BybitPalette.hairline, lineWidth: 1))
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 10)
    }

    private func tabButton(title: String, count: Int, index: Int, highlightCount: Bool) -> some View {
        let active = selectedTab == index
        return Button(action: {
            withAnimation(.easeOut(duration: 0.18)) {
                selectedTab = index
            }
            if index == 1 {
                Task { await client.fetchChatList() }
            } else if index == 2 {
                Task { await client.fetchPCProviders(force: true) }
            }
        }) {
            HStack(spacing: 4) {
                Text(title)
                    .font(.system(size: 11.5, weight: .semibold))
                    .foregroundStyle(active ? BybitPalette.textPrimary : BybitPalette.textMuted)
                    .lineLimit(1)
                if count > 0 {
                    Text("\(count)")
                        .font(.system(size: 10.5, weight: .bold, design: .monospaced))
                        .monospacedDigit()
                        .foregroundStyle(active && highlightCount ? BybitPalette.amber : BybitPalette.textMuted)
                }
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 7)
            .background(active ? Color(red: 33/255, green: 36/255, blue: 44/255) : Color.clear)
            .clipShape(RoundedRectangle(cornerRadius: 8))
        }
    }

    // MARK: - Нейросети Tab (Add & Connect Claude, Gemini, Codex, AntiGravity, ChatGPT, Grok)

    private var displayedProviders: [PulsePCProvider] {
        if !client.pcProviders.isEmpty { return client.pcProviders }
        return [
            PulsePCProvider(id: "antigravity", name: "AntiGravity", installed: client.connected, connectionType: "Native Antigravity Language Server", binaryPath: nil, detail: "Авто-подхват чатов и чекпоинтов с ПК", canRunLocally: client.connected, hasApiKey: false),
            PulsePCProvider(id: "claude", name: "Claude", installed: false, connectionType: "Claude Code Hooks + Anthropic API", binaryPath: nil, detail: "Подключите Claude Code на ПК или API-ключ", canRunLocally: false, hasApiKey: false),
            PulsePCProvider(id: "gemini", name: "Gemini", installed: false, connectionType: "Gemini CLI + Google AI API", binaryPath: nil, detail: "Подключите Gemini CLI на ПК или API-ключ", canRunLocally: false, hasApiKey: false),
            PulsePCProvider(id: "codex", name: "Codex", installed: false, connectionType: "OpenAI Codex CLI + config.toml", binaryPath: nil, detail: "Подключите Codex CLI на ПК или OpenAI ключ", canRunLocally: false, hasApiKey: false),
            PulsePCProvider(id: "chatgpt", name: "ChatGPT", installed: false, connectionType: "ChatGPT Desktop + OpenAI API", binaryPath: nil, detail: "Подключите ChatGPT на ПК или OpenAI ключ", canRunLocally: false, hasApiKey: false),
            PulsePCProvider(id: "grok", name: "Grok", installed: false, connectionType: "xAI Grok CLI + xAI API", binaryPath: nil, detail: "Подключите Grok CLI на ПК или xAI ключ", canRunLocally: false, hasApiKey: false),
        ]
    }

    @ViewBuilder
    private var neuralNetworksTabContent: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                VStack(alignment: .leading, spacing: 3) {
                    Text("Ваши нейросети")
                        .font(.system(size: 16, weight: .bold))
                        .foregroundStyle(BybitPalette.textPrimary)
                    Text("Добавляйте и подключайте модели со своего ПК — Claude, Gemini, Codex, ChatGPT, Grok работают наравне с AntiGravity.")
                        .font(.system(size: 12))
                        .foregroundStyle(BybitPalette.textMuted)
                }
                Spacer()
                Button(action: { Task { await client.fetchPCProviders(force: true) } }) {
                    Image(systemName: "arrow.clockwise")
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(BybitPalette.amber)
                        .frame(width: 32, height: 32)
                        .background(BybitPalette.amber.opacity(0.14))
                        .clipShape(RoundedRectangle(cornerRadius: 9))
                }
            }
            .padding(.horizontal, 2)

            ForEach(displayedProviders) { prov in
                let accent = providerAccentColor(prov.id)
                VStack(alignment: .leading, spacing: 12) {
                    HStack(spacing: 12) {
                        ZStack {
                            RoundedRectangle(cornerRadius: 11)
                                .fill(prov.id == "chatgpt" ? Color.white : accent.opacity(0.16))
                                .frame(width: 40, height: 40)
                            Image(systemName: providerSymbol(prov.id))
                                .font(.system(size: 17, weight: .semibold))
                                .foregroundStyle(prov.id == "chatgpt" ? Color.black : accent)
                        }

                        VStack(alignment: .leading, spacing: 3) {
                            HStack(spacing: 6) {
                                Text(prov.name)
                                    .font(.system(size: 15.5, weight: .bold))
                                    .foregroundStyle(BybitPalette.textPrimary)

                                Text(prov.isReady ? "Подключено" : "Не подключено")
                                    .font(.system(size: 10.5, weight: .semibold))
                                    .foregroundStyle(prov.isReady ? BybitPalette.emerald : BybitPalette.textMuted)
                                    .padding(.horizontal, 7)
                                    .padding(.vertical, 2.5)
                                    .background(prov.isReady ? BybitPalette.emerald.opacity(0.14) : Color.white.opacity(0.06))
                                    .clipShape(Capsule())
                            }
                            Text(prov.connectionType)
                                .font(.system(size: 11.5))
                                .foregroundStyle(accent)
                                .lineLimit(1)
                        }

                        Spacer()
                    }

                    Text(prov.detail)
                        .font(.system(size: 12))
                        .foregroundStyle(BybitPalette.textMuted)

                    HStack(spacing: 8) {
                        Button(action: { connectingProvider = prov }) {
                            Text(prov.isReady ? "Настроить на ПК" : "Добавить и подключить")
                                .font(.system(size: 12.5, weight: .semibold))
                                .foregroundStyle(prov.isReady ? BybitPalette.textPrimary : (prov.id == "chatgpt" ? Color.black : BybitPalette.canvas))
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 9)
                                .background(prov.isReady ? Color.white.opacity(0.07) : accent)
                                .clipShape(RoundedRectangle(cornerRadius: 10))
                        }

                        if prov.isReady {
                            Button(action: { openChat(id: nil, title: "Чат · \(prov.name)", provider: prov.id) }) {
                                Text("Чат")
                                    .font(.system(size: 12.5, weight: .bold))
                                    .foregroundStyle(prov.id == "chatgpt" ? Color.black : BybitPalette.canvas)
                                    .padding(.horizontal, 16)
                                    .padding(.vertical, 9)
                                    .background(accent)
                                    .clipShape(RoundedRectangle(cornerRadius: 10))
                            }
                        }
                    }
                }
                .padding(14)
                .background(BybitPalette.surface)
                .clipShape(RoundedRectangle(cornerRadius: 17))
                .overlay(
                    RoundedRectangle(cornerRadius: 17)
                        .stroke(prov.isReady ? accent.opacity(0.35) : BybitPalette.hairline, lineWidth: 1)
                )
            }
        }
    }

    private func providerAccentColor(_ id: String) -> Color {
        switch id {
        case "claude": return Color(red: 232/255, green: 112/255, blue: 66/255)
        case "gemini": return Color(red: 16/255, green: 185/255, blue: 129/255)
        case "codex": return Color(red: 212/255, green: 212/255, blue: 216/255)
        case "chatgpt": return Color.white
        case "grok": return Color(red: 56/255, green: 189/255, blue: 248/255)
        default: return BybitPalette.amber
        }
    }

    private func providerSymbol(_ id: String) -> String {
        switch id {
        case "claude": return "sun.max.fill"
        case "gemini": return "sparkle"
        case "codex": return "terminal.fill"
        case "chatgpt": return "hexagon.fill"
        case "grok": return "circle.slash"
        default: return "bolt.fill"
        }
    }

    private var liveActivityBanner: some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 6) {
                    Circle()
                        .fill(client.liveActivityActive ? BybitPalette.emerald : BybitPalette.amber)
                        .frame(width: 7, height: 7)
                    Text(client.liveActivityActive ? "Экран блокировки активен" : "Dynamic Island и экран блокировки")
                        .font(.system(size: 13.5, weight: .semibold))
                        .foregroundStyle(BybitPalette.textPrimary)
                }
                Text(client.statusNote)
                    .font(.system(size: 11.5))
                    .foregroundStyle(BybitPalette.textMuted)
                    .lineLimit(1)
            }

            Spacer()

            Button(action: {
                if client.liveActivityActive {
                    client.stopLiveActivity()
                } else {
                    client.startLiveActivity()
                }
            }) {
                Text(client.liveActivityActive ? "Стоп" : "Включить")
                    .font(.system(size: 12.5, weight: .bold))
                    .padding(.horizontal, 14)
                    .padding(.vertical, 8)
                    .background(client.liveActivityActive ? BybitPalette.crimson.opacity(0.18) : BybitPalette.amber)
                    .foregroundStyle(client.liveActivityActive ? BybitPalette.crimson : BybitPalette.canvas)
                    .clipShape(RoundedRectangle(cornerRadius: 9))
            }
        }
        .padding(14)
        .background(BybitPalette.surface)
        .clipShape(RoundedRectangle(cornerRadius: 16))
        .overlay(
            RoundedRectangle(cornerRadius: 16)
                .stroke(client.liveActivityActive ? BybitPalette.emerald.opacity(0.35) : BybitPalette.amber.opacity(0.35), lineWidth: 1)
        )
    }

    @ViewBuilder
    private var chatsTabContent: some View {
        if client.savedChats.isEmpty {
            VStack(spacing: 10) {
                Image(systemName: "bubble.left.and.bubble.right.fill")
                    .font(.system(size: 30))
                    .foregroundStyle(BybitPalette.amber)
                Text("Нет сохранённых чатов")
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundStyle(BybitPalette.textPrimary)
                Text("Создайте новый чат — все сообщения и ответы сохраняются в одном непрерывном диалоге.")
                    .font(.system(size: 12.5))
                    .foregroundStyle(BybitPalette.textMuted)
                    .multilineTextAlignment(.center)
                Button("Новый чат") {
                    openChat(id: nil, title: "Новый чат", provider: "antigravity")
                }
                .font(.system(size: 13.5, weight: .bold))
                .padding(.horizontal, 18)
                .padding(.vertical, 10)
                .background(BybitPalette.amber)
                .foregroundStyle(BybitPalette.canvas)
                .clipShape(RoundedRectangle(cornerRadius: 10))
                .padding(.top, 4)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 36)
            .padding(.horizontal, 20)
            .background(BybitPalette.surface)
            .clipShape(RoundedRectangle(cornerRadius: 18))
            .overlay(RoundedRectangle(cornerRadius: 18).stroke(BybitPalette.hairline, lineWidth: 1))
        } else {
            ForEach(client.savedChats) { chat in
                let accent = providerAccentColor(chat.provider)
                Button(action: { openChat(id: chat.id, title: chat.title, provider: chat.provider) }) {
                    HStack(spacing: 12) {
                        ZStack {
                            RoundedRectangle(cornerRadius: 11)
                                .fill(accent.opacity(0.14))
                                .frame(width: 40, height: 40)
                            Image(systemName: chat.isThinking ? "ellipsis.bubble.fill" : providerSymbol(chat.provider))
                                .font(.system(size: 16))
                                .foregroundStyle(chat.isThinking ? BybitPalette.emerald : accent)
                        }

                        VStack(alignment: .leading, spacing: 4) {
                            HStack {
                                Text(chat.title)
                                    .font(.system(size: 14.5, weight: .semibold))
                                    .foregroundStyle(BybitPalette.textPrimary)
                                    .lineLimit(1)
                                Spacer()
                                if chat.isThinking || client.thinkingChats.contains(chat.id) {
                                    Text("Отвечает…")
                                        .font(.system(size: 10.5, weight: .bold))
                                        .foregroundStyle(BybitPalette.emerald)
                                        .padding(.horizontal, 7)
                                        .padding(.vertical, 3)
                                        .background(BybitPalette.emerald.opacity(0.14))
                                        .clipShape(Capsule())
                                } else {
                                    Text("\(chat.messageCount) сообщ.")
                                        .font(.system(size: 11, design: .monospaced))
                                        .foregroundStyle(BybitPalette.textMuted)
                                }
                            }
                            Text(chat.lastMessage)
                                .font(.system(size: 12.5))
                                .foregroundStyle(BybitPalette.textMuted)
                                .lineLimit(2)
                                .multilineTextAlignment(.leading)
                        }

                        Image(systemName: "chevron.right")
                            .font(.system(size: 12, weight: .semibold))
                            .foregroundStyle(BybitPalette.textMuted)
                    }
                    .padding(14)
                    .background(BybitPalette.surface)
                    .clipShape(RoundedRectangle(cornerRadius: 16))
                    .overlay(RoundedRectangle(cornerRadius: 16).stroke(BybitPalette.hairline, lineWidth: 1))
                }
            }
        }
    }

    @ViewBuilder
    private func activeTabContent(now: Date) -> some View {
        if client.activeProjects.isEmpty {
            VStack(spacing: 10) {
                Image(systemName: "checkmark.circle.fill")
                    .font(.system(size: 34))
                    .foregroundStyle(BybitPalette.emerald)
                Text("Нет активных задач")
                    .font(.system(size: 16, weight: .semibold))
                    .foregroundStyle(BybitPalette.textPrimary)
                Text("Когда задача завершится, на телефон сразу придёт уведомление. Подключить Claude, Gemini или Grok можно в «Нейросети».")
                    .font(.system(size: 12.5))
                    .foregroundStyle(BybitPalette.textMuted)
                    .multilineTextAlignment(.center)
                HStack(spacing: 10) {
                    Button("Нейросети") {
                        selectedTab = 2
                        Task { await client.fetchPCProviders(force: true) }
                    }
                    .font(.system(size: 13, weight: .semibold))
                    .padding(.horizontal, 14)
                    .padding(.vertical, 9)
                    .background(BybitPalette.elevated)
                    .foregroundStyle(BybitPalette.textPrimary)
                    .clipShape(RoundedRectangle(cornerRadius: 10))

                    Button("Новый чат") {
                        openChat(id: nil, title: "Новый чат", provider: "antigravity")
                    }
                    .font(.system(size: 13, weight: .bold))
                    .padding(.horizontal, 14)
                    .padding(.vertical, 9)
                    .background(BybitPalette.amber)
                    .foregroundStyle(BybitPalette.canvas)
                    .clipShape(RoundedRectangle(cornerRadius: 10))
                }
                .padding(.top, 4)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 36)
            .padding(.horizontal, 20)
            .background(BybitPalette.surface)
            .clipShape(RoundedRectangle(cornerRadius: 18))
            .overlay(RoundedRectangle(cornerRadius: 18).stroke(BybitPalette.hairline, lineWidth: 1))
        } else {
            ForEach(client.activeProjects) { project in
                BybitTaskCard(
                    project: project,
                    now: now,
                    expanded: expandedIds.contains(project.id),
                    onToggleExpand: {
                        withAnimation(.easeOut(duration: 0.2)) {
                            if expandedIds.contains(project.id) {
                                expandedIds.remove(project.id)
                            } else {
                                expandedIds.insert(project.id)
                            }
                        }
                    },
                    onConfirm: {
                        Task { await client.confirmProject(id: project.id) }
                    },
                    onOpenChat: {
                        openChat(id: project.id, title: project.name, provider: inferProvider(project.id))
                    }
                )
            }
        }
    }

    @ViewBuilder
    private func historyTabContent(now: Date) -> some View {
        if client.historyProjects.isEmpty {
            VStack(spacing: 8) {
                Image(systemName: "clock.arrow.circlepath")
                    .font(.system(size: 28))
                    .foregroundStyle(BybitPalette.textMuted)
                Text("История пока пуста")
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(BybitPalette.textPrimary)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 40)
            .background(BybitPalette.surface)
            .clipShape(RoundedRectangle(cornerRadius: 18))
            .overlay(RoundedRectangle(cornerRadius: 18).stroke(BybitPalette.hairline, lineWidth: 1))
        } else {
            ForEach(client.historyProjects) { project in
                BybitHistoryRow(
                    project: project,
                    expanded: expandedIds.contains(project.id),
                    onToggle: {
                        withAnimation(.easeOut(duration: 0.2)) {
                            if expandedIds.contains(project.id) {
                                expandedIds.remove(project.id)
                            } else {
                                expandedIds.insert(project.id)
                            }
                        }
                    },
                    onOpenChat: {
                        openChat(id: project.id, title: project.name, provider: inferProvider(project.id))
                    }
                )
            }
        }
    }

    private func inferProvider(_ id: String) -> String {
        if id.hasPrefix("claude-") { return "claude" }
        if id.hasPrefix("gemini-") { return "gemini" }
        if id.hasPrefix("codex-") { return "codex" }
        if id.hasPrefix("grok-") { return "grok" }
        if id.hasPrefix("chatgpt-") { return "chatgpt" }
        return "antigravity"
    }
}

private struct ProviderConnectSheet: View {
    @ObservedObject var client: PulseClient
    let provider: PulsePCProvider
    let onStartChat: (String) -> Void
    @Environment(\.dismiss) private var dismiss

    @State private var apiKeyText: String = ""
    @State private var statusBanner: String? = nil
    @State private var busy = false

    private var installCommand: String {
        switch provider.id {
        case "claude": return "npm install -g @anthropic-ai/claude-code && claude"
        case "gemini": return "npm install -g @google/gemini-cli && gemini"
        case "codex": return "npm install -g @openai/codex && codex login"
        case "chatgpt": return "winget install OpenAI.ChatGPT"
        case "grok": return "npm install -g @vibe-kit/grok-cli && grok"
        default: return "Запустите Antigravity IDE на ПК"
        }
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("Статус на вашем ПК") {
                    HStack {
                        Text(provider.name)
                            .font(.system(size: 15, weight: .bold))
                        Spacer()
                        Text(provider.isReady ? "Подключено ✓" : "Требуется настройка")
                            .font(.system(size: 13, weight: .semibold))
                            .foregroundStyle(provider.isReady ? BybitPalette.emerald : BybitPalette.amber)
                    }
                    Text(provider.detail)
                        .font(.system(size: 12.5))
                        .foregroundStyle(BybitPalette.textMuted)
                    Text(installCommand)
                        .font(.system(size: 12, design: .monospaced))
                        .foregroundStyle(BybitPalette.textPrimary)
                        .textSelection(.enabled)
                }

                if provider.id == "claude" || provider.id == "codex" {
                    Section("Автоподключение на ПК") {
                        Button(busy ? "Записываю хук…" : "Установить хук \(provider.name) на ПК") {
                            busy = true
                            Task {
                                statusBanner = await client.installHookOnPC(provider: provider.id)
                                busy = false
                            }
                        }
                        .foregroundStyle(BybitPalette.amber)
                        .disabled(busy)
                    }
                }

                if provider.id != "antigravity" {
                    Section("API-ключ для чата с \(provider.name)") {
                        SecureField("Вставьте API-ключ \(provider.name)…", text: $apiKeyText)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .font(.system(size: 13.5, design: .monospaced))

                        Button(busy ? "Сохраняю…" : "Сохранить и подключить \(provider.name)") {
                            busy = true
                            Task {
                                let ok = await client.saveProviderApiKey(provider: provider.id, apiKey: apiKeyText)
                                statusBanner = ok ? "\(provider.name) подключён — можно писать в чат ✓" : "Ошибка сохранения ключа"
                                busy = false
                            }
                        }
                        .foregroundStyle(BybitPalette.emerald)
                        .disabled(busy || apiKeyText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    }
                }

                if let msg = statusBanner {
                    Section {
                        Text(msg)
                            .font(.system(size: 13, weight: .medium))
                            .foregroundStyle(BybitPalette.emerald)
                    }
                }

                Section {
                    Button("Открыть чат с \(provider.name)") {
                        onStartChat(provider.id)
                    }
                    .font(.system(size: 14, weight: .bold))
                    .foregroundStyle(BybitPalette.amber)
                }
            }
            .scrollContentBackground(.hidden)
            .background(BybitPalette.canvas)
            .navigationTitle("Подключить \(provider.name)")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Закрыть") { dismiss() }
                        .foregroundStyle(BybitPalette.amber)
                }
            }
            .preferredColorScheme(.dark)
        }
    }
}

private struct BybitTaskCard: View {
    let project: PulseProject
    let now: Date
    let expanded: Bool
    let onToggleExpand: () -> Void
    let onConfirm: () -> Void
    let onOpenChat: () -> Void

    var body: some View {
        let accent = BybitPalette.statusColor(project.status)
        let etaSec = project.liveRemainingSeconds(now: now)
        let elapsedSec = project.totalElapsedSeconds(now: now)

        VStack(spacing: 0) {
            VStack(alignment: .leading, spacing: 14) {
                HStack(alignment: .top, spacing: 12) {
                    VStack(alignment: .leading, spacing: 3) {
                        Text(project.agent)
                            .font(.system(size: 11.5))
                            .foregroundStyle(BybitPalette.textMuted)
                        Text(project.name)
                            .font(.system(size: 15.5, weight: .semibold))
                            .foregroundStyle(BybitPalette.textPrimary)
                            .lineLimit(2)
                    }
                    Spacer()
                    VStack(alignment: .trailing, spacing: 3) {
                        Text(project.status == "done" ? "Время" : "Осталось")
                            .font(.system(size: 11))
                            .foregroundStyle(BybitPalette.textMuted)
                        Text(
                            project.status == "done"
                                ? PulseDefaults.formatClock(elapsedSec)
                                : project.status == "waiting_for_user"
                                    ? "Пауза"
                                    : PulseDefaults.formatShortEta(etaSec)
                        )
                        .font(.system(size: 14, weight: .bold, design: .monospaced))
                        .monospacedDigit()
                        .foregroundStyle(project.status == "working" ? BybitPalette.amber : BybitPalette.textPrimary)
                    }
                }

                VStack(alignment: .leading, spacing: 8) {
                    AppCheckpointLineView(
                        stages: project.stages,
                        projectStatus: project.status,
                        progress: project.progress / 100.0
                    )

                    HStack {
                        Text(project.currentStageTitle)
                            .font(.system(size: 12))
                            .foregroundStyle(BybitPalette.textMuted)
                            .lineLimit(1)
                        Spacer()
                        Text("\(project.completedStageCount)/\(max(1, project.stages.count)) · \(Int(round(project.progress)))%")
                            .font(.system(size: 12, weight: .semibold, design: .monospaced))
                            .monospacedDigit()
                            .foregroundStyle(BybitPalette.textMuted)
                    }
                }

                HStack {
                    HStack(spacing: 8) {
                        Image(systemName: BybitPalette.statusIcon(project.status))
                            .font(.system(size: 19, weight: .semibold))
                            .foregroundStyle(accent)
                        Text(statusRu(project.status))
                            .font(.system(size: 16, weight: .bold))
                            .foregroundStyle(accent)
                    }

                    Spacer()

                    HStack(spacing: 6) {
                        Button(action: onOpenChat) {
                            HStack(spacing: 4) {
                                Image(systemName: "bubble.left.fill")
                                    .font(.system(size: 10.5))
                                Text("Чат")
                                    .font(.system(size: 12, weight: .semibold))
                            }
                            .foregroundStyle(BybitPalette.amber)
                            .padding(.horizontal, 10)
                            .padding(.vertical, 6)
                            .background(BybitPalette.amber.opacity(0.14))
                            .clipShape(RoundedRectangle(cornerRadius: 8))
                        }

                        Button(action: onToggleExpand) {
                            HStack(spacing: 4) {
                                Text(expanded ? "Скрыть" : "Этапы")
                                    .font(.system(size: 12, weight: .medium))
                                Image(systemName: "chevron.down")
                                    .font(.system(size: 11, weight: .semibold))
                                    .rotationEffect(.degrees(expanded ? 180 : 0))
                            }
                            .foregroundStyle(BybitPalette.textMuted)
                            .padding(.horizontal, 10)
                            .padding(.vertical, 6)
                            .background(Color.white.opacity(0.05))
                            .clipShape(RoundedRectangle(cornerRadius: 8))
                        }
                    }
                }
            }
            .padding(16)

            if expanded {
                VStack(alignment: .leading, spacing: 10) {
                    Divider().overlay(BybitPalette.hairline)

                    if !project.lastAction.isEmpty {
                        Text(project.lastAction)
                            .font(.system(size: 12.5))
                            .foregroundStyle(BybitPalette.textMuted)
                            .lineLimit(3)
                    }

                    ForEach(Array(project.stages.enumerated()), id: \.element.id) { idx, stage in
                        HStack(spacing: 8) {
                            Image(systemName: stageIcon(stage.status))
                                .font(.system(size: 13))
                                .foregroundStyle(stageColor(stage.status))
                            Text("\(idx + 1). \(stage.title)")
                                .font(.system(size: 13))
                                .foregroundStyle(stage.status == "working" || stage.status == "waiting_for_user" ? BybitPalette.textPrimary : BybitPalette.textMuted)
                                .lineLimit(1)
                            Spacer()
                        }
                    }
                }
                .padding(.horizontal, 16)
                .padding(.bottom, 16)
            }

            if project.status == "waiting_for_user" {
                Divider().overlay(BybitPalette.hairline)
                Button(action: onConfirm) {
                    Text("Подтвердить и продолжить")
                        .font(.system(size: 14, weight: .bold))
                        .foregroundStyle(BybitPalette.amber)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 13)
                        .background(Color(red: 14/255, green: 15/255, blue: 19/255))
                }
            }
        }
        .background(BybitPalette.surface)
        .clipShape(RoundedRectangle(cornerRadius: 18))
        .overlay(
            RoundedRectangle(cornerRadius: 18)
                .stroke(project.status == "waiting_for_user" ? BybitPalette.cobalt.opacity(0.45) : BybitPalette.hairline, lineWidth: 1)
        )
    }

    private func statusRu(_ status: String) -> String {
        switch status {
        case "done": return "Завершено"
        case "error": return "Ошибка"
        case "waiting_for_user": return "Ждёт ответа"
        case "working": return "В работе"
        default: return "Пауза"
        }
    }

    private func stageIcon(_ status: String) -> String {
        switch status {
        case "done": return "checkmark.circle.fill"
        case "working": return "record.circle"
        case "waiting_for_user": return "exclamationmark.circle.fill"
        case "error": return "xmark.circle.fill"
        default: return "circle"
        }
    }

    private func stageColor(_ status: String) -> Color {
        switch status {
        case "done": return BybitPalette.emerald
        case "working": return BybitPalette.amber
        case "waiting_for_user": return BybitPalette.cobalt
        case "error": return BybitPalette.crimson
        default: return BybitPalette.textMuted.opacity(0.5)
        }
    }
}

private struct BybitHistoryRow: View {
    let project: PulseProject
    let expanded: Bool
    let onToggle: () -> Void
    let onOpenChat: () -> Void

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 10) {
                Button(action: onToggle) {
                    HStack(spacing: 12) {
                        Image(systemName: "checkmark.circle.fill")
                            .font(.system(size: 19))
                            .foregroundStyle(BybitPalette.emerald)

                        VStack(alignment: .leading, spacing: 3) {
                            Text(project.name)
                                .font(.system(size: 14, weight: .medium))
                                .foregroundStyle(BybitPalette.textPrimary)
                                .lineLimit(1)
                            Text("\(project.agent) · \(project.stages.count) этапов")
                                .font(.system(size: 11.5))
                                .foregroundStyle(BybitPalette.textMuted)
                        }

                        Spacer()
                    }
                }

                Button(action: onOpenChat) {
                    HStack(spacing: 4) {
                        Image(systemName: "bubble.left.fill")
                            .font(.system(size: 10))
                        Text("Чат")
                            .font(.system(size: 11.5, weight: .semibold))
                    }
                    .foregroundStyle(BybitPalette.amber)
                    .padding(.horizontal, 9)
                    .padding(.vertical, 6)
                    .background(BybitPalette.amber.opacity(0.14))
                    .clipShape(RoundedRectangle(cornerRadius: 8))
                }

                Button(action: onToggle) {
                    Image(systemName: "chevron.down")
                        .font(.system(size: 12, weight: .semibold))
                        .foregroundStyle(BybitPalette.textMuted)
                        .rotationEffect(.degrees(expanded ? 180 : 0))
                        .padding(6)
                }
            }
            .padding(14)

            if expanded {
                VStack(alignment: .leading, spacing: 10) {
                    Divider().overlay(BybitPalette.hairline)
                    AppCheckpointLineView(stages: project.stages, projectStatus: "done", progress: 1.0)
                    Text(project.lastAction)
                        .font(.system(size: 12))
                        .foregroundStyle(BybitPalette.textMuted)
                }
                .padding(.horizontal, 14)
                .padding(.bottom, 14)
            }
        }
        .background(BybitPalette.surface)
        .clipShape(RoundedRectangle(cornerRadius: 15))
        .overlay(RoundedRectangle(cornerRadius: 15).stroke(BybitPalette.hairline, lineWidth: 1))
    }
}

private struct AppCheckpointLineView: View {
    let stages: [PulseStage]
    let projectStatus: String
    let progress: Double

    var body: some View {
        let count = max(2, min(8, stages.isEmpty ? 4 : stages.count))
        let completed = stages.filter { $0.status == "done" }.count
        let accent = BybitPalette.statusColor(projectStatus)

        let ratio: Double = {
            if projectStatus == "done" || completed >= count { return 1.0 }
            let segments = Double(count - 1)
            let pos = min(segments, max(0, completed > 0 ? Double(completed) - 0.3 : progress * segments))
            return min(1, max(0, pos / segments))
        }()

        GeometryReader { geo in
            let w = geo.size.width
            let r: CGFloat = 9
            let span = max(1, w - r * 2)

            ZStack(alignment: .leading) {
                Capsule()
                    .fill(Color.white.opacity(0.14))
                    .frame(width: span, height: 3.5)
                    .offset(x: r)

                Capsule()
                    .fill(accent)
                    .frame(width: span * ratio, height: 3.5)
                    .offset(x: r)
                    .animation(.easeOut(duration: 0.35), value: ratio)

                ForEach(0..<count, id: \.self) { idx in
                    let isDone = projectStatus == "done" || idx < completed
                    let isActive = !isDone && idx == completed
                    let x = r + (span * CGFloat(idx)) / CGFloat(count - 1)

                    ZStack {
                        Circle()
                            .fill(isDone ? accent : BybitPalette.surface)
                            .frame(width: r * 2, height: r * 2)
                            .overlay(
                                Circle().stroke(
                                    isDone || isActive ? accent : Color.white.opacity(0.24),
                                    lineWidth: isActive ? 2.2 : 1.5
                                )
                            )
                        if isDone {
                            Image(systemName: "checkmark")
                                .font(.system(size: 9, weight: .black))
                                .foregroundStyle(BybitPalette.canvas)
                        } else if isActive {
                            Circle()
                                .fill(accent)
                                .frame(width: 6, height: 6)
                        }
                    }
                    .position(x: x, y: geo.size.height / 2)
                }
            }
        }
        .frame(height: 20)
    }
}

private struct MobileChatSheet: View {
    @ObservedObject var client: PulseClient
    let initialProjectId: String?
    let initialTitle: String
    let initialProvider: String
    @Environment(\.dismiss) private var dismiss

    @State private var currentProjectId: String?
    @State private var chosenProvider: String = "antigravity"
    @State private var titleText: String = ""
    @State private var promptText: String = ""

    private let allProviders: [(id: String, name: String)] = [
        ("antigravity", "AntiGravity"),
        ("claude", "Claude"),
        ("gemini", "Gemini"),
        ("codex", "Codex"),
        ("chatgpt", "ChatGPT"),
        ("grok", "Grok"),
    ]

    private var messages: [PulseChatMessage] {
        currentProjectId.flatMap { client.chatMessages[$0] } ?? []
    }

    private var isThinking: Bool {
        if client.sendingPrompt { return true }
        if let cid = currentProjectId, client.thinkingChats.contains(cid) { return true }
        return false
    }

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                if currentProjectId == nil {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 6) {
                            ForEach(allProviders, id: \.id) { item in
                                let active = chosenProvider == item.id
                                Button(action: { chosenProvider = item.id }) {
                                    Text(item.name)
                                        .font(.system(size: 12, weight: .semibold))
                                        .foregroundStyle(active ? BybitPalette.canvas : BybitPalette.textMuted)
                                        .padding(.horizontal, 11)
                                        .padding(.vertical, 6)
                                        .background(active ? BybitPalette.amber : BybitPalette.surface)
                                        .clipShape(Capsule())
                                }
                            }
                        }
                        .padding(.horizontal, 16)
                        .padding(.top, 10)
                    }

                    TextField("Название нового чата (необязательно)…", text: $titleText)
                        .font(.system(size: 14, weight: .medium))
                        .padding(12)
                        .background(BybitPalette.surface)
                        .clipShape(RoundedRectangle(cornerRadius: 10))
                        .padding(.horizontal, 16)
                        .padding(.top, 8)
                }

                ScrollViewReader { proxy in
                    ScrollView {
                        VStack(alignment: .leading, spacing: 12) {
                            if messages.isEmpty {
                                VStack(spacing: 8) {
                                    Image(systemName: "sparkles")
                                        .font(.system(size: 24))
                                        .foregroundStyle(BybitPalette.amber)
                                    Text("Все сообщения и ответы останутся в этом одном чате с полной историей.")
                                        .font(.system(size: 13))
                                        .foregroundStyle(BybitPalette.textMuted)
                                        .multilineTextAlignment(.center)
                                }
                                .frame(maxWidth: .infinity, alignment: .center)
                                .padding(.top, 48)
                            } else {
                                ForEach(messages) { m in
                                    let isUser = m.role == "user"
                                    HStack {
                                        if isUser { Spacer(minLength: 28) }
                                        VStack(alignment: isUser ? .trailing : .leading, spacing: 4) {
                                            Text(isUser ? "Вы" : (m.authorLabel ?? "Ассистент"))
                                                .font(.system(size: 11))
                                                .foregroundStyle(BybitPalette.textMuted)
                                            Text(m.text)
                                                .font(.system(size: 13.5))
                                                .foregroundStyle(BybitPalette.textPrimary)
                                                .textSelection(.enabled)
                                                .padding(12)
                                                .background(isUser ? BybitPalette.amber.opacity(0.18) : BybitPalette.surface)
                                                .clipShape(RoundedRectangle(cornerRadius: 14))
                                                .overlay(
                                                    RoundedRectangle(cornerRadius: 14)
                                                        .stroke(isUser ? BybitPalette.amber.opacity(0.32) : BybitPalette.hairline, lineWidth: 1)
                                                )
                                        }
                                        if !isUser { Spacer(minLength: 28) }
                                    }
                                    .id(m.id)
                                }
                            }

                            if isThinking {
                                HStack(spacing: 8) {
                                    ProgressView()
                                        .tint(BybitPalette.amber)
                                        .scaleEffect(0.85)
                                    Text("Формирует ответ в этом чате…")
                                        .font(.system(size: 12.5, weight: .medium))
                                        .foregroundStyle(BybitPalette.amber)
                                }
                                .padding(.top, 4)
                                .id("thinking-row")
                            }

                            if let err = client.chatError {
                                Text(err)
                                    .font(.system(size: 12))
                                    .foregroundStyle(BybitPalette.crimson)
                            }

                            Color.clear.frame(height: 4).id("chat-bottom")
                        }
                        .padding(16)
                    }
                    .onChange(of: messages.count) { _ in
                        withAnimation(.easeOut(duration: 0.25)) {
                            proxy.scrollTo("chat-bottom", anchor: .bottom)
                        }
                    }
                    .onChange(of: isThinking) { _ in
                        withAnimation(.easeOut(duration: 0.25)) {
                            proxy.scrollTo("chat-bottom", anchor: .bottom)
                        }
                    }
                }

                Divider().overlay(BybitPalette.hairline)

                HStack(spacing: 10) {
                    TextField("Напишите сообщение…", text: $promptText, axis: .vertical)
                        .lineLimit(1...4)
                        .font(.system(size: 14))
                        .padding(10)
                        .background(BybitPalette.surface)
                        .clipShape(RoundedRectangle(cornerRadius: 12))

                    Button(action: {
                        let text = promptText
                        promptText = ""
                        Task {
                            if let nextId = await client.sendPrompt(
                                projectId: currentProjectId,
                                title: titleText.isEmpty ? nil : titleText,
                                prompt: text,
                                provider: chosenProvider
                            ) {
                                currentProjectId = nextId
                                await client.fetchMessages(for: nextId)
                            }
                        }
                    }) {
                        Image(systemName: client.sendingPrompt ? "hourglass" : "arrow.up")
                            .font(.system(size: 15, weight: .bold))
                            .foregroundStyle(BybitPalette.canvas)
                            .frame(width: 40, height: 40)
                            .background(BybitPalette.amber)
                            .clipShape(Circle())
                    }
                    .disabled(client.sendingPrompt || promptText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
                .padding(12)
                .background(BybitPalette.canvas)
            }
            .background(BybitPalette.canvas.ignoresSafeArea())
            .navigationTitle(initialTitle)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Закрыть") { dismiss() }
                        .foregroundStyle(BybitPalette.amber)
                }
            }
            .preferredColorScheme(.dark)
            .onAppear {
                currentProjectId = initialProjectId
                chosenProvider = initialProvider
                if let id = initialProjectId {
                    Task { await client.fetchMessages(for: id) }
                }
            }
            .task(id: currentProjectId) {
                guard let cid = currentProjectId else { return }
                while !Task.isCancelled {
                    await client.fetchMessages(for: cid)
                    try? await Task.sleep(nanoseconds: 2_000_000_000)
                }
            }
        }
    }
}

private struct SettingsSheet: View {
    @ObservedObject var client: PulseClient
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            Form {
                Section("Уведомления о завершении задач") {
                    HStack {
                        Text("Статус разрешений")
                        Spacer()
                        Text(client.notificationStatusText)
                            .foregroundStyle(BybitPalette.emerald)
                    }
                    Button("Проверить уведомление сейчас") {
                        client.requestNotificationPermission()
                        client.sendTestNotification()
                    }
                    .foregroundStyle(BybitPalette.amber)
                }

                Section("Сервер AI Pulse Core") {
                    TextField("https://...", text: $client.serverURL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .font(.system(size: 13.5, design: .monospaced))
                    SecureField("Токен авторизации", text: $client.authToken)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .font(.system(size: 13.5, design: .monospaced))
                    Button("Переподключиться") {
                        client.connect()
                        dismiss()
                    }
                    .foregroundStyle(BybitPalette.amber)
                }

                Section("Dynamic Island и экран блокировки") {
                    Toggle("Автозапуск при появлении активной задачи", isOn: $client.autoStartLiveActivity)
                        .tint(BybitPalette.amber)
                    Button("Запустить / остановить Демо на ПК") {
                        Task { await client.toggleDemo() }
                    }
                }
            }
            .scrollContentBackground(.hidden)
            .background(BybitPalette.canvas)
            .navigationTitle("Настройки")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Готово") { dismiss() }
                        .foregroundStyle(BybitPalette.amber)
                }
            }
            .preferredColorScheme(.dark)
        }
    }
}
